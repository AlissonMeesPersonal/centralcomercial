"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  UsersRound,
  FileCheck2,
  Clock3,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ChevronRight,
  ShieldCheck,
  Archive,
  Send,
  Settings2,
  ClipboardList,
  Download,
} from "lucide-react";
import RhClassDeliveries from "./RhClassDeliveries";
import RhCalendarPicker from "./RhCalendarPicker";
const currentCompetence = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const n = (key) => Number(parts.find((x) => x.type === key)?.value);
  return n("year") + "-" + String(n("month")).padStart(2, "0");
};
const dateBR = (v) => (v ? String(v).slice(0, 10).split("-").reverse().join("/") : "—");
const monthBR = (ym) => {
  if (!ym) return "";
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("pt-BR", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });
};
const money = (x) => Number(x || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const statuses = {
  pending: "Pendente",
  submitted: "Aguardando RH",
  correction: "Correção solicitada",
  approved: "Aprovado",
};
const EMPTY = {};
export default function RhClassManagement({ supervisor = false, onPendingChange }) {
  const [view, setView] = useState("overview");
  const [competence, setCompetence] = useState(currentCompetence);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState("");
  const [reasonTeacher, setReasonTeacher] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [deadline, setDeadline] = useState("");
  const [archive, setArchive] = useState([]);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveError, setArchiveError] = useState("");
  const load = useCallback(async () => {
    try {
      const res = await fetch(
        "/api/rh/classes/closing?competence=" + encodeURIComponent(competence),
        { cache: "no-store", credentials: "same-origin" },
      );
      const body = await res.json();
      if (!res.ok) throw Error(body.error || "Não foi possível consultar o fechamento.");
      setData(body);
      setDeadline(String(body.period?.due_on || "").slice(0, 10));
      setSelected((old) =>
        body.units?.some((u) => u.id === old) ? old : body.units?.[0]?.id || "",
      );
      setError("");
    } catch (e) {
      setError(e.message || "Falha na consulta.");
    }
  }, [competence]);
  useEffect(() => {
    load();
  }, [load, view]);
  useEffect(() => {
    if (!supervisor || view !== "archive") return;
    let active = true;
    setArchiveLoading(true);
    setArchiveError("");
    fetch("/api/rh/classes/history", { credentials: "same-origin", cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw Error(body.error || "Não foi possível carregar os meses anteriores.");
        if (active) setArchive(body.items || []);
      })
      .catch((e) => {
        if (active) setArchiveError(e.message);
      })
      .finally(() => {
        if (active) setArchiveLoading(false);
      });
    return () => {
      active = false;
    };
  }, [view, supervisor]);
  const roster = data?.roster || [],
    submissions = data?.submissions || [],
    documents = data?.documents || [];
  const unitStatus = useMemo(
    () => new Map((data?.monthlyUnits || []).map((u) => [u.unit_id, u])),
    [data],
  );
  const units = useMemo(
    () =>
      (data?.units || []).map((u) => {
        const teachers = roster.filter((r) => r.unit_id === u.id);
        const items = teachers.map((t) => {
          const s = submissions.find((s) => s.unit_id === u.id && s.teacher_id === t.teacher_id);
          const docs = documents.filter((d) => d.unit_id === u.id && d.teacher_id === t.teacher_id);
          return {
            ...t,
            submission: s,
            ok:
              t.no_classes ||
              (!!s &&
                ["submitted", "approved"].includes(s.status) &&
                docs.some((d) => d.kind === "timesheet") &&
                docs.some((d) => d.kind === "invoice")),
          };
        });
        return {
          ...u,
          items,
          ready: items.length > 0 && items.every((i) => i.ok),
          received: items.filter((i) => i.ok).length,
          closing: unitStatus.get(u.id) || { status: "pending" },
        };
      }),
    [data, roster, submissions, documents, unitStatus],
  );
  const pending = units.filter((u) => u.closing.status !== "approved").length;
  useEffect(() => {
    onPendingChange?.(pending);
  }, [pending, onPendingChange]);
  const unit = units.find((u) => u.id === selected);
  const approved = units.filter((u) => u.closing.status === "approved").length;
  const submitted = units.filter((u) => u.closing.status === "submitted").length;
  const total = units.reduce((sum, u) => sum + u.items.length, 0);
  const totalValue = submissions
    .filter((s) => ["submitted", "approved"].includes(s.status))
    .reduce((s, x) => s + Number(x.invoice_amount || 0), 0);
  const action = async (body) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/rh/classes/closing", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ competence, ...body }),
      });
      const result = await res.json();
      if (!res.ok) throw Error(result.error || "Operação recusada.");
      setMessage("Alteração registrada no fechamento da competência.");
      setReasonTeacher("");
      setReason("");
      setNote("");
      await load();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const downloadCompetence = async (requested = null) => {
    const target = requested || { competence, unitId: unit?.id, ready: unit?.ready };
    if (!target.unitId || busy) return;
    if (
      !target.ready &&
      !window.confirm(
        "Há documentos pendentes nesta unidade. Baixar os arquivos disponíveis mesmo assim?",
      )
    )
      return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const query = new URLSearchParams({ competence: target.competence, unitId: target.unitId });
      const res = await fetch("/api/rh/classes/download?" + query.toString(), {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) {
        const result = await res.json().catch(() => ({}));
        throw Error(result.error || "Não foi possível baixar a competência.");
      }
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="([^"]+)"/);
      const fileName = match?.[1] || "competencia.zip";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setMessage("Pacote ZIP da unidade gerado com sucesso.");
    } catch (e) {
      setError(e.message || "Falha no download.");
    } finally {
      setBusy(false);
    }
  };
  const tabs = [
    ["overview", "Visão geral", ClipboardList],
    ["teachers", "Professores e envios", UsersRound],
    ["history", "Histórico", Archive],
    ...(supervisor ? [["archive", "Meses anteriores", CalendarDays]] : []),
    ...(supervisor ? [["settings", "Gestão de competências", Settings2]] : []),
  ];
  const closed = data?.period?.status === "closed";
  return (
    <section className="rh-closing">
      <header className="rh-closing-heading">
        <div>
          <span className="eyebrow">26FIT • DEPARTAMENTO PESSOAL</span>
          <h2>Gestão de Aulas Coletivas</h2>
          <p>
            Folhas-ponto do dia 1º ao último dia do mês. Envio até dia 1º do mês seguinte; pagamento
            no 5º dia útil.
          </p>
        </div>
        <RhCalendarPicker
          label="Competência das aulas"
          mode="month"
          value={competence}
          max={currentCompetence()}
          onChange={(value) => {
            setCompetence(value);
            setMessage("");
          }}
        />
      </header>
      <nav className="rh-closing-tabs" aria-label="Seções de aulas coletivas">
        {tabs.map(([id, title, Icon]) => (
          <button
            key={id}
            type="button"
            className={view === id ? "active" : ""}
            onClick={() => setView(id)}
          >
            <Icon size={16} />
            {title}
          </button>
        ))}
      </nav>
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
      {view !== "archive" && supervisor && unit && data?.period && (
        <div
          className="panel"
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div style={{ flex: "1 1 250px" }}>
            <strong>Baixar documentos da competência</strong>
            <div style={{ fontSize: 13, opacity: 0.8 }}>
              {unit.name} · {monthBR(competence)} · {unit.received}/{unit.items.length} professores
              completos
            </div>
          </div>
          <button
            className="btn"
            type="button"
            onClick={() => downloadCompetence()}
            disabled={busy || !unit.items.length}
          >
            <Download size={16} /> Baixar competência completa (ZIP)
          </button>
        </div>
      )}
      {view === "archive" && supervisor && (
        <section className="panel" style={{ padding: 24 }}>
          <header style={{ marginBottom: 20 }}>
            <h3 style={{ margin: "0 0 8px" }}>Competências dos meses anteriores</h3>
            <p style={{ margin: 0, opacity: 0.78 }}>
              Consulte os fechamentos registrados e baixe notas fiscais e folhas-ponto de cada
              unidade. Os documentos permanecem disponíveis mesmo após encerrar a competência.
            </p>
          </header>
          {archiveLoading ? (
            <p role="status">Carregando meses anteriores...</p>
          ) : archiveError ? (
            <p className="validation" role="alert">
              {archiveError}
            </p>
          ) : archive.length === 0 ? (
            <p>Nenhuma competência anterior registrada para consulta.</p>
          ) : (
            <div style={{ display: "grid", gap: 18 }}>
              {[...new Set(archive.map((item) => item.competence))].map((month) => (
                <div
                  key={month}
                  style={{ border: "1px solid #e2e5e9", borderRadius: 13, overflow: "hidden" }}
                >
                  <div
                    style={{
                      padding: "13px 16px",
                      background: "#f6f7f8",
                      display: "flex",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >
                    <strong style={{ textTransform: "capitalize" }}>{monthBR(month)}</strong>
                    <span style={{ opacity: 0.7, fontSize: 13 }}>
                      {archive.filter((item) => item.competence === month).length} unidade(s)
                    </span>
                  </div>
                  {archive
                    .filter((item) => item.competence === month)
                    .map((item) => {
                      const count = Number(item.teacher_count || 0);
                      const complete = Number(item.complete_count || 0);
                      const ready = count > 0 && complete === count;
                      const closedMonth = item.period_status === "closed";
                      return (
                        <div
                          key={item.competence + item.unit_id}
                          style={{
                            padding: 16,
                            display: "flex",
                            flexWrap: "wrap",
                            alignItems: "center",
                            gap: 14,
                            borderTop: "1px solid #e9ebee",
                          }}
                        >
                          <div style={{ flex: "1 1 240px", minWidth: 0 }}>
                            <strong>{item.unit_name}</strong>
                            <p style={{ margin: "5px 0 0", fontSize: 13, opacity: 0.75 }}>
                              {complete}/{count} professores completos ·{" "}
                              {Number(item.document_count || 0)} documento(s)
                              {" · "}
                              {closedMonth ? "Encerrada" : statuses[item.status] || "Pendente"}
                            </p>
                          </div>
                          <button
                            className="btn secondary"
                            type="button"
                            onClick={() => {
                              setCompetence(item.competence);
                              setSelected(item.unit_id);
                              setView("history");
                            }}
                          >
                            <ClipboardList size={15} /> Ver detalhes
                          </button>
                          <button
                            className="btn"
                            type="button"
                            disabled={busy || Number(item.document_count || 0) === 0}
                            title={
                              Number(item.document_count || 0)
                                ? "Baixar documentos disponíveis"
                                : "Nenhum documento disponível"
                            }
                            onClick={() =>
                              downloadCompetence({
                                competence: item.competence,
                                unitId: item.unit_id,
                                ready,
                              })
                            }
                          >
                            <Download size={15} /> Baixar ZIP
                          </button>
                        </div>
                      );
                    })}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
      {view === "teachers" && (
        <RhClassDeliveries
          supervisor={supervisor}
          selectedCompetence={competence}
          onPendingChange={() => {}}
        />
      )}
      {view !== "teachers" && view !== "archive" && (
        <>
          {!data ? (
            <div className="panel rh-closing-empty">Carregando fechamento...</div>
          ) : !data.period ? (
            <div className="panel rh-closing-empty">
              <CalendarDays size={25} />
              <h3>Competência ainda não aberta</h3>
              <p>A abertura é automática no dia 1º do mês seguinte ao período das aulas.</p>
            </div>
          ) : (
            <>
              <section className="rh-closing-period">
                <div>
                  <span>COMPETÊNCIA {monthBR(competence).toUpperCase()}</span>
                  <h3>
                    {closed
                      ? "Competência encerrada"
                      : competence === currentCompetence()
                        ? "Competência em andamento — acompanhe os professores"
                        : view === "history"
                          ? "Histórico de envios"
                          : "Fechamento mensal em andamento"}
                  </h3>
                  <p>
                    Referência: {monthBR(competence)} · Envio até:{" "}
                    <strong>{dateBR(data.period.due_on)}</strong> · Pagamento previsto no 5º dia
                    útil do mês seguinte.
                  </p>
                </div>
                <span className={"rh-closing-pill " + (closed ? "approved" : "open")}>
                  {closed ? "Encerrada" : "Aberta para envio"}
                </span>
              </section>
              {view === "overview" && (
                <>
                  <div className="rh-closing-metrics">
                    <div>
                      <UsersRound size={20} />
                      <span>Unidades participantes</span>
                      <strong>{units.length}</strong>
                    </div>
                    <div>
                      <ClipboardList size={20} />
                      <span>Professores no período</span>
                      <strong>{total}</strong>
                    </div>
                    <div>
                      <Clock3 size={20} />
                      <span>Aguardando RH</span>
                      <strong>{submitted}</strong>
                    </div>
                    <div>
                      <CheckCircle2 size={20} />
                      <span>Unidades aprovadas</span>
                      <strong>{approved}</strong>
                    </div>
                  </div>
                  <div className="rh-closing-summary">
                    Valor das notas enviadas: <strong>{money(totalValue)}</strong> · Pendências de
                    fechamento: <strong>{pending}</strong>
                  </div>
                </>
              )}
              {(view === "overview" || view === "history") && (
                <div className="rh-closing-grid">
                  <section className="panel rh-closing-units">
                    <h3>Unidades e andamento</h3>
                    {units.length === 0 && <p>Nenhuma unidade habilitada para este acesso.</p>}
                    {units.map((u) => (
                      <button
                        type="button"
                        className={selected === u.id ? "active" : ""}
                        key={u.id}
                        onClick={() => setSelected(u.id)}
                      >
                        <span>
                          <strong>{u.name}</strong>
                          <small>
                            {u.received}/{u.items.length} professores completos
                          </small>
                        </span>
                        <em className={u.closing.status}>
                          {statuses[u.closing.status] || "Pendente"}
                        </em>
                        <ChevronRight size={16} />
                      </button>
                    ))}
                  </section>
                  <section className="panel rh-closing-details">
                    <h3>{unit?.name || "Selecione a unidade"}</h3>
                    {unit && (
                      <>
                        <p>
                          {unit.items.length} professor(es) registrados nesta competência.{" "}
                          {unit.ready
                            ? "Documentação pronta para envio."
                            : "Ainda existem documentos pendentes."}
                        </p>
                        <div className="rh-closing-professors">
                          {unit.items.map((t) => (
                            <div key={t.teacher_id}>
                              <div>
                                <strong>{t.teacher_name}</strong>
                                <small>
                                  {money(t.class_rate)} por aula ·{" "}
                                  {t.no_classes
                                    ? "Sem aulas (justificado)"
                                    : t.submission?.status === "approved"
                                      ? "Aprovado pelo RH"
                                      : t.ok
                                        ? "Documentação enviada"
                                        : "Documentação pendente"}
                                </small>
                              </div>
                              <span className={t.ok ? "ok" : "wait"}>{t.ok ? "✓" : "!"}</span>
                            </div>
                          ))}
                        </div>
                        {unit.closing.review_note && (
                          <p className="rh-closing-review-note">
                            <AlertTriangle size={15} />
                            {unit.closing.review_note}
                          </p>
                        )}
                        {!closed && view === "overview" && (
                          <>
                            {!supervisor &&
                              ["pending", "correction"].includes(unit.closing.status) && (
                                <>
                                  {unit.items.filter(
                                    (t) => !t.ok && !t.submission?.id && !t.no_classes,
                                  ).length > 0 && (
                                    <div className="rh-closing-no-classes">
                                      <label className="field">
                                        <span>Professor sem aulas no mês</span>
                                        <select
                                          value={reasonTeacher}
                                          onChange={(e) => setReasonTeacher(e.target.value)}
                                        >
                                          <option value="">Selecione...</option>
                                          {unit.items
                                            .filter(
                                              (t) => !t.ok && !t.submission?.id && !t.no_classes,
                                            )
                                            .map((t) => (
                                              <option key={t.teacher_id} value={t.teacher_id}>
                                                {t.teacher_name}
                                              </option>
                                            ))}
                                        </select>
                                      </label>
                                      <label className="field">
                                        <span>Justificativa</span>
                                        <input
                                          value={reason}
                                          maxLength={500}
                                          onChange={(e) => setReason(e.target.value)}
                                          placeholder="Ex.: professor não ministrou aulas neste mês"
                                        />
                                      </label>
                                      <button
                                        className="btn secondary"
                                        disabled={
                                          busy || !reasonTeacher || reason.trim().length < 8
                                        }
                                        onClick={() =>
                                          action({
                                            action: "no_classes",
                                            unitId: unit.id,
                                            teacherId: reasonTeacher,
                                            reason,
                                          })
                                        }
                                      >
                                        Registrar sem aulas
                                      </button>
                                    </div>
                                  )}
                                  <button
                                    className="btn rh-closing-action"
                                    disabled={
                                      busy ||
                                      !unit.ready ||
                                      !unit.items.length ||
                                      competence >= currentCompetence()
                                    }
                                    onClick={() => action({ action: "finalize", unitId: unit.id })}
                                  >
                                    <Send size={16} /> Finalizar competência da unidade
                                  </button>
                                  {competence >= currentCompetence() && (
                                    <p className="rh-closing-hint">
                                      O fechamento será liberado em 01/
                                      {String((Number(competence.slice(5)) % 12) + 1).padStart(
                                        2,
                                        "0",
                                      )}
                                      /
                                      {Number(competence.slice(0, 4)) +
                                        (competence.endsWith("-12") ? 1 : 0)}
                                      . Durante o mês, acompanhe as pendências dos professores.
                                    </p>
                                  )}
                                  {!unit.ready && (
                                    <p className="rh-closing-hint">
                                      Para finalizar, abra “Professores e envios” e complete os
                                      documentos de todos os professores ou justifique a ausência de
                                      aulas.
                                    </p>
                                  )}
                                </>
                              )}
                            {supervisor && unit.closing.status === "submitted" && (
                              <div className="rh-closing-review-actions">
                                <p>
                                  Confira e aprove cada professor em “Professores e envios” antes de
                                  aprovar a unidade.
                                </p>
                                <textarea
                                  rows={3}
                                  maxLength={1200}
                                  placeholder="Parecer do RH / motivo da devolução"
                                  value={note}
                                  onChange={(e) => setNote(e.target.value)}
                                />
                                <div>
                                  <button
                                    className="btn secondary"
                                    disabled={busy || note.trim().length < 8}
                                    onClick={() =>
                                      action({
                                        action: "review",
                                        unitId: unit.id,
                                        status: "correction",
                                        note,
                                      })
                                    }
                                  >
                                    Solicitar correção
                                  </button>
                                  <button
                                    className="btn"
                                    disabled={busy}
                                    onClick={() =>
                                      action({
                                        action: "review",
                                        unitId: unit.id,
                                        status: "approved",
                                        note,
                                      })
                                    }
                                  >
                                    <CheckCircle2 size={15} /> Aprovar unidade
                                  </button>
                                </div>
                              </div>
                            )}
                          </>
                        )}
                        {unit.closing.finalized_at && (
                          <p className="rh-closing-history">
                            Enviado por {unit.closing.finalized_by} ·{" "}
                            {new Date(unit.closing.finalized_at).toLocaleString("pt-BR", {
                              timeZone: "America/Sao_Paulo",
                            })}
                          </p>
                        )}
                        {unit.closing.reviewed_at && (
                          <p className="rh-closing-history">
                            RH: {unit.closing.reviewed_by} ·{" "}
                            {new Date(unit.closing.reviewed_at).toLocaleString("pt-BR", {
                              timeZone: "America/Sao_Paulo",
                            })}
                          </p>
                        )}
                      </>
                    )}
                  </section>
                </div>
              )}
              {view === "settings" && supervisor && (
                <div className="panel rh-closing-settings">
                  <h3>Administração de competências</h3>
                  <p>
                    O sistema cria automaticamente a competência após o encerramento do mês de
                    aulas. A supervisão define os prazos e encerra o período após aprovar todas as
                    unidades.
                  </p>
                  <RhCalendarPicker
                    label="Prazo de envio dos líderes"
                    mode="date"
                    min={String(data.period.opens_on).slice(0, 10)}
                    value={deadline}
                    disabled={closed}
                    onChange={setDeadline}
                  />
                  <button
                    className="btn secondary"
                    disabled={busy || closed || !deadline}
                    onClick={() => action({ action: "period", dueOn: deadline })}
                  >
                    Salvar prazo de envio
                  </button>
                  <div className="rh-closing-settings-divider" />
                  <h4>Encerramento oficial da rede</h4>
                  <p>
                    {approved}/{units.length} unidade(s) aprovadas. O encerramento bloqueia novos
                    envios e alterações.
                  </p>
                  <button
                    className="btn"
                    disabled={busy || closed || approved !== units.length || !units.length}
                    onClick={() =>
                      window.confirm("Encerrar definitivamente esta competência?") &&
                      action({ action: "close_period" })
                    }
                  >
                    <Archive size={16} /> Encerrar competência da rede
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
