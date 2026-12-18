import test from "node:test";
import assert from "node:assert/strict";
import { extractNationalInvoiceText } from "../lib/rh-invoice-parser.js";
import { extractInvoiceFromTsv } from "../lib/rh-invoice-layout.js";

function fixture(number, amount) {
  return `DANFSe
CHAVE DE ACESSO DA NFS-e
43227072250142916000154000000000004426110148437305
NÚMERO DA NFS-e
${number}
COMPETÊNCIA DA NFS-e
26/11/2026
NÚMERO DA DPS
29
VALOR TOTAL DA NFS-e
VALOR DA OPERAÇÃO / SERVIÇO
R$ ${amount}
Desconto Incondicionado
-
Total das Retenções (ISSQN / Federais)
-
VALOR LÍQUIDO DA NFS-e
R$ ${amount}
Total do IBS/CBS
R$ 0,00`;
}
test("reconhece as três notas reais no padrão DANFSe por texto", () => {
  for (const [number, amount] of [
    ["44", "384,00"],
    ["10", "864,00"],
    ["11", "576,00"],
  ]) {
    const result = extractNationalInvoiceText(fixture(number, amount));
    assert.equal(result.value?.invoice_number, number);
    assert.equal(result.value?.total_amount, Number(amount.replace(",", ".")));
  }
});
function tsv(rows) {
  const heading =
    "level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext";
  return [
    heading,
    ...rows.map((r, index) =>
      [5, 1, 1, 1, r[0], index + 1, r[1], r[2], Math.max(12, r[3].length * 7), 16, 93, r[3]].join(
        "\t",
      ),
    ),
  ].join("\n");
}
test("reconhece campos pela posição nas colunas do OCR", () => {
  const rows = [
    [1, 10, 100, "NÚMERO"],
    [1, 90, 100, "DA"],
    [1, 114, 100, "NFS-e"],
    [1, 400, 100, "COMPETÊNCIA"],
    [2, 10, 127, "44"],
    [2, 400, 127, "26/11/2026"],
    [3, 10, 230, "NÚMERO"],
    [3, 90, 230, "DA"],
    [3, 114, 230, "DPS"],
    [4, 10, 255, "29"],
    [5, 390, 500, "VALOR"],
    [5, 450, 500, "DA"],
    [5, 480, 500, "OPERAÇÃO"],
    [5, 560, 500, "/"],
    [5, 580, 500, "SERVIÇO"],
    [5, 800, 500, "Desconto"],
    [6, 390, 526, "R$"],
    [6, 420, 526, "384,00"],
    [6, 800, 526, "0,00"],
    [7, 390, 590, "VALOR"],
    [7, 448, 590, "LÍQUIDO"],
    [7, 520, 590, "DA"],
    [7, 550, 590, "NFS-e"],
    [8, 390, 618, "R$"],
    [8, 420, 618, "384,00"],
  ];
  const result = extractInvoiceFromTsv(tsv(rows));
  assert.equal(result.value?.invoice_number, "44");
  assert.equal(result.value?.total_amount, 384);
});
test("não confunde NFS-e com a DPS ou com chaves sem rótulo", () => {
  assert.equal(
    extractInvoiceFromTsv(
      tsv([
        [1, 10, 100, "NUMERO"],
        [1, 90, 100, "DA"],
        [1, 114, 100, "DPS"],
        [2, 10, 130, "29"],
        [3, 10, 200, "R$"],
        [3, 40, 200, "384,00"],
      ]),
    ).value,
    null,
  );
});
test("não inventa valores quando imagem é ilegível", () => {
  const result = extractNationalInvoiceText(
    "VALOR DA OPERACAO / SERVICO\nR$ ?\nNUMERO DA NFS-e\n?",
  );
  assert.equal(result.value, null);
});
