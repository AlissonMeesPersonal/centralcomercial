import { hasRhPermission } from "../../../../../lib/rh-permissions.mjs";
import { notifyLeaderDecision } from "../../../../../lib/emails/rh-decision";
import {
  rhContext,
  respond,
  validCompetence,
  unitEnabled,
  currentPeriod,
} from "../../../../../lib/rh-classes";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const originOk = (req) =>
  !req.headers.get("origin") || req.headers.get("origin") === new URL(req.url).origin;
const day = (ym, d) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
};
function openDate(competence) {
  return competence + "-01";
}
async function authorizedUnits(ctx) {
  const all = await ctx.sql.query(
    "SELECT t.id,t.name FROM (SELECT id,payload->>'name' AS name FROM cc_unit_seed UNION SELECT id,payload->>'name' AS name FROM cc_unit_records) t JOIN cc_leader_unit_config c ON c.unit_id=t.id AND c.classes_enabled=true ORDER BY t.name",
  );
  if (ctx.supervisor) return all;
  const rows = await ctx.sql.query(
    "SELECT unit_id FROM cc_team_unit_assignments WHERE lower(email)=$1",
    [ctx.access.email],
  );
  const ids = new Set(rows.map((r) => r.unit_id));
  return all.filter((u) => ids.has(u.id));
}
async function ensurePeriod(ctx, competence) {
  const { today } = currentPeriod();
  if (competence > today.slice(0, 7)) return null; // somente mês em curso ou competências anteriores
  if (ctx.access.role === "rh_admin" && !hasRhPermission(ctx.access, "classes_closing")) {
    return (
      (
        await ctx.sql.query("SELECT * FROM cc_rh_class_periods WHERE competence=$1", [competence])
      )[0] || null
    );
  }
  // Envio de documentos até o dia 01 do mês seguinte, com fechamento no início do mês seguinte.
  const due = day(competence, 1);
  // O fechamento nasce automaticamente quando a competência fica disponível.
  await ctx.sql.query(
    "INSERT INTO cc_rh_class_periods(competence,opens_on,due_on) VALUES($1,$2::date,$3::date) ON CONFLICT DO NOTHING",
    [competence, openDate(competence), due],
  );
  // Ajustar apenas o prazo antigo automático (dia 5), sem sobrescrever alterações manuais ou períodos encerrados.
  await ctx.sql.query(
    "UPDATE cc_rh_class_periods SET due_on=$2::date WHERE competence=$1 AND status='open' AND due_on=$3::date",
    [competence, due, day(competence, 5)],
  );
  const period = (
    await ctx.sql.query("SELECT * FROM cc_rh_class_periods WHERE competence=$1", [competence])
  )[0];
  if (!period) return null;
  // Formar lista somente na criação; histórico não muda com inativação ou mudança de valor.
  if (period.status === "open") {
    await ctx.sql.query(
      `INSERT INTO cc_rh_class_monthly_units(competence,unit_id)
   SELECT $1,c.unit_id FROM cc_leader_unit_config c WHERE c.classes_enabled=true
   ON CONFLICT DO NOTHING`,
      [competence],
    );
    await ctx.sql.query(
      `INSERT INTO cc_rh_class_monthly_roster(competence,unit_id,teacher_id,teacher_name,class_rate)
    SELECT $1,t.unit_id,t.id,t.teacher_name,t.class_rate
    FROM cc_rh_class_teachers t JOIN cc_rh_class_monthly_units u ON u.unit_id=t.unit_id AND u.competence=$1
    WHERE t.active=true AND NOT EXISTS (
      SELECT 1 FROM cc_rh_class_monthly_roster existing WHERE existing.competence=$1 AND existing.unit_id=t.unit_id
    ) ON CONFLICT DO NOTHING`,
      [competence],
    );
    // Legados: professores que já enviaram documentos nesta competência continuam na lista.
    await ctx.sql.query(
      `INSERT INTO cc_rh_class_monthly_roster(competence,unit_id,teacher_id,teacher_name,class_rate)
    SELECT s.competence,s.unit_id,s.teacher_id,s.teacher_name,COALESCE(NULLIF(s.class_rate_applied,0),t.class_rate)
    FROM cc_rh_class_submissions s JOIN cc_rh_class_teachers t ON t.id=s.teacher_id
    JOIN cc_rh_class_monthly_units u ON u.unit_id=s.unit_id AND u.competence=s.competence
    WHERE s.competence=$1 ON CONFLICT DO NOTHING`,
      [competence],
    );
  }
  return period;
}
export async function GET(request) {
  try {
    const ctx = await rhContext("classes_read");
    if (ctx.error) return ctx.error;
    const competence =
      new URL(request.url).searchParams.get("competence") || currentPeriod().competence;
    if (!validCompetence(competence)) return respond({ error: "Competência inválida." }, 422);
    const period = await ensurePeriod(ctx, competence);
    const units = await authorizedUnits(ctx),
      ids = units.map((u) => u.id);
    if (!period)
      return respond({
        competence,
        period: null,
        units: [],
        monthlyUnits: [],
        roster: [],
        submissions: [],
        documents: [],
        isSupervisor: ctx.supervisor,
        notice:
          "Competência futura. A competência fica disponível durante o próprio mês das aulas.",
      });
    if (!ids.length)
      return respond({
        competence,
        period,
        units: [],
        monthlyUnits: [],
        roster: [],
        submissions: [],
        documents: [],
        isSupervisor: ctx.supervisor,
      });
    const [monthlyUnits, roster, submissions, documents] = await Promise.all([
      ctx.sql.query(
        "SELECT competence,unit_id,status,finalized_by,finalized_at,reviewed_by,reviewed_at,review_note FROM cc_rh_class_monthly_units WHERE competence=$1 AND unit_id=ANY($2::text[]) ORDER BY unit_id",
        [competence, ids],
      ),
      ctx.sql.query(
        "SELECT competence,unit_id,teacher_id,teacher_name,class_rate,no_classes,no_classes_reason FROM cc_rh_class_monthly_roster WHERE competence=$1 AND unit_id=ANY($2::text[]) ORDER BY teacher_name",
        [competence, ids],
      ),
      ctx.sql.query(
        "SELECT id,unit_id,teacher_id,teacher_name,status,class_count,invoice_amount,invoice_number,submitted_at,review_note FROM cc_rh_class_submissions WHERE competence=$1 AND unit_id=ANY($2::text[])",
        [competence, ids],
      ),
      ctx.sql.query(
        "SELECT s.teacher_id,s.unit_id,d.kind FROM cc_rh_class_documents d JOIN cc_rh_class_submissions s ON s.id=d.submission_id WHERE s.competence=$1 AND s.unit_id=ANY($2::text[])",
        [competence, ids],
      ),
    ]);
    return respond({
      competence,
      period,
      units,
      monthlyUnits,
      roster,
      submissions,
      documents,
      isSupervisor: ctx.supervisor,
    });
  } catch (e) {
    console.error("RH closing GET:", e?.code || "error");
    return respond({ error: "Não foi possível consultar o fechamento mensal." }, 503);
  }
}
export async function POST(request) {
  try {
    if (!originOk(request)) return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("classes_closing");
    if (ctx.error) return ctx.error;
    const body = await request.json();
    const competence = String(body.competence || "");
    if (!validCompetence(competence)) return respond({ error: "Competência inválida." }, 422);
    const period = await ensurePeriod(ctx, competence);
    if (!period) return respond({ error: "Competência ainda não foi aberta." }, 409);
    const action = String(body.action || "");
    if (
      ctx.access.role === "rh_admin" &&
      action === "review" &&
      !hasRhPermission(ctx.access, "classes_review")
    )
      return respond({ error: "Conferência não autorizada." }, 403);
    if (action === "period") {
      if (!ctx.supervisor) return respond({ error: "Somente o RH administra prazos." }, 403);
      const due = String(body.dueOn || "");
      if (
        !/^20\d{2}-\d{2}-\d{2}$/.test(due) ||
        Number.isNaN(Date.parse(due)) ||
        due < day(competence, 1)
      )
        return respond({ error: "Prazo inválido." }, 422);
      if (period.status !== "open") return respond({ error: "Competência encerrada." }, 409);
      await ctx.sql.query("UPDATE cc_rh_class_periods SET due_on=$2::date WHERE competence=$1", [
        competence,
        due,
      ]);
      return respond({ ok: true });
    }
    if (action === "close_period") {
      if (!ctx.supervisor)
        return respond({ error: "Apenas o RH pode encerrar a competência." }, 403);
      const pending = await ctx.sql.query(
        "SELECT count(*)::int AS n FROM cc_rh_class_monthly_units WHERE competence=$1 AND status<>'approved'",
        [competence],
      );
      if (Number(pending[0]?.n) > 0)
        return respond(
          { error: "Todas as unidades precisam ser aprovadas antes de encerrar a competência." },
          409,
        );
      await ctx.sql.query(
        "UPDATE cc_rh_class_periods SET status='closed',closed_at=now(),closed_by=$2 WHERE competence=$1 AND status='open'",
        [competence, ctx.access.email],
      );
      return respond({ ok: true });
    }
    const unitId = String(body.unitId || "");
    if (!(await unitEnabled(ctx, unitId)))
      return respond({ error: "Unidade sem autorização." }, 403);
    const unit = (
      await ctx.sql.query(
        "SELECT * FROM cc_rh_class_monthly_units WHERE competence=$1 AND unit_id=$2",
        [competence, unitId],
      )
    )[0];
    if (!unit) return respond({ error: "Unidade não participa desta competência." }, 404);
    if (period.status === "closed")
      return respond({ error: "Competência encerrada pelo RH." }, 409);
    if (action === "no_classes") {
      if (!["pending", "correction"].includes(unit.status))
        return respond({ error: "Solicite reabertura ao RH." }, 409);
      const teacherId = String(body.teacherId || "");
      const reason = String(body.reason || "")
        .trim()
        .slice(0, 500);
      if (reason.length < 8)
        return respond({ error: "Informe por que o professor não realizou aulas." }, 422);
      const submission = await ctx.sql.query(
        "SELECT 1 FROM cc_rh_class_submissions WHERE competence=$1 AND unit_id=$2 AND teacher_id=$3::uuid AND status IN ('submitted','approved') LIMIT 1",
        [competence, unitId, teacherId],
      );
      if (submission.length)
        return respond({ error: "Este professor já possui uma entrega enviada." }, 409);
      const result = await ctx.sql.query(
        "UPDATE cc_rh_class_monthly_roster SET no_classes=true,no_classes_reason=$4 WHERE competence=$1 AND unit_id=$2 AND teacher_id=$3::uuid RETURNING teacher_id",
        [competence, unitId, teacherId, reason],
      );
      if (!result.length) return respond({ error: "Professor não pertence à competência." }, 404);
      return respond({ ok: true });
    }
    if (action === "finalize") {
      if (currentPeriod().today.slice(0, 7) <= competence)
        return respond(
          {
            error:
              "O fechamento da unidade só pode ser enviado a partir do dia 01 do mês seguinte, após terminar o mês de aulas.",
          },
          409,
        );
      if (!["pending", "correction"].includes(unit.status))
        return respond({ error: "Esta unidade já enviou o fechamento." }, 409);
      const roster = await ctx.sql.query(
        `SELECT r.teacher_id,r.teacher_name,r.no_classes,s.status AS submission_status,
      EXISTS(SELECT 1 FROM cc_rh_class_documents d WHERE d.submission_id=s.id AND d.kind='invoice') AS invoice,
      EXISTS(SELECT 1 FROM cc_rh_class_documents d WHERE d.submission_id=s.id AND d.kind='timesheet') AS timesheet
      FROM cc_rh_class_monthly_roster r LEFT JOIN cc_rh_class_submissions s ON s.unit_id=r.unit_id AND s.competence=r.competence AND s.teacher_id=r.teacher_id
      WHERE r.competence=$1 AND r.unit_id=$2`,
        [competence, unitId],
      );
      if (!roster.length)
        return respond({ error: "Cadastre ao menos um professor antes de finalizar." }, 422);
      const missing = roster.filter(
        (r) =>
          !r.no_classes &&
          (!["submitted", "approved"].includes(r.submission_status) || !r.invoice || !r.timesheet),
      );
      if (missing.length)
        return respond(
          {
            error:
              "Existem professores com documentos pendentes: " +
              missing
                .map((x) => x.teacher_name)
                .slice(0, 5)
                .join(", "),
          },
          422,
        );
      const updated = await ctx.sql.query(
        "UPDATE cc_rh_class_monthly_units SET status='submitted',finalized_by=$3,finalized_at=now(),review_note='',updated_at=now() WHERE competence=$1 AND unit_id=$2 AND status IN ('pending','correction') RETURNING id",
        [competence, unitId, ctx.access.email],
      );
      if (!updated.length)
        return respond({ error: "Fechamento já processado. Atualize a página." }, 409);
      return respond({ ok: true });
    }
    if (action === "review") {
      if (!ctx.supervisor)
        return respond({ error: "Somente a supervisão do RH aprova ou solicita correções." }, 403);
      if (unit.status !== "submitted")
        return respond({ error: "A unidade ainda não finalizou o envio." }, 409);
      const status = body.status;
      if (!["approved", "correction"].includes(status))
        return respond({ error: "Situação inválida." }, 422);
      const note = String(body.note || "")
        .trim()
        .slice(0, 1200);
      if (status === "correction" && note.length < 8)
        return respond({ error: "Descreva o motivo da correção." }, 422);
      if (status === "approved") {
        const bad = await ctx.sql.query(
          `SELECT count(*)::int AS n FROM cc_rh_class_monthly_roster r
        LEFT JOIN cc_rh_class_submissions s ON s.competence=r.competence AND s.unit_id=r.unit_id AND s.teacher_id=r.teacher_id
        WHERE r.competence=$1 AND r.unit_id=$2 AND r.no_classes=false AND COALESCE(s.status,'')<>'approved'`,
          [competence, unitId],
        );
        if (Number(bad[0]?.n) > 0)
          return respond(
            {
              error:
                "A Verônica deve aprovar cada professor antes de aprovar o fechamento da unidade.",
            },
            409,
          );
      }
      const updated = await ctx.sql.query(
        "UPDATE cc_rh_class_monthly_units SET status=$3,reviewed_by=$4,reviewed_at=now(),review_note=$5,updated_at=now() WHERE competence=$1 AND unit_id=$2 AND status='submitted' RETURNING id",
        [competence, unitId, status, ctx.access.email, note],
      );
      if (!updated.length)
        return respond({ error: "Situação alterada por outra pessoa. Atualize." }, 409);
      const owners = await ctx.sql.query(
        "SELECT lower(finalized_by) AS email FROM cc_rh_class_monthly_units WHERE competence=$1 AND unit_id=$2 AND finalized_by IS NOT NULL",
        [competence, unitId],
      );
      const unitRows = await ctx.sql.query(
        "SELECT payload->>'name' name FROM cc_unit_seed WHERE id=$1 UNION SELECT payload->>'name' name FROM cc_unit_records WHERE id=$1 LIMIT 1",
        [unitId],
      );
      const emailStatus = await notifyLeaderDecision({
        email: owners[0]?.email,
        title: "Fechamento mensal de aulas coletivas",
        unit: unitRows[0]?.name || unitId,
        person: "Fechamento da unidade",
        competence,
        status,
        reason: note,
      });
      return respond({ ok: true, emailStatus });
    }
    return respond({ error: "Ação desconhecida." }, 422);
  } catch (e) {
    console.error("RH closing POST:", e?.code || "error");
    return respond({ error: "Não foi possível realizar o fechamento mensal." }, 503);
  }
}
