import { createHash } from "node:crypto";

import { brandedSender, renderVeloraMail } from "./velora-mail.mjs";

const roleLabel = {
  admin: "Administração",
  gestor: "Gestão comercial",
  lider: "Liderança de unidade",
  colaborador: "Equipe",
  regional: "Coordenação regional",
};

export async function sendCentralTeamInvite({
  email,
  name,
  role,
  url,
  tokenHash,
  department = "comercial",
}) {
  const apiKey = process.env.RESEND_API_KEY;
  const sender = brandedSender(process.env.AUTH_EMAIL_FROM);
  if (!apiKey || !sender) return { status: "not_configured" };
  if (
    typeof url !== "string" ||
    !/^https:\/\/(?:veloraone\.com\.br|www\.veloraone\.com\.br|centralcomercial-eta\.vercel\.app)\/convite\/[A-Za-z0-9_-]{30,80}$/.test(
      url,
    )
  )
    return { status: "invalid_link" };
  const destination =
    department === "rh"
      ? "Gestão de RH"
      : department === "regional"
        ? "Gestão regional"
        : "Gestão Comercial";
  const mail = renderVeloraMail({
    department: destination,
    title: "Você foi convidado(a)!",
    subject: "Velora One | Convite de acesso",
    status: "Convite individual",
    tone: "neutral",
    lead: "Olá, " + name + ". Você recebeu um convite para acessar a Velora One.",
    fields: [{ label: "Perfil de acesso", value: roleLabel[role] || "Equipe" }],
    detail: {
      label: "Validade: 7 dias",
      value:
        "Se já possui conta, entre com o mesmo e-mail cadastrado. Caso contrário, crie uma conta com esse e-mail.",
    },
    actionLabel: "Aceitar convite",
    actionUrl: url,
    showLink: true,
    footer:
      "Se você não reconhece este convite, ignore a mensagem. Nunca compartilhe seu link de acesso.",
  });
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
        "Idempotency-Key": "26fit-team-" + createHash("sha256").update(tokenHash).digest("hex"),
      },
      body: JSON.stringify({ from: sender, to: [email], ...mail }),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return { status: "failed", httpStatus: response.status };
    const payload = await response.json();
    return payload?.id ? { status: "accepted" } : { status: "failed" };
  } catch {
    return { status: "failed" };
  }
}
