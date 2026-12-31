import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import {
  createQuoteWorkbook,
  validateQuoteRequest,
  quoteFilename,
  QuoteInputError,
} from "../lib/maintenance-quotes.mjs";

function request(overrides = {}) {
  return {
    unitId: "unit-test",
    requester: "Líder de teste",
    reference: "001/12-2026",
    requestDate: "2026-12-30",
    equipment: "Equipamento de teste",
    location: "Sala 1",
    problem: "Descrição de teste\nSegunda linha",
    urgency: "normal",
    notes: "Observações de teste",
    quotes: [
      { supplier: "Prestador A", price: "120.50", description: "Mão de obra" },
      {
        supplier: "Prestador B",
        price: 98.25,
        description: "Material e serviço",
        contact: "Contato de teste",
        eta: "3 dias",
        warranty: "90 dias",
        link: "https://example.test/orcamento",
      },
      { supplier: "Prestador C", price: "", description: "A consultar" },
    ],
    ...overrides,
  };
}

test("gera Excel legível com colunas do modelo, valores numéricos e aprovação em branco", async () => {
  const data = validateQuoteRequest(request());
  const buffer = await createQuoteWorkbook(data, "Unidade de teste").xlsx.writeBuffer();
  const restored = new ExcelJS.Workbook();
  await restored.xlsx.load(buffer);
  const ws = restored.getWorksheet("ORÇAMENTOS");
  assert.ok(ws);
  assert.equal(ws.getCell("A2").value, "PLANILHA ORÇAMENTÁRIA DE MANUTENÇÃO");
  assert.equal(ws.getCell("A5").value, "Unidade de teste");
  assert.equal(ws.getCell("C5").value, "Líder de teste");
  assert.equal(ws.getCell("B5").value.toISOString().slice(0, 10), "2026-12-30");
  assert.deepEqual(
    ["A10", "B10", "C10"].map((c) => ws.getCell(c).value),
    ["PRESTADOR", "VALOR", "DETALHAMENTO"],
  );
  assert.equal(ws.getCell("B11").value, 120.5);
  assert.equal(ws.getCell("B12").value, 98.25);
  assert.equal(ws.getCell("B13").value, null);
  assert.match(ws.getCell("C12").value.text, /Garantia: 90 dias/);
  assert.equal(ws.getCell("C12").value.hyperlink, "https://example.test/orcamento");
  assert.equal(ws.getCell("B16").value.result, 98.25);
  assert.match(ws.getCell("B16").value.formula, /MIN\(B11:B15\)/);
  assert.equal(ws.getCell("A23").value, null);
  assert.equal(ws.getCell("A25").value, null);
  assert.equal(ws.getCell("A19").value, "Observações de teste");
  assert.match(ws.getCell("A26").value, /ORDEM DE PAGAMENTO/);
});

test("preserva preço zero, lida com 15 prestadores e mantém observações após tabela", async () => {
  const quotes = Array.from({ length: 15 }, (_, i) => ({
    supplier: "Teste " + i,
    price: i,
    description: "Descrição",
  }));
  const book = createQuoteWorkbook(validateQuoteRequest(request({ quotes })), "Unidade");
  const file = new ExcelJS.Workbook();
  await file.xlsx.load(await book.xlsx.writeBuffer());
  const ws = file.getWorksheet("ORÇAMENTOS");
  assert.equal(ws.getCell("B11").value, 0);
  assert.equal(ws.getCell("B25").value, 14);
  assert.equal(ws.getCell("B26").result, 0);
  assert.equal(ws.getCell("A29").value, "Observações de teste");
});

test("entrada de planilha não vira fórmula e links não HTTP(S) são recusados", () => {
  const data = validateQuoteRequest(
    request({ quotes: [{ supplier: "=1+1", price: "1.20", description: "=HYPERLINK(1)" }] }),
  );
  const ws = createQuoteWorkbook(data, "Unidade").getWorksheet("ORÇAMENTOS");
  assert.equal(ws.getCell("A11").type, ExcelJS.ValueType.String);
  assert.equal(ws.getCell("C11").type, ExcelJS.ValueType.String);
  for (const link of ["file:///tmp/test", "javascript:alert(1)", "https://user:pass@example.test"])
    assert.throws(
      () =>
        validateQuoteRequest(
          request({ quotes: [{ supplier: "Teste", description: "Teste", price: "1", link }] }),
        ),
      QuoteInputError,
    );
});

test("recusa datas inválidas, valores malformados, tipos indevidos e cotações incompletas", () => {
  for (const price of ["-1", "1.111", "1e6", false, [], Infinity, 100000001]) {
    assert.throws(
      () =>
        validateQuoteRequest(
          request({ quotes: [{ supplier: "Teste", description: "Teste", price }] }),
        ),
      QuoteInputError,
    );
  }
  for (const body of [
    { requestDate: "2026-02-30" },
    { unitId: "../abc" },
    { requester: {} },
    { quotes: [null] },
    { quotes: [] },
    { quotes: [{ supplier: "", description: "Teste" }] },
    { quotes: Array.from({ length: 16 }, () => ({ supplier: "Teste", description: "Teste" })) },
  ])
    assert.throws(() => validateQuoteRequest(request(body)), QuoteInputError);
});

test("nome do arquivo seguro e fórmula com preços em branco", () => {
  assert.equal(
    quoteFilename("São João / Unidade", "2026-12-30"),
    "orcamentos_manutencao_sao_joao_unidade_2026-12-30.xlsx",
  );
  const ws = createQuoteWorkbook(
    validateQuoteRequest(
      request({ quotes: [{ supplier: "Teste", description: "Teste", price: "" }] }),
    ),
    "Unidade",
  ).getWorksheet("ORÇAMENTOS");
  assert.match(ws.getCell("B16").value.formula, /COUNT/);
  assert.equal(ws.getCell("B16").value.result, undefined);
});
