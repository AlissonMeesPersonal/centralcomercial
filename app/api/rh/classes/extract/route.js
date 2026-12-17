import { rhContext, respond, getSubmission } from "../../../../../lib/rh-classes";
import { readInvoiceLocally, extractNationalInvoiceText } from "../../../../../lib/rh-invoice-parser";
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
      "SELECT id,mime_type,encode(file_bytes,'base64') AS content FROM cc_rh_class_documents WHERE submission_id=$1 AND kind='invoice' ORDER BY created_at DESC LIMIT 1",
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
    const imageMime = ["image/png","image/jpeg","image/webp"].includes(docs[0].mime_type);
    const viaBrowser = body.action === "browser_ocr";
    if (imageMime && !viaBrowser) {
      return respond({browserOcrRequired:true,documentId:docs[0].id,
        error:"Leitura da imagem disponível no navegador."},422);
    }
    if (viaBrowser && (!imageMime || body.documentId !== docs[0].id)) {
      return respond({error:"A imagem analisada não corresponde à última nota anexada."},409);
    }
    let extracted;
    try {
      extracted = viaBrowser
        ? { ...extractNationalInvoiceText(String(body.ocrText||"").slice(0,30000), "tesseract_ocr"),kind:"ocr" }
        : await readInvoiceLocally(
        Buffer.from(docs[0].content, "base64"),
        docs[0].mime_type,
      );
