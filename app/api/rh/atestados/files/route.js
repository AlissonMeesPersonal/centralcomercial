import { rhContext, respond, isUuid } from "../../../../../lib/rh-classes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request) {
  try {
    const ctx = await rhContext("certificates");
    if (ctx.error) return ctx.error;
    const id = new URL(request.url).searchParams.get("id");
    if (!isUuid(id)) return respond({ error: "Documento inválido." }, 422);
    const rows = ctx.supervisor
      ? await ctx.sql.query(
          "SELECT id,filename,mime_type,file_size,encode(file_bytes,'base64') AS data FROM cc_rh_medical_certificates WHERE id=$1",
          [id],
        )
      : await ctx.sql.query(
          "SELECT id,filename,mime_type,file_size,encode(file_bytes,'base64') AS data FROM cc_rh_medical_certificates WHERE id=$1 AND lower(submitted_by)=$2 AND unit_id IN (SELECT unit_id FROM cc_team_unit_assignments WHERE lower(email)=$2)",
          [id, ctx.access.email],
        );
    if (!rows.length)
      return respond({ error: "Arquivo inexistente ou acesso não autorizado." }, 404);
    const file = rows[0];
    const bytes = Buffer.from(file.data, "base64");
    if (bytes.length !== Number(file.file_size))
      return respond({ error: "O documento não pôde ser recuperado." }, 503);
    const types = {
      "application/pdf": "pdf",
      "image/png": "png",
      "image/jpeg": "jpg",
      "image/webp": "webp",
    };
    if (!types[file.mime_type]) return respond({ error: "Formato inválido." }, 422);
    return new Response(bytes, {
      headers: {
        "Content-Type": file.mime_type,
        "Content-Disposition":
          'inline; filename="atestado-' + id + "." + types[file.mime_type] + '"',
        "Content-Length": String(bytes.length),
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "SAMEORIGIN",
        "Content-Security-Policy": "frame-ancestors 'self'",
        Vary: "Cookie",
      },
    });
  } catch (e) {
    console.error("RH certificate document GET:", e?.code || "error");
    return respond({ error: "Não foi possível abrir o atestado." }, 503);
  }
}
