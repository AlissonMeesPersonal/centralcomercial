"use client";
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, X } from "lucide-react";

function saoPauloMonth() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const current = year + "-" + String(month).padStart(2, "0");
  const previous = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
  return { current, previous };
}

function pendingTeachers(result) {
  const rows = [];
  if (result.period?.status === "closed") return rows;
  for (const unit of result.units || []) {
    const state = (result.monthlyUnits || []).find((u) => u.unit_id === unit.id);
    if (state?.status === "approved") continue;
    const teachers = (result.roster || []).filter((t) => t.unit_id === unit.id);
    for (const teacher of teachers) {
      if (teacher.no_classes) continue;
      const submission = (result.submissions || []).find(
        (s) => s.teacher_id === teacher.teacher_id && s.unit_id === unit.id,
      );
      const documents = (result.documents || []).filter(
        (d) => d.teacher_id === teacher.teacher_id && d.unit_id === unit.id,
      );
      const missing = [];
      if (!documents.some((d) => d.kind === "timesheet")) missing.push("Folha-ponto");
      if (!documents.some((d) => d.kind === "invoice")) missing.push("Nota fiscal");
      if (!submission || !["submitted", "approved"].includes(submission.status))
        missing.push("Envio não finalizado");
      if (missing.length)
        rows.push({
          id: result.competence + ":" + teacher.teacher_id,
          teacher: teacher.teacher_name,
          unit: unit.name,
          competence: result.competence,
          missing,
        });
    }
  }
  return rows;
}

export default function RhLeaderClassChecklist({ onOpenClasses }) {
  const [rows, setRows] = useState([]);
  const [visible, setVisible] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    const { current, previous } = saoPauloMonth();
    Promise.all(
      [previous, current].map(async (competence) => {
        const response = await fetch(
          "/api/rh/classes/closing?competence=" + encodeURIComponent(competence),
          { credentials: "same-origin", cache: "no-store" },
        );
        if (!response.ok) return [];
        return pendingTeachers(await response.json());
      }),
    )
      .then((groups) => {
        if (!live) return;
        const items = groups.flat();
        setRows(items);
        setVisible(items.length > 0);
      })
      .catch(() => {})
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, []);

  if (loading || !rows.length) return null;
  return (
    <>
      {!visible && (
        <button
          type="button"
          className="btn secondary"
          onClick={() => setVisible(true)}
          style={{ marginBottom: 12 }}
        >
          <ClipboardCheck size={16} /> Pendências das aulas coletivas ({rows.length})
        </button>
      )}
      {visible && (
        <div
          role="presentation"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(8,15,24,.65)",
            display: "grid",
            placeItems: "center",
            padding: 16,
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="rh-checklist-heading"
            style={{
              background: "#fff",
              color: "#263039",
              borderRadius: 18,
              width: "min(620px, 100%)",
              maxHeight: "85vh",
              overflow: "auto",
              padding: 24,
              boxShadow: "0 20px 80px rgba(0,0,0,.25)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 14 }}>
              <div>
                <div style={{ color: "#d77729", fontWeight: 700, fontSize: 12 }}>
                  <AlertTriangle size={15} style={{ verticalAlign: "middle" }} /> CHECKLIST PENDENTE
                </div>
                <h2 id="rh-checklist-heading" style={{ margin: "8px 0" }}>
                  Aulas coletivas · {rows.length} pendência(s)
                </h2>
                <p>Confira o que ainda falta enviar para cada professor da sua unidade.</p>
              </div>
              <button
                type="button"
                aria-label="Fechar lembrete"
                onClick={() => setVisible(false)}
                style={{
                  alignSelf: "start",
                  border: 0,
                  background: "transparent",
                  cursor: "pointer",
                }}
              >
                <X size={22} />
              </button>
            </div>
            <div style={{ display: "grid", gap: 10, margin: "18px 0" }}>
              {rows.map((item) => (
                <div
                  key={item.id}
                  style={{
                    padding: 14,
                    border: "1px solid #e5e7eb",
                    borderRadius: 12,
                  }}
                >
                  <strong>{item.teacher}</strong>
                  <div style={{ fontSize: 13, margin: "5px 0", opacity: 0.7 }}>
                    {item.unit} · competência {item.competence.slice(5)}/
                    {item.competence.slice(0, 4)}
                  </div>
                  {item.missing.map((task) => (
                    <div key={task} style={{ fontSize: 13, marginTop: 5 }}>
                      <span aria-hidden="true">☐ </span>
                      {task}
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <p style={{ fontSize: 12, color: "#626c75" }}>
              Folha-ponto: mês completo. Envio até o dia 1º do mês seguinte; pagamento no 5º dia
              útil, conforme calendário da empresa. O lembrete aparecerá novamente no próximo acesso
              enquanto houver pendências.
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
              <button className="btn secondary" type="button" onClick={() => setVisible(false)}>
                Ver depois
              </button>
              <button
                className="btn"
                type="button"
                onClick={() => {
                  setVisible(false);
                  onOpenClasses?.();
                }}
              >
                <CheckCircle2 size={16} /> Ir para as entregas
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
