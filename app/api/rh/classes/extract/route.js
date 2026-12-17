import { rhContext, respond, getSubmission } from "../../../../../lib/rh-classes";
import { extractNationalInvoice } from "../../../../../lib/rh-invoice-parser";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const schema = {
  type: "object",
  additionalProperties: false,
  properties: {
    invoice_number: { type: ["string", "null"] },
    total_amount: { type: ["number", "null"] },
    issuer_name: { type: ["string", "null"] },
    issued_at: { type: ["string", "null"] },
    warning: { type: ["string", "null"] },
  },
  required: ["invoice_number", "total_amount", "issuer_name", "issued_at", "warning"],
};
export async function POST(request) {
  try {
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext();
    if (ctx.error) return ctx.error;
    const { submissionId } = await request.json();
    const submission = await getSubmission(ctx, submissionId);
    if (!submission) return respond({ error: "Entrega não encontrada." }, 404);
    if (["approved", "submitted"].includes(submission.status))
      return respond({ error: "Entrega já enviada." }, 409);
    const files = await ctx.sql.query(
      "SELECT filename,mime_type,encode(file_bytes,'base64') AS data FROM cc_rh_class_documents WHERE submission_id=$1 AND kind='invoice' ORDER BY created_at DESC LIMIT 1",
      [submission.id],
    );
    if (!files.length) return respond({ error: "Anexe a nota fiscal antes da leitura." }, 422);
    const teacher = await ctx.sql.query(
      "SELECT class_rate FROM cc_rh_class_teachers WHERE id=$1 AND unit_id=$2",
      [submission.teacher_id, submission.unit_id],
    );
    const rate = Number(teacher[0]?.class_rate || 0),
      rateCents = Math.round(rate * 100);
    if (!rateCents)
      return respond(
        { error: "Cadastre o valor por aula do professor antes de analisar a nota." },
        422,
      );
    const file = files[0];
    const mime = ["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(
      file.mime_type,
    )
      ? file.mime_type
      : null;
    if (!mime) return respond({ error: "Formato de nota não suportado." }, 422);
    let parsed = null;
    // DANFSe nacional costuma ter texto embutido. Esta etapa funciona
    // sem chave de API e evita custo e transcrição imprecisa por IA.
    if (mime === "application/pdf") {
      try {
        parsed = await extractNationalInvoice(Buffer.from(file.data, "base64"));
      } catch (error) {
        console.error("DANFSe local parser:", error?.code || "error");
      }
    }
    if (!parsed) {
      const key = process.env.OPENAI_API_KEY;
      if (!key)
        return respond(
          {
            error:
              "Esta nota não pôde ser lida diretamente do PDF. Para imagem ou documento digitalizado, configure a leitura por IA ou envie para a Verônica conferir.",
          },
          422,
        );
      const blob = "data:" + mime + ";base64," + file.data;
      const input =
        mime === "application/pdf"
          ? { type: "input_file", filename: "nota_fiscal.pdf", file_data: blob }
          : { type: "input_image", image_url: blob, detail: "high" };
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 40000);
      let res;
      try {
        res = await fetch("https://api.openai.com/v1/responses", {
          method: "POST",
          signal: controller.signal,
          headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: process.env.RH_INVOICE_VISION_MODEL || "gpt-4.1-mini",
            store: false,
            input: [
              {
                role: "user",
                content: [
                  {
                    type: "input_text",
                    text: "Leia exclusivamente esta nota fiscal brasileira. Extraia o NÚMERO DA NFS-e (não DPS/RPS/chave de acesso), VALOR DA OPERAÇÃO OU SERVIÇO em reais, nome do emissor e data de emissão. Não invente dados ilegíveis. Use null e explique no campo warning se houver ambiguidade.",
                  },
                  input,
                ],
              },
            ],
            text: {
              format: { type: "json_schema", name: "invoice_extract", strict: true, schema },
            },
          }),
        });
      } finally {
        clearTimeout(timeout);
      }
      if (!res.ok)
        return respond(
          { error: "Não foi possível ler esta nota por IA. Arquivo salvo para conferência." },
          502,
        );
      const result = await res.json();
      const raw = (result.output || [])
        .flatMap((x) => x.content || [])
        .filter((x) => x.type === "output_text")
        .map((x) => x.text)
        .join("");
      try {
        parsed = JSON.parse(raw);
      } catch {
        return respond({ error: "Resposta da leitura da nota inválida. Encaminhe ao RH." }, 502);
      }
    }
    const amount = Number(parsed.total_amount);
    const number = String(parsed.invoice_number || "")
      .trim()
      .slice(0, 80);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000 || !number)
      return respond(
        {
          error:
            "A leitura não identificou com segurança número e valor total da nota. A Verônica deverá conferir.",
          extraction: parsed,
        },
        422,
      );
    const amountCents = Math.round(amount * 100);
    if (Math.abs(amount * 100 - amountCents) > 0.01)
      return respond({ error: "Valor monetário não está em centavos válidos." }, 422);
    const exact = amountCents % rateCents === 0;
    const count = exact ? amountCents / rateCents : null;
    if (count !== null && (count < 1 || count > 500))
      return respond(
        { error: "Quantidade calculada fora do limite. Solicite conferência ao RH." },
        422,
      );
    const status = exact ? "extracted" : "needs_review";
    const note = String(
      parsed.warning ||
        (!exact ? "O valor da nota não corresponde a um número inteiro de aulas." : ""),
    ).slice(0, 1200);
    await ctx.sql.query(
      "UPDATE cc_rh_class_submissions SET invoice_amount=$2,invoice_number=$3,class_count=$4,invoice_extraction_status=$5,invoice_extraction_note=$6,class_rate_applied=$7,updated_at=now() WHERE id=$1",
      [submission.id, amountCents / 100, number, count ?? 0, status, note, rate],
    );
    return respond({
      ok: true,
      invoiceNumber: number,
      invoiceAmount: amountCents / 100,
      classRate: rate,
      classCount: count,
      exact,
      warning: note,
      issuerName: parsed.issuer_name,
      issuedAt: parsed.issued_at,
      extractionMethod: parsed.method || "ai",
    });
  } catch (e) {
    console.error("RH invoice extraction:", e?.code || "error");
    return respond({ error: "Não foi possível analisar automaticamente esta nota." }, 503);
  }
}
