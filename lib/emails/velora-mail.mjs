// Shared, table-based transactional email design for Gmail, Outlook and mobile.
export const APP_URL = "https://veloraone.com.br";
export const emailEscape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );

// Keep the currently verified sending mailbox; change only its visible name.
export function brandedSender(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.length > 250) return "";
  if (/[\r\n]/.test(raw)) return "";
  const address = raw.match(/(?:^|<)([^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)>?$/)?.[1];
  return address ? "Velora One <" + address + ">" : "";
}

// SQL DATE values may arrive as native Date objects or date-only ISO strings.
export function dateOnlyISO(value) {
  if (value instanceof Date) {
    return Number.isFinite(value.valueOf()) ? value.toISOString().slice(0, 10) : null;
  }
  const match = typeof value === "string" && /^(\d{4}-\d{2}-\d{2})(?:$|T| )/.exec(value);
  if (!match) return null;
  const d = new Date(match[1] + "T00:00:00Z");
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === match[1]
    ? match[1]
    : null;
}
export function formatDateBR(value) {
  const iso = dateOnlyISO(value);
  return iso ? iso.split("-").reverse().join("/") : "Data não disponível";
}
export function formatCompetence(value) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(value || ""));
  return match ? match[2] + "/" + match[1] : String(value || "");
}

const statuses = {
  success: { bg: "#E8F5EC", fg: "#17633C", edge: "#308856" },
  danger: { bg: "#FDEBEA", fg: "#A3272C", edge: "#C4494B" },
  warning: { bg: "#FFF2DF", fg: "#8B480A", edge: "#D97716" },
  neutral: { bg: "#EAF1F7", fg: "#294F6A", edge: "#507D9A" },
};
function safeHttps(url) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password)
    throw new Error("Link de e-mail inválido.");
  return String(url);
}
export function renderVeloraMail({
  department = "Gestão integrada",
  title,
  subject,
  lead = "",
  status = "",
  tone = "neutral",
  fields = [],
  detail = null,
  actionLabel = "",
  actionUrl = "",
  code = "",
  showLink = false,
  footer = "Mensagem automática da Velora One. Consulte sua conta para acompanhar os detalhes.",
}) {
  const esc = emailEscape;
  const safeTitle = String(title || "Notificação");
  const mailSubject = String(subject || "Velora One | " + department + " · " + safeTitle).replace(
    /[\r\n]+/g,
    " ",
  );
  const palette = statuses[tone] || statuses.neutral;
  const url = actionUrl ? safeHttps(actionUrl) : "";
  const items = fields.filter(
    (field) => field && field.value !== undefined && field.value !== null && field.value !== "",
  );
  const rows = items
    .map(
      ({ label, value }) =>
        '<tr><td class="detail-row" style="padding:12px 16px;border-bottom:1px solid #DDE3E8;color:#18252F;font-size:15px;line-height:1.55;word-break:break-word;"><span class="muted" style="display:block;font-size:11px;font-weight:700;color:#536471;letter-spacing:.35px;text-transform:uppercase;margin-bottom:4px;">' +
        esc(label) +
        '</span><strong style="font-weight:700;">' +
        esc(value) +
        "</strong></td></tr>",
    )
    .join("");
  const detailHTML = detail?.value
    ? '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:18px;border-collapse:separate;background-color:' +
      palette.bg +
      ";border-left:4px solid " +
      palette.edge +
      ';border-radius:8px;"><tr><td style="padding:15px 16px;color:' +
      palette.fg +
      ';font-size:14px;line-height:1.65;word-break:break-word;"><strong style="display:block;font-size:12px;letter-spacing:.25px;margin-bottom:5px;">' +
      esc(detail.label) +
      "</strong>" +
      esc(detail.value).replace(/\r?\n/g, "<br>") +
      "</td></tr></table>"
    : "";
  const ctaHTML = url
    ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:25px 0 0;"><tr><td align="center" bgcolor="#FF861C" style="background-color:#FF861C;border-radius:10px;mso-padding-alt:15px 22px;"><a href="' +
      esc(url) +
      '" style="display:block;padding:15px 22px;font-size:15px;font-weight:700;color:#182027;text-decoration:none;text-align:center;">' +
      esc(actionLabel || "Acessar Velora One") +
      " &nbsp;&#8594;</a></td></tr></table>"
    : "";
  const codeHTML = code
    ? '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:22px;background-color:#F0F3F6;border:1px solid #DDE3E8;border-radius:10px;"><tr><td align="center" style="padding:20px 8px;font-size:32px;font-family:Arial,sans-serif;letter-spacing:5px;font-weight:800;color:#18252F;">' +
      esc(code) +
      "</td></tr></table>"
    : "";
  const statusHTML = status
    ? '<span style="display:inline-block;padding:7px 12px;border-radius:6px;background-color:' +
      palette.bg +
      ";color:" +
      palette.fg +
      ';font-size:12px;font-weight:700;letter-spacing:.2px;">' +
      esc(status) +
      "</span>"
    : "";
  const html =
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>' +
    esc(mailSubject) +
    "</title><style> @media (prefers-color-scheme:dark){ .email-bg{background-color:#15191E!important}.email-card,.email-body{background-color:#22282F!important;color:#F2F5F7!important}.email-title,.detail-row{color:#F2F5F7!important}.muted{color:#B8C3CC!important}.details{background-color:#2D353E!important;border-color:#485562!important}.detail-row{border-color:#485562!important}.email-footer{background-color:#1C2228!important;color:#B8C3CC!important;border-color:#485562!important}} @media(max-width:480px){.email-body{padding:23px 18px!important}.email-header{padding:19px 18px!important}.email-title{font-size:22px!important}.email-footer{padding:20px 18px!important}} </style></head>" +
    '<body class="email-bg" style="margin:0;padding:0;background-color:#EEF1F4;font-family:Arial,Helvetica,sans-serif;color:#18252F;"><div style="display:none;max-height:0;overflow:hidden;opacity:0;">' +
    esc(safeTitle + " — Velora One") +
    "</div>" +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="email-bg" style="width:100%;background-color:#EEF1F4;"><tr><td align="center" style="padding:30px 10px;">' +
    '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" class="email-card" style="width:100%;max-width:580px;background-color:#FFFFFF;border:1px solid #DDE3E8;border-radius:14px;overflow:hidden;border-collapse:separate;border-spacing:0;">' +
    '<tr><td bgcolor="#1B2128" class="email-header" style="padding:23px 28px;background-color:#1B2128;border-top:5px solid #FF861C;"><table role="presentation" cellspacing="0" cellpadding="0"><tr><td valign="middle" style="padding-right:13px;"><img src="' +
    APP_URL +
    '/velora-one-email-symbol.png" width="48" height="48" alt="Velora One" style="display:block;width:48px;height:48px;border:0;border-radius:9px;background-color:#FFFFFF;"></td><td valign="middle"><span style="font-size:22px;font-weight:800;letter-spacing:.5px;color:#FFFFFF;">VELORA <span style="color:#FF9B3B;">ONE</span></span><span style="display:block;color:#C3CCD4;font-size:12px;line-height:1.5;margin-top:3px;">' +
    esc(department) +
    "</span></td></tr></table></td></tr>" +
    '<tr><td class="email-body" style="padding:30px 28px;background-color:#FFFFFF;color:#18252F;">' +
    statusHTML +
    '<h1 class="email-title" style="font-size:25px;line-height:1.3;letter-spacing:-.4px;color:#18252F;margin:15px 0 10px;font-weight:800;">' +
    esc(safeTitle) +
    "</h1>" +
    (lead
      ? '<p class="muted" style="color:#536471;font-size:15px;line-height:1.65;margin:0 0 21px;">' +
        esc(lead) +
        "</p>"
      : "") +
    (rows
      ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="details" style="width:100%;background-color:#F5F7F9;border:1px solid #DDE3E8;border-radius:9px;border-collapse:separate;border-spacing:0;overflow:hidden;">' +
        rows +
        "</table>"
      : "") +
    detailHTML +
    codeHTML +
    ctaHTML +
    (showLink && url
      ? '<p class="muted" style="color:#536471;font-size:12px;line-height:1.6;word-break:break-all;margin:17px 0 0;">Se o botão não funcionar, copie este endereço: <br>' +
        esc(url) +
        "</p>"
      : "") +
    '</td></tr><tr><td class="email-footer" style="background-color:#F4F6F8;border-top:1px solid #DDE3E8;padding:22px 28px;color:#536471;font-size:12px;line-height:1.65;"><strong style="font-size:13px;">Velora One | Gestão Integrada</strong><p style="margin:8px 0;">' +
    esc(footer) +
    '</p><a href="' +
    APP_URL +
    '" style="color:inherit;font-weight:700;text-decoration:underline;">veloraone.com.br</a></td></tr></table>' +
    "</td></tr></table></body></html>";
  const text = [
    "Velora One | " + department,
    safeTitle,
    status,
    lead,
    ...items.map(({ label, value }) => label + ": " + value),
    detail?.value ? detail.label + ": " + detail.value : "",
    code ? "Código: " + code : "",
    url ? (actionLabel || "Acessar Velora One") + ": " + url : "",
    footer,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject: mailSubject, html, text };
}

export function vacationEmail({ event, unit, employee, start, end, reason }) {
  const submitted = event === "submitted";
  const approved = event === "approved";
  const title = submitted
    ? "Nova solicitação de férias"
    : approved
      ? "Solicitação de férias aprovada"
      : "Solicitação de férias recusada";
  return renderVeloraMail({
    department: "Recursos Humanos",
    title,
    subject: "Velora One | RH · " + title,
    status: submitted ? "Em análise" : approved ? "Aprovada" : "Recusada",
    tone: submitted ? "warning" : approved ? "success" : "danger",
    lead: submitted
      ? "Uma nova solicitação foi registrada e aguarda avaliação do RH."
      : "O RH concluiu a análise da solicitação de férias. Confira o resultado abaixo.",
    fields: [
      { label: "Unidade", value: unit },
      { label: "Colaborador", value: employee },
      { label: "Período solicitado", value: formatDateBR(start) + " até " + formatDateBR(end) },
    ],
    detail: reason ? { label: "Parecer do RH", value: reason } : null,
    actionLabel: submitted ? "Abrir Gestão de RH" : "Consultar minha unidade",
    actionUrl: APP_URL + "/rh",
    footer:
      "Mensagem automática de RH. Os detalhes e documentos permanecem disponíveis apenas no ambiente autenticado.",
  });
}
