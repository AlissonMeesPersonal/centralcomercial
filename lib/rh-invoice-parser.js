// DANFSe nacional — extração conservadora de PDF com texto selecionável.
// Não registrar dados fiscais, CPF/CNPJ nem conteúdo de notas nos logs.
function normal(value) {
  return String(value || "")
    .normalize("NFC")
    .replace(/\r/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[\t ]+/g, " ");
}
function centsOf(value) {
  const n = Number(String(value).replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(n) || n <= 0 || n > 1000000) return null;
  const cents = Math.round(n * 100);
  return Math.abs(n * 100 - cents) < 0.01 ? cents : null;
}
const NUM_LABEL = /N[ÚU]MERO\s+DA\s+NFS\s*[-–]?\s*e/i;
const DPS_LABEL = /N[ÚU]MERO\s+DA\s+DPS/i;
const TOTAL_LABEL = /VALOR\s+TOTAL\s+DA\s+NFS\s*[-–]?\s*e/i;
const OTHER_SECTION =
  /INFORMA[ÇC][ÕO]ES\s+COMPLEMENTARES|DATA\s+CIENTIFICA[ÇC][ÃA]O|TRIBUTA[ÇC][ÃA]O\s+IBS/i;
function getNumber(t) {
  const start = t.search(NUM_LABEL);
  if (start < 0) return null;
  const tail = t.slice(start).replace(NUM_LABEL, "");
  const dps = tail.search(DPS_LABEL);
  const heading = tail.slice(0, dps >= 0 ? dps : 400);
  // PDF text extraction may put the three column labels on one line,
  // followed by the three values on the next line.
  const candidates = heading
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  for (const line of candidates) {
    if (/^(?:COMPET[ÊE]NCIA|DATA\s+E\s+HORA|N[ÚU]MERO|\d{2}\/\d{2}\/\d{4})/i.test(line)) continue;
    const hit = line.match(/^(\d{1,12})(?=\s|$)/);
    if (hit && Number(hit[1]) > 0) return String(Number(hit[1]));
  }
  // No line structure: extract the first isolated integer in the header,
  // before the heading for the DPS, never from the access key.
  const cleaned = heading
    .replace(/COMPET[ÊE]NCIA\s+DA\s+NFS\s*[-–]?\s*e/gi, "")
    .replace(/DATA\s+E\s+HORA\s+DA\s+EMISS[ÃA]O\s+DA\s+NFS\s*[-–]?\s*e/gi, "");
  const fallback = cleaned.match(/(?:^|\s)(\d{1,12})(?=\s|$)/);
  return fallback && Number(fallback[1]) > 0 ? String(Number(fallback[1])) : null;
}
function getAmount(t) {
  const start = t.search(TOTAL_LABEL);
  if (start < 0) return null;
  const tail = t.slice(start);
  const stop = tail.search(OTHER_SECTION);
  // pdf-parse can emit a shuffled sequence of headers and values.
  // Read through the whole total/retentions/net box, but never include
  // unrelated monetary values from the service description or legal notes.
  const block = tail.slice(0, stop >= 0 ? Math.min(stop, 3200) : 1800);
  const values = [...block.matchAll(/R\$\s*([\d.]+,\d{2})/gi)]
    .map((v) => centsOf(v[1]))
    .filter((v) => v !== null);
  if (!values.length) return null;
  if (values.some((n) => n !== values[0])) return null;
  return values[0];
}
export function extractNationalInvoiceText(rawText) {
  const t = normal(rawText);
  if (!/DANFSe|Documento\s+Auxiliar\s+da\s+NFS/i.test(t)) return null;
  const number = getNumber(t),
    cents = getAmount(t);
  if (!number || !cents) return null;
  return {
    invoice_number: number,
    total_amount: cents / 100,
    issuer_name: null,
    issued_at: null,
    warning: null,
    method: "danfse_pdf_text",
  };
}
export async function extractNationalInvoice(pdfBytes) {
  // Importar a implementação diretamente evita o modo de debug do pacote.
  const imported = await import("pdf-parse/lib/pdf-parse.js");
  const parse = imported.default || imported;
  const result = await parse(pdfBytes, { max: 3 });
  const extracted = extractNationalInvoiceText(result.text);
  if (!extracted) {
    const t = normal(result.text);
    console.warn("DANFSe fields not recognized", {
      textPresent: t.length > 100,
      hasInvoiceNumber: t.search(NUM_LABEL) >= 0,
      hasTotal: t.search(TOTAL_LABEL) >= 0,
      hasCurrency: /R\$\s*[\d.]+,\d{2}/.test(t),
    });
  }
  return extracted;
}
