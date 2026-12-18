"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  FilePlus2,
  FileCheck2,
  Clock3,
  AlertTriangle,
  RefreshCw,
  UploadCloud,
  Eye,
  CheckCircle2,
  MessageSquareWarning,
  X,
  ShieldCheck,
  Send,
  Search,
} from "lucide-react";

const formatDate = (value) => {
  if (!value) return "—";
  const date = String(value).slice(0, 10);
  const [y, m, d] = date.split("-");
  return y && m && d ? d + "/" + m + "/" + y : "—";
};
const fmtTime = (value) =>
  value ? new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";
const statuses = {
  submitted: "Aguardando conferência",
  approved: "Conferido",
  changes_requested: "Correção solicitada",
};
const MAX_SIZE = 4_400_000;
const initial = {
  unitId: "",
  employeeName: "",
  startDate: "",
  endDate: "",
  issuedDate: "",
  notes: "",
};
async function readResponse(response) {
  const raw = await response.text();
  let json;
  try {
    json = JSON.parse(raw);
  } catch {
    throw Error(
      "O servidor retornou uma resposta inesperada. Atualize a página e tente novamente.",
    );
  }
  if (!response.ok) throw Error(json.error || "Não foi possível concluir esta operação.");
  return json;
}
export default function RhMedicalCertificates({ supervisor = false }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(initial);
  const [attachment, setAttachment] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [unitFilter, setUnitFilter] = useState("all");
  const [reviewId, setReviewId] = useState(null);
  const [reviewNote, setReviewNote] = useState("");
  const [preview, setPreview] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/rh/atestados", {
        cache: "no-store",
        credentials: "same-origin",
      });
      const json = await readResponse(res);
      setData(json);
      setForm((old) =>
        json.units?.some((u) => u.id === old.unitId)
          ? old
          : { ...old, unitId: json.units?.[0]?.id || "" },
      );
      setError("");
    } catch (e) {
      setError(e.message || "Não foi possível consultar os atestados.");
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (!preview) return;
    const onEscape = (e) => {
      if (e.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [preview]);
  const unitName = useMemo(() => new Map((data?.units || []).map((u) => [u.id, u.name])), [data]);
  const list = useMemo(
    () =>
      (data?.items || []).filter((x) => {
        const text = (
          x.employee_name +
          " " +
          (unitName.get(x.unit_id) || "") +
          " " +
          x.submitted_by
        ).toLowerCase();
        return (
          (status === "all" || x.status === status) &&
          (unitFilter === "all" || x.unit_id === unitFilter) &&
          text.includes(query.trim().toLowerCase())
        );
      }),
    [data, unitName, status, query, unitFilter],
  );
  async function submit(e) {
    e.preventDefault();
    setError("");
    setSuccess("");
    if (!attachment || attachment.size > MAX_SIZE) {
      setError("Anexe um atestado em PDF, PNG, JPG, JPEG ou WebP de até 4,4 MB.");
      return;
    }
    if (form.endDate < form.startDate) {
      setError("A data final precisa ser igual ou posterior à inicial.");
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([key, value]) => fd.append(key, value));
      fd.append("file", attachment);
      const res = await fetch("/api/rh/atestados", {
        method: "POST",
        body: fd,
        credentials: "same-origin",
      });
      const out = await readResponse(res);
      setForm((old) => ({ ...initial, unitId: old.unitId }));
      setAttachment(null);
      const fileInput = document.getElementById("rh-medical-file");
      if (fileInput) fileInput.value = "";
      setSuccess(
        "Atestado registrado no portal e disponível para conferência do RH." +
          (out.emailStatus === "sent"
            ? " Aviso enviado por e-mail."
            : " O envio de aviso por e-mail não foi confirmado."),
      );
      await load();
    } catch (err) {
      setError(err.message || "Não foi possível enviar.");
    } finally {
      setBusy(false);
    }
  }
  async function review(item, newStatus) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const res = await fetch("/api/rh/atestados", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, status: newStatus, reviewNote }),
      });
      await readResponse(res);
      setSuccess(
        newStatus === "approved"
          ? "Atestado conferido pelo RH."
          : "Solicitação de correção registrada.",
      );
      setReviewId(null);
      setReviewNote("");
      await load();
    } catch (e) {
      setError(e.message || "Não foi possível registrar a conferência.");
    } finally {
      setBusy(false);
    }
  }
  const counts = data?.counts || { submitted: 0, approved: 0, changes_requested: 0 };
  return (
    <section className="rh-medical">
      <div className="rh-medical-intro">
        <div>
          <span className="eyebrow">DOCUMENTAÇÃO • DEPARTAMENTO PESSOAL</span>
          <h2>{supervisor ? "Recebimento de atestados" : "Envio de atestados"}</h2>
          <p>Envios por unidade com acesso restrito, histórico e acompanhamento da conferência.</p>
        </div>
        <button className="btn secondary" type="button" onClick={load}>
          <RefreshCw size={16} /> Atualizar
        </button>
      </div>
      {error && (
        <div className="validation" role="alert">
          <AlertTriangle size={16} />
          {error}
        </div>
      )}
      {success && (
        <div className="leader-success" role="status">
          <CheckCircle2 size={16} />
          {success}
        </div>
      )}
      {supervisor && (
        <div className="rh-medical-stats">
          <div>
            <Clock3 size={19} />
            <span>Aguardando conferência</span>
            <strong>{counts.submitted}</strong>
          </div>
          <div>
            <FileCheck2 size={19} />
            <span>Conferidos</span>
            <strong>{counts.approved}</strong>
          </div>
          <div>
            <MessageSquareWarning size={19} />
            <span>Correção solicitada</span>
            <strong>{counts.changes_requested}</strong>
          </div>
        </div>
      )}
      <div className="rh-medical-grid">
        <form className="panel rh-medical-form" onSubmit={submit}>
          <div className="rh-medical-panel-title">
            <FilePlus2 size={20} />
            <div>
              <h3>Novo envio de atestado</h3>
              <p>Preencha os dados administrativos e anexe o documento.</p>
            </div>
          </div>
          <label className="field">
            <span>Unidade *</span>
            <select
              required
              value={form.unitId}
              onChange={(e) => setForm((x) => ({ ...x, unitId: e.target.value }))}
            >
              {(data?.units || []).map((unit) => (
                <option value={unit.id} key={unit.id}>
                  {unit.name || unit.id}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Nome completo do colaborador *</span>
            <input
              required
              maxLength={180}
              minLength={3}
              value={form.employeeName}
              placeholder="Nome do colaborador"
              onChange={(e) => setForm((x) => ({ ...x, employeeName: e.target.value }))}
            />
          </label>
          <div className="rh-medical-dates">
            <label className="field">
              <span>Primeiro dia do afastamento *</span>
              <input
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm((x) => ({ ...x, startDate: e.target.value }))}
              />
            </label>
            <label className="field">
              <span>Último dia do afastamento *</span>
              <input
                type="date"
                required
                min={form.startDate}
                value={form.endDate}
                onChange={(e) => setForm((x) => ({ ...x, endDate: e.target.value }))}
              />
            </label>
            <label className="field">
              <span>Data de emissão (opcional)</span>
              <input
                type="date"
                value={form.issuedDate}
                onChange={(e) => setForm((x) => ({ ...x, issuedDate: e.target.value }))}
              />
            </label>
          </div>
          <label className="field">
            <span>Observações administrativas (opcional)</span>
            <textarea
              rows={3}
              maxLength={1200}
              value={form.notes}
              placeholder="Ex.: necessidade de corrigir registro no ponto. Não informe diagnóstico ou CID."
              onChange={(e) => setForm((x) => ({ ...x, notes: e.target.value }))}
            />
          </label>
          <label htmlFor="rh-medical-file" className="rh-medical-upload">
            <UploadCloud size={22} />
            <strong>{attachment ? attachment.name : "Selecionar atestado"}</strong>
            <small>PDF, PNG, JPG, JPEG ou WebP — até 4,4 MB</small>
            <input
              id="rh-medical-file"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
              required
              onChange={(e) => setAttachment(e.target.files?.[0] || null)}
            />
          </label>
          <p className="rh-medical-privacy">
            <ShieldCheck size={16} /> Documento confidencial: visível apenas ao responsável pelo
            envio e à supervisão autorizada do RH. Não inclua informações médicas nas observações.
          </p>
          <button
            type="submit"
            className="btn rh-medical-send"
            disabled={busy || !form.unitId || !attachment || !data?.units?.length}
          >
            <Send size={16} />
            {busy ? "Registrando..." : "Enviar atestado ao RH"}
          </button>
        </form>
        <div className="panel rh-medical-list">
          <div className="rh-medical-panel-title">
            <FileCheck2 size={20} />
            <div>
              <h3>{supervisor ? "Atestados recebidos" : "Meus atestados enviados"}</h3>
              <p>{list.length} registro(s) encontrado(s)</p>
            </div>
          </div>
          <div className="rh-medical-filters">
            <label className="rh-medical-search">
              <Search size={16} />
              <input
                aria-label="Pesquisar colaborador ou unidade"
                placeholder="Buscar colaborador ou unidade"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <select
              aria-label="Filtrar situação"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">Todas as situações</option>
              <option value="submitted">Aguardando conferência</option>
              <option value="approved">Conferidos</option>
              <option value="changes_requested">Correção solicitada</option>
            </select>
            {supervisor && (
              <select
                aria-label="Filtrar unidade"
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value)}
              >
                <option value="all">Todas as unidades</option>
                {(data?.units || []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          {!data && !error && <p className="rh-medical-empty">Carregando documentos...</p>}
          {data && list.length === 0 && (
            <div className="rh-medical-empty">
              Nenhum atestado encontrado para os filtros selecionados.
            </div>
          )}
          <div className="rh-medical-records">
            {list.map((item) => (
              <article key={item.id} className="rh-medical-record">
                <div className="rh-medical-record-head">
                  <div>
                    <strong>{item.employee_name}</strong>
                    <small>{unitName.get(item.unit_id) || item.unit_id}</small>
                  </div>
                  <span className={"rh-medical-badge " + item.status}>
                    {statuses[item.status] || item.status}
                  </span>
                </div>
                <div className="rh-medical-record-meta">
                  <span>
                    Período:{" "}
                    <b>
                      {formatDate(item.start_date)} a {formatDate(item.end_date)}
                    </b>
                  </span>
                  <span>Recebido: {fmtTime(item.submitted_at)}</span>
                  {supervisor && <span>Enviado por: {item.submitted_by}</span>}
                </div>
                {item.review_note && (
                  <p className="rh-medical-review-note">
                    <MessageSquareWarning size={14} />
                    {item.review_note}
                  </p>
                )}
                <div className="rh-medical-record-actions">
                  <button type="button" className="btn secondary" onClick={() => setPreview(item)}>
                    <Eye size={16} /> Visualizar
                  </button>
                  {supervisor && (
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => {
                        setReviewId(reviewId === item.id ? null : item.id);
                        setReviewNote(item.review_note || "");
                      }}
                    >
                      Conferir
                    </button>
                  )}
                </div>
                {supervisor && reviewId === item.id && (
                  <div className="rh-medical-review-box">
                    <label className="field">
                      <span>Parecer da Verônica / RH</span>
                      <textarea
                        rows={2}
                        value={reviewNote}
                        maxLength={1200}
                        placeholder="Obrigatório para solicitar correção"
                        onChange={(e) => setReviewNote(e.target.value)}
                      />
                    </label>
                    <div className="rh-medical-review-actions">
                      <button
                        type="button"
                        className="btn secondary"
                        disabled={busy || !reviewNote.trim()}
                        onClick={() => review(item, "changes_requested")}
                      >
                        Solicitar correção
                      </button>
                      <button
                        type="button"
                        className="btn"
                        disabled={busy || item.status === "approved"}
                        onClick={() => review(item, "approved")}
                      >
                        <CheckCircle2 size={15} /> Marcar conferido
                      </button>
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>
      </div>
      {preview && (
        <div
          className="rh-class-preview-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.currentTarget === e.target) setPreview(null);
          }}
        >
          <div
            className="rh-class-preview-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Visualização privada do atestado"
          >
            <header>
              <strong>Atestado • {preview.employee_name}</strong>
              <button type="button" aria-label="Fechar documento" onClick={() => setPreview(null)}>
                <X size={21} />
              </button>
            </header>
            {/\.(png|jpe?g|webp)$/i.test(preview.filename) ? (
              <img
                alt={"Atestado enviado de " + preview.employee_name}
                src={"/api/rh/atestados/files?id=" + encodeURIComponent(preview.id)}
              />
            ) : (
              <iframe
                title={"Atestado enviado de " + preview.employee_name}
                src={"/api/rh/atestados/files?id=" + encodeURIComponent(preview.id) + "#toolbar=1"}
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}
