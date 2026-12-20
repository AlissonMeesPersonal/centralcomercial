// Avisos transacionais de decisão do RH. Nunca anexar documentos médicos.
const escape = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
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
  if (!process.env.RESEND_API_KEY || !process.env.AUTH_EMAIL_FROM) return "not_configured";
  const label = status === "approved" ? "Aprovada" : "Correção solicitada";
  const html = `<main style="font-family:Arial,sans-serif;max-width:620px;margin:auto;padding:28px;color:#1f2937">
    <h2 style="color:#e88736">26Fit • Gestão de RH</h2>
    <h3>${escape(title)} — ${label}</h3>
    <p>A solicitação enviada pela sua unidade foi analisada.</p>
    <p><strong>Unidade:</strong> ${escape(unit)}</p>
    <p><strong>Referência:</strong> ${escape(person)}</p>
    ${competence ? `<p><strong>Competência:</strong> ${escape(competence)}</p>` : ""}
    <p><strong>Resultado:</strong> ${escape(label)}</p>
    ${reason ? `<p><strong>Parecer do RH:</strong> ${escape(reason)}</p>` : ""}
    <p>Para conferir os detalhes, acesse a Central Comercial com sua conta.</p>
    <p><a href="https://centralcomercial-eta.vercel.app/rh">Abrir Gestão de RH</a></p>
  </main>`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.AUTH_EMAIL_FROM,
        to: [email],
        subject: "26Fit RH | " + title + " — " + label,
        html,
      }),
    });
    return res.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}
