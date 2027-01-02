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
export async function GET() {
  try {
    const ctx = await rhContext("purchases");
    if (ctx.error) return ctx.error;
    const units = await ctx.sql.query(
      `SELECT DISTINCT ON(id) id,name FROM (
        SELECT id,payload->>'name' AS name FROM cc_unit_seed
        UNION ALL SELECT id,payload->>'name' AS name FROM cc_unit_records
      ) u WHERE name IS NOT NULL AND ($1::boolean OR EXISTS (
        SELECT 1 FROM cc_team_unit_assignments a WHERE lower(a.email)=$2 AND a.unit_id=u.id
      )) ORDER BY id,name`,
      [ctx.supervisor, ctx.access.email],
    );
    return respond({ units: units.sort((a, b) => a.name.localeCompare(b.name, "pt-BR")) });
  } catch {
    return respond({ error: "Não foi possível carregar suas unidades." }, 503);
  }
}
export async function POST(req) {
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== new URL(req.url).origin)
      return respond({ error: "Origem não autorizada." }, 403);
    const ctx = await rhContext("purchases");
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
    // Uma linha por produto, sem quadros vazios: visual compacto e pronto para impressão.
    const ws = workbook.addWorksheet("Solicitação de compras", {
      properties: { pageSetUpPr: { fitToPage: true }, defaultRowHeight: 21 },
      views: [{ showGridLines: false, state: "frozen", ySplit: 8 }],
    });
    const palette = {
      ink: "FF20282F",
      slate: "FF36414B",
      orange: "FFF28B34",
      cream: "FFFFF4E9",
      light: "FFF3F5F7",
      white: "FFFFFFFF",
      muted: "FF66747F",
      line: "FFE1E6EA",
    };
    const fill = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
    const moneyFormat = '"R$" #,##0.00';
    const money = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    ws.columns = [
      { key: "product", width: 47 },
      { key: "quantity", width: 13 },
      { key: "category", width: 22 },
      { key: "price", width: 19 },
      { key: "total", width: 20 },
      { key: "supplier", width: 24 },
    ];
    // Faixa de marca
    ws.mergeCells("A1:F1");
    const brand = ws.getCell("A1");
    brand.value = "26FIT  /  GESTÃO DE UNIDADES";
    brand.font = { name: "Aptos", size: 10, bold: true, color: { argb: palette.white } };
    brand.fill = fill(palette.ink);
    brand.alignment = { vertical: "middle", indent: 1 };
    ws.getRow(1).height = 31;
    ws.mergeCells("A2:F3");
    const heading = ws.getCell("A2");
    heading.value = "SOLICITAÇÃO DE COMPRAS";
    heading.font = { name: "Aptos Display", size: 20, bold: true, color: { argb: palette.white } };
    heading.fill = fill(palette.ink);
    heading.alignment = { vertical: "middle", indent: 1 };
    ws.getRow(2).height = 22;
    ws.getRow(3).height = 28;
    ws.mergeCells("A4:F4");
    ws.getCell("A4").fill = fill(palette.orange);
    ws.getRow(4).height = 6;

    // Metadados em duas linhas claras e proporcionais
    ws.getRow(5).height = 21;
    ws.getRow(6).height = 33;
    for (const [range, title, value] of [
      ["A5:B5", "UNIDADE SOLICITANTE", unitName],
      ["C5:D5", "SOLICITANTE", requester],
      ["E5:F5", "DATA DA SOLICITAÇÃO", requestDate.split("-").reverse().join("/")],
    ]) {
      const [from] = range.split(":");
      const [col] = from.match(/^[A-Z]+/);
      const nextRow = col === "A" ? "A6:B6" : col === "C" ? "C6:D6" : "E6:F6";
      ws.mergeCells(range);
      ws.mergeCells(nextRow);
      const label = ws.getCell(from);
      label.value = title;
      label.font = { name: "Aptos", size: 9, bold: true, color: { argb: palette.muted } };
      label.alignment = { vertical: "bottom", indent: 1 };
      label.fill = fill(palette.light);
      const info = ws.getCell(nextRow.split(":")[0]);
      info.value = value;
      info.font = { name: "Aptos", size: 11, bold: true, color: { argb: palette.ink } };
      info.fill = fill(palette.light);
      info.alignment = { vertical: "middle", indent: 1, wrapText: true };
    }
    ws.getRow(7).height = 16;
    ws.mergeCells("A7:F7");
    const caption = ws.getCell("A7");
    caption.value =
      "ITENS SOLICITADOS  •  " + items.length + (items.length === 1 ? " produto" : " produtos");
    caption.font = { name: "Aptos", bold: true, size: 9, color: { argb: palette.orange } };
    caption.alignment = { vertical: "middle", indent: 1 };

    const headerRow = 8;
    const headers = [
      "PRODUTO / DESCRIÇÃO",
      "QUANTIDADE",
      "CLASSIFICAÇÃO",
      "VALOR UNITÁRIO",
      "SUBTOTAL",
      "FORNECEDOR",
    ];
    const header = ws.getRow(headerRow);
    header.values = headers;
    header.height = 34;
    for (let c = 1; c <= 6; c++) {
      const cell = header.getCell(c);
      cell.fill = fill(palette.slate);
      cell.font = { name: "Aptos", size: 10, bold: true, color: { argb: palette.white } };
      cell.alignment = {
        vertical: "middle",
        wrapText: true,
        horizontal: c === 1 ? "left" : "center",
        indent: c === 1 ? 1 : 0,
      };
    }
    ws.autoFilter = { from: "A8", to: "F8" };

    const first = headerRow + 1;
    let estimatedTotal = 0;
    items.forEach((item, index) => {
      const r = first + index;
      const row = ws.getRow(r);
      row.height = Math.min(58, Math.max(32, Math.ceil(item.description.length / 43) * 16 + 13));
      const subtotal = item.price === null ? null : Number((item.quantity * item.price).toFixed(2));
      if (subtotal !== null) estimatedTotal += subtotal;
      row.getCell(1).value = item.description;
      row.getCell(2).value = item.quantity;
      row.getCell(3).value = item.rep || "Não informado";
      row.getCell(4).value = item.price;
      row.getCell(5).value = {
        formula: `IF(OR(B${r}="",D${r}=""),"",B${r}*D${r})`,
        result: subtotal === null ? "" : subtotal,
      };
      row.getCell(6).value = item.link
        ? { text: "Abrir produto / fornecedor", hyperlink: item.link, tooltip: item.link }
        : "—";
      for (let col = 1; col <= 6; col++) {
        const cell = row.getCell(col);
        cell.fill = fill(index % 2 ? palette.light : palette.white);
        cell.font = { name: "Aptos", size: 10, color: { argb: palette.ink }, bold: col === 1 };
        cell.alignment = {
          vertical: "middle",
          wrapText: true,
          horizontal: col === 2 ? "center" : [4, 5].includes(col) ? "right" : "left",
          indent: [1, 3, 6].includes(col) ? 1 : 0,
        };
        cell.border = { bottom: { style: "hair", color: { argb: palette.line } } };
      }
      if (item.link) {
        row.getCell(6).font = {
          name: "Aptos",
          size: 10,
          underline: true,
          color: { argb: "FF1C6699" },
        };
      }
      row.getCell(2).numFmt = "#,##0.###";
      row.getCell(4).numFmt = moneyFormat;
      row.getCell(5).numFmt = moneyFormat;
    });
    const last = first + items.length - 1;
    const totalRow = last + 1;
    const total = ws.getRow(totalRow);
    total.height = 37;
    ws.mergeCells(`A${totalRow}:D${totalRow}`);
    total.getCell(1).value = "VALOR TOTAL ESTIMADO";
    total.getCell(5).value = {
      formula: `SUM(E${first}:E${last})`,
      result: Number(estimatedTotal.toFixed(2)),
    };
    total.getCell(5).numFmt = moneyFormat;
    total.getCell(6).value = "Valores sujeitos à cotação";
    for (let c = 1; c <= 6; c++) {
      const cell = total.getCell(c);
      cell.fill = fill(palette.cream);
      cell.font = {
        name: "Aptos",
        size: c === 5 ? 14 : 10,
        bold: c !== 6,
        color: { argb: palette.ink },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: c === 5 ? "right" : "left",
        indent: c === 1 || c === 6 ? 1 : 0,
      };
    }

    let endRow = totalRow;
    if (notes) {
      const notesHead = totalRow + 2;
      ws.mergeCells(`A${notesHead}:F${notesHead}`);
      ws.getCell("A" + notesHead).value = "OBSERVAÇÕES / JUSTIFICATIVA";
      ws.getCell("A" + notesHead).font = {
        name: "Aptos",
        size: 10,
        bold: true,
        color: { argb: palette.ink },
      };
      ws.getRow(notesHead).height = 22;
      const notesRow = notesHead + 1;
      ws.mergeCells(`A${notesRow}:F${notesRow}`);
      ws.getCell("A" + notesRow).value = notes;
      ws.getCell("A" + notesRow).font = { name: "Aptos", size: 10, color: { argb: palette.slate } };
      ws.getCell("A" + notesRow).alignment = { vertical: "middle", indent: 1, wrapText: true };
      ws.getCell("A" + notesRow).fill = fill(palette.light);
      ws.getRow(notesRow).height = Math.min(
        105,
        Math.max(31, Math.ceil(notes.length / 105) * 16 + 12),
      );
      endRow = notesRow;
    }
    ws.getRow(endRow + 1).height = 14;
    ws.mergeCells(`A${endRow + 2}:F${endRow + 2}`);
    ws.getCell("A" + (endRow + 2)).value =
      "26FIT  •  CONTROLE INTERNO  |  DOCUMENTO GERADO PELA CENTRAL COMERCIAL";
    ws.getCell("A" + (endRow + 2)).font = {
      name: "Aptos",
      size: 8,
      color: { argb: palette.muted },
    };
    ws.getCell("A" + (endRow + 2)).alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(endRow + 2).height = 22;
    ws.pageSetup = {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.15, footer: 0.15 },
      printArea: `A1:F${endRow + 2}`,
    };
    ws.headerFooter.oddFooter = "&C26FIT  •  SOLICITAÇÃO DE COMPRAS";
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
