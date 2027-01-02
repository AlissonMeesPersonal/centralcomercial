import {
  APP_URL,
  brandedSender,
  formatCompetence,
  renderVeloraMail,
} from "./emails/velora-mail.mjs";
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
export async function rhContext(permission, leaderTab) {
  const access = await getRhAccess();
  if (!canUseRhModule(access, permission, leaderTab))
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
  const sender = brandedSender(process.env.AUTH_EMAIL_FROM);
  const recipients = await ctx.sql.query(
    "SELECT s.email FROM cc_leader_supervisors s JOIN cc_team_members m ON lower(m.email)=lower(s.email) WHERE m.status='active' AND (m.workspace_tabs IS NULL OR 'rh_aulas'=ANY(m.workspace_tabs)) AND EXISTS(SELECT 1 FROM cc_department_access ld WHERE lower(ld.email)=lower(m.email) AND ld.rh) AND NOT EXISTS(SELECT 1 FROM cc_rh_manager_access lg WHERE lg.email=lower(m.email)) UNION SELECT g.email FROM cc_rh_manager_access g JOIN cc_team_members gm ON gm.email=g.email JOIN cc_department_access gd ON gd.email=g.email WHERE g.enabled AND gm.status='active' AND (gm.workspace_tabs IS NULL OR 'rh_aulas'=ANY(gm.workspace_tabs)) AND gm.role='colaborador' AND gd.rh AND g.permissions ? 'classes_read'",
  );
  const emails = [...new Set(recipients.map((x) => x.email).filter(Boolean))];
  if (!emails.length) return "no_recipient";
  const unit = await ctx.sql.query(
    "SELECT name FROM (SELECT id,payload->>'name' name FROM cc_unit_seed UNION SELECT id,payload->>'name' name FROM cc_unit_records) t WHERE id=$1 LIMIT 1",
    [submission.unit_id],
  );
  const title =
    event === "submitted"
      ? "Documentação de aulas coletivas recebida"
      : "Documentação de aulas coletivas atualizada";
  const mail = renderVeloraMail({
    department: "Recursos Humanos",
    title,
    subject: "Velora One | RH · " + title + " — " + (unit[0]?.name || "Unidade"),
    status: "Em análise",
    tone: "warning",
    lead: "Confira a documentação encaminhada pela unidade.",
    fields: [
      { label: "Unidade", value: unit[0]?.name || submission.unit_id },
      { label: "Professor", value: submission.teacher_name },
      { label: "Competência", value: formatCompetence(submission.competence) },
      { label: "Aulas informadas", value: submission.class_count },
      {
        label: "Valor da nota",
        value: new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
          Number(submission.invoice_amount),
        ),
      },
      { label: "Enviado por", value: ctx.access.email },
    ],
    actionLabel: "Abrir Gestão de RH",
    actionUrl: APP_URL + "/rh",
  });
  let delivery = "not_configured";
  if (apiKey && sender) {
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: sender,
          to: emails,
          ...mail,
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
