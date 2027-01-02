import { taskCategoryAllowed, taskScope } from "../../../../lib/leader-tabs.mjs";
import {
  rhContext,
  respond,
  unitAuthorized,
  isUuid,
  currentPeriod,
} from "../../../../lib/rh-classes";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const categories = new Set([
  "geral",
  "manutencao",
  "compras",
  "ponto",
  "aulas",
  "infraestrutura",
  "outro",
]);
const priorities = new Set(["baixa", "normal", "alta", "urgente"]);
const statuses = new Set(["pendente", "andamento", "concluida"]);
const clean = (v, n) =>
  String(v ?? "")
    .trim()
    .slice(0, n);
function dateValid(value) {
  if (!value) return true;
  if (!/^20\d\d-\d\d-\d\d$/.test(value)) return false;
  const d = new Date(value + "T12:00:00Z");
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}
function allowedOrigin(req) {
  const origin = req.headers.get("origin");
  return !origin || origin === new URL(req.url).origin;
}
async function getUnits(ctx) {
  const rows = await ctx.sql.query(
    "SELECT id,name FROM (SELECT id,payload->>'name' AS name FROM cc_unit_seed UNION SELECT id,payload->>'name' AS name FROM cc_unit_records) t WHERE name IS NOT NULL ORDER BY name",
  );
  if (ctx.supervisor) return rows;
  const assignments = await ctx.sql.query(
    "SELECT unit_id FROM cc_team_unit_assignments WHERE lower(email)=$1",
    [ctx.access.email],
  );
  const ids = new Set(assignments.map((x) => x.unit_id));
  return rows.filter((x) => ids.has(x.id));
}
export async function GET(req) {
  try {
    const ctx = await rhContext("unit_demands");
    if (ctx.error) return ctx.error;
    const units = await getUnits(ctx);
    const allowedIds = units.map((x) => x.id);
    const unitId = new URL(req.url).searchParams.get("unitId");
    if (unitId && !allowedIds.includes(unitId))
      return respond({ error: "Unidade não autorizada." }, 403);
    const ids = unitId ? [unitId] : allowedIds;
    const scope = taskScope(ctx.access);
    const tasks = ids.length
      ? await ctx.sql.query(
          `SELECT id,unit_id,title,description,category,priority,status,due_on::text AS due_on,
     created_by,assigned_to,created_at,updated_at,completed_at
     FROM cc_unit_work_tasks WHERE unit_id=ANY($1::text[])
       AND (($2::boolean AND category<>'manutencao') OR ($3::boolean AND category='manutencao'))
     ORDER BY CASE status WHEN 'pendente' THEN 0 WHEN 'andamento' THEN 1 ELSE 2 END,
       CASE priority WHEN 'urgente' THEN 0 WHEN 'alta' THEN 1 ELSE 2 END,
       due_on NULLS LAST,created_at DESC LIMIT 500`,
          [ids, scope.general, scope.maintenance],
        )
      : [];
    const taskIds = tasks.map((x) => x.id);
    const photos = taskIds.length
      ? await ctx.sql.query(
          "SELECT id,task_id,filename,uploaded_at FROM cc_unit_work_task_photos WHERE task_id=ANY($1::uuid[]) ORDER BY uploaded_at DESC LIMIT 700",
          [taskIds],
        )
      : [];
    return respond({
      units,
      tasks,
      photos,
      supervisor: ctx.supervisor,
      today: currentPeriod().today,
    });
  } catch (error) {
    console.error("leader task GET", error?.code || "error");
    return respond({ error: "Não foi possível carregar as demandas." }, 503);
  }
}
export async function POST(req) {
  try {
    if (!allowedOrigin(req)) return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("unit_demands");
    if (ctx.error) return ctx.error;
    const body = await req.json();
    if (JSON.stringify(body).length > 6000)
      return respond({ error: "Conteúdo muito extenso." }, 413);
    const unitId = clean(body.unitId, 180);
    if (!(await unitAuthorized(ctx, unitId)))
      return respond({ error: "Unidade não autorizada." }, 403);
    if (body.action === "create") {
      const title = clean(body.title, 180),
        description = clean(body.description, 1800);
      const category = clean(body.category, 40) || "geral",
        priority = clean(body.priority, 40) || "normal";
      const due = clean(body.dueOn, 10),
        assigned = clean(body.assignedTo, 255).toLowerCase();
      if (
        title.length < 3 ||
        !categories.has(category) ||
        !priorities.has(priority) ||
        !dateValid(due)
      )
        return respond({ error: "Confira o título, categoria, prioridade e data." }, 422);
      if (!taskCategoryAllowed(ctx.access, category))
        return respond({ error: "Categoria não liberada para esta conta." }, 403);
      if (assigned && assigned !== ctx.access.email && !ctx.supervisor)
        return respond({ error: "O líder pode atribuir demandas apenas à própria conta." }, 403);
      const target = assigned || ctx.access.email;
      const rows = await ctx.sql.query(
        `WITH inserted AS (
       INSERT INTO cc_unit_work_tasks(unit_id,title,description,category,priority,due_on,created_by,assigned_to)
       VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8)
       RETURNING *
      ), audit AS (
       INSERT INTO cc_unit_work_task_events(task_id,action,actor,after_state)
       SELECT id,'created',$7,to_jsonb(inserted) FROM inserted
       RETURNING task_id
      ) SELECT inserted.id FROM inserted JOIN audit ON audit.task_id=inserted.id`,
        [unitId, title, description, category, priority, due || null, ctx.access.email, target],
      );
      return respond({ ok: true, id: rows[0].id }, 201);
    }
    if (body.action === "status") {
      const id = body.id,
        status = clean(body.status, 30);
      if (!isUuid(id) || !statuses.has(status)) return respond({ error: "Status inválido." }, 422);
      const before = await ctx.sql.query(
        "SELECT * FROM cc_unit_work_tasks WHERE id=$1 AND unit_id=$2",
        [id, unitId],
      );
      if (!before.length) return respond({ error: "Demanda não encontrada nesta unidade." }, 404);
      if (!taskCategoryAllowed(ctx.access, before[0].category))
        return respond({ error: "Categoria não liberada para esta conta." }, 403);
      if (
        !ctx.supervisor &&
        before[0].assigned_to &&
        before[0].assigned_to.toLowerCase() !== ctx.access.email &&
        before[0].created_by.toLowerCase() !== ctx.access.email
      )
        return respond({ error: "A demanda não pertence à sua conta." }, 403);
      const updated = await ctx.sql.query(
        `WITH changed AS (
     UPDATE cc_unit_work_tasks SET status=$3,
       completed_at=CASE WHEN $3='concluida' THEN now() ELSE NULL END,
       updated_at=now()
     WHERE id=$1 AND unit_id=$2 AND status IS DISTINCT FROM $3 RETURNING *
     ), audit AS (
     INSERT INTO cc_unit_work_task_events(task_id,action,actor,before_state,after_state)
     SELECT changed.id,'status',$4,$5::jsonb,to_jsonb(changed) FROM changed RETURNING task_id
     ) SELECT changed.id,changed.status FROM changed JOIN audit ON audit.task_id=changed.id`,
        [id, unitId, status, ctx.access.email, JSON.stringify(before[0])],
      );
      if (!updated.length) return respond({ ok: true, unchanged: true });
      return respond({ ok: true, item: updated[0] });
    }
    return respond({ error: "Operação inválida." }, 422);
  } catch (error) {
    console.error("leader task POST", error?.code || "error");
    return respond({ error: "Não foi possível salvar a demanda." }, 503);
  }
}
