import { taskScope } from "../../../../../lib/leader-tabs.mjs";
import ExcelJS from "exceljs";
import { rhContext, respond, unitAuthorized } from "../../../../../lib/rh-classes";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const simple = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 70);
export async function GET(req) {
  try {
    const ctx = await rhContext("unit_demands");
    if (ctx.error) return ctx.error;
    const params = new URL(req.url).searchParams;
    const unitId = params.get("unitId");
    const kind = params.get("type") || "all";
    if (!["all", "manutencao"].includes(kind)) return respond({ error: "Tipo inválido." }, 422);
    const scope = taskScope(ctx.access);
    if (kind === "all" ? !scope.general : !scope.maintenance)
      return respond({ error: "Exportação não autorizada." }, 403);
    if (!(await unitAuthorized(ctx, unitId)))
      return respond({ error: "Unidade não autorizada." }, 403);
    const units = await ctx.sql.query(
      "SELECT name FROM (SELECT id,payload->>'name' AS name FROM cc_unit_seed UNION SELECT id,payload->>'name' AS name FROM cc_unit_records) t WHERE id=$1 LIMIT 1",
      [unitId],
    );
    if (!units.length) return respond({ error: "Unidade não encontrada." }, 404);
    const tasks = await ctx.sql.query(
      `SELECT title,description,category,priority,status,due_on::text AS due_on,
      created_at::text AS created_at,created_by,assigned_to
    FROM cc_unit_work_tasks WHERE unit_id=$1 AND ($2='all' OR category='manutencao')
    AND (($3::boolean AND category<>'manutencao') OR ($4::boolean AND category='manutencao'))
    ORDER BY status,due_on NULLS LAST,created_at DESC LIMIT 1000`,
      [unitId, kind, scope.general, scope.maintenance],
    );
    const book = new ExcelJS.Workbook();
    book.creator = "Velora One";
    const sheet = book.addWorksheet(kind === "manutencao" ? "Manutenções" : "Demandas");
    sheet.views = [{ state: "frozen", ySplit: 5, showGridLines: false }];
    sheet.columns = [
      { width: 42 },
      { width: 50 },
      { width: 21 },
      { width: 17 },
      { width: 18 },
      { width: 18 },
      { width: 28 },
      { width: 28 },
    ];
    sheet.mergeCells("A1:H2");
    const title = sheet.getCell("A1");
    title.value = kind === "manutencao" ? "RELATÓRIO DE MANUTENÇÃO" : "RELATÓRIO DE DEMANDAS";
    title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF242A30" } };
    title.font = { size: 18, bold: true, color: { argb: "FFFFFFFF" } };
    title.alignment = { vertical: "middle", indent: 1 };
    sheet.getRow(1).height = 26;
    sheet.getRow(2).height = 24;
    sheet.mergeCells("A3:H3");
    sheet.getCell("A3").value =
      "UNIDADE: " +
      units[0].name +
      "     •     Gerado em " +
      new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
    sheet.getCell("A3").font = { bold: true, color: { argb: "FF36404A" } };
    sheet.getRow(4).height = 12;
    const headers = [
      "Demanda / Equipamento",
      "Descrição e observações",
      "Categoria",
      "Prioridade",
      "Situação",
      "Prazo",
      "Criado por",
      "Responsável",
    ];
    const header = sheet.getRow(5);
    header.values = headers;
    header.height = 34;
    header.eachCell((c) => {
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF36404A" } };
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.alignment = { wrapText: true, vertical: "middle" };
    });
    tasks.forEach((t, i) => {
      const row = sheet.addRow([
        t.title,
        t.description,
        t.category,
        t.priority,
        t.status,
        t.due_on || "",
        t.created_by,
        t.assigned_to || "",
      ]);
      row.height = Math.min(58, Math.max(29, Math.ceil(t.description.length / 65) * 15));
      row.eachCell((c) => {
        c.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: i % 2 ? "FFF3F5F7" : "FFFFFFFF" },
        };
        c.alignment = { wrapText: true, vertical: "middle" };
        c.border = { bottom: { style: "hair", color: { argb: "FFE0E4E8" } } };
      });
    });
    sheet.autoFilter = { from: "A5", to: "H5" };
    sheet.pageSetup = {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.15, footer: 0.15 },
    };
    const buffer = Buffer.from(await book.xlsx.writeBuffer());
    const filename =
      (kind === "manutencao" ? "manutencoes_" : "demandas_") + simple(units[0].name) + ".xlsx";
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
    console.error("Leader export", e?.code || "error");
    return respond({ error: "Não foi possível exportar as demandas." }, 503);
  }
}
