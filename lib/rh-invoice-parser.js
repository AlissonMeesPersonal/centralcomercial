import { extractInvoiceFromTsv } from "./rh-invoice-layout.js";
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
// OCR frequentemente mistura as colunas do DANFSe. Procuramos o campo
// por rótulo e o dado imediatamente abaixo/à direita, sem ler a DPS ou a chave.
function numberFromText(text) {
  const t = normalized(text).replace(/\r/g, "\n");
  const lineList = t
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
  const label = new RegExp(numberLabel.source, "i");
  const results = new Set();
  for (let i = 0; i < lineList.length; i++) {
    const line = lineList[i];
    const match = label.exec(line);
    if (!match) continue;
    const after = line.slice(match.index + match[0].length);
    const same = after.match(/^\s*[:#º°-]*\s*(\d{1,10})(?![\d/])/);
    if (same && Number(same[1]) > 0) results.add(String(Number(same[1])));
    // Header organizado em colunas: valor da primeira coluna inicia a linha seguinte.
    for (let offset = 1; offset <= 2 && i + offset < lineList.length; offset++) {
      const next = lineList[i + offset];
      if (/^(NUMERO DA DPS|CHAVE DE ACESSO|EMITENTE|SITUACAO|SERIE DA DPS)/i.test(next)) break;
      const candidate = next.match(/^(\d{1,10})(?=\s|$)/);
      if (candidate && Number(candidate[1]) > 0) {
        results.add(String(Number(candidate[1])));
        break;
      }
    }
  }
  // Prefixos numéricos de datas, números de DPS e chave de acesso não são aceitos.
  const foot = t.match(
    /N[°ºo.]?\s*NFS\s*[-–]?\s*E\s*\/\s*CHAVE\s+NFS\s*[-–]?\s*E\s*\n?\s*(\d{1,10})\s*\/\s*\d{40,60}/i,
  );
  if (foot) results.add(String(Number(foot[1])));
  return results.size === 1 ? [...results][0] : null;
}
function amountAfterLabel(lines, pattern) {
  const amounts = [];
  for (let i = 0; i < lines.length; i++) {
    const found = pattern.exec(lines[i]);
    if (!found) continue;
    // O valor precisa aparecer no mesmo bloco visual, antes de uma nova seção.
    const right = lines[i].slice(found.index + found[0].length);
    const same = right.match(/^\s*(?:[:—-]\s*)?(?:R\$\s*)?([\d.]+,\d{2})\b/);
    if (same) {
      const cents = parseMoney(same[1]);
      if (cents) amounts.push(cents);
    }
    // Em muitos PDFs/imagens o rótulo aparece em uma linha e R$ na seguinte.
    for (let offset = 1; offset <= 2 && i + offset < lines.length; offset++) {
      const next = lines[i + offset].trim();
      if (/^(VALOR (?:DA|DO|TOTAL|LIQUIDO)|TOTAL DAS RETENCOES|NUMERO DA NFS)/i.test(next)) break;
      const matched = next.match(/^(?:R\$\s*)?([\d.]+,\d{2})\b/);
      if (matched) {
        const cents = parseMoney(matched[1]);
        if (cents) amounts.push(cents);
        break;
      }
    }
  }
  return amounts;
}
function totalFromText(text) {
  const t = normalized(text);
  const lines = t
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  // Rótulo mais específico do DANFSe. "Valor total da NFS-e" é apenas
  // título da seção e não contém necessariamente o valor logo abaixo.
  const service = /VALOR\s+(?:DA\s+)?OPERACAO\s*\/?\s*(?:SERVIC[O0]S?)?/i;
  const net = /VALOR\s+LIQUIDO\s+DA\s+NFS\s*[-–]?\s*E/i;
  const primary = amountAfterLabel(lines, service);
  const secondary = amountAfterLabel(lines, net);
  const unique = (list) => [...new Set(list)];
  if (unique(primary).length === 1) {
    const value = primary[0];
    // Havendo valor líquido legível e divergente, exigir conferência do RH.
    if (secondary.length && secondary.some((v) => v !== value)) return null;
    return value;
  }
  // OCR pode linearizar as colunas: aceitar valor próximo ao rótulo apenas
  // quando ele coincide com o campo líquido (confirmação independente).
  const flat = t.replace(/\n/g, " ");
  const p = service.exec(flat);
  const n = net.exec(flat);
  if (p && n) {
    const primaryRegion = flat.slice(p.index + p[0].length, p.index + p[0].length + 130);
    const netRegion = flat.slice(n.index + n[0].length, n.index + n[0].length + 100);
    const a = valueCandidates(primaryRegion).filter((v) => v > 0);
    const b = valueCandidates(netRegion).filter((v) => v > 0);
    const common = [...new Set(a.filter((v) => b.includes(v)))];
    if (common.length === 1) return common[0];
  }
  return null;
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
// Extrai texto e coordenadas de PDFs reais: as notas DANFSe têm várias
// colunas e a ordem dos itens de texto nem sempre segue a ordem visual.
async function extractPdfWithLayout(bytes) {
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
    const tsv = [
      "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext",
    ];
    let serial = 0;
    for (let i = 1; i <= Math.min(pdf.numPages, 3); i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const viewport = page.getViewport({ scale: 1 });
      let plain = "";
      for (const item of content.items) {
        if (typeof item.str !== "string") continue;
        plain += item.str + (item.hasEOL ? "\n" : " ");
        const text = item.str.trim();
        const tx = item.transform;
        if (!text || !Array.isArray(tx) || tx.length < 6) continue;
        const x = Math.max(0, Math.round(tx[4]));
        const top = Math.max(
          0,
          Math.round(viewport.height - tx[5] - Math.max(6, item.height || 10)),
        );
        const height = Math.max(6, Math.round(item.height || Math.abs(tx[3]) || 10));
        const width = Math.max(6, Math.round(item.width || text.length * height * 0.48));
        // Agrupar pelo Y (não pela ordem de leitura do PDF); páginas isoladas.
        const line = Math.round(top / 3) + 1;
        tsv.push(
          [
            "5",
            i,
            "1",
            "1",
            line,
            ++serial,
            x,
            top,
            width,
            height,
            "99",
            text.replace(/[\t\r\n]+/g, " "),
          ].join("\t"),
        );
      }
      texts.push(plain);
      page.cleanup();
    }
    return { text: texts.join("\n"), tsv: tsv.join("\n") };
  } finally {
    if (pdf) await pdf.destroy();
    else await task.destroy();
  }
}
export async function extractPdfText(bytes) {
  return (await extractPdfWithLayout(bytes)).text;
}
export async function readInvoiceLocally(bytes, mime) {
  if (mime === "application/pdf") {
    const { text, tsv } = await extractPdfWithLayout(bytes);
    const plain = extractNationalInvoiceText(text, "pdfjs_text");
    const layout = extractInvoiceFromTsv(tsv);
    if (
      plain.value &&
      layout.value &&
      (plain.value.invoice_number !== layout.value.invoice_number ||
        Math.round(plain.value.total_amount * 100) !== Math.round(layout.value.total_amount * 100))
    ) {
      return {
        value: null,
        reason: "O texto e o quadro visual do PDF apresentam dados conflitantes.",
        kind: "pdf_text",
      };
    }
    const selected = layout.value
      ? layout
      : plain.value
        ? plain
        : {
            value: null,
            reason: layout.reason || plain.reason || "Documento não identificado.",
          };
    return { ...selected, kind: "pdf_text" };
  }
  if (["image/png", "image/jpeg", "image/webp"].includes(mime)) {
    // OCR de imagem é executado no navegador: evita worker Node do
    // Tesseract incompatível com as funções serverless do Vercel.
    return {
      value: null,
      reason: "A imagem deve ser analisada pelo OCR local do navegador.",
      kind: "browser_ocr_required",
    };
  }
  return { value: null, reason: "Formato de arquivo não suportado.", kind: "unsupported" };
}
