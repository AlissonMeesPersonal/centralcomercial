import { taskCategoryAllowed } from "../../../../../lib/leader-tabs.mjs";
import { rhContext, respond, unitAuthorized, isUuid } from "../../../../../lib/rh-classes";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const LIMIT = 3_000_000;
function mimeFor(bytes) {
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
export async function POST(req) {
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== new URL(req.url).origin)
      return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("unit_demands");
    if (ctx.error) return ctx.error;
    if (Number(req.headers.get("content-length") || 0) > LIMIT + 300000)
      return respond({ error: "Foto muito grande. Use arquivo até 3MB." }, 413);
    const form = await req.formData();
    const taskId = String(form.get("taskId") || "");
    if (!isUuid(taskId)) return respond({ error: "Demanda inválida." }, 422);
    const tasks = await ctx.sql.query(
      "SELECT unit_id,category FROM cc_unit_work_tasks WHERE id=$1",
      [taskId],
    );
    if (
      !tasks.length ||
      !taskCategoryAllowed(ctx.access, tasks[0].category) ||
      !(await unitAuthorized(ctx, tasks[0].unit_id))
    )
      return respond({ error: "Demanda não autorizada." }, 403);
    const photo = form.get("photo");
    if (!photo || typeof photo.arrayBuffer !== "function" || !photo.size || photo.size > LIMIT)
      return respond({ error: "Foto JPG, PNG ou WebP de até 3MB." }, 422);
    const bytes = Buffer.from(await photo.arrayBuffer());
    const mime = mimeFor(bytes);
    if (!mime) return respond({ error: "Tipo de foto inválido." }, 422);
    const filename = String(photo.name || "foto")
      .replace(/[\\/\x00-\x1f]/g, "")
      .slice(0, 150);
    const added = await ctx.sql.query(
      `INSERT INTO cc_unit_work_task_photos(task_id,photo_bytes,photo_mime,filename,uploaded_by)
    VALUES($1,decode($2,'base64'),$3,$4,$5) RETURNING id`,
      [taskId, bytes.toString("base64"), mime, filename, ctx.access.email],
    );
    return respond({ ok: true, id: added[0].id }, 201);
  } catch (e) {
    console.error("Leader task photo POST", e?.code || "error");
    return respond({ error: "Não foi possível anexar a foto." }, 503);
  }
}
export async function GET(req) {
  try {
    const ctx = await rhContext("unit_demands");
    if (ctx.error) return ctx.error;
    const id = new URL(req.url).searchParams.get("id");
    if (!isUuid(id)) return respond({ error: "Foto inválida." }, 422);
    const matches = await ctx.sql.query(
      `SELECT encode(p.photo_bytes,'base64') AS b64,p.photo_mime,t.unit_id,t.category
    FROM cc_unit_work_task_photos p JOIN cc_unit_work_tasks t ON t.id=p.task_id
    WHERE p.id=$1`,
      [id],
    );
    if (!matches.length) return respond({ error: "Foto não encontrada." }, 404);
    if (
      !taskCategoryAllowed(ctx.access, matches[0].category) ||
      !(await unitAuthorized(ctx, matches[0].unit_id))
    )
      return respond({ error: "Acesso negado." }, 403);
    const mime = matches[0].photo_mime;
    if (!["image/jpeg", "image/png", "image/webp"].includes(mime))
      return respond({ error: "Formato inválido." }, 422);
    const bytes = Buffer.from(matches[0].b64, "base64");
    return new Response(bytes, {
      headers: {
        "Content-Type": mime,
        "Content-Length": String(bytes.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        Vary: "Cookie",
      },
    });
  } catch (e) {
    console.error("Leader task photo GET", e?.code || "error");
    return respond({ error: "Não foi possível abrir a fotografia." }, 503);
  }
}
