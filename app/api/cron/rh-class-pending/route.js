import { database } from "../../../../lib/db";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const response = (v, status = 200) =>
  Response.json(v, { status, headers: { "Cache-Control": "no-store" } });
function bdate() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const val = (k) => parts.find((p) => p.type === k)?.value;
  return val("year") + "-" + val("month") + "-" + val("day");
}
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== "Bearer " + secret)
    return response({ error: "Não autorizado." }, 401);
  const sender = process.env.AUTH_EMAIL_FROM,
    apiKey = process.env.RESEND_API_KEY;
  const today = bdate();
  const [year, month, day] = today.split("-").map(Number);
  // Resumo entre dias 1 e 10, enquanto o fechamento da competência anterior está ativo.
  if (day < 1 || day > 10)
    return response({ skipped: true, reason: "Fora da janela de cobrança mensal." });
  const competence = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
  try {
    const sql = database();
    const opensOn = new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10);
    const dueOn = new Date(Date.UTC(year, month - 1, 5)).toISOString().slice(0, 10);
    // Idempotente: a competência mensal é criada sem depender de login.
    await sql.query(
      "INSERT INTO cc_rh_class_periods(competence,opens_on,due_on) VALUES($1,$2::date,$3::date) ON CONFLICT DO NOTHING",
      [competence, opensOn, dueOn],
    );
    await sql.query(
      "INSERT INTO cc_rh_class_monthly_units(competence,unit_id) SELECT $1,c.unit_id FROM cc_leader_unit_config c JOIN cc_rh_class_periods p ON p.competence=$1 AND p.status='open' WHERE c.classes_enabled=true ON CONFLICT DO NOTHING",
      [competence],
    );
    await sql.query(
      `INSERT INTO cc_rh_class_monthly_roster(competence,unit_id,teacher_id,teacher_name,class_rate)
       SELECT $1,t.unit_id,t.id,t.teacher_name,t.class_rate FROM cc_rh_class_teachers t
       JOIN cc_rh_class_monthly_units u ON u.unit_id=t.unit_id AND u.competence=$1
       WHERE t.active=true AND NOT EXISTS (
         SELECT 1 FROM cc_rh_class_monthly_roster existing WHERE existing.competence=$1 AND existing.unit_id=t.unit_id
       ) ON CONFLICT DO NOTHING`,
      [competence],
    );
    if (!sender || !apiKey) return response({ periodCreated: true, email: "not_configured" });
    const [units, teachers, submissions, documents, recipients] = await Promise.all([
      sql.query(
        "SELECT u.unit_id AS id,COALESCE(t.name,u.unit_id) AS name,EXTRACT(DAY FROM p.due_on)::int AS monthly_due_day,u.status FROM cc_rh_class_monthly_units u JOIN cc_rh_class_periods p ON p.competence=u.competence LEFT JOIN (SELECT id,payload->>'name' name FROM cc_unit_seed UNION SELECT id,payload->>'name' name FROM cc_unit_records) t ON t.id=u.unit_id WHERE u.competence=$1",
        [competence],
      ),
      sql.query(
        "SELECT teacher_id AS id,unit_id,teacher_name,no_classes FROM cc_rh_class_monthly_roster WHERE competence=$1",
        [competence],
      ),
      sql.query(
        "SELECT id,unit_id,teacher_id,status FROM cc_rh_class_submissions WHERE competence=$1",
        [competence],
      ),
      sql.query(
        "SELECT d.submission_id,d.kind FROM cc_rh_class_documents d JOIN cc_rh_class_submissions s ON s.id=d.submission_id WHERE s.competence=$1",
        [competence],
      ),
      sql.query(
        "SELECT DISTINCT s.email FROM cc_leader_supervisors s JOIN cc_team_members m ON lower(m.email)=lower(s.email) WHERE m.status='active' AND EXISTS(SELECT 1 FROM cc_department_access ld WHERE lower(ld.email)=lower(m.email) AND ld.rh) AND NOT EXISTS(SELECT 1 FROM cc_rh_manager_access lg WHERE lg.email=lower(m.email)) UNION SELECT g.email FROM cc_rh_manager_access g JOIN cc_team_members gm ON gm.email=g.email JOIN cc_department_access gd ON gd.email=g.email WHERE g.enabled AND gm.status='active' AND gm.role='colaborador' AND gd.rh AND g.permissions ? 'classes_read'",
      ),
    ]);
    const pending = [];
    for (const unit of units) {
      if (unit.status === "approved") continue;
      const roster = teachers.filter((t) => t.unit_id === unit.id);
      const missing = roster.filter((t) => {
        if (t.no_classes) return false;
        const s = submissions.find((v) => v.unit_id === unit.id && v.teacher_id === t.id);
        return (
          !s ||
          !["submitted", "approved"].includes(s.status) ||
          !documents.some((d) => d.submission_id === s.id && d.kind === "timesheet") ||
          !documents.some((d) => d.submission_id === s.id && d.kind === "invoice")
        );
      });
      if (!roster.length || missing.length)
        pending.push({
          unit: unit.name || unit.id,
          due: unit.monthly_due_day,
          missing: missing.length,
          registered: roster.length,
        });
    }
    if (!pending.length || !recipients.length)
      return response({ sent: 0, pendingUnits: pending.length, recipients: recipients.length });
    const escape = (v) =>
      String(v ?? "").replace(
        /[&<>"']/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
      );
    const rows = pending
      .map(
        (u) =>
          `<tr><td style="padding:10px;border-bottom:1px solid #eee">${escape(u.unit)}</td><td style="padding:10px;border-bottom:1px solid #eee">${u.registered ? u.missing + " de " + u.registered + " professor(es)" : "Professores não cadastrados"}</td><td style="padding:10px;border-bottom:1px solid #eee">Dia ${u.due}</td></tr>`,
      )
      .join("");
    const html = `<div style="font-family:Arial,sans-serif;max-width:700px;margin:auto;color:#29333d"><h2 style="color:#dd843a">26Fit | Pendências de aulas coletivas</h2><p>Competência ${competence}. Existem <strong>${pending.length} unidade(s)</strong> com documentação mensal pendente.</p><table style="width:100%;border-collapse:collapse"><thead><tr><th align="left">Unidade</th><th align="left">Situação</th><th align="left">Prazo</th></tr></thead><tbody>${rows}</tbody></table><p>Consulte o painel do RH para conferir as folhas-ponto, notas fiscais e solicitações de correção.</p><a href="https://centralcomercial-eta.vercel.app/rh">Acessar o painel</a></div>`;
    let sent = 0,
      failed = 0;
    for (const user of recipients) {
      const claimed = await sql.query(
        "INSERT INTO cc_rh_class_daily_reports(report_date,recipient,competence,status) VALUES($1::date,$2,$3,'claimed') ON CONFLICT(report_date,recipient,competence) DO UPDATE SET attempted_at=now(),status='claimed' WHERE cc_rh_class_daily_reports.status='failed' AND cc_rh_class_daily_reports.attempted_at < now()-interval '20 minutes' RETURNING recipient",
        [today, user.email, competence],
      );
      if (!claimed.length) continue;
      try {
        const result = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + apiKey,
            "Idempotency-Key": "26fit-rh-" + today + "-" + user.email,
          },
          body: JSON.stringify({
            from: sender,
            to: [user.email],
            subject: "26Fit RH | " + pending.length + " unidade(s) pendentes — " + competence,
            html,
          }),
        });
        if (!result.ok) throw Error("resend failed");
        await sql.query(
          "UPDATE cc_rh_class_daily_reports SET status='sent',delivered_at=now() WHERE report_date=$1::date AND recipient=$2 AND competence=$3",
          [today, user.email, competence],
        );
        sent++;
      } catch {
        failed++;
        await sql.query(
          "UPDATE cc_rh_class_daily_reports SET status='failed' WHERE report_date=$1::date AND recipient=$2 AND competence=$3",
          [today, user.email, competence],
        );
      }
    }
    return response({ sent, failed, pendingUnits: pending.length });
  } catch (e) {
    console.error("RH pending digest", e?.code || "error");
    return response({ error: "Não foi possível processar o resumo mensal." }, 503);
  }
}
