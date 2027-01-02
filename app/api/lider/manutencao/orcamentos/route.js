import { rhContext, respond, unitAuthorized } from "../../../../../lib/rh-classes";
import {
  createQuoteWorkbook,
  quoteFilename,
  QUOTE_MAX_BYTES,
  QUOTE_MIME,
  QuoteInputError,
  validateQuoteRequest,
} from "../../../../../lib/maintenance-quotes.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function readJson(req) {
  if (Number(req.headers.get("content-length")) > QUOTE_MAX_BYTES)
    return { error: respond({ error: "Solicitação muito extensa." }, 413) };
  const reader = req.body?.getReader();
  if (!reader) return { error: respond({ error: "Solicitação inválida." }, 400) };
  const parts = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > QUOTE_MAX_BYTES) {
        await reader.cancel();
        return { error: respond({ error: "Solicitação muito extensa." }, 413) };
      }
      parts.push(value);
    }
    return { body: JSON.parse(Buffer.concat(parts).toString("utf8")) };
  } catch {
    return { error: respond({ error: "Solicitação inválida." }, 400) };
  } finally {
    reader.releaseLock();
  }
}

export async function POST(req) {
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== new URL(req.url).origin)
      return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("unit_demands", "orcamentos");
    if (ctx.error) return ctx.error;
    if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
      return respond({ error: "Formato de solicitação inválido." }, 415);
    const parsed = await readJson(req);
    if (parsed.error) return parsed.error;
    const input = validateQuoteRequest(parsed.body);
    if (!(await unitAuthorized(ctx, input.unitId)))
      return respond({ error: "Unidade não autorizada." }, 403);
    const rows = await ctx.sql.query(
      "SELECT name FROM (SELECT id,payload->>'name' AS name FROM cc_unit_seed UNION SELECT id,payload->>'name' AS name FROM cc_unit_records) u WHERE id=$1 AND name IS NOT NULL LIMIT 1",
      [input.unitId],
    );
    if (!rows.length) return respond({ error: "Unidade não encontrada." }, 404);
    const unitName = rows[0].name;
    const book = createQuoteWorkbook(input, unitName);
    const bytes = Buffer.from(await book.xlsx.writeBuffer());
    return new Response(bytes, {
      headers: {
        "Content-Type": QUOTE_MIME,
        "Content-Disposition":
          'attachment; filename="' + quoteFilename(unitName, input.requestDate) + '"',
        "Content-Length": String(bytes.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        Vary: "Cookie",
      },
    });
  } catch (e) {
    if (e instanceof QuoteInputError) return respond({ error: e.message }, 422);
    console.error("maintenance quote spreadsheet:", e?.code || "error");
    return respond({ error: "Não foi possível gerar a planilha de orçamentos." }, 503);
  }
}
