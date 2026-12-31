import { getRhAccess } from "./access";
import { database } from "./db";
import { canUseRhModule, isRhSupervisor } from "./rh-permissions.mjs";

export const respond = (value, status = 200) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });
export const isUuid = (value) =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export const validCompetence = (value) =>
  typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
export function currentPeriod() {
  const parts = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).formatToParts(new Date());
  const part = (key) => parts.find((item) => item.type === key)?.value;
  const today = part("year") + "-" + part("month") + "-" + part("day");
  const year = Number(part("year")),
    month = Number(part("month"));
  const last = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
  return { today, competence: last };
}
export async function rhContext(permission) {
  const access = await getRhAccess();
  if (!canUseRhModule(access, permission))
    return { error: respond({ error: "Acesso ao módulo RH não autorizado." }, 403) };
  const sql = database();
  return { access, sql, supervisor: isRhSupervisor(access) };
}
export async function unitAuthorized(ctx, unitId) {
  if (typeof unitId !== "string" || !/^[\w-]{6,180}$/.test(unitId)) return false;
  if (ctx.supervisor) {
    const known = await ctx.sql.query(
      "SELECT id FROM cc_unit_seed WHERE id=$1 UNION SELECT id FROM cc_unit_records WHERE id=$1",
      [unitId],
    );
    return known.length > 0;
  }
  const allowed = await ctx.sql.query(
    "SELECT 1 FROM cc_team_unit_assignments WHERE lower(email)=$1 AND unit_id=$2 LIMIT 1",
    [ctx.access.email, unitId],
  );
  return allowed.length > 0;
}
export async function unitEnabled(ctx, unitId) {
  if (!(await unitAuthorized(ctx, unitId))) return false;
  const enabled = await ctx.sql.query(
    "SELECT 1 FROM cc_leader_unit_config WHERE unit_id=$1 AND classes_enabled=true LIMIT 1",
    [unitId],
  );
  return enabled.length > 0;
}
export async function getSubmission(ctx, id) {
  if (!isUuid(id)) return null;
  const rows = await ctx.sql.query("SELECT * FROM cc_rh_class_submissions WHERE id=$1", [id]);
  if (!rows.length || !(await unitEnabled(ctx, rows[0].unit_id))) return null;
  return rows[0];
}
export async function notifySupervisors(ctx, submission, event) {
  const apiKey = process.env.RESEND_API_KEY;
  const sender = process.env.AUTH_EMAIL_FROM;
  const recipients = await ctx.sql.query(
    "SELECT s.email FROM cc_leader_supervisors s JOIN cc_team_members m ON lower(m.email)=lower(s.email) WHERE m.status='active' AND EXISTS(SELECT 1 FROM cc_department_access ld WHERE lower(ld.email)=lower(m.email) AND ld.rh) AND NOT EXISTS(SELECT 1 FROM cc_rh_manager_access lg WHERE lg.email=lower(m.email)) UNION SELECT g.email FROM cc_rh_manager_access g JOIN cc_team_members gm ON gm.email=g.email JOIN cc_department_access gd ON gd.email=g.email WHERE g.enabled AND gm.status='active' AND gm.role='colaborador' AND gd.rh AND g.permissions ? 'classes_read'",
  );
  const emails = [...new Set(recipients.map((x) => x.email).filter(Boolean))];
  if (!emails.length) return "no_recipient";
  const unit = await ctx.sql.query(
    "SELECT name FROM (SELECT id,payload->>'name' name FROM cc_unit_seed UNION SELECT id,payload->>'name' name FROM cc_unit_records) t WHERE id=$1 LIMIT 1",
    [submission.unit_id],
  );
  const escape = (x) =>
    String(x ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const title =
    event === "submitted"
      ? "Documentação de aulas coletivas recebida"
      : "Documentação de aulas coletivas atualizada";
  const html = `<div style="font-family:Arial,sans-serif;padding:26px;color:#303942"><h2 style="color:#de813c">26Fit | Gestão de RH</h2><h3>${title}</h3><p><strong>Unidade:</strong> ${escape(unit[0]?.name || submission.unit_id)}</p><p><strong>Professor:</strong> ${escape(submission.teacher_name)}</p><p><strong>Competência:</strong> ${escape(submission.competence)}</p><p><strong>Aulas informadas:</strong> ${submission.class_count}</p><p><strong>Valor da nota:</strong> R$ ${Number(submission.invoice_amount).toFixed(2).replace(".", ",")}</p><p><strong>Enviado por:</strong> ${escape(ctx.access.email)}</p><p>Confira a entrega no portal interno de RH da 26Fit.</p><p><a href="https://centralcomercial-eta.vercel.app/rh">Acessar gestão de RH</a></p></div>`;
  let delivery = "not_configured";
  if (apiKey && sender) {
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: sender,
          to: emails,
          subject: "26Fit RH | " + title + " — " + (unit[0]?.name || "Unidade"),
          html,
        }),
      });
      delivery = r.ok ? "sent" : "failed";
    } catch {
      delivery = "failed";
    }
  }
  for (const email of emails)
    await ctx.sql.query(
      "INSERT INTO cc_rh_class_notice_audit(submission_id,recipient,event,delivery_status) VALUES($1,$2,$3,$4)",
      [submission.id, email, event, delivery],
    );
  return delivery;
}
