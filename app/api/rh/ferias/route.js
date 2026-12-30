import { rhContext, respond, unitAuthorized, isUuid } from "../../../../lib/rh-classes";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const clean = (x) =>
  String(x || "")
    .trim()
    .replace(/\s+/g, " ");
const escape = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
function dateOk(value) {
  if (typeof value !== "string" || !/^20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(value))
    return false;
  const d = new Date(value + "T00:00:00Z");
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}
const daysBetween = (start, end) =>
  Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
function originOk(request) {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}
function serialized(row) {
  return {
    ...row,
    requested_start: String(row.requested_start).slice(0, 10),
    requested_end: String(row.requested_end).slice(0, 10),
    hire_date: row.hire_date ? String(row.hire_date).slice(0, 10) : null,
  };
}
async function unitList(ctx) {
  const units = await ctx.sql.query(
    "SELECT id,name FROM (SELECT id,payload->>'name' AS name FROM cc_unit_seed UNION SELECT id,payload->>'name' AS name FROM cc_unit_records) u ORDER BY name",
  );
  if (ctx.supervisor) return units;
  const assigned = await ctx.sql.query(
    "SELECT unit_id FROM cc_team_unit_assignments WHERE lower(email)=$1",
    [ctx.access.email],
  );
  const ids = new Set(assigned.map((a) => a.unit_id));
  return units.filter((u) => ids.has(u.id));
}
async function sendEmail({ to, event, unit, employee, start, end, reason }) {
  if (!process.env.RESEND_API_KEY || !process.env.AUTH_EMAIL_FROM) return "not_configured";
  if (!to?.length) return "no_recipient";
  const title =
    event === "submitted"
      ? "Nova solicitação de férias"
      : event === "approved"
        ? "Solicitação de férias aprovada"
        : "Solicitação de férias recusada";
  const html =
    '<main style="font-family:Arial,sans-serif;max-width:600px;padding:24px;color:#25313c"><h2 style="color:#dd8443">26Fit | Gestão de RH</h2><h3>' +
    escape(title) +
    "</h3><p><strong>Unidade:</strong> " +
    escape(unit) +
    "</p><p><strong>Colaborador:</strong> " +
    escape(employee) +
    "</p><p><strong>Período solicitado:</strong> " +
    escape(start) +
    " até " +
    escape(end) +
    "</p>" +
    (reason ? "<p><strong>Parecer RH:</strong> " + escape(reason) + "</p>" : "") +
    '<p>Confira os detalhes no painel autenticado do RH.</p><a href="https://centralcomercial-eta.vercel.app/rh">Acessar o portal 26Fit</a></main>';
  try {
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.AUTH_EMAIL_FROM,
        to,
        subject: "26Fit RH | " + title,
        html,
      }),
    });
    return result.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
async function notify(ctx, request, event) {
  let recipients = [];
  if (event === "submitted") {
    const people = await ctx.sql.query(
      "SELECT s.email FROM cc_leader_supervisors s JOIN cc_team_members m ON lower(s.email)=lower(m.email) WHERE m.status='active' AND m.role<>'lider' AND EXISTS(SELECT 1 FROM cc_department_access ld WHERE lower(ld.email)=lower(m.email) AND ld.rh) AND NOT EXISTS(SELECT 1 FROM cc_rh_manager_access lg WHERE lg.email=lower(m.email)) UNION SELECT email FROM cc_hidden_developers UNION SELECT g.email FROM cc_rh_manager_access g JOIN cc_team_members gm ON gm.email=g.email JOIN cc_department_access gd ON gd.email=g.email WHERE g.enabled AND gm.status='active' AND gm.role='colaborador' AND gd.rh AND g.permissions ? 'vacations'",
    );
    recipients = [...new Set(people.map((x) => x.email.toLowerCase()))];
  } else {
    recipients = [request.submitted_by.toLowerCase()];
  }
  const units = await ctx.sql.query(
    "SELECT payload->>'name' AS name FROM cc_unit_seed WHERE id=$1 UNION SELECT payload->>'name' AS name FROM cc_unit_records WHERE id=$1 LIMIT 1",
    [request.unit_id],
  );
  const unit = units[0]?.name || request.unit_id;
  const start = String(request.requested_start).slice(0, 10),
    end = String(request.requested_end).slice(0, 10);
  let delivery = "no_recipient";
  if (recipients.length) {
    for (const email of recipients) {
      // Create the in-app notification BEFORE trying to email.
      const created = await ctx.sql.query(
        "INSERT INTO cc_rh_vacation_notifications(request_id,recipient_email,event) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id",
        [request.id, email, event],
      );
      if (!created.length) continue;
      const status = await sendEmail({
        to: [email],
        event,
        unit,
        employee: request.employee_name,
        start,
        end,
        reason: request.review_note,
      });
      await ctx.sql.query("UPDATE cc_rh_vacation_notifications SET email_status=$2 WHERE id=$1", [
        created[0].id,
        status,
      ]);
      delivery = status;
    }
  }
  return delivery;
}
export async function GET() {
  try {
    const ctx = await rhContext("vacations");
    if (ctx.error) return ctx.error;
    const units = await unitList(ctx);
    const records = ctx.supervisor
      ? await ctx.sql.query(
          "SELECT id,unit_id,employee_name,hire_date,requested_start,requested_end,days_requested,notes,status,submitted_by,submitted_at,reviewed_by,reviewed_at,review_note,notification_status,updated_at FROM cc_rh_vacation_requests ORDER BY submitted_at DESC LIMIT 500",
        )
      : await ctx.sql.query(
          "SELECT id,unit_id,employee_name,hire_date,requested_start,requested_end,days_requested,notes,status,submitted_by,submitted_at,reviewed_by,reviewed_at,review_note,notification_status,updated_at FROM cc_rh_vacation_requests WHERE lower(submitted_by)=$1 AND unit_id IN (SELECT unit_id FROM cc_team_unit_assignments WHERE lower(email)=$1) ORDER BY submitted_at DESC LIMIT 250",
          [ctx.access.email],
        );
    const counts = { pending: 0, approved: 0, rejected: 0 };
    for (const r of records) if (r.status in counts) counts[r.status]++;
    return respond({ units, items: records.map(serialized), counts, supervisor: ctx.supervisor });
  } catch (error) {
    console.error("RH vacation GET:", error?.code || "error");
    return respond({ error: "Não foi possível carregar as solicitações de férias." }, 503);
  }
}
export async function POST(request) {
  try {
    if (!originOk(request)) return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("vacations");
    if (ctx.error) return ctx.error;
    const body = await request.json();
    if (JSON.stringify(body).length > 9000)
      return respond({ error: "Formulário excede o tamanho permitido." }, 413);
    const unit = clean(body.unitId),
      name = clean(body.employeeName).slice(0, 180);
    const start = String(body.startDate || ""),
      end = String(body.endDate || ""),
      hireDate = String(body.hireDate || "");
    const notes = clean(body.notes).slice(0, 1200);
    if (!(await unitAuthorized(ctx, unit)))
      return respond({ error: "Esta unidade não pertence ao seu acesso." }, 403);
    const validUnit = await ctx.sql.query(
      "SELECT 1 FROM cc_unit_seed WHERE id=$1 UNION SELECT 1 FROM cc_unit_records WHERE id=$1 LIMIT 1",
      [unit],
    );
    if (!validUnit.length) return respond({ error: "Unidade inválida." }, 422);
    if (
      name.length < 3 ||
      !dateOk(start) ||
      !dateOk(end) ||
      end < start ||
      (hireDate && !dateOk(hireDate))
    )
      return respond({ error: "Confira o nome e as datas informadas." }, 422);
    const days = daysBetween(start, end);
    if (days < 1 || days > 60)
      return respond(
        { error: "O período deve ter entre 1 e 60 dias corridos. O RH validará as regras legais." },
        422,
      );
    const rows = await ctx.sql.query(
      "INSERT INTO cc_rh_vacation_requests(unit_id,employee_name,hire_date,requested_start,requested_end,days_requested,notes,submitted_by) VALUES($1,$2,$3::date,$4::date,$5::date,$6,$7,$8) RETURNING *",
      [unit, name, hireDate || null, start, end, days, notes, ctx.access.email],
    );
    let emailStatus = "failed";
    try {
      emailStatus = await notify(ctx, rows[0], "submitted");
    } catch (error) {
      console.error("RH vacation notify submit:", error?.code || "error");
    }
    return respond({ ok: true, item: serialized(rows[0]), emailStatus }, 201);
  } catch (error) {
    console.error("RH vacation POST:", error?.code || "error");
    return respond({ error: "Não foi possível registrar a solicitação." }, 503);
  }
}
export async function PATCH(request) {
  try {
    if (!originOk(request)) return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("vacations");
    if (ctx.error) return ctx.error;
    if (!ctx.supervisor)
      return respond({ error: "Somente a supervisão RH pode aprovar ou recusar férias." }, 403);
    const body = await request.json();
    if (!isUuid(body.id) || !["approved", "rejected"].includes(body.status))
      return respond({ error: "Decisão inválida." }, 422);
    const note = clean(body.reviewNote).slice(0, 1200);
    if (body.status === "rejected" && note.length < 6)
      return respond({ error: "Informe um motivo para recusar a solicitação." }, 422);
    // Status é imutável após decisão; impede emails e push duplicados.
    const rows = await ctx.sql.query(
      "UPDATE cc_rh_vacation_requests SET status=$2,review_note=$3,reviewed_by=$4,reviewed_at=now(),updated_at=now() WHERE id=$1 AND status='pending' RETURNING *",
      [body.id, body.status, note, ctx.access.email],
    );
    if (!rows.length)
      return respond({ error: "Solicitação inexistente ou já analisada. Atualize a lista." }, 409);
    let emailStatus = "failed";
    try {
      emailStatus = await notify(ctx, rows[0], body.status);
    } catch (error) {
      console.error("RH vacation notify decision:", error?.code || "error");
    }
    await ctx.sql.query(
      "UPDATE cc_rh_vacation_requests SET notification_status=$2,notified_at=now() WHERE id=$1",
      [rows[0].id, emailStatus],
    );
    return respond({ ok: true, item: serialized(rows[0]), emailStatus });
  } catch (error) {
    console.error("RH vacation PATCH:", error?.code || "error");
    return respond({ error: "Não foi possível registrar a decisão." }, 503);
  }
}
