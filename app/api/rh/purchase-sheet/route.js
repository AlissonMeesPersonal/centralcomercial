import ExcelJS from "exceljs";
import { rhContext, respond, unitAuthorized } from "../../../../lib/rh-classes";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const clean = (x, max = 200) =>
  String(x ?? "")
    .trim()
    .replace(/[\u0000-\u001f]/g, " ")
    .slice(0, max);
const dateOK = (s) => {
  if (typeof s !== "string" || !/^20\d\d-\d\d-\d\d$/.test(s)) return false;
  const d = new Date(s + "T12:00:00Z");
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === s;
};
const slug = (s) =>
  clean(s)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 80);
const edge = { style: "thin", color: { argb: "FFCBD1D8" } };
export async function POST(req) {
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== new URL(req.url).origin)
      return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext();
    if (ctx.error) return ctx.error;
    const body = await req.json();
    if (JSON.stringify(body).length > 35000)
      return respond({ error: "Solicitação muito extensa." }, 413);
    const unitId = clean(body.unitId, 180),
      requester = clean(body.requester, 130),
      requestDate = clean(body.requestDate, 10),
      notes = clean(body.notes, 1500);
    if (!(await unitAuthorized(ctx, unitId)))
      return respond({ error: "Unidade não autorizada." }, 403);
    if (!requester || !dateOK(requestDate))
      return respond({ error: "Informe solicitante e data válida." }, 422);
    const rows = body.items;
    if (!Array.isArray(rows) || !rows.length || rows.length > 50)
      return respond({ error: "Informe de 1 a 50 produtos." }, 422);
    const items = [];
    for (const p of rows) {
      const description = clean(p.description, 250),
        quantity = Number(p.quantity),
        rep = clean(p.category, 100),
        link = clean(p.link, 1000),
        price =
          p.unitPrice === "" || p.unitPrice === null || p.unitPrice === undefined
            ? null
            : Number(p.unitPrice);
      if (
        !description ||
        !Number.isFinite(quantity) ||
        quantity <= 0 ||
        quantity > 100000 ||
        (!Number.isInteger(quantity) && quantity.toString().split(".")[1]?.length > 3)
      )
        return respond({ error: "Revise a descrição e a quantidade dos produtos." }, 422);
      if (price !== null && (!Number.isFinite(price) || price < 0 || price > 10000000))
        return respond({ error: "Preço unitário inválido." }, 422);
      if (link && !/^https?:\/\//i.test(link))
        return respond({ error: "O link do produto deve começar com http:// ou https://." }, 422);
      items.push({ description, quantity, rep, link, price });
    }
    const unitRows = await ctx.sql.query(
      "SELECT name FROM (SELECT id,payload->>'name' AS name FROM cc_unit_seed UNION SELECT id,payload->>'name' AS name FROM cc_unit_records) u WHERE id=$1 LIMIT 1",
      [unitId],
    );
    if (!unitRows.length) return respond({ error: "Unidade não encontrada." }, 404);
    const unitName = unitRows[0].name;
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Central Comercial 26Fit";
    workbook.created = new Date();
    const ws = workbook.addWorksheet("PRODUTO");
    ws.columns = [
      { width: 3 },
      { width: 42 },
      { width: 3 },
      { width: 14 },
      { width: 3 },
      { width: 21 },
      { width: 56 },
      { width: 17 },
      { width: 18 },
    ];
    ws.mergeCells("B3:G3");
    ws.getCell("B3").value = "SOLICITAÇÃO DE COMPRA DE PRODUTOS";
    ws.getCell("B3").font = { size: 17, bold: true, color: { argb: "FFFFFFFF" } };
    ws.getCell("B3").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF24272B" } };
    ws.getCell("B3").alignment = { vertical: "middle", horizontal: "center" };
    ws.getRow(3).height = 38;
    ws.getCell("B5").value = "UNIDADE SOLICITANTE: " + unitName.toUpperCase();
    ws.getCell("B5").font = { bold: true, size: 11 };
    ws.getCell("F5").value = "SOLICITANTE";
    ws.getCell("F5").font = { bold: true };
    ws.getCell("G5").value = requester;
    ws.getCell("H5").value = "DATA";
    ws.getCell("H5").font = { bold: true };
    ws.getCell("I5").value = new Date(requestDate + "T12:00:00Z");
    ws.getCell("I5").numFmt = "dd/mm/yyyy";
    ws.mergeCells("B7:C7");
    for (const [cell, label] of [
      ["B7", "DESCRIÇÃO DO PRODUTO"],
      ["D7", "QUANTIDADE"],
      ["F7", "REP/ INVESTIMENTO"],
      ["G7", "LINK MERCADO LIVRE / FORNECEDOR"],
      ["H7", "VALOR UNITÁRIO"],
      ["I7", "VALOR TOTAL"],
    ]) {
      const c = ws.getCell(cell);
      c.value = label;
      c.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF30343A" } };
      c.alignment = { wrapText: true, vertical: "middle", horizontal: "center" };
      c.border = { top: edge, bottom: edge, left: edge, right: edge };
    }
    ws.getRow(7).height = 36;
    const first = 8,
      last = first + Math.max(items.length, 8) - 1;
    for (let i = 0; i <= last - first; i++) {
      const r = first + i,
        item = items[i];
      ws.getRow(r).height = 25;
      if (item) {
        ws.getCell("B" + r).value = item.description;
        ws.getCell("D" + r).value = item.quantity;
        ws.getCell("F" + r).value = item.rep;
        ws.getCell("G" + r).value = item.link
          ? { text: item.link, hyperlink: item.link, tooltip: "Abrir fornecedor" }
          : "";
        ws.getCell("H" + r).value = item.price;
      }
      ws.getCell("I" + r).value = { formula: `IF(OR(D${r}="",H${r}=""),"",D${r}*H${r})` };
      for (const col of ["B", "D", "F", "G", "H", "I"]) {
        const cell = ws.getCell(col + r);
        cell.border = { top: edge, bottom: edge, left: edge, right: edge };
        cell.alignment = { vertical: "middle", wrapText: true };
        if (i % 2 === 1)
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF4F5F7" } };
      }
      ws.getCell("H" + r).numFmt = '"R$" #,##0.00';
      ws.getCell("I" + r).numFmt = '"R$" #,##0.00';
    }
    const totalRow = last + 1,
      obsRow = totalRow + 2;
    ws.getCell("H" + totalRow).value = "TOTAL";
    ws.getCell("H" + totalRow).font = { bold: true };
    ws.getCell("I" + totalRow).value = { formula: `SUM(I${first}:I${last})` };
    ws.getCell("I" + totalRow).font = { bold: true };
    ws.getCell("I" + totalRow).numFmt = '"R$" #,##0.00';
    ws.getCell("B" + obsRow).value = "Observações e justificativas";
    ws.getCell("B" + obsRow).font = { bold: true };
    ws.mergeCells(`B${obsRow + 1}:I${obsRow + 5}`);
    ws.getCell("B" + (obsRow + 1)).value = notes || "Sem observações adicionais.";
    ws.getCell("B" + (obsRow + 1)).alignment = { vertical: "top", wrapText: true };
    ws.getCell("B" + (obsRow + 1)).border = { top: edge, bottom: edge, left: edge, right: edge };
    ws.pageSetup = {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      printArea: `B3:I${obsRow + 5}`,
    };
    ws.views = [{ state: "frozen", ySplit: 7 }];
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const filename = "solicitacao_compras_" + slug(unitName) + "_" + requestDate + ".xlsx";
    return new Response(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="' + filename + '"',
        "Content-Length": String(buffer.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        Vary: "Cookie",
      },
    });
  } catch (e) {
    console.error("RH purchase worksheet:", e?.code || e?.message || "error");
    return respond({ error: "Não foi possível gerar a planilha de compras." }, 503);
  }
}
