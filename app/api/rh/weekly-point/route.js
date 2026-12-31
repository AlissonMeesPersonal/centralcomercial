import { rhContext, respond, unitAuthorized } from "../../../../lib/rh-classes";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const TASKS = ["batidas", "intervalos", "faltas", "atestados", "ajustes"];
function todayBR() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const v = (type) => parts.find((p) => p.type === type)?.value;
  return v("year") + "-" + v("month") + "-" + v("day");
}
function monday(today) {
  const d = new Date(today + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
function addDays(date, days) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function dateValid(date) {
  if (typeof date !== "string" || !/^20\d\d-\d\d-\d\d$/.test(date)) return false;
  const d = new Date(date + "T00:00:00Z");
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === date;
}
function sameOrigin(request) {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}
async function unitsFor(ctx) {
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
export async function GET() {
  try {
    const ctx = await rhContext("weekly_point");
    if (ctx.error) return ctx.error;
    const today = todayBR(),
      week = monday(today);
    const units = await unitsFor(ctx),
      ids = units.map((x) => x.id);
    if (!ids.length)
      return respond({
        today,
        week,
        units: [],
        reviews: [],
        history: [],
        ranking: [],
        supervisor: ctx.supervisor,
      });
    const [reviews, history, configs, ranking] = await Promise.all([
      ctx.sql.query(
        "SELECT unit_id,week_start::text AS week_start,checklist,review_date::text AS review_date,notes,status,reviewed_by,reviewed_at,updated_at FROM cc_rh_weekly_point_reviews WHERE unit_id=ANY($1::text[]) AND week_start=$2::date",
        [ids, week],
      ),
      ctx.sql.query(
        "SELECT unit_id,week_start::text AS week_start,review_date::text AS review_date,status,reviewed_by,reviewed_at FROM cc_rh_weekly_point_reviews WHERE unit_id=ANY($1::text[]) AND week_start>=$2::date-INTERVAL '77 days' AND status='completed' ORDER BY week_start DESC LIMIT 500",
        [ids, week],
      ),
      ctx.sql.query(
        "SELECT unit_id,weekly_review_weekday FROM cc_leader_unit_config WHERE unit_id=ANY($1::text[])",
        [ids],
      ),
      ctx.sql.query(
        `SELECT lower(r.reviewed_by) AS email,COALESCE(MAX(m.name),lower(r.reviewed_by)) AS name,
     COUNT(*)::int AS completed,
     COUNT(*) FILTER (WHERE (r.reviewed_at AT TIME ZONE 'America/Sao_Paulo')::date <= (r.week_start + (COALESCE(c.weekly_review_weekday,5)-1)))::int AS on_time,
     MAX(r.reviewed_at) AS last_review
    FROM cc_rh_weekly_point_reviews r
    LEFT JOIN cc_leader_unit_config c ON c.unit_id=r.unit_id
    JOIN cc_team_members m ON lower(m.email)=lower(r.reviewed_by)
      AND m.role='lider' AND m.status='active'
    JOIN cc_department_access da ON lower(da.email)=lower(m.email) AND da.rh=true
    WHERE r.status='completed' AND r.week_start>=$1::date-INTERVAL '77 days'
    GROUP BY lower(r.reviewed_by) ORDER BY on_time DESC,completed DESC,name LIMIT 40`,
        [week],
      ),
    ]);
    const confMap = new Map(configs.map((c) => [c.unit_id, Number(c.weekly_review_weekday) || 5]));
    const deadlines = units.map((u) => ({
      unitId: u.id,
      due: addDays(week, Math.max(1, Math.min(7, confMap.get(u.id) || 5)) - 1),
    }));
    return respond({
      today,
      week,
      units,
      reviews,
      history,
      deadlines,
      ranking,
      supervisor: ctx.supervisor,
    });
  } catch (error) {
    console.error("RH weekly point GET", error?.code || "error");
    return respond({ error: "Não foi possível carregar as conferências semanais." }, 503);
  }
}
export async function POST(request) {
  try {
    if (!sameOrigin(request)) return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("weekly_point");
    if (ctx.error) return ctx.error;
    const body = await request.json();
    if (JSON.stringify(body).length > 5000)
      return respond({ error: "Dados acima do limite." }, 413);
    const unit = String(body.unitId || "");
    if (!(await unitAuthorized(ctx, unit)))
      return respond({ error: "Unidade não autorizada." }, 403);
    if (!["draft", "complete"].includes(body.action))
      return respond({ error: "Operação inválida." }, 422);
    const today = todayBR(),
      week = monday(today);
    const input = body.checklist;
    if (
      !input ||
      typeof input !== "object" ||
      Array.isArray(input) ||
      Object.keys(input).some((key) => !TASKS.includes(key) || typeof input[key] !== "boolean")
    )
      return respond({ error: "Checklist inválido." }, 422);
    const checklist = Object.fromEntries(TASKS.map((k) => [k, input[k] === true]));
    const notes = String(body.notes || "")
      .trim()
      .slice(0, 1200);
    const reviewDate = String(body.reviewDate || "");
    if (body.action === "complete") {
      if (TASKS.some((k) => !checklist[k]))
        return respond({ error: "Marque todos os itens após conferir o ponto." }, 422);
      if (!dateValid(reviewDate) || reviewDate < week || reviewDate > today)
        return respond(
          { error: "Informe uma data de conferência desta semana, até a data atual." },
          422,
        );
    }
    const sql = ctx.sql;
    const current = await sql.query(
      "SELECT status FROM cc_rh_weekly_point_reviews WHERE unit_id=$1 AND week_start=$2::date",
      [unit, week],
    );
    if (current[0]?.status === "completed")
      return respond({ error: "Esta unidade já concluiu a conferência desta semana." }, 409);
    const rows = await sql.query(
      `INSERT INTO cc_rh_weekly_point_reviews(unit_id,week_start,checklist,review_date,notes,status,reviewed_by,reviewed_at,created_by)
     VALUES ($1,$2::date,$3::jsonb,$4::date,$5,$6,$7,CASE WHEN $6='completed' THEN now() ELSE NULL END,$7)
     ON CONFLICT(unit_id,week_start) DO UPDATE SET checklist=EXCLUDED.checklist,review_date=EXCLUDED.review_date,
       notes=EXCLUDED.notes,status=EXCLUDED.status,reviewed_by=EXCLUDED.reviewed_by,
       reviewed_at=EXCLUDED.reviewed_at,updated_at=now()
     WHERE cc_rh_weekly_point_reviews.status='draft'
     RETURNING unit_id,week_start::text AS week_start,status,reviewed_at`,
      [
        unit,
        week,
        JSON.stringify(checklist),
        body.action === "complete" ? reviewDate : null,
        notes,
        body.action === "complete" ? "completed" : "draft",
        ctx.access.email,
      ],
    );
    if (!rows.length)
      return respond({ error: "A conferência já foi concluída. Atualize a página." }, 409);
    return respond({ ok: true, review: rows[0] });
  } catch (error) {
    console.error("RH weekly point POST", error?.code || "error");
    return respond({ error: "Não foi possível salvar a conferência." }, 503);
  }
}
