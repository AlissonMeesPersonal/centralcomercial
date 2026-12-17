// Leitor gratuito de NFS-e. Não registra conteúdo fiscal ou dados pessoais em logs.
// Os resultados são sugestões para conferência; aprovação depende do RH.
const normalized = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/[\t ]+/g, " ");

function parseMoney(raw) {
  if (!raw) return null;
  let value = String(raw)
    .replace(/R\$\s*/gi, "")
    .replace(/\s/g, "");
  if (/^-?\d{1,3}(?:\.\d{3})*,\d{2}$/.test(value))
    value = value.replace(/\./g, "").replace(",", ".");
  else if (/^\d+,\d{2}$/.test(value)) value = value.replace(",", ".");
  else if (!/^\d+(?:\.\d{2})$/.test(value)) return null;
  const number = Number(value),
    cents = Math.round(number * 100);
  return Number.isFinite(number) &&
    number > 0 &&
    cents <= 100000000 &&
    Math.abs(number * 100 - cents) < 0.01
    ? cents
    : null;
}
const numberLabel = /(?:NUMERO\s+(?:DA\s+)?NFS\s*[-–]?\s*E|NFS\s*[-–]?\s*E\s*(?:N[.º°o]|NUMERO))/i;
const totalLabels = [
  /VALOR\s+TOTAL\s+DA\s+NFS\s*[-–]?\s*E/i,
  /VALOR\s+TOTAL\s+(?:DO\s+)?SERVIC(?:O|OS)/i,
  /VALOR\s+(?:DA\s+)?OPERACAO/i,
];
const moneyRegex = /(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})\b/g;
function valueCandidates(text) {
  return [...text.matchAll(moneyRegex)].map((m) => parseMoney(m[1])).filter(Boolean);
}
function numberFromText(text) {
  const flat = normalized(text);
  const labels = [...flat.matchAll(new RegExp(numberLabel.source, "gi"))];
  const found = new Set();
  for (const m of labels) {
    const following = flat.slice(m.index + m[0].length, m.index + m[0].length + 180);
    const first = following.match(/^\s*[:#º°-]?\s*(\d{1,10})(?=\s|$|[.,;])/);
    if (first && Number(first[1]) > 0) found.add(String(Number(first[1])));
  }
  // DANFSe pode organizar cabeçalhos em colunas, valores na linha seguinte.
  for (const m of labels) {
    const segment = flat.slice(m.index, m.index + 300);
    const dps = segment.search(/NUMERO\s+DA\s+DPS/i);
    const block = dps >= 0 ? segment.slice(0, dps) : segment.slice(0, 200);
    const afterHeaders = block
      .replace(/NUMERO\s+(?:DA\s+)?NFS\s*[-–]?\s*E/gi, "")
      .replace(/COMPETENCIA(?:\s+DA\s+NFS\s*[-–]?\s*E)?/gi, "")
      .replace(/DATA\s+(?:E\s+HORA\s+)?(?:DE|DA)\s+EMISSAO(?:\s+DA\s+NFS\s*[-–]?\s*E)?/gi, "");
    const line = afterHeaders.match(/(?:^|\n)\s*(\d{1,10})(?=\s|$)/);
    if (line && Number(line[1]) > 0) found.add(String(Number(line[1])));
  }
  const footer = flat.match(
    /N[°ºo.]?\s*NFS\s*[-–]?\s*E\s*\/\s*CHAVE\s+NFS\s*[-–]?\s*E\s*\n?\s*(\d{1,10})\s*\/\s*\d{40,60}/i,
  );
  if (footer) found.add(String(Number(footer[1])));
  return found.size === 1 ? [...found][0] : null;
}
function totalFromText(text) {
  const flat = normalized(text);
  const amounts = [];
  for (const pattern of totalLabels) {
    const match = pattern.exec(flat);
    if (!match) continue;
    const end = flat.slice(match.index + match[0].length);
    const stop = end.search(
      /(?:INFORMACOES\s+COMPLEMENTARES|TOMADOR\s+DO\s+SERVICO|TRIBUTACAO\s+IBS)/i,
    );
    const near = end.slice(0, Math.min(stop < 0 ? 600 : stop, 600));
    // Linhas separadas por extração de PDF: preferência para valor próximo ao rótulo.
    const candidates = valueCandidates(near.slice(0, 200));
    if (candidates.length === 1) amounts.push(candidates[0]);
    else if (candidates.length > 1 && candidates.every((v) => v === candidates[0]))
      amounts.push(candidates[0]);
  }
  // Sem candidatos inequívocos, NÃO utilizar valores tributários ou de descrição.
  return amounts.length > 0 && amounts.every((v) => v === amounts[0]) ? amounts[0] : null;
}
export function extractNationalInvoiceText(rawText, method = "pdfjs_text") {
  const text = normalized(rawText);
  if (text.length < 40) return { value: null, reason: "Documento sem texto legível." };
  const number = numberFromText(text);
  const cents = totalFromText(text);
  if (!number || !cents)
    return {
      value: null,
      reason:
        !number && !cents
          ? "Número e valor não identificados com segurança."
          : !number
            ? "Número da NFS-e não identificado com segurança."
            : "Valor total não identificado com segurança.",
    };
  return {
    value: {
      invoice_number: number,
      total_amount: cents / 100,
      issuer_name: null,
      issued_at: null,
      warning: null,
      method,
    },
    reason: null,
  };
}
export async function extractPdfText(bytes) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    disableFontFace: true,
    useSystemFonts: true,
    isEvalSupported: false,
    verbosity: 0,
  });
  let pdf;
  try {
    pdf = await task.promise;
    const texts = [];
    for (let i = 1; i <= Math.min(pdf.numPages, 3); i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      // A ordem da extração varia entre DANFSe. Preservar quebras existentes.
      let plain = "";
      for (const item of content.items) {
        if (typeof item.str !== "string") continue;
        plain += item.str + (item.hasEOL ? "\n" : " ");
      }
      texts.push(plain);
      page.cleanup();
    }
    return texts.join("\n");
  } finally {
    if (pdf) await pdf.destroy();
    else await task.destroy();
  }
}
export async function readInvoiceLocally(bytes, mime) {
  if (mime === "application/pdf") {
    const text = await extractPdfText(bytes);
    const parsed = extractNationalInvoiceText(text, "pdfjs_text");
    return { ...parsed, kind: "pdf_text" };
  }
  if (["image/png", "image/jpeg", "image/webp"].includes(mime)) {
    let worker;
    try {
      const tesseract = await import("tesseract.js");
      worker = await tesseract.createWorker("por");
      const result = await worker.recognize(Buffer.from(bytes));
      const confidence = Number(result.data?.confidence || 0);
      if (confidence < 65)
        return {
          value: null,
          reason: "Imagem com baixa qualidade de leitura. Encaminhe para conferência do RH.",
          kind: "ocr",
        };
      return { ...extractNationalInvoiceText(result.data?.text, "tesseract_ocr"), kind: "ocr" };
    } finally {
      if (worker) await worker.terminate();
    }
  }
  return { value: null, reason: "Formato de arquivo não suportado.", kind: "unsupported" };
}
