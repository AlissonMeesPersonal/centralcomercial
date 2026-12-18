"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ClipboardCheck,
  CheckCircle2,
  Clock3,
  AlertTriangle,
  CalendarDays,
  Save,
  Medal,
  Trophy,
  X,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
const TASKS = [
  {
    id: "batidas",
    title: "Entradas e saídas",
    detail: "Conferi as batidas de todos os colaboradores.",
  },
  {
    id: "intervalos",
    title: "Intervalos e jornadas",
    detail: "Verifiquei intervalos e horários previstos.",
  },
  {
    id: "faltas",
    title: "Faltas e atrasos",
    detail: "Analisei ausências, atrasos e divergências.",
  },
  {
    id: "atestados",
    title: "Atestados e justificativas",
    detail: "Conferi pendências de documentos e justificativas.",
  },
  {
    id: "ajustes",
    title: "Ajustes de ponto",
    detail: "Encaminhei ou resolvi correções necessárias.",
  },
];
const emptyChecks = Object.fromEntries(TASKS.map((i) => [i.id, false]));
const friendly = (date) => (date ? String(date).slice(0, 10).split("-").reverse().join("/") : "—");
const clock = (time) =>
  time ? new Date(time).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";
async function jsonResponse(response) {
  const raw = await response.text();
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    throw Error("Não foi possível interpretar a resposta do servidor.");
  }
  if (!response.ok) throw Error(body.error || "Falha na operação.");
  return body;
}
export default function RhWeeklyPoint({ onPendingChange, supervisor = false }) {
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState("");
  const [checks, setChecks] = useState(emptyChecks);
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [dialog, setDialog] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const initializedWeek = useRef("");
  const load = useCallback(async () => {
    const result = await jsonResponse(
      await fetch("/api/rh/weekly-point", { credentials: "same-origin", cache: "no-store" }),
    );
    setData(result);
    setSelected((old) =>
      result.units.some((u) => u.id === old) ? old : result.units[0]?.id || "",
    );
    const finished = new Set(
      result.reviews.filter((x) => x.status === "completed").map((x) => x.unit_id),
    );
    const pending = result.units.filter((u) => !finished.has(u.id));
    onPendingChange?.(pending.length);
    if (!initializedWeek.current || initializedWeek.current !== result.week) {
      initializedWeek.current = result.week;
      if (pending.length && !result.supervisor) setDialog(true);
    } else if (pending.length === 0) {
      setDialog(false);
    }
    return result;
  }, [onPendingChange]);
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);
  const reviewMap = useMemo(
    () => new Map((data?.reviews || []).map((r) => [r.unit_id, r])),
    [data],
  );
  const deadlines = useMemo(
    () => new Map((data?.deadlines || []).map((x) => [x.unitId, x.due])),
    [data],
  );
  const reviewed = useMemo(
    () => data?.units?.filter((u) => reviewMap.get(u.id)?.status === "completed").length || 0,
    [data, reviewMap],
  );
  const total = data?.units?.length || 0,
    pending = total - reviewed;
  const current = reviewMap.get(selected);
  const due = deadlines.get(selected);
  useEffect(() => {
    setChecks({ ...emptyChecks, ...(current?.checklist || {}) });
    setDate(current?.review_date || data?.today || "");
    setNotes(current?.notes || "");
  }, [selected, current?.updated_at, data?.week, data?.today]);
  const completed = current?.status === "completed";
  const count = TASKS.filter((t) => checks[t.id]).length;
  async function submit(action) {
    if (action === "complete" && count !== TASKS.length) {
      setError("Finalize os cinco itens antes de concluir.");
      return;
    }
    if (action === "complete" && !date) {
      setError("Informe a data em que realizou a conferência.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await jsonResponse(
        await fetch("/api/rh/weekly-point", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            unitId: selected,
            checklist: checks,
            reviewDate: date,
            notes,
          }),
        }),
      );
      setMessage(
        action === "complete"
          ? "Conferência registrada com sucesso. Esta unidade está em dia."
          : "Checklist parcial salvo. Você pode continuar depois.",
      );
      const next = await load();
      if (
        next.units.every((u) =>
          next.reviews.some((r) => r.unit_id === u.id && r.status === "completed"),
        )
      )
        setDialog(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  const overdue = due && data?.today > due && !completed;
  return (
    <section className="rh-weekly">
      <div className="rh-weekly-header">
        <div>
          <span className="eyebrow">ROTINA DE PONTO • 26FIT</span>
          <h2>Conferência semanal do ponto</h2>
          <p>
            Semana de {friendly(data?.week)} a{" "}
            {data?.week
              ? friendly(
                  new Date(Date.parse(data.week + "T12:00:00Z") + 6 * 86400000)
                    .toISOString()
                    .slice(0, 10),
                )
              : "—"}
          </p>
        </div>
        <button className="btn secondary" onClick={() => load().catch((e) => setError(e.message))}>
          <RefreshCw size={16} /> Atualizar
        </button>
      </div>
      <div className="rh-weekly-metrics">
        <div>
          <ClipboardCheck size={20} />
          <span>Unidades vinculadas</span>
          <strong>{total}</strong>
        </div>
        <div>
          <CheckCircle2 size={20} />
          <span>Conferidas na semana</span>
          <strong>{reviewed}</strong>
        </div>
        <div>
          <Clock3 size={20} />
          <span>Pendentes</span>
          <strong>{pending}</strong>
        </div>
      </div>
      {error && (
        <div className="validation" role="alert">
          <AlertTriangle size={17} />
          {error}
        </div>
      )}
      {message && (
        <div className="leader-success" role="status">
          <CheckCircle2 size={17} />
          {message}
        </div>
      )}
      <div className="rh-weekly-grid">
        <section className="panel rh-weekly-units">
          <h3>Minhas unidades</h3>
          <p>Selecione uma unidade para preencher o checklist.</p>
          {(data?.units || []).map((u) => {
            const r = reviewMap.get(u.id),
              deadline = deadlines.get(u.id);
            return (
              <button
                key={u.id}
                type="button"
                className={"rh-weekly-unit" + (selected === u.id ? " active" : "")}
                onClick={() => setSelected(u.id)}
              >
                <span>
                  <strong>{u.name || u.id}</strong>
                  <small>Prazo: {friendly(deadline)}</small>
                </span>
                <em
                  className={
                    r?.status === "completed"
                      ? "done"
                      : r?.status === "draft"
                        ? "partial"
                        : "pending"
                  }
                >
                  {r?.status === "completed"
                    ? "Concluída"
                    : r?.status === "draft"
                      ? "Em andamento"
                      : "Pendente"}
                </em>
              </button>
            );
          })}
        </section>
        <section className="panel rh-weekly-checklist">
          <div className="rh-weekly-checktitle">
            <div>
              <h3>{data?.units?.find((u) => u.id === selected)?.name || "Escolha uma unidade"}</h3>
              <p>
                {completed
                  ? "Conferência registrada."
                  : overdue
                    ? "Prazo vencido • regularize a conferência."
                    : "Prazo para concluir: " + friendly(due)}
              </p>
            </div>
            <span className="rh-weekly-progress">{completed ? "5/5" : count + "/5"}</span>
          </div>
          {completed ? (
            <div className="rh-weekly-done">
              <CheckCircle2 size={22} />
              <div>
                <strong>Ponto conferido nesta semana</strong>
                <p>
                  Data informada: {friendly(current.review_date)} • Registro do servidor:{" "}
                  {clock(current.reviewed_at)}
                </p>
                <p>Responsável: {current.reviewed_by}</p>
              </div>
            </div>
          ) : (
            <>
              <div className="rh-weekly-tasklist">
                {TASKS.map((task) => (
                  <label className="rh-weekly-task" key={task.id}>
                    <input
                      type="checkbox"
                      checked={!!checks[task.id]}
                      onChange={(e) =>
                        setChecks((old) => ({ ...old, [task.id]: e.target.checked }))
                      }
                    />
                    <div>
                      <strong>{task.title}</strong>
                      <small>{task.detail}</small>
                    </div>
                  </label>
                ))}
              </div>
              <div className="rh-weekly-footer-fields">
                <label className="field">
                  <span>Data da conferência *</span>
                  <input
                    type="date"
                    value={date}
                    min={data?.week}
                    max={data?.today}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Observações (opcional)</span>
                  <textarea
                    rows={3}
                    maxLength={1200}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Pendências identificadas, ajustes solicitados e acompanhamentos..."
                  />
                </label>
              </div>
              <div className="rh-weekly-actions">
                <button
                  type="button"
                  className="btn secondary"
                  disabled={saving || !selected}
                  onClick={() => submit("draft")}
                >
                  <Save size={16} /> Salvar parcial
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={saving || !selected || count !== 5 || !date}
                  onClick={() => submit("complete")}
                >
                  <CheckCircle2 size={17} /> Concluir conferência
                </button>
              </div>
            </>
          )}
        </section>
      </div>
      {
        <section className="panel rh-weekly-ranking">
          <div className="rh-weekly-ranking-head">
            <Trophy size={22} />
            <div>
              <h3>Ranking de conferência dos líderes</h3>
              <p>Últimas 12 semanas • prioriza conferências concluídas dentro do prazo.</p>
            </div>
          </div>
          <div className="rh-weekly-ranking-list">
            {(data?.ranking || []).map((leader, index) => (
              <div className="rh-weekly-ranked" key={leader.email}>
                <span className="rh-weekly-rank-num">
                  <Medal size={16} /> {index + 1}º
                </span>
                <strong>{leader.name}</strong>
                <small>
                  {leader.on_time} no prazo · {leader.completed} concluída(s)
                </small>
              </div>
            ))}
            {!(data?.ranking || []).length && (
              <p className="rh-weekly-empty">
                O ranking será formado conforme os líderes registrarem suas conferências.
              </p>
            )}
          </div>
          <p className="rh-weekly-ranking-note">
            O ranking considera apenas registros efetuados na plataforma. Datas informadas pelo
            líder não alteram o horário de registro usado para pontualidade.
          </p>
        </section>
      }
      {dialog && pending > 0 && !dismissed && (
        <div
          className="rh-weekly-overlay"
          role="presentation"
          onMouseDown={(e) => {
            if (e.currentTarget === e.target) {
              setDialog(false);
              setDismissed(true);
            }
          }}
        >
          <div
            className="rh-weekly-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rh-weekly-modal-title"
          >
            <button
              type="button"
              className="rh-weekly-close"
              aria-label="Fechar lembrete"
              onClick={() => {
                setDialog(false);
                setDismissed(true);
              }}
            >
              <X size={19} />
            </button>
            <div className="rh-weekly-modal-icon">
              <Clock3 size={24} />
            </div>
            <h2 id="rh-weekly-modal-title">Conferência de ponto pendente</h2>
            <p>
              Você possui <strong>{pending} unidade(s)</strong> sem confirmação completa nesta
              semana. Verifique o checklist, informe a data e conclua cada unidade.
            </p>
            <ul>
              {(data?.units || [])
                .filter((u) => reviewMap.get(u.id)?.status !== "completed")
                .slice(0, 6)
                .map((u) => (
                  <li key={u.id}>
                    <span>{u.name}</span>
                    <small>Prazo: {friendly(deadlines.get(u.id))}</small>
                  </li>
                ))}
            </ul>
            <button
              type="button"
              className="btn rh-weekly-modal-action"
              onClick={() => {
                setDialog(false);
                document
                  .querySelector(".rh-weekly-checklist")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              <ClipboardCheck size={17} /> Conferir agora <ArrowRight size={16} />
            </button>
            <button
              type="button"
              className="rh-weekly-later"
              onClick={() => {
                setDialog(false);
                setDismissed(true);
              }}
            >
              Lembrar ao acessar novamente
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
