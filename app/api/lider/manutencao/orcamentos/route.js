import ExcelJS from "exceljs";
import { rhContext, respond, unitAuthorized } from "../../../../../lib/rh-classes";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const clean = (s, n = 250) =>
  String(s ?? "")
    .trim()
    .replace(/[\u0000-\u001f]/g, " ")
    .slice(0, n);
const slug = (s) =>
  clean(s)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 75);
const fill = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const palette = {
  dark: "FF20282F",
  slate: "FF39444D",
  orange: "FFF28B34",
  light: "FFF3F5F7",
  muted: "FF65717C",
  white: "FFFFFFFF",
  cream: "FFFFF3E6",
  border: "FFE5E8EC",
  green: "FF276E4A",
};
const dateOK = (s) =>
  typeof s === "string" &&
  /^20\d\d-\d\d-\d\d$/.test(s) &&
  !Number.isNaN(new Date(s + "T12:00:00Z").valueOf()) &&
  new Date(s + "T12:00:00Z").toISOString().slice(0, 10) === s;
const moneyFmt = '"R$" #,##0.00';
function section(ws, row, label, range = "A:F") {
  ws.mergeCells(`A${row}:F${row}`);
  const c = ws.getCell(`A${row}`);
  c.value = label;
  c.fill = fill(palette.slate);
  c.font = { bold: true, size: 10, color: { argb: palette.white } };
  c.alignment = { vertical: "middle", indent: 1 };
  ws.getRow(row).height = 25;
}
export async function POST(req) {
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== new URL(req.url).origin)
      return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("unit_demands");
    if (ctx.error) return ctx.error;
    const body = await req.json();
    if (JSON.stringify(body).length > 40000)
      return respond({ error: "Solicitação muito extensa." }, 413);
    const unitId = clean(body.unitId, 180),
      requester = clean(body.requester, 130),
      requestDate = clean(body.requestDate, 10),
      equipment = clean(body.equipment, 160),
      problem = clean(body.problem, 1800),
      location = clean(body.location, 150),
      urgency = clean(body.urgency, 30),
      notes = clean(body.notes, 1800),
      reference = clean(body.reference, 55);
    if (!(await unitAuthorized(ctx, unitId)))
      return respond({ error: "Unidade não autorizada." }, 403);
    if (
      !requester ||
      !dateOK(requestDate) ||
      !equipment ||
      !problem ||
      !["baixa", "normal", "alta", "urgente"].includes(urgency)
    )
      return respond(
        { error: "Preencha responsável, data, equipamento, problema e prioridade." },
        422,
      );
    const quotes = body.quotes;
    if (!Array.isArray(quotes) || quotes.length < 1 || quotes.length > 15)
      return respond({ error: "Informe de 1 a 15 orçamentos." }, 422);
    const entries = quotes.map((q) => {
      const supplier = clean(q.supplier, 180),
        description = clean(q.description, 450),
        contact = clean(q.contact, 150),
        link = clean(q.link, 900),
        eta = clean(q.eta, 150),
        warranty = clean(q.warranty, 160),
        price =
          q.price === "" || q.price === null || q.price === undefined ? null : Number(q.price);
      return { supplier, description, contact, link, eta, warranty, price };
    });
    if (
      entries.some(
        (q) =>
          !q.supplier ||
          !q.description ||
          (q.price !== null && (!Number.isFinite(q.price) || q.price < 0 || q.price > 100000000)) ||
          (q.link && !/^https?:\/\//i.test(q.link)),
      )
    )
      return respond(
        { error: "Informe empresa, descrição do serviço, valores válidos e links HTTP(S)." },
        422,
      );
    const rows = await ctx.sql.query(
      "SELECT name FROM (SELECT id,payload->>'name' AS name FROM cc_unit_seed UNION SELECT id,payload->>'name' AS name FROM cc_unit_records) u WHERE id=$1 LIMIT 1",
      [unitId],
    );
    if (!rows.length) return respond({ error: "Unidade não encontrada." }, 404);
    const unitName = rows[0].name;
    const book = new ExcelJS.Workbook();
    book.creator = "Velora One";
    book.created = new Date();
    const ws = book.addWorksheet("Orçamentos de manutenção", {
      views: [{ state: "frozen", ySplit: 11, showGridLines: false }],
      properties: { pageSetUpPr: { fitToPage: true }, defaultRowHeight: 21 },
    });
    ws.columns = [
      { width: 29 },
      { width: 43 },
      { width: 20 },
      { width: 21 },
      { width: 20 },
      { width: 34 },
    ];
    ws.mergeCells("A1:F1");
    ws.getCell("A1").value = "VELORA ONE  /  GESTÃO DA UNIDADE";
    ws.getCell("A1").fill = fill(palette.dark);
    ws.getCell("A1").font = { name: "Aptos", size: 10, bold: true, color: { argb: palette.white } };
    ws.getCell("A1").alignment = { vertical: "middle", indent: 1 };
    ws.getRow(1).height = 27;
    ws.mergeCells("A2:F3");
    ws.getCell("A2").value = "SOLICITAÇÃO DE MANUTENÇÃO";
    ws.getCell("A2").fill = fill(palette.dark);
    ws.getCell("A2").font = {
      name: "Aptos Display",
      size: 19,
      bold: true,
      color: { argb: palette.white },
    };
    ws.getCell("A2").alignment = { vertical: "middle", indent: 1 };
    ws.getRow(2).height = 19;
    ws.getRow(3).height = 31;
    ws.mergeCells("A4:F4");
    ws.getCell("A4").fill = fill(palette.orange);
    ws.getRow(4).height = 6;
    const pairs = [
      ["A5:B5", "UNIDADE", unitName],
      ["C5:D5", "SOLICITANTE", requester],
      ["E5:F5", "DATA DA SOLICITAÇÃO", requestDate.split("-").reverse().join("/")],
      ["A7:B7", "EQUIPAMENTO / LOCAL", equipment],
      ["C7:D7", "LOCALIZAÇÃO", location || "Não informada"],
      ["E7:F7", "PRIORIDADE", urgency.toUpperCase()],
    ];
    for (const [labelRange, label, value] of pairs) {
      const [from, to] = labelRange.split(":");
      const top = Number(from.match(/\d+/)[0]);
      const a = from.replace(/\d+/, ""),
        b = to.replace(/\d+/, "");
      ws.mergeCells(labelRange);
      ws.mergeCells(`${a}${top + 1}:${b}${top + 1}`);
      const labelCell = ws.getCell(from);
      labelCell.value = label;
      labelCell.font = { name: "Aptos", size: 9, bold: true, color: { argb: palette.muted } };
      labelCell.fill = fill(palette.light);
      labelCell.alignment = { vertical: "bottom", indent: 1 };
      const valueCell = ws.getCell(`${a}${top + 1}`);
      valueCell.value = value;
      valueCell.fill = fill(palette.light);
      valueCell.font = { name: "Aptos", size: 10, bold: true, color: { argb: palette.dark } };
      valueCell.alignment = { vertical: "middle", wrapText: true, indent: 1 };
    }
    ws.getRow(5).height = 20;
    ws.getRow(6).height = 31;
    ws.getRow(7).height = 21;
    ws.getRow(8).height = 31;
    if (reference) {
      ws.getCell("E9").value = "ORÇAMENTO Nº:";
      ws.getCell("E9").font = {
        name: "Aptos",
        size: 9,
        bold: true,
        color: { argb: palette.muted },
      };
      ws.getCell("F9").value = reference;
      ws.getCell("F9").font = {
        name: "Aptos",
        size: 10,
        bold: true,
        color: { argb: palette.dark },
      };
    }
    ws.getRow(9).height = reference ? 24 : 9;
    section(ws, 10, "PROBLEMA / SERVIÇO NECESSÁRIO");
    ws.mergeCells("A11:F12");
    ws.getCell("A11").value = problem;
    ws.getCell("A11").fill = fill(palette.light);
    ws.getCell("A11").alignment = { vertical: "middle", wrapText: true, indent: 1 };
    ws.getCell("A11").font = { name: "Aptos", size: 10, color: { argb: palette.dark } };
    ws.getRow(11).height = 20;
    ws.getRow(12).height = Math.min(80, Math.max(25, Math.ceil(problem.length / 110) * 18));
    ws.getRow(13).height = 12;
    section(
      ws,
      14,
      `COTAÇÕES RECEBIDAS  •  ${entries.length} ${entries.length === 1 ? "orçamento" : "orçamentos"}`,
    );
    const headers = [
      "FORNECEDOR",
      "SERVIÇO / DESCRIÇÃO",
      "CONTATO",
      "PRAZO / GARANTIA",
      "VALOR (R$)",
      "LINK DO ORÇAMENTO",
    ];
    const head = ws.getRow(15);
    head.height = 36;
    head.values = headers;
    head.eachCell((c, index) => {
      c.fill = fill(palette.slate);
      c.font = { name: "Aptos", size: 10, bold: true, color: { argb: palette.white } };
      c.alignment = {
        vertical: "middle",
        wrapText: true,
        horizontal: index === 5 ? "right" : "left",
        indent: index === 5 ? 0 : 1,
      };
    });
    let cheapest = null,
      priced = 0;
    for (let i = 0; i < entries.length; i++) {
      const q = entries[i],
        r = i + 16;
      if (q.price !== null) {
        priced++;
        if (cheapest === null || q.price < cheapest) cheapest = q.price;
      }
      const row = ws.getRow(r);
      row.getCell(1).value = q.supplier;
      row.getCell(2).value = q.description;
      row.getCell(3).value = q.contact || "—";
      row.getCell(4).value =
        [q.eta, q.warranty ? "Garantia: " + q.warranty : ""].filter(Boolean).join("\n") || "—";
      row.getCell(5).value = q.price;
      row.getCell(5).numFmt = moneyFmt;
      row.getCell(6).value = q.link
        ? { text: "Abrir orçamento / fornecedor", hyperlink: q.link, tooltip: q.link }
        : "—";
      row.height = Math.min(
        88,
        Math.max(34, Math.ceil(q.description.length / 37) * 15 + 12, q.warranty ? 50 : 0),
      );
      row.eachCell((c, j) => {
        c.fill = fill(i % 2 ? palette.light : palette.white);
        c.font = { name: "Aptos", size: 10, color: { argb: palette.dark }, bold: j === 1 };
        c.alignment = {
          vertical: "middle",
          wrapText: true,
          horizontal: j === 5 ? "right" : "left",
          indent: j === 5 ? 0 : 1,
        };
        c.border = { bottom: { style: "hair", color: { argb: palette.border } } };
      });
      if (q.link)
        row.getCell(6).font = {
          name: "Aptos",
          size: 10,
          color: { argb: "FF1C6699" },
          underline: true,
        };
    }
    const totalRow = 16 + entries.length;
    ws.mergeCells(`A${totalRow}:D${totalRow}`);
    ws.getCell(`A${totalRow}`).value = "MENOR VALOR INFORMADO (referência para comparação)";
    ws.getCell(`E${totalRow}`).value = cheapest;
    ws.getCell(`E${totalRow}`).numFmt = moneyFmt;
    ws.getCell(`F${totalRow}`).value = priced
      ? `${priced} ${priced === 1 ? "cotação com preço" : "cotações com preço"}`
      : "Sem valores informados";
    for (let c = 1; c <= 6; c++) {
      const cell = ws.getRow(totalRow).getCell(c);
      cell.fill = fill(palette.cream);
      cell.font = {
        name: "Aptos",
        bold: c !== 6,
        size: c === 5 ? 13 : 10,
        color: { argb: palette.dark },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: c === 5 ? "right" : "left",
        indent: c === 5 ? 0 : 1,
      };
    }
    ws.getRow(totalRow).height = 36;
    let last = totalRow;
    if (notes) {
      section(ws, totalRow + 2, "OBSERVAÇÕES E JUSTIFICATIVAS");
      ws.mergeCells(`A${totalRow + 3}:F${totalRow + 3}`);
      const cell = ws.getCell(`A${totalRow + 3}`);
      cell.value = notes;
      cell.fill = fill(palette.light);
      cell.font = { name: "Aptos", size: 10, color: { argb: palette.dark } };
      cell.alignment = { vertical: "middle", wrapText: true, indent: 1 };
      ws.getRow(totalRow + 3).height = Math.min(
        90,
        Math.max(33, Math.ceil(notes.length / 105) * 17),
      );
      last = totalRow + 3;
    }
    // Segue a referência enviada: área reservada para aprovação e execução.
    // Não declara aprovação nem pagamento sem ação posterior do RH/gestão.
    const approvalRow = last + 2;
    section(ws, approvalRow, "APROVAÇÃO / ACOMPANHAMENTO (PREENCHIMENTO POSTERIOR)");
    const fields = [
      ["A" + (approvalRow + 1) + ":B" + (approvalRow + 1), "PRESTADOR APROVADO"],
      ["C" + (approvalRow + 1) + ":D" + (approvalRow + 1), "APROVADO POR"],
      ["E" + (approvalRow + 1) + ":F" + (approvalRow + 1), "DATA DA APROVAÇÃO"],
      ["A" + (approvalRow + 3) + ":B" + (approvalRow + 3), "INÍCIO DO SERVIÇO"],
      ["C" + (approvalRow + 3) + ":D" + (approvalRow + 3), "CONCLUSÃO"],
      ["E" + (approvalRow + 3) + ":F" + (approvalRow + 3), "DATA DO PAGAMENTO"],
      ["A" + (approvalRow + 5) + ":F" + (approvalRow + 5), "ORDEM DE PAGAMENTO Nº"],
    ];
    for (const [range, label] of fields) {
      ws.mergeCells(range);
      const cell = ws.getCell(range.split(":")[0]);
      cell.value = label;
      cell.font = { name: "Aptos", bold: true, size: 9, color: { argb: palette.muted } };
      cell.fill = fill(palette.light);
      cell.alignment = { indent: 1, vertical: "middle" };
      const next = Number(range.match(/\d+/)[0]) + 1;
      const cols = range.split(":").map((x) => x.match(/^[A-Z]+/)[0]);
      ws.mergeCells(`${cols[0]}${next}:${cols[1]}${next}`);
      const value = ws.getCell(`${cols[0]}${next}`);
      value.value = null;
      value.fill = fill(palette.white);
      value.border = { bottom: { style: "thin", color: { argb: palette.border } } };
    }
    for (let row = approvalRow + 1; row <= approvalRow + 6; row++) ws.getRow(row).height = 23;
    last = approvalRow + 6;
    ws.mergeCells(`A${last + 2}:F${last + 2}`);
    ws.getCell(`A${last + 2}`).value =
      "VELORA ONE  •  ORÇAMENTOS PARA AVALIAÇÃO — NÃO É AUTORIZAÇÃO DE COMPRA OU EXECUÇÃO";
    ws.getCell(`A${last + 2}`).font = { name: "Aptos", size: 9, color: { argb: palette.muted } };
    ws.getCell(`A${last + 2}`).alignment = { vertical: "middle", horizontal: "center" };
    ws.getRow(last + 2).height = 25;
    ws.pageSetup = {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.3, right: 0.3, top: 0.35, bottom: 0.35, header: 0.15, footer: 0.15 },
      printArea: `A1:F${last + 2}`,
    };
    const bytes = Buffer.from(await book.xlsx.writeBuffer());
    const filename = `orcamentos_manutencao_${slug(unitName)}_${requestDate}.xlsx`;
    return new Response(bytes, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="' + filename + '"',
        "Content-Length": String(bytes.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        Vary: "Cookie",
      },
    });
  } catch (e) {
    console.error("maintenance quote spreadsheet:", e?.code || e?.message || "error");
    return respond({ error: "Não foi possível gerar a planilha de orçamentos." }, 503);
  }
}
