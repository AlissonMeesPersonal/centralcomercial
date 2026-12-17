// Extração de DANFSe nacional — documentos PDF com texto selecionável.
// Este leitor funciona sem serviço de IA. Não lê fotos/PDFs escaneados.
function money(value) {
  const amount = Number(String(value).replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000) return null;
  const cents = Math.round(amount * 100);
  return Math.abs(amount * 100 - cents) < 0.01 ? cents / 100 : null;
}

export function extractNationalInvoiceText(rawText) {
  const t = String(rawText || "")
    .replace(/\r/g, "\n")
    .replace(/\u00a0/g, " ");
  if (!/DANFSe|Documento Auxiliar da NFS[-–]?e/i.test(t)) return null;
  // Número fiscal no cabeçalho. Não confundir com número da DPS nem chave de 50 dígitos.
  let number = null;
  const heading = t.search(/N[ÚU]MERO\s+DA\s+NFS[-–]?e/i);
  const dps = t.search(/N[ÚU]MERO\s+DA\s+DPS/i);
  if (heading >= 0 && dps > heading) {
    const section = t.slice(heading, dps);
    // Layout texto em coluna: NÚMERO DA NFS-e \n 44 \n COMPETÊNCIA ...
    const line = section.match(/N[ÚU]MERO\s+DA\s+NFS[-–]?e\s*\n\s*(\d{1,12})(?=\s|$)/i);
    // Layout com colunas na mesma linha: cabeçalhos \n 44  26/11/2026 ...
    const compact = section.match(
      /(?:DATA\s+E\s+HORA\s+DA\s+EMISS[ÃA]O\s+DA\s+NFS[-–]?e|COMPET[ÊE]NCIA\s+DA\s+NFS[-–]?e)\s*\n\s*(\d{1,12})\s+\d{2}\/\d{2}\/\d{4}/i,
    );
    number = line?.[1] || compact?.[1] || null;
  }
  // Campo redundante impresso no rodapé do DANFSe: número + chave de acesso.
  const footer = t.match(
    /N[°ºo]\s*NFS[-–]?e\s*\/\s*CHAVE\s+NFS[-–]?e\s*\n\s*(\d{1,12})\s*\/\s*\d{40,60}/i,
  );
  if (footer) {
    if (number && Number(number) !== Number(footer[1])) return null;
    number = number || footer[1];
  }
  if (!number) return null;
  // Em DANFSe v2.0 o bloco VALOR TOTAL DA NFS-e possui uma cifra da
  // operação/serviço e deve terminar antes do quadro de retenções.
  const start = t.search(/VALOR\s+TOTAL\s+DA\s+NFS[-–]?e/i);
  const retain = t.search(/Total\s+das\s+Reten[çc][õo]es/i);
  if (start < 0 || retain <= start) return null;
  const block = t.slice(start, retain);
  const candidates = [...block.matchAll(/R\$\s*([\d.]+,\d{2})/gi)]
    .map((x) => money(x[1]))
    .filter((x) => x !== null);
  // Somente aprovar quando os valores visíveis neste bloco concordarem.
  if (!candidates.length || candidates.some((x) => x !== candidates[0])) return null;
  const total = candidates[0];
  const next = t.slice(retain, retain + 420);
  const netSection = next.match(
    /VALOR\s+L[ÍI]QUIDO\s+DA\s+NFS[-–]?e[\s\S]{0,75}?R\$\s*([\d.]+,\d{2})/i,
  );
  const net = netSection ? money(netSection[1]) : null;
  // Se o valor líquido difere (retenção), marcar para revisão.
  if (net !== null && net !== total) return null;
  return {
    invoice_number: String(Number(number)),
    total_amount: total,
    issuer_name: null,
    issued_at: null,
    warning: null,
    method: "danfse_pdf_text",
  };
}

export async function extractNationalInvoice(pdfBytes) {
  const imported = await import("pdf-parse");
  const parse = imported.default || imported;
  const result = await parse(pdfBytes, { max: 3 });
  return extractNationalInvoiceText(result.text);
}
