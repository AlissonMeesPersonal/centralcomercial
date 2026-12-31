import ExcelJS from "exceljs";

export const QUOTE_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const QUOTE_MAX_BYTES = 64 * 1024;
export class QuoteInputError extends Error {}

function fail(message) {
  throw new QuoteInputError(message);
}
function string(value, max, label, required = false) {
  if (value === undefined || value === null) value = "";
  if (typeof value !== "string") fail(label + " inválido.");
  const normalized = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").trim();
  if (normalized.length > max || (required && !normalized))
    fail(label + ": confira o preenchimento.");
  return normalized;
}
const isObject = (value) => value && typeof value === "object" && !Array.isArray(value);
function amount(value) {
  if (value === "" || value === null || value === undefined) return null;
  if (
    typeof value !== "number" &&
    (typeof value !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(value))
  )
    fail("Informe valores monetários válidos, com até dois centavos.");
  const n = Number(value);
  if (
    !Number.isFinite(n) ||
    n < 0 ||
    n > 100000000 ||
    Math.abs(n * 100 - Math.round(n * 100)) > 0.00001
  )
    fail("Informe valores monetários válidos.");
  return Math.round(n * 100) / 100;
}

export function validateQuoteRequest(body) {
  if (!isObject(body)) fail("Solicitação inválida.");
  const unitId = string(body.unitId, 180, "Unidade", true);
  if (!/^[\w-]{6,180}$/.test(unitId)) fail("Unidade inválida.");
  const requestDate = string(body.requestDate, 10, "Data", true);
  const d = new Date(requestDate + "T00:00:00Z");
  if (
    !/^20\d{2}-\d{2}-\d{2}$/.test(requestDate) ||
    !Number.isFinite(d.valueOf()) ||
    d.toISOString().slice(0, 10) !== requestDate
  )
    fail("Data inválida.");
  const urgency = string(body.urgency, 30, "Prioridade", true);
  if (!["baixa", "normal", "alta", "urgente"].includes(urgency)) fail("Prioridade inválida.");
  if (!Array.isArray(body.quotes) || body.quotes.length < 1 || body.quotes.length > 15)
    fail("Informe de 1 a 15 orçamentos.");
  const quotes = body.quotes.map((q) => {
    if (!isObject(q)) fail("Orçamento inválido.");
    const link = string(q.link, 900, "Link");
    if (link) {
      let url;
      try {
        url = new URL(link);
      } catch {
        fail("Link inválido.");
      }
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password)
        fail("Use um link HTTP ou HTTPS válido.");
    }
    return {
      supplier: string(q.supplier, 180, "Prestador", true),
      price: amount(q.price),
      description: string(q.description, 450, "Detalhamento", true),
      contact: string(q.contact, 150, "Contato"),
      eta: string(q.eta, 150, "Prazo"),
      warranty: string(q.warranty, 160, "Garantia"),
      link,
    };
  });
  return {
    unitId,
    requestDate,
    urgency,
    quotes,
    requester: string(body.requester, 130, "Solicitante", true),
    reference: string(body.reference, 55, "Número do orçamento"),
    equipment: string(body.equipment, 160, "Equipamento / serviço", true),
    location: string(body.location, 150, "Local"),
    problem: string(body.problem, 1800, "Descrição do problema", true),
    notes: string(body.notes, 1800, "Observações"),
  };
}

export function quoteFilename(unitName, requestDate) {
  const slug =
    String(unitName || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 75) || "unidade";
  return "orcamentos_manutencao_" + slug + "_" + requestDate + ".xlsx";
}

const colors = {
  dark: "FF20282F",
  orange: "FFF28B34",
  light: "FFF4F5F6",
  muted: "FF53616C",
  white: "FFFFFFFF",
  cream: "FFFFEEDC",
  border: "FFD7DDE2",
  green: "FF276E4A",
};
const fill = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const moneyFmt = '"R$" #,##0.00';
const heightFor = (text, chars, min = 30) =>
  Math.min(
    409,
    Math.max(
      min,
      String(text || "")
        .split("\n")
        .reduce((total, line) => total + Math.max(1, Math.ceil(line.length / chars)), 0) *
        15 +
        13,
    ),
  );

export function createQuoteWorkbook(input, unitName) {
  const book = new ExcelJS.Workbook();
  book.creator = "Velora One";
  book.calcProperties.fullCalcOnLoad = true;
  const ws = book.addWorksheet("ORÇAMENTOS", {
    views: [{ showGridLines: false }],
    properties: { defaultRowHeight: 22 },
  });
  ws.columns = [{ width: 34 }, { width: 21 }, { width: 77 }];
  const border = { style: "thin", color: { argb: colors.border } };
  function cell(address, value, opts = {}) {
    const c = ws.getCell(address);
    c.value = value;
    c.font = {
      name: "Aptos",
      size: opts.size || 11,
      bold: !!opts.bold,
      color: { argb: opts.color || colors.dark },
    };
    c.fill = fill(opts.bg || colors.white);
    c.alignment = {
      vertical: "middle",
      horizontal: opts.align || "left",
      wrapText: true,
      indent: opts.align === "center" ? 0 : 1,
    };
    c.border = { bottom: border, right: border, left: border, top: border };
    return c;
  }
  function merged(row, value, opts = {}, height = 24) {
    ws.mergeCells("A" + row + ":C" + row);
    cell("A" + row, value, opts);
    ws.getRow(row).height = height;
  }
  function bar(row, value) {
    merged(row, value, { bg: colors.dark, color: colors.white, bold: true }, 24);
  }
  merged(
    1,
    "VELORA ONE  |  GESTÃO DA UNIDADE",
    { bg: colors.dark, color: colors.white, bold: true, size: 10 },
    24,
  );
  merged(
    2,
    "PLANILHA ORÇAMENTÁRIA DE MANUTENÇÃO",
    { bg: colors.dark, color: colors.white, bold: true, size: 18, align: "center" },
    36,
  );
  merged(
    3,
    "ORÇAMENTO Nº: " + (input.reference || "________________"),
    { bg: colors.cream, bold: true },
    27,
  );

  // Same main fields as the provided model; no actual vendor or client data in the template.
  for (const [col, label] of [
    ["A", "UNIDADE"],
    ["B", "DATA"],
    ["C", "NOME / SOLICITANTE"],
  ])
    cell(col + "4", label, { bg: colors.light, bold: true, color: colors.muted });
  cell("A5", unitName, { bold: true });
  cell("B5", new Date(input.requestDate + "T00:00:00Z"), { align: "center" }).numFmt = "dd/mm/yyyy";
  cell("C5", input.requester, { bold: true });
  ws.getRow(5).height = Math.max(heightFor(unitName, 30), heightFor(input.requester, 68));
  bar(7, "DESCRIÇÃO");
  const description = [
    input.equipment,
    input.location && "Local: " + input.location,
    "Prioridade: " + input.urgency.toUpperCase(),
    input.problem,
  ]
    .filter(Boolean)
    .join("\n");
  merged(8, description, {}, heightFor(description, 105, 70));
  for (const [col, label] of [
    ["A", "PRESTADOR"],
    ["B", "VALOR"],
    ["C", "DETALHAMENTO"],
  ])
    cell(col + "10", label, { bg: colors.dark, color: colors.white, bold: true, align: "center" });
  ws.getRow(10).height = 27;
  const first = 11;
  const slotCount = Math.max(5, input.quotes.length);
  const last = first + slotCount - 1;
  for (let i = 0; i < slotCount; i++) {
    const row = first + i;
    const q = input.quotes[i];
    const bg = i % 2 ? colors.light : colors.white;
    const detail = q
      ? [
          q.description,
          q.contact && "Contato: " + q.contact,
          q.eta && "Prazo: " + q.eta,
          q.warranty && "Garantia: " + q.warranty,
          q.link && "Link: " + q.link,
        ]
          .filter(Boolean)
          .join("\n")
      : "";
    cell("A" + row, q?.supplier || null, { bold: true, bg });
    cell("B" + row, q?.price ?? null, { bg, align: "right" }).numFmt = moneyFmt;
    // No formula from user input. An HTTP(S) link is optional, with its validated URL.
    cell("C" + row, q?.link ? { text: detail, hyperlink: q.link } : detail || null, { bg });
    ws.getRow(row).height = Math.max(heightFor(q?.supplier, 28, 32), heightFor(detail, 66, 32));
  }
  const prices = input.quotes.map((q) => q.price).filter((v) => v !== null);
  cell("A" + (last + 1), "MENOR VALOR INFORMADO", { bold: true, bg: colors.cream });
  const formula = {
    formula: "IF(COUNT(B" + first + ":B" + last + ')=0,"",MIN(B' + first + ":B" + last + "))",
  };
  if (prices.length) formula.result = Math.min(...prices);
  cell("B" + (last + 1), formula, { bold: true, bg: colors.cream, align: "right" }).numFmt =
    moneyFmt;
  cell("C" + (last + 1), "Referência para avaliação — não representa aprovação.", {
    bg: colors.cream,
  });
  ws.getRow(last + 1).height = 29;

  bar(last + 3, "OBSERVAÇÕES");
  merged(last + 4, input.notes || null, {}, heightFor(input.notes, 105, 60));
  bar(last + 6, "APROVAÇÃO / ACOMPANHAMENTO");
  for (const [offset, labels] of [
    [7, ["PRESTADOR APROVADO", "DATA DA APROVAÇÃO", "APROVADO POR"]],
    [9, ["INÍCIO", "CONCLUSÃO", "DATA DO PAGAMENTO"]],
  ]) {
    for (let i = 0; i < 3; i++) {
      const col = ["A", "B", "C"][i];
      cell(col + (last + offset), labels[i], {
        bg: colors.light,
        color: colors.muted,
        bold: true,
        size: 10,
      });
      const blank = cell(col + (last + offset + 1), null);
      if (offset === 9 || (offset === 7 && i === 1)) blank.numFmt = "dd/mm/yyyy";
    }
    ws.getRow(last + offset + 1).height = 28;
  }
  merged(
    last + 11,
    "ORDEM DE PAGAMENTO Nº: ______________________________",
    { bg: colors.light, bold: true },
    28,
  );
  merged(
    last + 12,
    "VELORA ONE  •  ORÇAMENTOS PARA AVALIAÇÃO — NÃO AUTORIZA DESPESAS",
    { color: colors.muted, size: 9, align: "center" },
    24,
  );
  ws.pageSetup = {
    paperSize: 9,
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: { left: 0.3, right: 0.3, top: 0.35, bottom: 0.35, header: 0.15, footer: 0.15 },
    printArea: "A1:C" + (last + 12),
  };
  return book;
}
