import { rhContext, respond, getSubmission, isUuid } from "../../../../../lib/rh-classes";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_BYTES = 4_400_000;
async function closingLocked(ctx, submission) {
  const rows = await ctx.sql.query(
    "SELECT p.status AS period_status,u.status AS unit_status FROM cc_rh_class_periods p LEFT JOIN cc_rh_class_monthly_units u ON u.competence=p.competence AND u.unit_id=$2 WHERE p.competence=$1",
    [submission.competence, submission.unit_id],
  );
  return (
    rows[0]?.period_status === "closed" || ["submitted", "approved"].includes(rows[0]?.unit_status)
  );
}

function typeOf(bytes) {
  if (bytes.subarray(0, 5).toString("ascii") === "%PDF-") return "application/pdf";
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "image/png";
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    return "image/jpeg";
  if (
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  )
    return "image/webp";
  return null;
}
export async function GET(request) {
  try {
    const ctx = await rhContext("classes_download");
    if (ctx.error) return ctx.error;
    const id = new URL(request.url).searchParams.get("id");
    if (!isUuid(id)) return respond({ error: "Arquivo inválido." }, 422);
    const docs = await ctx.sql.query(
      "SELECT id,submission_id,filename,mime_type,encode(file_bytes,'base64') AS b64 FROM cc_rh_class_documents WHERE id=$1",
      [id],
    );
    if (!docs.length) return respond({ error: "Arquivo não encontrado." }, 404);
    if (!(await getSubmission(ctx, docs[0].submission_id)))
      return respond({ error: "Sem acesso a este documento." }, 403);
    const bytes = Buffer.from(docs[0].b64, "base64");
    const mime = typeOf(bytes);
    if (!mime) return respond({ error: "Formato de documento inválido." }, 422);
    const ext =
      mime === "application/pdf"
        ? "pdf"
        : mime === "image/png"
          ? "png"
          : mime === "image/webp"
            ? "webp"
            : "jpg";
    return new Response(bytes, {
      headers: {
        "Content-Type": mime,
        "Content-Disposition": 'inline; filename="arquivo-' + id + "." + ext + '"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Length": String(bytes.length),
        "X-Frame-Options": "SAMEORIGIN",
        "Content-Security-Policy": "frame-ancestors 'self'",
        Vary: "Cookie",
      },
    });
  } catch (e) {
    console.error("RH class document GET:", e?.code || "error");
    return respond({ error: "Não foi possível abrir o anexo." }, 503);
  }
}
export async function POST(request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("classes_documents");
    if (ctx.error) return ctx.error;
    if (Number(request.headers.get("content-length") || 0) > MAX_BYTES + 50000)
      return respond({ error: "Arquivo excede 4,4 MB." }, 413);
    const form = await request.formData();
    const submission = await getSubmission(ctx, String(form.get("submissionId") || ""));
    if (!submission) return respond({ error: "Entrega não encontrada ou sem permissão." }, 403);
    if (await closingLocked(ctx, submission))
      return respond({ error: "O fechamento da unidade já foi enviado ou encerrado." }, 409);
    if (["approved", "submitted"].includes(submission.status) && !ctx.supervisor)
      return respond({ error: "Entrega enviada ou aprovada. Aguarde análise." }, 409);
    const kind = String(form.get("kind") || "");
    if (!["timesheet", "invoice"].includes(kind))
      return respond({ error: "Escolha folha-ponto ou nota fiscal." }, 422);
    const file = form.get("file");
    if (!file || typeof file.arrayBuffer !== "function" || !file.size || file.size > MAX_BYTES)
      return respond({ error: "Envie um PDF, PNG, JPG, JPEG ou WebP de até 4,4 MB." }, 422);
    const bytes = Buffer.from(await file.arrayBuffer());
    const mime = typeOf(bytes);
    if (!mime) return respond({ error: "Formato inválido. Use PDF, PNG, JPG, JPEG ou WebP." }, 422);
    const filename = String(file.name || "documento")
      .replace(/[\\/\x00-\x1f]/g, "")
      .slice(0, 180);
    const rows = await ctx.sql.query(
      "INSERT INTO cc_rh_class_documents(submission_id,kind,filename,mime_type,file_size,file_bytes,uploaded_by) VALUES($1,$2,$3,$4,$5,decode($6,'base64'),$7) RETURNING id,filename,kind,file_size",
      [
        submission.id,
        kind,
        filename,
        mime,
        bytes.length,
        bytes.toString("base64"),
        ctx.access.email,
      ],
    );
    if (kind === "invoice") {
      await ctx.sql.query(
        "UPDATE cc_rh_class_submissions SET invoice_extraction_status='not_processed',invoice_extraction_note='',invoice_amount=0,invoice_number='',class_count=0,updated_at=now() WHERE id=$1",
        [submission.id],
      );
    }
    return respond({ document: rows[0] }, 201);
  } catch (e) {
    console.error("RH class doc POST:", e?.code || "error");
    return respond({ error: "Não foi possível salvar o arquivo." }, 503);
  }
}
export async function DELETE(request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("classes_documents");
    if (ctx.error) return ctx.error;
    const id = new URL(request.url).searchParams.get("id");
    if (!isUuid(id)) return respond({ error: "Documento inválido." }, 422);
    const rows = await ctx.sql.query(
      "SELECT submission_id FROM cc_rh_class_documents WHERE id=$1",
      [id],
    );
    if (!rows.length) return respond({ error: "Arquivo não encontrado." }, 404);
    const submission = await getSubmission(ctx, rows[0].submission_id);
    if (!submission) return respond({ error: "Sem acesso." }, 403);
    if (await closingLocked(ctx, submission))
      return respond(
        { error: "A competência foi enviada ou encerrada; não é possível excluir anexos." },
        409,
      );
    if (["approved", "submitted"].includes(submission.status))
      return respond(
        { error: "Não é permitido excluir anexos de uma entrega em análise ou aprovada." },
        409,
      );
    await ctx.sql.query("DELETE FROM cc_rh_class_documents WHERE id=$1", [id]);
    return respond({ ok: true });
  } catch {
    return respond({ error: "Não foi possível remover o anexo." }, 503);
  }
}
