import { rhContext, respond, unitAuthorized, isUuid } from "../../../../../lib/rh-classes";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req) {
  try {
    const ctx = await rhContext("utilities");
    if (ctx.error) return ctx.error;
    const id = new URL(req.url).searchParams.get("id");
    if (!isUuid(id)) return respond({ error: "Foto inválida." }, 422);
    const rows = await ctx.sql.query(
      `SELECT r.photo_mime,encode(r.photo_bytes,'base64') AS b64,m.unit_id
   FROM cc_rh_utility_readings r
   JOIN cc_rh_utility_meters m ON m.id=r.meter_id
   WHERE r.id=$1`,
      [id],
    );
    if (!rows.length) return respond({ error: "Foto não encontrada." }, 404);
    if (!(await unitAuthorized(ctx, rows[0].unit_id)))
      return respond({ error: "Sem autorização para esta foto." }, 403);
    const mime = rows[0].photo_mime;
    if (!["image/png", "image/jpeg", "image/webp"].includes(mime))
      return respond({ error: "Arquivo inválido." }, 422);
    const bytes = Buffer.from(rows[0].b64, "base64");
    return new Response(bytes, {
      headers: {
        "Content-Type": mime,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "SAMEORIGIN",
        "Content-Security-Policy": "frame-ancestors 'self'",
        "Content-Length": String(bytes.length),
        Vary: "Cookie",
      },
    });
  } catch (e) {
    console.error("RH utility photo GET:", e?.code || "error");
    return respond({ error: "Não foi possível abrir a foto." }, 503);
  }
}
