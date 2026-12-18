// Extração por posição dos campos na imagem a partir do TSV do Tesseract.
// Não basta encontrar números soltos: o valor precisa estar abaixo do rótulo correto.
const fold = (v) =>
  String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[–—]/g, "-");
function parseBRL(value) {
  let raw = String(value || "")
    .replace(/^\s*R\$\s*/i, "")
    .replace(/\s/g, "");
  if (!/^\d{1,3}(?:\.\d{3})*,\d{2}$/.test(raw) && !/^\d+,\d{2}$/.test(raw)) return null;
  raw = raw.replace(/\./g, "").replace(",", ".");
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 && n <= 1000000 ? Math.round(n * 100) : null;
}
function parseLines(tsv) {
  if (typeof tsv !== "string" || tsv.length > 600000) return [];
  const groups = new Map();
  for (const row of tsv.split(/\r?\n/).slice(1, 25000)) {
    const a = row.split("\t");
    if (a.length < 12 || a[0] !== "5") continue;
    const conf = Number(a[10]),
      word = a.slice(11).join("\t").trim();
    const x = Number(a[6]),
      y = Number(a[7]),
      w = Number(a[8]),
      h = Number(a[9]);
    if (!word || ![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0 || conf < 15) continue;
    const key = a.slice(1, 5).join(":");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ text: word, x, y, w, h });
  }
  return [...groups.values()]
    .map((words) => {
      words.sort((a, b) => a.x - b.x);
      const text = words.map((w) => fold(w.text)).join(" ");
      return {
        words,
        text,
        x: Math.min(...words.map((w) => w.x)),
        y: Math.min(...words.map((w) => w.y)),
        bottom: Math.max(...words.map((w) => w.y + w.h)),
        maxX: Math.max(...words.map((w) => w.x + w.w)),
        font: Math.max(8, Math.min(60, words.reduce((s, w) => s + w.h, 0) / words.length)),
      };
    })
    .sort((a, b) => a.y - b.y || a.x - b.x);
}
function matchLabel(line, pattern) {
  const m = pattern.exec(line.text);
  if (!m) return null;
  // Use text character offsets to locate the word representing the label.
  const index = m.index;
  let char = 0,
    first = line.words[0];
  for (const w of line.words) {
    if (char + w.text.length >= index) {
      first = w;
      break;
    }
    char += fold(w.text).length + 1;
  }
  return {
    ...line,
    labelX: first.x,
    labelBottom: Math.max(
      ...line.words.filter((w) => w.x >= first.x && w.x < first.x + 330).map((w) => w.y + w.h),
      line.bottom,
    ),
  };
}
function candidates(lines, anchor, kind) {
  const found = [];
  const startY = anchor.labelBottom - 0.2 * anchor.font;
  const maxY = anchor.labelBottom + 5.5 * anchor.font;
  const tolerance = kind === "number" ? 1.25 * anchor.font : 2.3 * anchor.font;
  const maxDx =
    kind === "number" ? Math.max(180, anchor.font * 13) : Math.max(220, anchor.font * 16);
  for (const l of lines) {
    if (l.y < startY || l.y > maxY) continue;
    for (let i = 0; i < l.words.length; i++) {
      const w = l.words[i];
      if (w.x < anchor.labelX - tolerance || w.x > anchor.labelX + maxDx) continue;
      let value = null;
      if (kind === "number" && /^\d{1,10}$/.test(w.text) && Number(w.text) > 0)
        value = String(Number(w.text));
      if (kind === "money") {
        value = parseBRL(w.text);
        if (
          value === null &&
          i + 1 < l.words.length &&
          l.words[i + 1].x - w.x - w.w < 2 * anchor.font
        ) {
          value = parseBRL(w.text + l.words[i + 1].text);
        }
      }
      if (value !== null) {
        const deltaX = Math.abs(w.x - anchor.labelX);
        const deltaY = Math.max(0, w.y - anchor.labelBottom);
        found.push({ value, score: deltaX + deltaY * 1.5, y: w.y, x: w.x });
      }
    }
  }
  return found.sort((a, b) => a.score - b.score);
}
const INVOICE = /NUMER[O0]\s+(?:DA\s+)?NFS\s*[- ]?\s*E\b/i;
const AMOUNT = /VALOR\s+(?:DA\s+)?OPERAC[AO0]+\s*\/?\s*SERVIC[O0]S?\b/i;
const NET = /VALOR\s+LIQUID[O0]\s+DA\s+NFS\s*[- ]?\s*E\b/i;
export function extractInvoiceFromTsv(tsv) {
  const lines = parseLines(tsv);
  if (!lines.length) return { value: null, reason: "OCR não retornou posições legíveis." };
  const numberAnchors = lines.map((l) => matchLabel(l, INVOICE)).filter(Boolean);
  const amountAnchors = lines.map((l) => matchLabel(l, AMOUNT)).filter(Boolean);
  const netAnchors = lines.map((l) => matchLabel(l, NET)).filter(Boolean);
  const numHits = numberAnchors.flatMap((a) => candidates(lines, a, "number"));
  const totalHits = amountAnchors.flatMap((a) => candidates(lines, a, "money"));
  const netHits = netAnchors.flatMap((a) => candidates(lines, a, "money"));
  // Number and amount must be tied to their own labels. Reject close conflicts.
  const bestN = numHits[0],
    bestT = totalHits[0];
  const number =
    bestN && !numHits.some((c) => c.value !== bestN.value && c.score <= bestN.score + 22)
      ? bestN.value
      : null;
  const amount =
    bestT && !totalHits.some((c) => c.value !== bestT.value && c.score <= bestT.score + 22)
      ? bestT.value
      : null;
  if (!number || !amount)
    return {
      value: null,
      reason:
        !number && !amount
          ? "Número e valor não foram localizados junto aos rótulos da nota."
          : !number
            ? "Número da NFS-e não reconhecido junto ao cabeçalho."
            : "Valor do serviço não reconhecido no quadro de totais.",
    };
  // Different liquid values may indicate withholding and require review, not substitution.
  const liquid = netHits[0]?.value;
  const warning =
    liquid && liquid !== amount
      ? "O valor líquido difere do valor do serviço. Confira as retenções."
      : null;
  return {
    value: {
      invoice_number: String(number),
      total_amount: amount / 100,
      issuer_name: null,
      issued_at: null,
      warning,
      method: "tesseract_layout",
    },
    reason: null,
  };
}
