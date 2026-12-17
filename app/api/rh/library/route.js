import { getRhAccess } from "../../../../lib/access";
import { database } from "../../../../lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Limite compatível com a rotina do DP (4.099.380 bytes) e o corpo de requisição do Vercel.
const MAX_BYTES = 4_400_000;
const DOCUMENTS = new Set([
  "boas-vindas",
  "registro",
  "app",
  "ajustes",
  "notas",
  "banco",
  "norma",
  "educacao",
  "rotina",
]);
const PRIVATE_DOCS = new Set(["rotina"]);
const json = (value, status = 200) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Cookie" },
  });

async function guard() {
  const access = await getRhAccess();
  if (!access.signedIn || !access.allowed)
    return { error: json({ error: "Acesso ao RH necessário." }, 403) };
  const sql = database();
  const delegated = await sql.query(
    "SELECT 1 FROM cc_leader_supervisors WHERE lower(email)=$1 LIMIT 1",
    [access.email],
  );
  const supervisor =
    ["admin", "developer"].includes(access.role) ||
    (access.role !== "lider" && delegated.length > 0);
  if (!supervisor && access.role !== "lider")
    return { error: json({ error: "Acesso não autorizado." }, 403) };
  return { access, sql, supervisor };
}

function permitted(id, supervisor) {
  return DOCUMENTS.has(id) && (supervisor || !PRIVATE_DOCS.has(id));
}

export async function GET(request) {
  try {
    const ctx = await guard();
    if (ctx.error) return ctx.error;
    const id = new URL(request.url).searchParams.get("id");
    if (id === null) {
      const files = await ctx.sql.query(
        "SELECT document_id,file_size,filename,updated_at FROM cc_rh_library_files",
      );
      return json({
        files: files.filter((f) => permitted(f.document_id, ctx.supervisor)),
        canUpload: ctx.supervisor,
      });
    }
    if (!permitted(id, ctx.supervisor)) return json({ error: "Documento não autorizado." }, 403);
    const rows = await ctx.sql.query(
      "SELECT filename, file_size, mime_type, encode(file_bytes,'base64') AS encoded FROM cc_rh_library_files WHERE document_id=$1",
      [id],
    );
    if (!rows.length) return json({ error: "Documento ainda não foi adicionado ao portal." }, 404);
    const documentBytes = Buffer.from(rows[0].encoded, "base64");
    const extensions = {
      "image/webp": ".webp",
      "image/png": ".png",
      "image/jpeg": ".jpg",
      "application/pdf": ".pdf",
    };
    const mime = extensions[rows[0].mime_type] ? rows[0].mime_type : "application/pdf";
    const disposition = 'inline; filename="' + id + extensions[mime] + '"';
    return new Response(documentBytes, {
      headers: {
        "Content-Type": mime,
        "Content-Disposition": disposition,
        "Content-Length": String(documentBytes.length),
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "SAMEORIGIN",
        Vary: "Cookie",
      },
    });
  } catch (err) {
    console.error("RH library GET:", err?.code || "error");
    return json({ error: "Não foi possível abrir o documento." }, 503);
  }
}

export async function POST(request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      return json({ error: "Origem não autorizada." }, 403);
    const ctx = await guard();
    if (ctx.error) return ctx.error;
    if (!ctx.supervisor)
      return json({ error: "Somente responsáveis do RH podem carregar os manuais." }, 403);
    if (Number(request.headers.get("content-length") || 0) > MAX_BYTES + 50000)
      return json({ error: "O arquivo excede 4,4 MB." }, 413);
    const data = await request.formData();
    const id = String(data.get("id") || "");
    const file = data.get("file");
    if (!DOCUMENTS.has(id) || !file || typeof file.arrayBuffer !== "function")
      return json({ error: "Selecione um arquivo PDF, PNG, JPEG, JPG ou WebP válido." }, 422);
    if (file.size <= 0 || file.size > MAX_BYTES)
      return json({ error: "Envie um PDF ou imagem de até 4,4 MB." }, 413);
    const buffer = Buffer.from(await file.arrayBuffer());
    const isPdf = buffer.subarray(0, 5).toString("ascii") === "%PDF-";
    const isWebp =
      id === "app" &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP";
    const isPng =
      buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const isJpeg =
      buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    if (!isPdf && !isWebp && !isPng && !isJpeg)
      return json({ error: "Arquivo inválido. Envie PDF, PNG, JPG, JPEG ou WebP." }, 422);
    const mimeType = isPdf
      ? "application/pdf"
      : isPng
        ? "image/png"
        : isJpeg
          ? "image/jpeg"
          : "image/webp";
    const filename =
      String(file.name || id + ".pdf")
        .replace(/[\\/\x00-\x1f]/g, "")
        .slice(0, 180) || id + ".pdf";
    await ctx.sql.query(
      "INSERT INTO cc_rh_library_files(document_id,filename,mime_type,file_bytes,file_size,updated_by) VALUES($1,$2,$6,decode($3,'base64'),$4,$5) ON CONFLICT(document_id) DO UPDATE SET filename=excluded.filename,mime_type=excluded.mime_type,file_bytes=excluded.file_bytes,file_size=excluded.file_size,updated_by=excluded.updated_by,updated_at=now()",
      [id, filename, buffer.toString("base64"), buffer.length, ctx.access.email, mimeType],
    );
    return json({ ok: true, documentId: id, filename, fileSize: buffer.length });
  } catch (err) {
    console.error("RH library upload:", err?.code || "error");
    return json({ error: "Não foi possível armazenar o arquivo. Tente novamente." }, 503);
  }
}
