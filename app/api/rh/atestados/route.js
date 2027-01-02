import { APP_URL, brandedSender, renderVeloraMail } from "../../../../lib/emails/velora-mail.mjs";
import { notifyLeaderDecision } from "../../../../lib/emails/rh-decision";
import { rhContext, respond, unitAuthorized, isUuid } from "../../../../lib/rh-classes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_BYTES = 4_400_000;
function sameOrigin(request) {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}
function validDate(value) {
  if (typeof value !== "string" || !/^20\d{2}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(value))
    return false;
  const date = new Date(value + "T00:00:00Z");
  return !isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
function fileMime(buffer) {
  if (buffer.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "image/png";
  if (buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255)
    return "image/jpeg";
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  )
    return "image/webp";
  return null;
}
async function unitsFor(ctx) {
  const rows = await ctx.sql.query(
    "SELECT id,name FROM (SELECT id,payload->>'name' AS name FROM cc_unit_seed UNION SELECT id,payload->>'name' AS name FROM cc_unit_records) u ORDER BY name",
  );
  if (ctx.supervisor) return rows;
  const assigned = await ctx.sql.query(
    "SELECT unit_id FROM cc_team_unit_assignments WHERE lower(email)=$1",
    [ctx.access.email],
  );
  const allowed = new Set(assigned.map((a) => a.unit_id));
  return rows.filter((u) => allowed.has(u.id));
}
async function sendNotice(ctx, entry) {
  // Notificar apenas supervisores explicitamente nomeados; nunca anexar atestado.
  const recipients = await ctx.sql.query(
    "SELECT s.email FROM cc_leader_supervisors s JOIN cc_team_members m ON lower(m.email)=lower(s.email) WHERE m.status='active' AND (m.workspace_tabs IS NULL OR 'rh_atestados'=ANY(m.workspace_tabs)) AND m.role<>'lider' AND EXISTS(SELECT 1 FROM cc_department_access ld WHERE lower(ld.email)=lower(m.email) AND ld.rh) AND NOT EXISTS(SELECT 1 FROM cc_rh_manager_access lg WHERE lg.email=lower(m.email)) UNION SELECT g.email FROM cc_rh_manager_access g JOIN cc_team_members gm ON gm.email=g.email JOIN cc_department_access gd ON gd.email=g.email WHERE g.enabled AND gm.status='active' AND (gm.workspace_tabs IS NULL OR 'rh_atestados'=ANY(gm.workspace_tabs)) AND gm.role='colaborador' AND gd.rh AND g.permissions ? 'certificates'",
  );
  const emails = [...new Set(recipients.map((r) => r.email).filter(Boolean))];
  if (!emails.length) return "no_recipient";
  const from = brandedSender(process.env.AUTH_EMAIL_FROM);
  if (!process.env.RESEND_API_KEY || !from) return "not_configured";
  const units = await ctx.sql.query(
    "SELECT payload->>'name' AS name FROM cc_unit_seed WHERE id=$1 UNION SELECT payload->>'name' AS name FROM cc_unit_records WHERE id=$1 LIMIT 1",
    [entry.unit_id],
  );
  const mail = renderVeloraMail({
    department: "Recursos Humanos",
    title: "Novo atestado recebido",
    status: "Em análise",
    tone: "warning",
    lead: "Um novo atestado foi encaminhado pelo portal.",
    fields: [
      { label: "Unidade", value: units[0]?.name || entry.unit_id },
      { label: "Enviado por", value: ctx.access.email },
    ],
    actionLabel: "Abrir Gestão de RH",
    actionUrl: APP_URL + "/rh",
    footer: "Por segurança, consulte os dados e documentos somente no ambiente autenticado do RH.",
  });
  try {
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: emails,
        ...mail,
      }),
    });
    return result.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
export async function GET(request) {
  try {
    const ctx = await rhContext("certificates");
    if (ctx.error) return ctx.error;
    const units = await unitsFor(ctx);
    const ids = units.map((u) => u.id);
    if (!ids.length)
      return respond({
        units: [],
        items: [],
        supervisor: ctx.supervisor,
        counts: { submitted: 0, approved: 0, changes_requested: 0 },
      });
    const records = ctx.supervisor
      ? await ctx.sql.query(
          "SELECT id,unit_id,employee_name,start_date,end_date,issued_date,leader_notes,status,submitted_by,submitted_at,reviewed_by,reviewed_at,review_note,filename,file_size,updated_at FROM cc_rh_medical_certificates ORDER BY submitted_at DESC LIMIT 500",
        )
      : await ctx.sql.query(
          "SELECT id,unit_id,employee_name,start_date,end_date,issued_date,leader_notes,status,submitted_by,submitted_at,reviewed_by,reviewed_at,review_note,filename,file_size,updated_at FROM cc_rh_medical_certificates WHERE lower(submitted_by)=$1 AND unit_id=ANY($2::text[]) ORDER BY submitted_at DESC LIMIT 300",
          [ctx.access.email, ids],
        );
    const counts = { submitted: 0, approved: 0, changes_requested: 0 };
    records.forEach((x) => {
      if (x.status in counts) counts[x.status]++;
    });
    return respond({ units, items: records, supervisor: ctx.supervisor, counts });
  } catch (e) {
    console.error("RH certificates GET:", e?.code || "error");
    return respond({ error: "Não foi possível carregar os atestados." }, 503);
  }
}
export async function POST(request) {
  try {
    if (!sameOrigin(request)) return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("certificates");
    if (ctx.error) return ctx.error;
    if (Number(request.headers.get("content-length") || 0) > MAX_BYTES + 60000)
      return respond({ error: "Arquivo excede o limite de 4,4 MB." }, 413);
    const body = await request.formData();
    const unitId = String(body.get("unitId") || "");
    if (!(await unitAuthorized(ctx, unitId)))
      return respond({ error: "Unidade não autorizada para este acesso." }, 403);
    const exists = await ctx.sql.query(
      "SELECT 1 FROM cc_unit_seed WHERE id=$1 UNION SELECT 1 FROM cc_unit_records WHERE id=$1 LIMIT 1",
      [unitId],
    );
    if (!exists.length) return respond({ error: "Unidade não cadastrada." }, 422);
    const name = String(body.get("employeeName") || "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 180);
    const start = String(body.get("startDate") || "");
    const end = String(body.get("endDate") || "");
    const issued = String(body.get("issuedDate") || "");
    const notes = String(body.get("notes") || "")
      .trim()
      .slice(0, 1200);
    if (name.length < 3) return respond({ error: "Informe o nome completo do colaborador." }, 422);
    if (!validDate(start) || !validDate(end) || end < start || (issued && !validDate(issued)))
      return respond({ error: "Confira as datas do atestado." }, 422);
    const interval = Math.floor((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
    if (interval > 365)
      return respond({ error: "O período informado exige conferência do RH." }, 422);
    const file = body.get("file");
    if (!file || typeof file.arrayBuffer !== "function" || file.size < 1 || file.size > MAX_BYTES)
      return respond({ error: "Anexe um PDF, PNG, JPG, JPEG ou WebP de até 4,4 MB." }, 422);
    const bytes = Buffer.from(await file.arrayBuffer());
    const mime = fileMime(bytes);
    if (!mime) return respond({ error: "Formato inválido. Use PDF, PNG, JPG, JPEG ou WebP." }, 422);
    const filename =
      String(file.name || "atestado")
        .replace(/[\\/\x00-\x1f]/g, "")
        .slice(0, 180) || "atestado";
    const rows = await ctx.sql.query(
      "INSERT INTO cc_rh_medical_certificates(unit_id,employee_name,start_date,end_date,issued_date,leader_notes,submitted_by,filename,mime_type,file_size,file_bytes) VALUES($1,$2,$3::date,$4::date,$5::date,$6,$7,$8,$9,$10,decode($11,'base64')) RETURNING id,unit_id,submitted_at",
      [
        unitId,
        name,
        start,
        end,
        issued || null,
        notes,
        ctx.access.email,
        filename,
        mime,
        bytes.length,
        bytes.toString("base64"),
      ],
    );
    // Não desfazer um registro já armazenado por falha do provedor de e-mail.
    let emailStatus = "failed";
    try {
      emailStatus = await sendNotice(ctx, rows[0]);
    } catch (e) {
      console.error("RH certificate notification:", e?.code || "error");
    }
    return respond({ ok: true, id: rows[0].id, emailStatus }, 201);
  } catch (e) {
    console.error("RH certificates POST:", e?.code || "error");
    return respond({ error: "Não foi possível registrar o atestado." }, 503);
  }
}
export async function PATCH(request) {
  try {
    if (!sameOrigin(request)) return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("certificates");
    if (ctx.error) return ctx.error;
    if (!ctx.supervisor)
      return respond({ error: "Somente a supervisão de RH pode conferir atestados." }, 403);
    const body = await request.json();
    if (!isUuid(body.id) || !["approved", "changes_requested"].includes(body.status))
      return respond({ error: "Dados de conferência inválidos." }, 422);
    const note = String(body.reviewNote || "")
      .trim()
      .slice(0, 1200);
    if (body.status === "changes_requested" && !note)
      return respond({ error: "Informe o motivo da correção." }, 422);
    const rows = await ctx.sql.query(
      "UPDATE cc_rh_medical_certificates SET status=$2,review_note=$3,reviewed_by=$4,reviewed_at=now(),updated_at=now() WHERE id=$1 AND status='submitted' RETURNING id,status,unit_id,employee_name,submitted_by",
      [body.id, body.status, note, ctx.access.email],
    );
    if (!rows.length) return respond({ error: "Atestado não encontrado." }, 404);
    const units = await ctx.sql.query(
      "SELECT payload->>'name' AS name FROM cc_unit_seed WHERE id=$1 UNION SELECT payload->>'name' AS name FROM cc_unit_records WHERE id=$1 LIMIT 1",
      [rows[0].unit_id],
    );
    const emailStatus = await notifyLeaderDecision({
      email: rows[0].submitted_by,
      title: "Atestado",
      unit: units[0]?.name || rows[0].unit_id,
      person: rows[0].employee_name,
      status: body.status,
      reason: note,
    });
    return respond({ ok: true, item: rows[0], emailStatus });
  } catch (e) {
    console.error("RH certificates PATCH:", e?.code || "error");
    return respond({ error: "Não foi possível registrar a conferência." }, 503);
  }
}
