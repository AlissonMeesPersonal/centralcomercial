import ExcelJS from "exceljs";
import { respond, validCompetence } from "../../../../../lib/rh-classes";
import { utilityContext, utilityUnits } from "../../../../../lib/utility-access";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req) {
  try {
    const ctx = await utilityContext();
    if (ctx.error) return ctx.error;
    if (!ctx.supervisor)
      return respond({ error: "Exportação exclusiva da Coordenação Regional." }, 403);
    const month = new URL(req.url).searchParams.get("month");
    if (!validCompetence(month)) return respond({ error: "Mês inválido." }, 422);
    const ids = (await utilityUnits(ctx)).map((unit) => unit.id);
    const records = await ctx.sql.query(
      `SELECT m.id AS meter_id,m.unit_id,m.kind,m.label,m.tariff_per_unit,
    COALESCE(u.name,m.unit_id) AS unit_name,
    r.measured_on::text AS measured_on,r.value::text AS value,r.submitted_by,r.id AS reading_id
    FROM cc_rh_utility_meters m
    LEFT JOIN LATERAL (
      SELECT name FROM (
        SELECT id,payload->>'name' AS name FROM cc_unit_seed
        UNION SELECT id,payload->>'name' AS name FROM cc_unit_records
      ) t WHERE t.id=m.unit_id LIMIT 1
    ) u ON true
    LEFT JOIN cc_rh_utility_readings r ON r.meter_id=m.id AND
      r.measured_on>=($1||'-01')::date AND
      r.measured_on<(($1||'-01')::date+INTERVAL '1 month')
    WHERE m.unit_id=ANY($2::text[])
    ORDER BY unit_name,m.kind,m.label,r.measured_on`,
      [month, ids],
    );
    const prior = await ctx.sql.query(
      `SELECT m.id AS meter_id,x.value::text AS value
    FROM cc_rh_utility_meters m JOIN LATERAL (
     SELECT value FROM cc_rh_utility_readings
     WHERE meter_id=m.id AND measured_on<($1||'-01')::date
     ORDER BY measured_on DESC LIMIT 1
    ) x ON true WHERE m.unit_id=ANY($2::text[])`,
      [month, ids],
    );
    const previous = new Map(prior.map((x) => [x.meter_id, Number(x.value)]));
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Velora One";
    const ws = workbook.addWorksheet("Leituras", { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = [
      { header: "Unidade", key: "unit", width: 28 },
      { header: "Tipo", key: "type", width: 15 },
      { header: "Medidor", key: "meter", width: 22 },
      { header: "Data da leitura", key: "date", width: 20 },
      { header: "Leitura", key: "reading", width: 17 },
      { header: "Leitura anterior", key: "previous", width: 21 },
      { header: "Consumo no intervalo", key: "consumption", width: 23 },
      { header: "Tarifa unitária (R$)", key: "tariff", width: 22 },
      { header: "Custo estimado (R$)", key: "estimated", width: 24 },
      { header: "Enviado por", key: "user", width: 32 },
      { header: "ID da evidência", key: "evidence", width: 38 },
    ];
    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF253039" } };
    ws.autoFilter = { from: "A1", to: "K1" };
    for (const r of records) {
      if (!r.reading_id) continue;
      const value = Number(r.value),
        old = previous.get(r.meter_id);
      const delta = old === undefined ? null : value >= old ? value - old : null;
      const tariff =
        r.kind === "electricity" && r.tariff_per_unit !== null ? Number(r.tariff_per_unit) : null;
      ws.addRow({
        unit: r.unit_name,
        type: r.kind === "water" ? "Água" : "Energia",
        meter: r.label,
        date: r.measured_on,
        reading: value,
        previous: old ?? null,
        consumption: delta,
        tariff,
        estimated:
          delta !== null && tariff !== null ? Math.round(delta * tariff * 100) / 100 : null,
        user: r.submitted_by,
        evidence: r.reading_id,
      });
      previous.set(r.meter_id, value);
    }
    ws.getColumn(5).numFmt = "#,##0.000";
    ws.getColumn(6).numFmt = "#,##0.000";
    ws.getColumn(7).numFmt = "#,##0.000";
    ws.getColumn(8).numFmt = '"R$" #,##0.0000';
    ws.getColumn(9).numFmt = '"R$" #,##0.00';
    const sheet = workbook.addWorksheet("Orientações");
    sheet.getCell("A1").value = "Controle de água e energia | 26Fit";
    sheet.getCell("A2").value = "Competência: " + month;
    sheet.getCell("A4").value = "Consumo = diferença entre duas leituras válidas do mesmo medidor.";
    sheet.getCell("A5").value = "Leitura ausente não é tratada como zero.";
    sheet.getCell("A6").value =
      "Diferença negativa (troca/zeragem de medidor) fica sem cálculo para conferência.";
    sheet.getCell("A7").value =
      "Custo estimado é apenas referência: não substitui valor da fatura da concessionária.";
    sheet.getColumn(1).width = 100;
    const file = Buffer.from(await workbook.xlsx.writeBuffer());
    return new Response(file, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="leituras_agua_luz_' + month + '.xlsx"',
        "Content-Length": String(file.length),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        Vary: "Cookie",
      },
    });
  } catch (e) {
    console.error("RH utilities export:", e?.code || "error");
    return respond({ error: "Não foi possível gerar a planilha." }, 503);
  }
}
