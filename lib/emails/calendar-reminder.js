import { APP_URL, renderVeloraMail } from "./velora-mail.mjs";

export function reminderEmail({ title, kind, startsAt, unitName, when }) {
  const date = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(startsAt));
  const heading = when === "amanha" ? "Amanhã você tem um compromisso" : "Seu compromisso é hoje";
  const label =
    kind === "prazo_demanda"
      ? "Prazo de demanda"
      : kind === "reuniao"
        ? "Reunião"
        : kind === "treinamento"
          ? "Treinamento"
          : kind === "visita"
            ? "Visita"
            : "Evento";
  return renderVeloraMail({
    department: "Gestão Comercial",
    title: heading,
    subject: "Velora One | " + (when === "amanha" ? "Lembrete para amanhã: " : "Hoje: ") + title,
    status: label,
    tone: "neutral",
    lead: "Você foi incluído(a) neste compromisso.",
    fields: [
      { label: "Compromisso", value: title },
      { label: "Quando", value: date },
      { label: "Unidade", value: unitName || "Rede" },
    ],
    actionLabel: "Abrir calendário",
    actionUrl: APP_URL + "/comercial?section=calendar",
    footer:
      "Mensagem automática. Se você não reconhece este compromisso, consulte a equipe de gestão.",
  });
}
