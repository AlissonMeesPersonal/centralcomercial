// Avisos transacionais de decisão do RH. Nunca anexar documentos médicos.
import { APP_URL, brandedSender, formatCompetence, renderVeloraMail } from "./velora-mail.mjs";
export async function notifyLeaderDecision({
  email,
  title,
  unit,
  person,
  competence,
  status,
  reason,
}) {
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "no_recipient";
  const from = brandedSender(process.env.AUTH_EMAIL_FROM);
  if (!process.env.RESEND_API_KEY || !from) return "not_configured";
  const label = status === "approved" ? "Aprovada" : "Correção solicitada";
  const mail = renderVeloraMail({
    department: "Recursos Humanos",
    title: title + " — " + label,
    subject: "Velora One | RH · " + title + " — " + label,
    status: label,
    tone: status === "approved" ? "success" : "warning",
    lead: "A solicitação enviada pela sua unidade foi analisada.",
    fields: [
      { label: "Unidade", value: unit },
      { label: "Referência", value: person },
      { label: "Competência", value: competence ? formatCompetence(competence) : "" },
    ],
    detail: reason ? { label: "Parecer do RH", value: reason } : null,
    actionLabel: "Consultar minha unidade",
    actionUrl: APP_URL + "/rh",
    footer: "Consulte informações e documentos no ambiente autenticado da Velora One.",
  });
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [email],
        ...mail,
      }),
    });
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
