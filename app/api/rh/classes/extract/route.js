import { rhContext, respond, getSubmission } from "../../../../../lib/rh-classes";
import { extractInvoiceFromTsv } from "../../../../../lib/rh-invoice-layout";
import {
  readInvoiceLocally,
  extractNationalInvoiceText,
} from "../../../../../lib/rh-invoice-parser";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Sem API paga: PDF digital processado no servidor, OCR de imagem no navegador.
// Resultados do OCR são apenas sugestões e exigem aprovação do RH.
export async function POST(request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("classes_documents");
    if (ctx.error) return ctx.error;
    const body = await request.json();
    const submission = await getSubmission(ctx, body.submissionId);
    if (!submission) return respond({ error: "Entrega não encontrada ou acesso negado." }, 404);
    if (["approved", "submitted"].includes(submission.status))
      return respond({ error: "Entrega já enviada para conferência." }, 409);
    const docs = await ctx.sql.query(
      "SELECT id,mime_type,encode(file_bytes,'base64') AS content FROM cc_rh_class_documents WHERE submission_id=$1 AND kind='invoice' ORDER BY created_at DESC,id DESC LIMIT 1",
      [submission.id],
    );
    if (!docs.length) return respond({ error: "Anexe a nota fiscal antes da análise." }, 422);
    const teacher = await ctx.sql.query(
      "SELECT class_rate FROM cc_rh_class_teachers WHERE id=$1 AND unit_id=$2",
      [submission.teacher_id, submission.unit_id],
    );
    const rateCents = Math.round(Number(teacher[0]?.class_rate || 0) * 100);
    if (rateCents <= 0) return respond({ error: "Cadastre o valor contratado por aula." }, 422);

    const doc = docs[0];
    const image = ["image/png", "image/jpeg", "image/webp"].includes(doc.mime_type);
    const fromBrowser = body.action === "browser_ocr";
    if (image && !fromBrowser)
      return respond(
        {
          error: "Use a leitura de imagem no navegador.",
          browserOcrRequired: true,
          documentId: doc.id,
        },
        422,
      );
    if (fromBrowser && (!image || body.documentId !== doc.id))
      return respond(
        { error: "A imagem analisada não corresponde ao último arquivo anexado." },
        409,
      );

    let extracted;
    try {
      if (fromBrowser) {
        const plain = extractNationalInvoiceText(
          String(body.ocrText || "").slice(0, 30000),
          "tesseract_ocr",
        );
        const layout = extractInvoiceFromTsv(String(body.ocrTsv || "").slice(0, 600000));
        // Divergências entre os dois leitores são bloqueadas para revisão.
        if (
          plain.value &&
          layout.value &&
          (plain.value.invoice_number !== layout.value.invoice_number ||
            Math.round(plain.value.total_amount * 100) !==
              Math.round(layout.value.total_amount * 100))
        ) {
          extracted = {
            value: null,
            reason:
              "A leitura do texto e das posições da imagem divergiu. Solicite conferência do RH.",
            kind: "ocr",
          };
        } else {
          extracted = {
            ...(layout.value
              ? layout
              : plain.value
                ? plain
                : {
                    value: null,
                    reason: layout.reason || plain.reason || "Leitura inconclusiva.",
                  }),
            kind: "ocr",
          };
        }
      } else {
        extracted = await readInvoiceLocally(Buffer.from(doc.content, "base64"), doc.mime_type);
      }
    } catch (error) {
      console.error("RH invoice reader:", error?.name || "error", error?.code || "");
      return respond(
        { error: "O leitor não conseguiu processar o documento. Envie para conferência do RH." },
        422,
      );
    }
    if (!extracted?.value) {
      const reason = String(
        extracted?.reason || "Número ou valor não identificado com segurança.",
      ).slice(0, 1200);
      await ctx.sql.query(
        "UPDATE cc_rh_class_submissions SET invoice_extraction_status='needs_review',invoice_extraction_note=$2,updated_at=now() WHERE id=$1",
        [submission.id, reason],
      );
      return respond({ error: reason, method: extracted?.kind || "unknown" }, 422);
    }
    const parsed = extracted.value;
    const amount = Number(parsed.total_amount);
    const amountCents = Math.round(amount * 100);
    const invoiceNumber = String(parsed.invoice_number || "")
      .trim()
      .slice(0, 80);
    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > 1000000 ||
      Math.abs(amount * 100 - amountCents) > 0.01 ||
      !invoiceNumber
    )
      return respond(
        { error: "Número ou valor fiscal inconsistente. Encaminhe para conferência." },
        422,
      );

    const exact = amountCents % rateCents === 0;
    const classCount = exact ? amountCents / rateCents : null;
    if (classCount !== null && (classCount < 1 || classCount > 500))
      return respond(
        { error: "Quantidade de aulas fora do limite. Encaminhe para conferência." },
        422,
      );

    const needsReview = fromBrowser || !exact;
    const status = needsReview ? "needs_review" : "extracted";
    const warning = fromBrowser
      ? "Dados sugeridos pelo OCR local; a Verônica deve conferir a nota antes de aprovar."
      : exact
        ? ""
        : "Valor da nota não representa quantidade inteira de aulas.";
    await ctx.sql.query(
      "UPDATE cc_rh_class_submissions SET invoice_amount=$2,invoice_number=$3,class_count=$4,class_rate_applied=$5,invoice_extraction_status=$6,invoice_extraction_note=$7,updated_at=now() WHERE id=$1",
      [
        submission.id,
        amountCents / 100,
        invoiceNumber,
        classCount ?? 0,
        rateCents / 100,
        status,
        warning,
      ],
    );
    return respond({
      ok: true,
      invoiceNumber,
      invoiceAmount: amountCents / 100,
      classRate: rateCents / 100,
      classCount,
      exact,
      requiresReview: needsReview,
      warning,
      extractionMethod: parsed.method,
    });
  } catch (error) {
    console.error("RH invoice extraction:", error?.name || "error", error?.code || "");
    return respond(
      { error: "Falha na análise. O documento foi preservado para conferência." },
      503,
    );
  }
}
