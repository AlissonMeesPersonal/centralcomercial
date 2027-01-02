import { hasLeaderTab } from "../../../lib/leader-tabs.mjs";
import { getRhAccess } from "../../../lib/access";
import { database } from "../../../lib/db";
import {
  isPlatformOwner,
  isRhSupervisor,
  hasRhPermission,
  RH_KEYS,
} from "../../../lib/rh-permissions.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const send = (data, status = 200) => Response.json(data, { status, headers });
const fail = (message, status = 400) => send({ error: message }, status);
const validId = (value) => typeof value === "string" && /^[\w-]{6,180}$/.test(value);
const validEmail = (value) =>
  typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 255;

function brazilDate() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type) => parts.find((part) => part.type === type)?.value;
  return value("year") + "-" + value("month") + "-" + value("day");
}
function monday(date) {
  const day = new Date(date + "T12:00:00Z");
  const weekday = day.getUTCDay();
  day.setUTCDate(day.getUTCDate() - ((weekday + 6) % 7));
  return day.toISOString().slice(0, 10);
}
async function context() {
  const access = await getRhAccess();
  if (!access.signedIn || !access.allowed) return { error: fail("Acesso não autorizado.", 403) };
  const sql = database();
  const supervisor = isRhSupervisor(access);
  if (!supervisor && !hasLeaderTab(access, "ponto"))
    return { error: fail("Apenas liderança e gestão de ponto podem acessar este módulo.", 403) };
  return { access, sql, supervisor };
}
async function unitAllowed(sql, context, id) {
  if (!validId(id)) return false;
  const exists = await sql.query(
    "SELECT 1 FROM cc_unit_seed WHERE id=$1 UNION SELECT 1 FROM cc_unit_records WHERE id=$1 LIMIT 1",
    [id],
  );
  if (!exists.length) return false;
  if (context.supervisor) return true;
  const assigned = await sql.query(
    "SELECT 1 FROM cc_team_unit_assignments WHERE lower(email)=$1 AND unit_id=$2 LIMIT 1",
    [context.access.email, id],
  );
  return assigned.length > 0;
}
const ctxPermission = (access, key) => hasRhPermission(access, key);
async function unitsFor({ sql, access, supervisor }) {
  const rows = await sql.query(
    "SELECT id,payload->>'name' AS name FROM cc_unit_seed UNION SELECT id,payload->>'name' AS name FROM cc_unit_records ORDER BY name",
  );
  if (
    supervisor &&
    (ctxPermission(access, "leaders_read") ||
      ctxPermission(access, "units_config") ||
      ctxPermission(access, "weekly_point"))
  )
    return rows;
  if (supervisor) return [];
  const assigned = await sql.query(
    "SELECT unit_id FROM cc_team_unit_assignments WHERE lower(email)=$1",
    [access.email],
  );
  const ids = new Set(assigned.map((x) => x.unit_id));
  return rows.filter((unit) => ids.has(unit.id));
}

export async function GET() {
  try {
    const ctx = await context();
    if (ctx.error) return ctx.error;
    const { sql, supervisor } = ctx;
    const units = await unitsFor(ctx);
    const ids = units.map((x) => x.id);
    const today = brazilDate();
    const week = monday(today);
    const [config, checks, leadership, supervisors] = await Promise.all([
      ids.length &&
      (!supervisor ||
        ctxPermission(ctx.access, "units_config") ||
        ctxPermission(ctx.access, "weekly_point"))
        ? sql.query(
            "SELECT unit_id,classes_enabled,monthly_due_day,weekly_review_weekday FROM cc_leader_unit_config WHERE unit_id=ANY($1::text[])",
            [ids],
          )
        : [],
      ids.length && (!supervisor || ctxPermission(ctx.access, "weekly_point"))
        ? sql.query(
            "SELECT unit_id,reviewed_at,reviewed_by,notes FROM cc_leader_weekly_checks WHERE unit_id=ANY($1::text[]) AND week_start=$2::date",
            [ids, week],
          )
        : [],
      supervisor && ctxPermission(ctx.access, "leaders_read")
        ? sql.query(
            "SELECT m.name,m.email,m.status,a.unit_id FROM cc_team_members m JOIN cc_department_access d ON lower(d.email)=lower(m.email) AND d.rh=true LEFT JOIN cc_team_unit_assignments a ON lower(a.email)=lower(m.email) WHERE m.role='lider' ORDER BY m.name",
          )
        : [],
      isPlatformOwner(ctx.access)
        ? sql.query("SELECT email,created_at FROM cc_leader_supervisors ORDER BY email")
        : [],
    ]);
    return send({
      units,
      config,
      checks,
      leadership,
      supervisors,
      isSupervisor: supervisor,
      canAppoint: false,
      permissions: RH_KEYS.filter((key) => ctxPermission(ctx.access, key)),
      today,
      week,
      storageReady: false,
    });
  } catch (error) {
    console.error("leader management GET:", error?.code || "error");
    return fail("Não foi possível carregar a gestão de líderes.", 503);
  }
}

export async function POST(request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      return fail("Origem não autorizada.", 403);
    const ctx = await context();
    if (ctx.error) return ctx.error;
    const body = await request.json();
    if (body.action === "register_leader") {
      if (!ctxPermission(ctx.access, "leaders_register"))
        return fail("Apenas supervisores RH autorizados podem cadastrar líderes.", 403);
      const name = String(body.name || "")
        .trim()
        .replace(/\s+/g, " ");
      const email = String(body.email || "")
        .trim()
        .toLowerCase();
      if (name.length < 2 || name.length > 120 || !validEmail(email))
        return fail("Informe nome completo e e-mail válido.", 422);
      const added = await ctx.sql.query(
        `WITH member AS (
        INSERT INTO cc_team_members(email,name,role,status,created_by,activation_pending)
        SELECT $1,$2,'lider','suspended',$3,true
        WHERE NOT EXISTS (SELECT 1 FROM cc_hidden_developers WHERE lower(email)=$1)
          AND NOT EXISTS (SELECT 1 FROM cc_team_members WHERE lower(email)=$1)
          AND NOT EXISTS (SELECT 1 FROM cc_team_invitations WHERE lower(email)=$1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at>now())
        ON CONFLICT DO NOTHING RETURNING email
      ), dept AS (
        INSERT INTO cc_department_access(email,commercial,rh,updated_by)
        SELECT email,false,true,$3 FROM member RETURNING email
      ), audit AS (
        INSERT INTO cc_team_audit(actor_email,target_email,action,new_value)
        SELECT $3,email,'register_leader',jsonb_build_object('role','lider','status','suspended','rh',true) FROM member
      ) SELECT email FROM member`,
        [email, name, ctx.access.email],
      );
      if (!added.length)
        return fail("Este e-mail já possui cadastro ou não pode ser utilizado.", 409);
      return send(
        {
          ok: true,
          email,
          status: "suspended",
          message:
            "Líder pré-cadastrado sem acesso. Vincule unidades e ative após a verificação do e-mail.",
        },
        201,
      );
    }
    if (
      (ctx.supervisor && !ctxPermission(ctx.access, "weekly_point")) ||
      body.action !== "weekly_check" ||
      !(await unitAllowed(ctx.sql, ctx, body.unitId))
    )
      return fail("Unidade ou operação não permitida.", 403);
    const week = monday(brazilDate());
    const notes = String(body.notes || "")
      .trim()
      .slice(0, 1200);
    await ctx.sql.query(
      "INSERT INTO cc_leader_weekly_checks(unit_id,week_start,reviewed_by,notes) VALUES($1,$2::date,$3,$4) ON CONFLICT(unit_id,week_start) DO UPDATE SET reviewed_by=EXCLUDED.reviewed_by,reviewed_at=now(),notes=EXCLUDED.notes",
      [body.unitId, week, ctx.access.email, notes],
    );
    return send({ ok: true, week });
  } catch {
    return fail("Não foi possível registrar a conferência.", 503);
  }
}

export async function PATCH(request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      return fail("Origem não autorizada.", 403);
    const ctx = await context();
    if (ctx.error) return ctx.error;
    const body = await request.json();
    if (body.action === "appoint") {
      return fail("Gerencie os poderes de RH na página Departamentos.", 403);
    }
    if (body.action === "leader_access") {
      if (!ctxPermission(ctx.access, "leaders_status"))
        return fail("Apenas a supervisão autorizada pode alterar o acesso.", 403);
      const email = String(body.email || "")
        .trim()
        .toLowerCase();
      if (!validEmail(email) || email === ctx.access.email) return fail("Líder inválido.", 422);
      const member = await ctx.sql.query(
        "SELECT m.status FROM cc_team_members m JOIN cc_department_access d ON lower(m.email)=lower(d.email) WHERE lower(m.email)=$1 AND m.role='lider' AND d.rh AND NOT d.commercial",
        [email],
      );
      if (!member.length) return fail("Líder não encontrado.", 404);
      if (body.enabled === true) {
        const verified = await ctx.sql.query(
          'SELECT 1 FROM neon_auth."user" WHERE lower(email)=$1 AND "emailVerified"=true AND banned IS DISTINCT FROM true LIMIT 1',
          [email],
        );
        if (!verified.length)
          return fail("O líder deve criar sua conta e verificar o e-mail antes da ativação.", 422);
        const units = await ctx.sql.query(
          "SELECT 1 FROM cc_team_unit_assignments WHERE lower(email)=$1 LIMIT 1",
          [email],
        );
        if (!units.length) return fail("Vincule pelo menos uma unidade antes de ativar.", 422);
      } else if (body.enabled !== false) return fail("Situação inválida.", 422);
      const status = body.enabled ? "active" : "suspended";
      await ctx.sql.query(
        "UPDATE cc_team_members SET status=$2,activation_pending=false,updated_at=now() WHERE lower(email)=$1 AND role='lider'",
        [email, status],
      );
      await ctx.sql.query(
        "INSERT INTO cc_team_audit(actor_email,target_email,action,new_value) VALUES($1,$2,'leader_access',$3::jsonb)",
        [ctx.access.email, email, JSON.stringify({ status })],
      );
      return send({ ok: true, status });
    }
    if (body.action === "transfer_leader") {
      if (!ctxPermission(ctx.access, "leaders_transfer"))
        return fail("Somente a supervisão do RH pode trocar o líder de uma unidade.", 403);
      const unitId = String(body.unitId || "");
      const fromEmail = String(body.fromEmail || "")
        .trim()
        .toLowerCase();
      const toEmail = String(body.toEmail || "")
        .trim()
        .toLowerCase();
      if (
        !validId(unitId) ||
        !validEmail(fromEmail) ||
        !validEmail(toEmail) ||
        fromEmail === toEmail
      )
        return fail("Selecione uma unidade, o líder atual e um novo líder diferente.", 422);
      if (!(await unitAllowed(ctx.sql, ctx, unitId))) return fail("Unidade não autorizada.", 403);
      const [source, destination] = await Promise.all([
        ctx.sql.query(
          "SELECT 1 FROM cc_team_unit_assignments a JOIN cc_team_members m ON lower(m.email)=lower(a.email) JOIN cc_department_access d ON lower(d.email)=lower(m.email) AND d.rh AND NOT d.commercial WHERE a.unit_id=$1 AND lower(a.email)=$2 AND m.role='lider' LIMIT 1",
          [unitId, fromEmail],
        ),
        ctx.sql.query(
          "SELECT 1 FROM cc_team_members m JOIN cc_department_access d ON lower(d.email)=lower(m.email) AND d.rh=true WHERE lower(m.email)=$1 AND m.role='lider' AND NOT d.commercial AND m.status IN ('active','suspended') LIMIT 1",
          [toEmail],
        ),
      ]);
      if (!source.length) return fail("O líder atual não está mais vinculado a essa unidade.", 409);
      if (!destination.length) return fail("O novo líder precisa possuir acesso ativo ao RH.", 422);
      // Operação atômica: primeiro garante o novo acesso e depois retira somente
      // a atribuição dessa unidade do líder anterior. Outros vínculos permanecem.
      const transfer = await ctx.sql.query(
        `WITH added AS (
           INSERT INTO cc_team_unit_assignments(email,unit_id,assigned_by)
           VALUES($1,$2,$3)
           ON CONFLICT(email,unit_id) DO UPDATE SET assigned_by=EXCLUDED.assigned_by
           RETURNING unit_id
         ), removed AS (
           DELETE FROM cc_team_unit_assignments
           WHERE lower(email)=$4 AND unit_id=$2
             AND EXISTS (SELECT 1 FROM added)
           RETURNING email
         )
         SELECT (SELECT count(*)::int FROM removed) AS removed_count`,
        [toEmail, unitId, ctx.access.email, fromEmail],
      );
      if (!transfer[0]?.removed_count)
        return fail(
          "O vínculo do líder anterior mudou. Atualize os dados antes de tentar novamente.",
          409,
        );
      await ctx.sql.query(
        "INSERT INTO cc_team_audit(actor_email,target_email,action,old_value,new_value) VALUES($1,$2,'transfer_leader',jsonb_build_object('unit',$3::text,'leader',$4::text),jsonb_build_object('unit',$3::text,'leader',$2::text))",
        [ctx.access.email, toEmail, unitId, fromEmail],
      );
      return send({ ok: true, unitId, fromEmail, toEmail });
    }
    if (body.action === "assign_leader") {
      if (!ctxPermission(ctx.access, "leaders_assign"))
        return fail("Somente a responsável do RH pode gerenciar as unidades dos líderes.", 403);
      const email = String(body.email || "")
        .trim()
        .toLowerCase();
      const ids = Array.isArray(body.unitIds) ? [...new Set(body.unitIds)] : [];
      if (!validEmail(email) || ids.length > 100 || !ids.every(validId))
        return fail("Informe um líder e unidades válidas.", 422);
      const leader = await ctx.sql.query(
        "SELECT 1 FROM cc_team_members m JOIN cc_department_access d ON lower(d.email)=lower(m.email) AND d.rh=true WHERE lower(m.email)=$1 AND m.role='lider' AND NOT d.commercial AND (m.status='active' OR m.activation_pending) LIMIT 1",
        [email],
      );
      if (!leader.length) return fail("O usuário não está cadastrado como líder no RH.", 403);
      const known = await ctx.sql.query(
        "SELECT id FROM cc_unit_seed WHERE id=ANY($1::text[]) UNION SELECT id FROM cc_unit_records WHERE id=ANY($1::text[])",
        [ids],
      );
      if (known.length !== ids.length)
        return fail("Uma ou mais unidades não foram encontradas.", 422);
      await ctx.sql.query(
        `WITH previous AS MATERIALIZED (
        SELECT unit_id FROM cc_team_unit_assignments WHERE lower(email)=$1
      ), added AS (
        INSERT INTO cc_team_unit_assignments(email,unit_id,assigned_by)
        SELECT $1,x,$2 FROM unnest($3::text[]) AS x ON CONFLICT(email,unit_id) DO NOTHING
      ), removed AS (
        DELETE FROM cc_team_unit_assignments WHERE lower(email)=$1 AND NOT(unit_id=ANY($3::text[]))
      ) INSERT INTO cc_team_audit(actor_email,target_email,action,old_value,new_value)
        VALUES($2,$1,'assign_leader',jsonb_build_object('units',(SELECT COALESCE(jsonb_agg(unit_id),'[]'::jsonb) FROM previous)),jsonb_build_object('units',to_jsonb($3::text[])))`,
        [email, ctx.access.email, ids],
      );
      return send({ ok: true });
    }
    if (
      !ctxPermission(ctx.access, "units_config") ||
      body.action !== "config" ||
      !(await unitAllowed(ctx.sql, ctx, body.unitId))
    )
      return fail("Operação não permitida.", 403);
    const due = Number(body.monthlyDueDay);
    const weekday = Number(body.weeklyReviewWeekday);
    if (
      !Number.isInteger(due) ||
      due < 1 ||
      due > 28 ||
      !Number.isInteger(weekday) ||
      weekday < 1 ||
      weekday > 7
    )
      return fail("Os dias informados são inválidos.");
    await ctx.sql.query(
      "INSERT INTO cc_leader_unit_config(unit_id,classes_enabled,monthly_due_day,weekly_review_weekday,updated_by) VALUES($1,$2,$3,$4,$5) ON CONFLICT(unit_id) DO UPDATE SET classes_enabled=EXCLUDED.classes_enabled,monthly_due_day=EXCLUDED.monthly_due_day,weekly_review_weekday=EXCLUDED.weekly_review_weekday,updated_by=EXCLUDED.updated_by,updated_at=now()",
      [body.unitId, body.classesEnabled === true, due, weekday, ctx.access.email],
    );
    return send({ ok: true });
  } catch {
    return fail("Não foi possível atualizar as configurações.", 503);
  }
}
