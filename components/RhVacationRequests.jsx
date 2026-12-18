"use client";
import { useState, useEffect, useCallback, useMemo } from "react";
import {
  CalendarDays,
  CheckCircle2,
  XCircle,
  Clock3,
  Send,
  RefreshCw,
  Search,
  ShieldCheck,
  AlertTriangle,
  Mail,
  CalendarCheck,
} from "lucide-react";

const initial = {
  unitId: "",
  employeeName: "",
  hireDate: "",
  startDate: "",
  endDate: "",
  notes: "",
};
const asDate = (x) => {
  const d = String(x || "")
    .slice(0, 10)
    .split("-");
  return d.length === 3 ? d[2] + "/" + d[1] + "/" + d[0] : "—";
};
const asTime = (x) =>
  x ? new Date(x).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";
async function responseJson(response) {
  const raw = await response.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    throw Error("O servidor não retornou os dados esperados.");
  }
  if (!response.ok) throw Error(data.error || "Não foi possível concluir a operação.");
  return data;
}
const statusLabels = { pending: "Pendente", approved: "Aprovada", rejected: "Recusada" };
export default function RhVacationRequests({ supervisor = false }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(initial);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [reviewId, setReviewId] = useState(null);
  const [reviewNote, setReviewNote] = useState("");
  const [lastEmailStatus, setLastEmailStatus] = useState("");
  const refresh = useCallback(async () => {
    try {
      const payload = await responseJson(
        await fetch("/api/rh/ferias", { credentials: "same-origin", cache: "no-store" }),
      );
      setData(payload);
      setForm((old) =>
        payload.units.some((u) => u.id === old.unitId)
          ? old
          : { ...old, unitId: payload.units?.[0]?.id || "" },
      );
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);
  const unitMap = useMemo(() => new Map((data?.units || []).map((u) => [u.id, u.name])), [data]);
  const rows = useMemo(
    () =>
      (data?.items || []).filter(
        (item) =>
          (filter === "all" || item.status === filter) &&
          (item.employee_name + " " + item.submitted_by + " " + (unitMap.get(item.unit_id) || ""))
            .toLowerCase()
            .includes(query.toLowerCase()),
      ),
    [data, query, filter, unitMap],
  );
  const dayCount =
    form.startDate && form.endDate && form.endDate >= form.startDate
      ? Math.round(
          (new Date(form.endDate + "T00:00:00Z") - new Date(form.startDate + "T00:00:00Z")) /
            86400000,
        ) + 1
      : null;
  async function submit(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (
      !form.unitId ||
      !form.employeeName.trim() ||
      !form.startDate ||
      !form.endDate ||
      dayCount < 1
    ) {
      setError("Confira os campos obrigatórios e as datas.");
      return;
    }
    setBusy(true);
    try {
      const payload = await responseJson(
        await fetch("/api/rh/ferias", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        }),
      );
      setForm((old) => ({ ...initial, unitId: old.unitId }));
      setNotice("Solicitação registrada com sucesso para análise do RH.");
      setLastEmailStatus(payload.emailStatus || "");
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function decide(item, status) {
    if (
      !window.confirm(
        status === "approved"
          ? "Confirmar aprovação desta solicitação?"
          : "Confirmar recusa desta solicitação?",
      )
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await responseJson(
        await fetch("/api/rh/ferias", {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: item.id, status, reviewNote }),
        }),
      );
      setReviewId(null);
      setReviewNote("");
      setNotice(
        status === "approved"
          ? "Solicitação aprovada e aviso criado para o líder."
          : "Solicitação recusada e aviso criado para o líder.",
      );
      setLastEmailStatus(result.emailStatus || "");
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rh-vacations">
      <div className="rh-vacation-heading">
        <div>
          <span className="eyebrow">26FIT • DEPARTAMENTO PESSOAL</span>
          <h2>Solicitação de férias</h2>
          <p>
            {supervisor
              ? "Receba pedidos, confira datas e registre a aprovação ou recusa."
              : "Envie solicitações de férias da sua unidade e acompanhe as decisões do RH."}
          </p>
        </div>
        <button className="btn secondary" type="button" onClick={refresh}>
          <RefreshCw size={16} /> Atualizar
        </button>
      </div>
      {error && (
        <div className="validation" role="alert">
          <AlertTriangle size={16} />
          {error}
        </div>
      )}
      {notice && (
        <div className="leader-success" role="status">
          <CheckCircle2 size={16} />
          {notice}
          {lastEmailStatus &&
            lastEmailStatus !== "sent" &&
            " O e-mail não foi confirmado; o aviso permanece disponível no portal."}
        </div>
      )}
      {supervisor && (
        <div className="rh-vacation-metrics">
          <div>
            <Clock3 size={20} />
            <span>Aguardando análise</span>
            <strong>{data?.counts?.pending ?? 0}</strong>
          </div>
          <div>
            <CheckCircle2 size={20} />
            <span>Aprovadas</span>
            <strong>{data?.counts?.approved ?? 0}</strong>
          </div>
          <div>
            <XCircle size={20} />
            <span>Recusadas</span>
            <strong>{data?.counts?.rejected ?? 0}</strong>
          </div>
        </div>
      )}
      <div className="rh-vacation-grid">
        <form className="panel rh-vacation-form" onSubmit={submit}>
          <div className="rh-vacation-cardtitle">
            <CalendarDays size={20} />
            <div>
              <h3>Novo pedido de férias</h3>
              <p>O envio não representa aprovação automática.</p>
            </div>
          </div>
          <label className="field">
            <span>Unidade *</span>
            <select
              required
              value={form.unitId}
              onChange={(e) => setForm((f) => ({ ...f, unitId: e.target.value }))}
            >
              {(data?.units || []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Nome completo do colaborador *</span>
            <input
              required
              maxLength={180}
              value={form.employeeName}
              onChange={(e) => setForm((f) => ({ ...f, employeeName: e.target.value }))}
              placeholder="Informe o nome do colaborador"
            />
          </label>
          <label className="field">
            <span>Data de admissão (opcional)</span>
            <input
              type="date"
              value={form.hireDate}
              onChange={(e) => setForm((f) => ({ ...f, hireDate: e.target.value }))}
            />
          </label>
          <div className="rh-vacation-dategrid">
            <label className="field">
              <span>Início solicitado *</span>
              <input
                required
                type="date"
                value={form.startDate}
                onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
              />
            </label>
            <label className="field">
              <span>Término solicitado *</span>
              <input
                required
                type="date"
                min={form.startDate || undefined}
                value={form.endDate}
                onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
              />
            </label>
          </div>
          <div className="rh-vacation-days">
            <CalendarCheck size={17} />
            {dayCount && dayCount > 0
              ? dayCount + " dia(s) corrido(s) solicitado(s)"
              : "Selecione o período para calcular os dias"}
          </div>
          <label className="field">
            <span>Observações administrativas (opcional)</span>
            <textarea
              rows={3}
              maxLength={1200}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Ex.: alinhamento de escala, substituição ou preferência do colaborador."
            />
          </label>
          <p className="rh-vacation-privacy">
            <ShieldCheck size={16} /> O RH fará a conferência das regras trabalhistas, saldo de
            férias, período aquisitivo e disponibilidade antes da decisão.
          </p>
          <button
            className="btn rh-vacation-send"
            type="submit"
            disabled={busy || !data?.units?.length || !form.unitId}
          >
            <Send size={16} />
            {busy ? "Registrando..." : "Enviar solicitação para RH"}
          </button>
        </form>
        <div className="panel rh-vacation-list">
          <div className="rh-vacation-cardtitle">
            <CalendarCheck size={20} />
            <div>
              <h3>{supervisor ? "Solicitações recebidas" : "Acompanhar meus pedidos"}</h3>
              <p>{rows.length} registro(s) listado(s)</p>
            </div>
          </div>
          <div className="rh-vacation-filters">
            <label>
              <Search size={16} />
              <input
                aria-label="Pesquisar férias"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar colaborador ou unidade"
              />
            </label>
            <select
              aria-label="Filtrar por situação"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">Todas as situações</option>
              <option value="pending">Aguardando análise</option>
              <option value="approved">Aprovadas</option>
              <option value="rejected">Recusadas</option>
            </select>
          </div>
          {!data && !error && <p className="rh-vacation-empty">Carregando solicitações...</p>}
          {data && rows.length === 0 && (
            <p className="rh-vacation-empty">Nenhuma solicitação encontrada.</p>
          )}
          <div className="rh-vacation-records">
            {rows.map((item) => (
              <article className="rh-vacation-record" key={item.id}>
                <div className="rh-vacation-record-top">
                  <div>
                    <strong>{item.employee_name}</strong>
                    <small>{unitMap.get(item.unit_id) || item.unit_id}</small>
                  </div>
                  <span className={"rh-vacation-state " + item.status}>
                    {statusLabels[item.status]}
                  </span>
                </div>
                <div className="rh-vacation-record-dates">
                  <CalendarDays size={15} />
                  <strong>
                    {asDate(item.requested_start)} — {asDate(item.requested_end)}
                  </strong>
                  <span>{item.days_requested} dia(s)</span>
                </div>
                <div className="rh-vacation-record-meta">
                  <span>Solicitado: {asTime(item.submitted_at)}</span>
                  {supervisor && <span>Líder: {item.submitted_by}</span>}
                  {item.reviewed_at && <span>Decisão: {asTime(item.reviewed_at)}</span>}
                </div>
                {item.notes && (
                  <p className="rh-vacation-notes">
                    <strong>Observações:</strong> {item.notes}
                  </p>
                )}
                {item.status !== "pending" && (
                  <div className={"rh-vacation-decision " + item.status}>
                    <strong>
                      {item.status === "approved"
                        ? "Férias aprovadas pelo RH"
                        : "Férias recusadas pelo RH"}
                    </strong>
                    <span>{item.review_note || "Sem observações adicionais."}</span>
                    <small>
                      Responsável: {item.reviewed_by || "RH"} • {asTime(item.reviewed_at)}
                    </small>
                  </div>
                )}
                {supervisor && item.status === "pending" && (
                  <div className="rh-vacation-approval">
                    {reviewId !== item.id ? (
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() => {
                          setReviewId(item.id);
                          setReviewNote("");
                        }}
                      >
                        Analisar solicitação
                      </button>
                    ) : (
                      <>
                        <label className="field">
                          <span>Parecer / motivo (obrigatório para recusar)</span>
                          <textarea
                            rows={2}
                            maxLength={1200}
                            value={reviewNote}
                            onChange={(e) => setReviewNote(e.target.value)}
                            placeholder="Informe o motivo ou observações para o líder"
                          />
                        </label>
                        <div className="rh-vacation-approval-buttons">
                          <button
                            className="btn secondary"
                            type="button"
                            disabled={busy || reviewNote.trim().length < 6}
                            onClick={() => decide(item, "rejected")}
                          >
                            <XCircle size={15} /> Recusar
                          </button>
                          <button
                            className="btn"
                            type="button"
                            disabled={busy}
                            onClick={() => decide(item, "approved")}
                          >
                            <CheckCircle2 size={15} /> Aprovar
                          </button>
                          <button
                            className="btn secondary"
                            type="button"
                            onClick={() => setReviewId(null)}
                          >
                            Cancelar
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
