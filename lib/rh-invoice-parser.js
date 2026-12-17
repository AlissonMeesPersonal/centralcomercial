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
  // O PDF nacional tem variações de fluxo textual:
  // (A) leitura por linhas: "VALOR TOTAL", rótulos, "RETENÇÕES", só então R$ 384,00;
  // (B) leitura por coordenadas: "VALOR TOTAL" e a cifra na mesma linha.
  // Por isso localizamos o QUADRO COMPLETO até informações complementares,
  // nunca encerramos a busca no título "Total das Retenções".
  const start = t.search(/VALOR\s+TOTAL\s+DA\s+NFS[-–]?e/i);
  if (start < 0) return null;
  const tail = t.slice(start);
  const end = tail.search(/INFORMA[ÇC][ÕO]ES\s+COMPLEMENTARES|DATA\s+CIENTIFICA[ÇC][ÃA]O/i);
  if (end < 0 || end > 2400) return null;
  const section = tail.slice(0, end);

  // A DANFSe nacional contém "VALOR DA OPERAÇÃO / SERVIÇO"
  // seguido do valor, às vezes depois de todos os cabeçalhos da grade.
  if (!/VALOR\s+DA\s+OPERA[ÇC][ÃA]O\s*\/\s*SERVI[ÇC]O/i.test(section)) return null;
  const entries = [...section.matchAll(/R\$\s*([\d.]+,\d{2})/gi)]
    .map((m) => money(m[1]))
    .filter((v) => v !== null);
  // Descarta os quadros de IBS/CBS nulos. Para prevenir erro em notas
  // com impostos, só usa o valor quando TODAS as cifras positivas coincidem.
  const nonzero = entries.filter((v) => v > 0);
  if (!nonzero.length || nonzero.some((v) => v !== nonzero[0])) return null;
  const total = nonzero[0];
  // Segurança: se o fluxo contém mais de um valor positivo diferente
  // (retenções, descontos ou tributos), requer conferência do RH.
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
  // Importar a implementação interna evita o entrypoint de debug do
  // pdf-parse v1, que tenta ler arquivos de teste inexistentes no Vercel
  // quando carregado por import() em Node/Next.js (erro ENOENT).
  const imported = await import("pdf-parse/lib/pdf-parse.js");
  const parse = imported.default || imported;
  const result = await parse(pdfBytes, { max: 3 });
  return extractNationalInvoiceText(result.text);
}
