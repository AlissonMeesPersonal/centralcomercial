import { rhContext, respond, isUuid } from "../../../../../lib/rh-classes";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const ctx = await rhContext("vacations");
    if (ctx.error) return ctx.error;
    const rows = await ctx.sql.query(
      `SELECT n.id,n.request_id,n.event,n.created_at,n.read_at,n.email_status,
      r.employee_name,r.requested_start,r.requested_end,r.unit_id,r.review_note
      FROM cc_rh_vacation_notifications n
      JOIN cc_rh_vacation_requests r ON r.id=n.request_id
      WHERE lower(n.recipient_email)=$1
      ORDER BY n.created_at DESC LIMIT 50`,
      [ctx.access.email],
    );
    return respond({ items: rows, unread: rows.filter((x) => !x.read_at).length });
  } catch (e) {
    console.error("RH vacation notice GET:", e?.code || "error");
    return respond({ error: "Não foi possível carregar os avisos." }, 503);
  }
}
export async function PATCH(request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("vacations");
    if (ctx.error) return ctx.error;
    const body = await request.json();
    if (body.action === "read_all") {
      await ctx.sql.query(
        "UPDATE cc_rh_vacation_notifications SET read_at=now() WHERE lower(recipient_email)=$1 AND read_at IS NULL",
        [ctx.access.email],
      );
      return respond({ ok: true });
    }
    if (!isUuid(body.id)) return respond({ error: "Aviso inválido." }, 422);
    const rows = await ctx.sql.query(
      "UPDATE cc_rh_vacation_notifications SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND lower(recipient_email)=$2 RETURNING id",
      [body.id, ctx.access.email],
    );
    if (!rows.length) return respond({ error: "Aviso não encontrado." }, 404);
    return respond({ ok: true });
  } catch (e) {
    console.error("RH vacation notice PATCH:", e?.code || "error");
    return respond({ error: "Não foi possível atualizar os avisos." }, 503);
  }
}
