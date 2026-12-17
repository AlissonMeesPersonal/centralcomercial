// Leitura determinística da DANFSe v2.0 (padrão nacional NFS-e).
// Aceita somente campos inequivocamente identificados no PDF. PDFs de imagem
// seguem para leitura alternativa, sem suposições sobre número/valor.
export async function extractNationalInvoice(pdfBytes) {
  const imported = await import("pdf-parse");
  const parse = imported.default || imported;
  const result = await parse(pdfBytes, { max: 3 });
  const text = String(result.text || "").replace(/\r/g, "\n");
  const normalized = text.replace(/\u00a0/g, " ");
  const numberHeading = normalized.search(/N[ÚU]MERO\s+DA\s+NFS[-–]?e/i);
  const dpsHeading = normalized.search(/N[ÚU]MERO\s+DA\s+DPS/i);
  if (numberHeading < 0 || dpsHeading < numberHeading) return null;
  const numberSection = normalized.slice(numberHeading, dpsHeading);
  const numberLines = numberSection
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  // Em DANFSe v2.0: primeira linha de valores abaixo do cabeçalho
  // NÚMERO DA NFS-e / COMPETÊNCIA / DATA DE EMISSÃO.
  const rawNumber = numberLines
    .slice(1)
    .map((line) => line.match(/^(\d{1,12})(?:\s|$)/)?.[1])
    .find(Boolean);
  if (!rawNumber) return null;
  const totalHeading = normalized.search(/VALOR\s+TOTAL\s+DA\s+NFS[-–]?e/i);
  if (totalHeading < 0) return null;
  const afterTotal = normalized.slice(totalHeading);
  const end = afterTotal.search(/Total\s+das\s+Reten[çc][õo]es/i);
  if (end < 0) return null;
  const block = afterTotal.slice(0, end);
  const values = [...block.matchAll(/R\$\s*([\d.]+,\d{2})/gi)];
  // A primeira cifra que aparece nessa seção é "Valor da operação / serviço",
  // comparada ao valor líquido (se disponível), sem capturar IBS/CBS.
  if (values.length !== 1) return null;
  const monetary = values[0][1];
  const amount = Number(monetary.replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) return null;
  const amountCents = Math.round(amount * 100);
  if (Math.abs(amount * 100 - amountCents) > 0.01) return null;
  // Verificação cruzada pelo campo VALOR LÍQUIDO DA NFS-e.
  const netBlock = afterTotal.slice(end, end + 400);
  const net = netBlock.match(/R\$\s*([\d.]+,\d{2})/);
  if (net) {
    const netAmount = Number(net[1].replace(/\./g, "").replace(",", "."));
    if (Math.abs(netAmount - amount) > 0.001) return null; // Retenções: conferência humana.
  }
  return {
    invoice_number: rawNumber,
    total_amount: amountCents / 100,
    issuer_name: null,
    issued_at: null,
    warning: null,
    method: "danfse_pdf_text",
  };
}
