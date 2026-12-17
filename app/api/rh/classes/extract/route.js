import { rhContext, respond, getSubmission } from "../../../../../lib/rh-classes";
import { readInvoiceLocally } from "../../../../../lib/rh-invoice-parser";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Leitura gratuita — nenhuma requisição a APIs pagas é feita nesta rota.
export async function POST(request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext();
    if (ctx.error) return ctx.error;
    const body = await request.json();
    const submission = await getSubmission(ctx, body.submissionId);
    if (!submission) return respond({ error: "Entrega não encontrada." }, 404);
    if (["approved", "submitted"].includes(submission.status))
      return respond({ error: "Entrega já enviada." }, 409);
    const docs = await ctx.sql.query(
      "SELECT mime_type,encode(file_bytes,'base64') AS content FROM cc_rh_class_documents WHERE submission_id=$1 AND kind='invoice' ORDER BY created_at DESC LIMIT 1",
      [submission.id],
    );
    if (!docs.length) return respond({ error: "Anexe a nota fiscal antes de analisar." }, 422);
    const teacher = await ctx.sql.query(
      "SELECT class_rate FROM cc_rh_class_teachers WHERE id=$1 AND unit_id=$2",
      [submission.teacher_id, submission.unit_id],
    );
    const rateCents = Math.round(Number(teacher[0]?.class_rate || 0) * 100);
    if (rateCents <= 0)
      return respond({ error: "Cadastre o valor contratado por aula antes de analisar." }, 422);
    let extracted;
    try {
      extracted = await readInvoiceLocally(
        Buffer.from(docs[0].content, "base64"),
        docs[0].mime_type,
      );
    } catch (e) {
      // Log técnico sem dados pessoais do documento.
      console.error("RH free invoice reader:", e?.name || "error", e?.code || "");
      return respond(
        {
          error:
            "Não foi possível ler este formato no servidor. O documento foi preservado para a Verônica conferir.",
        },
        422,
      );
    }
    if (!extracted.value) {
      await ctx.sql.query(
        "UPDATE cc_rh_class_submissions SET invoice_extraction_status='needs_review',invoice_extraction_note=$2,updated_at=now() WHERE id=$1",
        [
          submission.id,
          String(extracted.reason || "Não foi possível extrair com segurança.").slice(0, 1200),
        ],
      );
      return respond(
        {
          error: extracted.reason || "Não foi possível identificar a nota com segurança.",
          method: extracted.kind,
        },
        422,
      );
    }
    const parsed = extracted.value;
    const amount = Number(parsed.total_amount);
    const amountCents = Math.round(amount * 100);
    const number = String(parsed.invoice_number || "")
      .trim()
      .slice(0, 80);
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > 1000000 ||
      Math.abs(amount * 100 - amountCents) > 0.01 ||
      !number
    )
      return respond({ error: "Número ou valor da nota inconsistente; encaminhe ao RH." }, 422);
    const exact = amountCents % rateCents === 0;
    const count = exact ? amountCents / rateCents : null;
    if (count !== null && (count < 1 || count > 500))
      return respond(
        { error: "Quantidade calculada fora do limite. Verônica deverá conferir." },
        422,
      );
    const reason = exact
      ? extracted.kind === "ocr"
        ? "Dados obtidos de imagem por OCR. Conferência visual obrigatória."
        : ""
      : "O valor não equivale a um número inteiro de aulas.";
    const status = exact ? "extracted" : "needs_review";
    await ctx.sql.query(
      "UPDATE cc_rh_class_submissions SET invoice_amount=$2,invoice_number=$3,class_count=$4,class_rate_applied=$5,invoice_extraction_status=$6,invoice_extraction_note=$7,updated_at=now() WHERE id=$1",
      [submission.id, amountCents / 100, number, count ?? 0, rateCents / 100, status, reason],
    );
    return respond({
      ok: true,
      invoiceNumber: number,
      invoiceAmount: amountCents / 100,
      classRate: rateCents / 100,
      classCount: count,
      exact,
      warning: reason,
      extractionMethod: parsed.method,
    });
  } catch (e) {
    console.error("RH free extraction:", e?.code || e?.name || "error");
    return respond(
      { error: "Falha ao processar a nota. Os anexos continuam salvos para conferência do RH." },
      503,
    );
  }
}
