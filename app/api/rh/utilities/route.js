import {
  rhContext,
  respond,
  unitAuthorized,
  validCompetence,
  isUuid,
} from "../../../../lib/rh-classes";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_PHOTO = 3_000_000;
function originOK(req) {
  const origin = req.headers.get("origin");
  return !origin || origin === new URL(req.url).origin;
}
function dateOK(value) {
  if (typeof value !== "string" || !/^20\d\d-\d\d-\d\d$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}
function todaySP() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (key) => parts.find((p) => p.type === key)?.value;
  return part("year") + "-" + part("month") + "-" + part("day");
}
function photoMime(bytes) {
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    return "image/jpeg";
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "image/png";
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  )
    return "image/webp";
  return null;
}
async function permittedUnits(ctx) {
  const all = await ctx.sql.query(
    "SELECT DISTINCT ON (id) id,name FROM (SELECT id,payload->>'name' AS name FROM cc_unit_seed UNION ALL SELECT id,payload->>'name' AS name FROM cc_unit_records) t WHERE name IS NOT NULL ORDER BY id,name",
  );
  if (ctx.supervisor) return all.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const rows = await ctx.sql.query(
    "SELECT unit_id FROM cc_team_unit_assignments WHERE lower(email)=$1",
    [ctx.access.email],
  );
  const allowed = new Set(rows.map((r) => r.unit_id));
  return all.filter((u) => allowed.has(u.id)).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
export async function GET(req) {
  try {
    const ctx = await rhContext("utilities");
    if (ctx.error) return ctx.error;
    const month = new URL(req.url).searchParams.get("month") || todaySP().slice(0, 7);
    if (!validCompetence(month)) return respond({ error: "Mês inválido." }, 422);
    const units = await permittedUnits(ctx);
    const ids = units.map((u) => u.id);
    if (!ids.length)
      return respond({
        units: [],
        meters: [],
        readings: [],
        months: [],
        isSupervisor: ctx.supervisor,
        month,
      });
    const [meters, readings, baseline, months] = await Promise.all([
      ctx.sql.query(
        "SELECT id,unit_id,kind,label,active,tariff_per_unit FROM cc_rh_utility_meters WHERE unit_id=ANY($1::text[]) ORDER BY kind,label",
        [ids],
      ),
      ctx.sql.query(
        `SELECT r.id,r.meter_id,r.measured_on::text AS measured_on,r.value::text AS value,
        r.submitted_by,r.created_at
        FROM cc_rh_utility_readings r JOIN cc_rh_utility_meters m ON m.id=r.meter_id
        WHERE m.unit_id=ANY($1::text[]) AND r.measured_on>=($2||'-01')::date
          AND r.measured_on < (($2||'-01')::date+INTERVAL '1 month')
        ORDER BY r.measured_on,r.created_at`,
        [ids, month],
      ),
      ctx.sql.query(
        `SELECT m.id AS meter_id, old.measured_on::text AS measured_on,old.value::text AS value
        FROM cc_rh_utility_meters m
        JOIN LATERAL (
          SELECT measured_on,value FROM cc_rh_utility_readings
          WHERE meter_id=m.id AND measured_on < ($2||'-01')::date
          ORDER BY measured_on DESC LIMIT 1
        ) old ON true WHERE m.unit_id=ANY($1::text[])`,
        [ids, month],
      ),
      ctx.sql.query(
        `SELECT DISTINCT to_char(r.measured_on,'YYYY-MM') AS month
        FROM cc_rh_utility_readings r JOIN cc_rh_utility_meters m ON m.id=r.meter_id
        WHERE m.unit_id=ANY($1::text[]) ORDER BY month DESC LIMIT 48`,
        [ids],
      ),
    ]);
    return respond({
      units,
      meters,
      readings,
      baseline,
      months: months.map((x) => x.month),
      month,
      isSupervisor: ctx.supervisor,
      today: todaySP(),
    });
  } catch (e) {
    console.error("RH utility GET:", e?.code || "error");
    return respond({ error: "Não foi possível consultar as leituras." }, 503);
  }
}
export async function POST(req) {
  try {
    if (!originOK(req)) return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("utilities");
    if (ctx.error) return ctx.error;
    const ctype = req.headers.get("content-type") || "";
    if (ctype.includes("application/json")) {
      if (!ctx.supervisor)
        return respond({ error: "Somente o RH pode configurar medidores." }, 403);
      const body = await req.json();
      const unitId = String(body.unitId || "");
      if (!(await unitAuthorized(ctx, unitId)))
        return respond({ error: "Unidade não autorizada." }, 403);
      if (body.action === "add_meter") {
        const kind = String(body.kind || "");
        const label = String(body.label || "")
          .trim()
          .slice(0, 80);
        if (!["water", "electricity"].includes(kind) || label.length < 2)
          return respond({ error: "Informe tipo e identificação do medidor." }, 422);
        const result = await ctx.sql.query(
          "INSERT INTO cc_rh_utility_meters(unit_id,kind,label,created_by) VALUES($1,$2,$3,$4) ON CONFLICT(unit_id,kind,label) DO NOTHING RETURNING id",
          [unitId, kind, label, ctx.access.email],
        );
        if (!result.length) return respond({ error: "Medidor já cadastrado." }, 409);
        return respond({ ok: true, id: result[0].id }, 201);
      }
      if (body.action === "tariff") {
        if (!isUuid(body.meterId)) return respond({ error: "Medidor inválido." }, 422);
        const tariff = body.tariff === null || body.tariff === "" ? null : Number(body.tariff);
        if (tariff !== null && (!Number.isFinite(tariff) || tariff < 0 || tariff > 1000))
          return respond({ error: "Tarifa inválida." }, 422);
        const rows = await ctx.sql.query(
          "UPDATE cc_rh_utility_meters SET tariff_per_unit=$3 WHERE id=$1 AND unit_id=$2 RETURNING id",
          [body.meterId, unitId, tariff],
        );
        if (!rows.length) return respond({ error: "Medidor não encontrado." }, 404);
        return respond({ ok: true });
      }
      return respond({ error: "Ação desconhecida." }, 422);
    }
    if (!ctype.includes("multipart/form-data"))
      return respond({ error: "Envie formulário com fotografia." }, 415);
    if (Number(req.headers.get("content-length") || 0) > MAX_PHOTO + 250000)
      return respond({ error: "Foto acima do limite de 3 MB." }, 413);
    const form = await req.formData();
    const meterId = String(form.get("meterId") || "");
    const measuredOn = String(form.get("measuredOn") || "");
    const valueRaw = String(form.get("value") || "").replace(",", ".");
    const value = Number(valueRaw);
    if (
      !isUuid(meterId) ||
      !dateOK(measuredOn) ||
      measuredOn > todaySP() ||
      !/^\d{1,13}([.,]\d{1,3})?$/.test(String(form.get("value") || "")) ||
      !Number.isFinite(value) ||
      value < 0
    )
      return respond({ error: "Verifique a data e os números do medidor." }, 422);
    const meter = await ctx.sql.query(
      "SELECT id,unit_id,active FROM cc_rh_utility_meters WHERE id=$1",
      [meterId],
    );
    if (!meter.length || !meter[0].active || !(await unitAuthorized(ctx, meter[0].unit_id)))
      return respond({ error: "Medidor não autorizado." }, 403);
    const photo = form.get("photo");
    if (!photo || typeof photo.arrayBuffer !== "function" || !photo.size || photo.size > MAX_PHOTO)
      return respond({ error: "Adicione foto JPG, PNG ou WebP de até 3 MB." }, 422);
    const bytes = Buffer.from(await photo.arrayBuffer());
    const mime = photoMime(bytes);
    if (!mime) return respond({ error: "Formato inválido: use JPG, PNG ou WebP." }, 422);
    const filename = String(photo.name || "medidor")
      .replace(/[\\/\x00-\x1f]/g, "")
      .slice(0, 150);
    const inserted = await ctx.sql.query(
      `INSERT INTO cc_rh_utility_readings(meter_id,measured_on,value,photo_bytes,photo_mime,photo_filename,submitted_by)
       VALUES($1,$2::date,$3,decode($4,'base64'),$5,$6,$7)
       ON CONFLICT(meter_id,measured_on) DO NOTHING RETURNING id`,
      [meterId, measuredOn, value, bytes.toString("base64"), mime, filename, ctx.access.email],
    );
    if (!inserted.length)
      return respond(
        { error: "Este medidor já possui leitura nesta data. Solicite revisão ao RH." },
        409,
      );
    return respond({ ok: true, id: inserted[0].id }, 201);
  } catch (e) {
    console.error("RH utility POST:", e?.code || "error");
    return respond({ error: "Não foi possível salvar a leitura." }, 503);
  }
}
