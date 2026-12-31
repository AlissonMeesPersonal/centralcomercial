// Template transacional de autenticação Velora One.
// Layout em tabelas e CSS inline: compatível com Gmail, Outlook e celulares.
// Nunca armazene nem registre códigos, tokens ou links de autenticação.
import { renderVeloraMail } from "./velora-mail.mjs";

const options = {
  "sign-in": {
    subject: "Seu código de acesso | Velora One",
    headline: "Seu código de acesso",
    lead: "Recebemos uma solicitação para entrar na Velora One.",
    action: "Use o código abaixo para continuar com segurança.",
  },
  "email-verification": {
    subject: "Confirme seu e-mail | Velora One",
    headline: "Confirme seu e-mail",
    lead: "Seu acesso à Velora One está quase pronto.",
    action: "Digite o código abaixo para confirmar que este endereço pertence a você.",
  },
  "forget-password": {
    subject: "Recuperação de acesso | Velora One",
    headline: "Recupere seu acesso",
    lead: "Recebemos uma solicitação para recuperar o acesso à sua conta.",
    action: "Use o código abaixo para continuar a recuperação com segurança.",
  },
};

export function renderAuthEmail({
  kind = "sign-in",
  code = null,
  url = null,
  name = null,
  expiresAt = null,
} = {}) {
  const info = options[kind] || options["sign-in"];
  const isLink = !!url;
  if (!isLink && !/^[0-9]{4,10}$/.test(String(code || "")))
    throw Error("Código temporário inválido.");
  if (isLink) {
    const dest = new URL(String(url));
    if (dest.protocol !== "https:" || dest.username || dest.password)
      throw Error("Link de confirmação inválido.");
  }
  const firstName = name ? String(name).trim().split(/\s+/)[0].slice(0, 60) : "";
  const greeting = firstName ? "Olá, " + firstName + "!" : "Olá!";
  const remaining = expiresAt
    ? Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 60000)
    : null;
  const expiry =
    Number.isFinite(remaining) && remaining > 0
      ? "Este acesso expira em aproximadamente " +
        remaining +
        " minuto" +
        (remaining === 1 ? "" : "s") +
        "."
      : "Este código ou link é temporário e tem validade limitada.";
  const subject = isLink
    ? kind === "forget-password"
      ? "Redefina sua senha | Velora One"
      : kind === "email-verification"
        ? "Confirme seu e-mail | Velora One"
        : "Seu link de acesso | Velora One"
    : info.subject;
  const title = isLink
    ? kind === "forget-password"
      ? "Redefina sua senha"
      : kind === "email-verification"
        ? "Confirme seu e-mail"
        : "Acesse a Velora One"
    : info.headline;
  const intro = isLink ? "Use o botão abaixo para continuar com segurança." : info.action;
  return renderVeloraMail({
    department: "Acesso seguro",
    title,
    subject,
    status: "Verificação de segurança",
    tone: "neutral",
    lead: greeting + " " + info.lead + " " + intro,
    detail: { label: "Prazo de segurança", value: expiry },
    code: isLink ? "" : String(code),
    actionUrl: isLink ? String(url) : "",
    actionLabel:
      kind === "forget-password"
        ? "Redefinir minha senha"
        : kind === "email-verification"
          ? "Confirmar meu e-mail"
          : "Entrar na Velora One",
    showLink: isLink,
    footer:
      "Se você não solicitou esta ação, ignore a mensagem. Nunca compartilhe códigos ou links de acesso, nem mesmo com colaboradores da Velora One.",
  });
}
