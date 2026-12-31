import { respond, isUuid } from "../../../../../lib/rh-classes";
import { utilityContext, utilityUnits } from "../../../../../lib/utility-access";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req) {
  try {
    const ctx = await utilityContext();
    if (ctx.error) return ctx.error;
    const id = new URL(req.url).searchParams.get("id");
    if (!isUuid(id)) return respond({ error: "Foto inválida." }, 422);
    const ids = (await utilityUnits(ctx)).map((unit) => unit.id);
    const rows = await ctx.sql.query(
      `SELECT r.photo_mime,encode(r.photo_bytes,'base64') AS b64,m.unit_id
   FROM cc_rh_utility_readings r
   JOIN cc_rh_utility_meters m ON m.id=r.meter_id
   WHERE r.id=$1 AND m.unit_id=ANY($2::text[])`,
      [id, ids],
    );
    if (!rows.length) return respond({ error: "Foto não encontrada." }, 404);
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
