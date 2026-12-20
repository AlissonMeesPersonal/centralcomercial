import { getRhAccess } from "../../../lib/access";
import { database } from "../../../lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
const send = (data, status = 200) => Response.json(data, { status, headers });
const fail = (message, status = 400) => send({ error: message }, status);
const highRoles = new Set(["developer", "admin"]);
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
  const supervisor =
    highRoles.has(access.role) ||
    (access.role !== "lider" &&
      (
        await sql.query("SELECT 1 FROM cc_leader_supervisors WHERE lower(email)=$1 LIMIT 1", [
          access.email,
        ])
      ).length > 0);
  if (!supervisor && access.role !== "lider")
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
async function unitsFor({ sql, access, supervisor }) {
  const rows = await sql.query(
    "SELECT id,payload->>'name' AS name FROM cc_unit_seed UNION SELECT id,payload->>'name' AS name FROM cc_unit_records ORDER BY name",
  );
  if (supervisor) return rows;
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
      ids.length
        ? sql.query(
            "SELECT unit_id,classes_enabled,monthly_due_day,weekly_review_weekday FROM cc_leader_unit_config WHERE unit_id=ANY($1::text[])",
            [ids],
          )
        : [],
      ids.length
        ? sql.query(
            "SELECT unit_id,reviewed_at,reviewed_by,notes FROM cc_leader_weekly_checks WHERE unit_id=ANY($1::text[]) AND week_start=$2::date",
            [ids, week],
          )
        : [],
      supervisor
        ? sql.query(
            "SELECT m.name,m.email,m.status,a.unit_id FROM cc_team_members m JOIN cc_department_access d ON lower(d.email)=lower(m.email) AND d.rh=true LEFT JOIN cc_team_unit_assignments a ON lower(a.email)=lower(m.email) WHERE m.role='lider' ORDER BY m.name",
          )
        : [],
      highRoles.has(ctx.access.role) && ctx.access.departments?.commercial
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
      canAppoint: highRoles.has(ctx.access.role) && !!ctx.access.departments?.commercial,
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
      if (!ctx.supervisor) return fail("Apenas supervisores RH podem cadastrar líderes.", 403);
      const name = String(body.name || "")
        .trim()
        .replace(/\s+/g, " ");
      const email = String(body.email || "")
        .trim()
        .toLowerCase();
      if (name.length < 2 || name.length > 120 || !validEmail(email))
        return fail("Informe nome completo e e-mail válido.", 422);
      const [exists, hidden] = await Promise.all([
        ctx.sql.query("SELECT 1 FROM cc_team_members WHERE lower(email)=$1", [email]),
        ctx.sql.query("SELECT 1 FROM cc_hidden_developers WHERE lower(email)=$1", [email]),
      ]);
      if (exists.length || hidden.length)
        return fail("Este e-mail já possui cadastro ou não pode ser utilizado.", 409);
      await ctx.sql.query(
        "INSERT INTO cc_team_members(email,name,role,status,created_by) VALUES($1,$2,'lider','suspended',$3)",
        [email, name, ctx.access.email],
      );
      await ctx.sql.query(
        "INSERT INTO cc_department_access(email,commercial,rh,updated_by) VALUES($1,false,true,$2) ON CONFLICT(email) DO UPDATE SET rh=true,updated_by=excluded.updated_by,updated_at=now()",
        [email, ctx.access.email],
      );
      await ctx.sql.query(
        "INSERT INTO cc_team_audit(actor_email,target_email,action,new_value) VALUES($1,$2,'register_leader',$3::jsonb)",
        [
          ctx.access.email,
          email,
          JSON.stringify({ name, role: "lider", status: "suspended", departments: ["rh"] }),
        ],
      );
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
    if (body.action !== "weekly_check" || !(await unitAllowed(ctx.sql, ctx, body.unitId)))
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
      if (
        !highRoles.has(ctx.access.role) ||
        !ctx.access.departments?.commercial ||
        !validEmail(body.email)
      )
        return fail("Somente administradores podem nomear a responsável.", 403);
      const email = body.email.trim().toLowerCase();
      if (body.enabled === false) {
        await ctx.sql.query("DELETE FROM cc_leader_supervisors WHERE email=$1", [email]);
      } else {
        const member = await ctx.sql.query(
          "SELECT 1 FROM cc_team_members WHERE lower(email)=$1 AND status='active'",
          [email],
        );
        if (!member.length)
          return fail("Cadastre e ative a usuária na Equipe antes de delegar a gestão.");
        const leaderRole = await ctx.sql.query(
          "SELECT role FROM cc_team_members WHERE lower(email)=$1 LIMIT 1",
          [email],
        );
        if (leaderRole[0]?.role === "lider")
          return fail("Uma conta de líder não pode administrar o RH.", 403);
        await ctx.sql.query(
          "INSERT INTO cc_leader_supervisors(email,appointed_by) VALUES($1,$2) ON CONFLICT(email) DO NOTHING",
          [email, ctx.access.email],
        );
        // A responsável recebe somente o departamento RH.
        // A administração geral pode conceder Comercial separadamente.
        await ctx.sql.query(
          "INSERT INTO cc_department_access(email,commercial,rh,updated_by) VALUES($1,false,true,$2) ON CONFLICT(email) DO UPDATE SET commercial=false,rh=true,updated_by=excluded.updated_by,updated_at=now()",
          [email, ctx.access.email],
        );
      }
      return send({ ok: true });
    }
    if (body.action === "leader_access") {
      if (!ctx.supervisor) return fail("Apenas a supervisão do RH pode alterar o acesso.", 403);
      const email = String(body.email || "")
        .trim()
        .toLowerCase();
      if (!validEmail(email) || email === ctx.access.email) return fail("Líder inválido.", 422);
      const member = await ctx.sql.query(
        "SELECT status FROM cc_team_members WHERE lower(email)=$1 AND role='lider'",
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
        "UPDATE cc_team_members SET status=$2,updated_at=now() WHERE lower(email)=$1 AND role='lider'",
        [email, status],
      );
      await ctx.sql.query(
        "INSERT INTO cc_team_audit(actor_email,target_email,action,new_value) VALUES($1,$2,'leader_access',$3::jsonb)",
        [ctx.access.email, email, JSON.stringify({ status })],
      );
      return send({ ok: true, status });
    }
    if (body.action === "transfer_leader") {
      if (!ctx.supervisor)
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
          "SELECT 1 FROM cc_team_unit_assignments a JOIN cc_team_members m ON lower(m.email)=lower(a.email) WHERE a.unit_id=$1 AND lower(a.email)=$2 AND m.role='lider' LIMIT 1",
          [unitId, fromEmail],
        ),
        ctx.sql.query(
          "SELECT 1 FROM cc_team_members m JOIN cc_department_access d ON lower(d.email)=lower(m.email) AND d.rh=true WHERE lower(m.email)=$1 AND m.role='lider' AND m.status IN ('active','suspended') LIMIT 1",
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
      return send({ ok: true, unitId, fromEmail, toEmail });
    }
    if (body.action === "assign_leader") {
      if (!ctx.supervisor)
        return fail("Somente a responsável do RH pode gerenciar as unidades dos líderes.", 403);
      const email = String(body.email || "")
        .trim()
        .toLowerCase();
      const ids = Array.isArray(body.unitIds) ? [...new Set(body.unitIds)] : [];
      if (!validEmail(email) || ids.length > 100 || !ids.every(validId))
        return fail("Informe um líder e unidades válidas.", 422);
      const leader = await ctx.sql.query(
        "SELECT 1 FROM cc_team_members m JOIN cc_department_access d ON lower(d.email)=lower(m.email) AND d.rh=true WHERE lower(m.email)=$1 AND m.role='lider' AND m.status='active' LIMIT 1",
        [email],
      );
      if (!leader.length) return fail("O usuário não está cadastrado como líder no RH.", 403);
      const known = await ctx.sql.query(
        "SELECT id FROM cc_unit_seed WHERE id=ANY($1::text[]) UNION SELECT id FROM cc_unit_records WHERE id=ANY($1::text[])",
        [ids],
      );
      if (known.length !== ids.length)
        return fail("Uma ou mais unidades não foram encontradas.", 422);
      // Primeiro acrescenta novas atribuições; depois retira as antigas.
      await ctx.sql.query(
        "INSERT INTO cc_team_unit_assignments(email,unit_id,assigned_by) SELECT $1, x, $2 FROM unnest($3::text[]) AS x ON CONFLICT(email,unit_id) DO NOTHING",
        [email, ctx.access.email, ids],
      );
      await ctx.sql.query(
        "DELETE FROM cc_team_unit_assignments WHERE lower(email)=$1 AND NOT (unit_id=ANY($2::text[]))",
        [email, ids],
      );
      return send({ ok: true });
    }
    if (
      !ctx.supervisor ||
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
