"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutDashboard,
  ListTodo,
  Wrench,
  ShoppingCart,
  ClipboardCheck,
  CalendarDays,
  Droplets,
  FileHeart,
  BookOpen,
  Menu,
  X,
  CheckCircle2,
  Clock3,
  AlertTriangle,
  Plus,
  RefreshCw,
  ChevronRight,
  Building2,
  Activity,
  FileText,
  FileSpreadsheet,
  Download,
  Camera,
  Inbox,
  ShieldCheck,
} from "lucide-react";
import RhWeeklyPoint from "./RhWeeklyPoint";
import RhClassManagement from "./RhClassManagement";
import RhPurchaseSheet from "./RhPurchaseSheet";
import MaintenanceQuoteGenerator from "./MaintenanceQuoteGenerator";
import RhUtilityReadings from "./RhUtilityReadings";
import RhMedicalCertificates from "./RhMedicalCertificates";
import RhVacationRequests from "./RhVacationRequests";
import RhSupportLibrary from "./RhSupportLibrary";
import RhLeaderClassChecklist from "./RhLeaderClassChecklist";
const sectionGroups = [
  [
    "Visão geral",
    [
      ["painel", "Meu painel", "Resumo da unidade", LayoutDashboard],
      ["demandas", "Minhas demandas", "Tarefas e prazos", ListTodo],
    ],
  ],
  [
    "Operações",
    [
      ["manutencao", "Manutenção", "Solicitações e acompanhamento", Wrench],
      ["orcamentos", "Orçamentos", "Comparar prestadores e gerar Excel", FileSpreadsheet],
      ["compras", "Solicitação de compras", "Gerar e compartilhar Excel", ShoppingCart],
      ["medidores", "Água e energia", "Leituras e fotografias", Droplets],
    ],
  ],
  [
    "Pessoas e RH",
    [
      ["ponto", "Rotina de ponto", "Conferência semanal", ClipboardCheck],
      ["aulas", "Aulas coletivas", "Folhas-ponto e notas fiscais", CalendarDays],
      ["atestados", "Atestados", "Envio de justificativas", FileHeart],
      ["ferias", "Solicitação de férias", "Acompanhar solicitações", FileText],
    ],
  ],
  ["Recursos", [["documentos", "Documentos de apoio", "Manuais e orientações", BookOpen]]],
];
const sections = sectionGroups.flatMap(([, items]) => items);
const priorities = { baixa: "Baixa", normal: "Normal", alta: "Alta", urgente: "Urgente" };
const categories = {
  geral: "Geral",
  manutencao: "Manutenção",
  compras: "Compras",
  ponto: "Ponto",
  aulas: "Aulas coletivas",
  infraestrutura: "Infraestrutura",
  outro: "Outros",
};
const statuses = { pendente: "Pendente", andamento: "Em andamento", concluida: "Concluída" };
const formatDate = (s) => (s ? s.split("-").reverse().join("/") : "Sem prazo");
function SummaryCard({ icon: Icon, title, value, tone = "pending" }) {
  return (
    <div className={"leader-metric leader-metric-" + tone}>
      <span className="leader-metric-icon">
        <Icon size={21} strokeWidth={2.1} />
      </span>
      <div>
        <span className="leader-metric-label">{title}</span>
        <strong>{value}</strong>
      </div>
    </div>
  );
}
function TaskMetrics({ tasks, today, loading }) {
  const count = (fn) => (loading ? "—" : tasks.filter(fn).length);
  return (
    <div className="leader-metrics">
      <SummaryCard
        icon={Clock3}
        title="Pendentes"
        tone="pending"
        value={count((x) => x.status === "pendente")}
      />
      <SummaryCard
        icon={Activity}
        title="Em andamento"
        tone="progress"
        value={count((x) => x.status === "andamento")}
      />
      <SummaryCard
        icon={CheckCircle2}
        title="Concluídas"
        tone="done"
        value={count((x) => x.status === "concluida")}
      />
      <SummaryCard
        icon={AlertTriangle}
        title="Atrasadas"
        tone="late"
        value={count((x) => x.status !== "concluida" && x.due_on && today && x.due_on < today)}
      />
    </div>
  );
}
function SectionHeading({ icon: Icon, title, description, action, tone = "" }) {
  return (
    <header className={"leader-section-heading " + tone}>
      <span className="leader-section-icon">
        <Icon size={21} strokeWidth={2.1} />
      </span>
      <div className="leader-section-heading-text">
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {action}
    </header>
  );
}
function TaskView({ data, unitId, onChange, maintenanceOnly = false, canMaintenance = false }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState(maintenanceOnly ? "manutencao" : "geral");
  const [priority, setPriority] = useState("normal");
  const [dueOn, setDueOn] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const filtered = (data?.tasks || []).filter(
    (x) =>
      x.unit_id === unitId &&
      (maintenanceOnly
        ? x.category === "manutencao"
        : canMaintenance || x.category !== "manutencao"),
  );
  async function action(payload) {
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const res = await fetch("/api/lider/demandas", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unitId, ...payload }),
      });
      const body = await res.json();
      if (!res.ok) throw Error(body.error || "Não foi possível salvar.");
      await onChange();
      setSuccess(payload.action === "create" ? "Demanda registrada." : "Situação atualizada.");
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function uploadPhoto(taskId, file) {
    if (!file) return;
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const form = new FormData();
      form.set("taskId", taskId);
      form.set("photo", file);
      const res = await fetch("/api/lider/demandas/photo", {
        method: "POST",
        body: form,
        credentials: "same-origin",
      });
      const result = await res.json();
      if (!res.ok) throw Error(result.error || "Não foi possível enviar foto.");
      await onChange();
      setSuccess("Fotografia anexada à demanda.");
    } catch (e) {
      setError(e.message || "Erro ao anexar foto.");
    } finally {
      setBusy(false);
    }
  }
  async function create(e) {
    e.preventDefault();
    const ok = await action({
      action: "create",
      title,
      description,
      category: maintenanceOnly ? "manutencao" : category,
      priority,
      dueOn,
    });
    if (ok) {
      setTitle("");
      setDescription("");
      setDueOn("");
      setPriority("normal");
    }
  }
  const shown =
    statusFilter === "all" ? filtered : filtered.filter((x) => statusFilter === x.status);
  const filters = [["all", "Todas"], ...Object.entries(statuses)];
  return (
    <div className="leader-task-area">
      <TaskMetrics tasks={filtered} today={data?.today} loading={!data} />
      <div className="leader-task-layout">
        <section className="panel leader-task-panel leader-task-create">
          <SectionHeading
            icon={maintenanceOnly ? Wrench : Plus}
            title={maintenanceOnly ? "Nova solicitação de manutenção" : "Criar demanda da unidade"}
            description={
              maintenanceOnly
                ? "Registre o equipamento ou serviço, prazo e prioridade."
                : "Registre a atividade, seu prazo e prioridade."
            }
          />
          {error && (
            <div className="leader-feedback leader-feedback-error" role="alert">
              <AlertTriangle size={18} />
              {error}
            </div>
          )}
          {success && (
            <div className="leader-feedback leader-feedback-success" role="status">
              <CheckCircle2 size={18} />
              {success}
            </div>
          )}
          <form onSubmit={create} className="leader-task-form">
            <label className="field">
              <span>{maintenanceOnly ? "Equipamento ou serviço" : "Título da demanda"}</span>
              <input
                required
                minLength={3}
                maxLength={180}
                value={title}
                placeholder={
                  maintenanceOnly
                    ? "Ex.: Esteira 03 sem funcionar"
                    : "Ex.: Conferir escala de professores"
                }
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Descrição / detalhes</span>
              <textarea
                rows={4}
                maxLength={1800}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Descreva a necessidade, local e informações para acompanhamento."
              />
            </label>
            <div className="leader-task-fields">
              {!maintenanceOnly && (
                <label className="field leader-task-category">
                  <span>Categoria</span>
                  <select value={category} onChange={(e) => setCategory(e.target.value)}>
                    {Object.entries(categories)
                      .filter(([v]) => v !== "manutencao" || canMaintenance)
                      .map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              <label className="field">
                <span>Prioridade</span>
                <select value={priority} onChange={(e) => setPriority(e.target.value)}>
                  {Object.entries(priorities).map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span>
                  Prazo <span className="leader-optional">(opcional)</span>
                </span>
                <input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
              </label>
            </div>
            <div className="leader-task-form-footer">
              <button
                className="btn leader-primary-action"
                type="submit"
                disabled={busy || !unitId || title.trim().length < 3}
              >
                <Plus size={18} />
                {busy ? "Salvando..." : "Registrar demanda"}
              </button>
              <small>O registro fica vinculado à unidade selecionada.</small>
            </div>
          </form>
        </section>
        <section className="panel leader-task-panel leader-task-tracking">
          <SectionHeading
            icon={ListTodo}
            tone="leader-section-neutral"
            title={maintenanceOnly ? "Acompanhamento da manutenção" : "Demandas registradas"}
            description={
              data
                ? filtered.length +
                  (filtered.length === 1 ? " registro na unidade" : " registros na unidade")
                : "Carregando registros..."
            }
            action={
              unitId && (
                <a
                  className="btn secondary leader-export-button"
                  href={
                    "/api/lider/demandas/export?unitId=" +
                    encodeURIComponent(unitId) +
                    "&type=" +
                    (maintenanceOnly ? "manutencao" : "all")
                  }
                >
                  <Download size={17} /> Exportar Excel
                </a>
              )
            }
          />
          <nav className="leader-status-filters" aria-label="Filtrar demandas por situação">
            {filters.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={statusFilter === value}
                className={statusFilter === value ? "active" : ""}
                onClick={() => setStatusFilter(value)}
              >
                {label}
              </button>
            ))}
          </nav>
          {!data ? (
            <div className="leader-empty-state" role="status">
              <Clock3 size={29} />
              <strong>Carregando demandas</strong>
              <p>Aguarde a atualização das informações.</p>
            </div>
          ) : shown.length === 0 ? (
            <div className="leader-empty-state">
              <span className="leader-empty-icon">
                <Inbox size={30} strokeWidth={1.8} />
              </span>
              <strong>
                {filtered.length
                  ? "Nenhum registro nesta situação"
                  : unitId
                    ? "Nenhuma demanda registrada"
                    : "Nenhuma unidade disponível"}
              </strong>
              <p>
                {filtered.length
                  ? "Escolha outra situação para ver os registros."
                  : unitId
                    ? "As solicitações aparecerão aqui assim que forem registradas."
                    : "Selecione uma unidade autorizada."}
              </p>
              {filtered.length > 0 && (
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => setStatusFilter("all")}
                >
                  Ver todas
                </button>
              )}
            </div>
          ) : (
            <div className="leader-task-list">
              {shown.map((item) => {
                const overdue =
                  item.status !== "concluida" &&
                  item.due_on &&
                  data?.today &&
                  item.due_on < data.today;
                return (
                  <article
                    key={item.id}
                    className={
                      "leader-task-card leader-task-" + item.status + (overdue ? " is-overdue" : "")
                    }
                  >
                    <div className="leader-task-card-main">
                      <div className="leader-task-card-heading">
                        <h3>{item.title}</h3>
                        <span className={"leader-status-badge leader-status-" + item.status}>
                          {statuses[item.status]}
                        </span>
                      </div>
                      <div className="leader-task-meta">
                        <span>{categories[item.category] || "Geral"}</span>
                        <span className={"leader-priority-badge leader-priority-" + item.priority}>
                          {priorities[item.priority] || "Normal"}
                        </span>
                        <span className={overdue ? "leader-overdue-text" : ""}>
                          <CalendarDays size={14} /> {formatDate(item.due_on)}
                          {overdue ? " · Atrasada" : ""}
                        </span>
                      </div>
                      {item.description && (
                        <p className="leader-task-description">{item.description}</p>
                      )}
                      <small className="leader-task-owner">
                        Responsável: {item.assigned_to || item.created_by}
                      </small>
                      <div className="leader-task-card-attachments">
                        <label className={"leader-file-button" + (busy ? " is-disabled" : "")}>
                          <Camera size={15} /> Anexar foto
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            disabled={busy}
                            onChange={(e) => {
                              uploadPhoto(item.id, e.target.files?.[0]);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        {(data?.photos || [])
                          .filter((p) => p.task_id === item.id)
                          .map((p) => (
                            <a
                              key={p.id}
                              className="leader-photo-link"
                              href={"/api/lider/demandas/photo?id=" + encodeURIComponent(p.id)}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Ver foto anexada
                            </a>
                          ))}
                      </div>
                    </div>
                    <label className="field leader-task-status-select">
                      <span>Alterar situação</span>
                      <select
                        disabled={busy}
                        value={item.status}
                        onChange={(e) =>
                          action({ action: "status", id: item.id, status: e.target.value })
                        }
                      >
                        {Object.entries(statuses).map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </label>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
export default function LeaderWorkspace({ leaderName = "", initialTabs = [] }) {
  const [tabs, setTabs] = useState(initialTabs);
  const visibleGroups = sectionGroups
    .map(([label, items]) => [
      label,
      items.filter((item) => item[0] === "painel" || tabs.includes(item[0])),
    ])
    .filter(([, items]) => items.length > 0);
  const visibleSections = visibleGroups.flatMap(([, items]) => items);
  const [requestedTab, setTab] = useState("painel");
  const tab = visibleSections.some((x) => x[0] === requestedTab) ? requestedTab : "painel";
  const [unitId, setUnitId] = useState("");
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const accessKey = useRef("");
  const requestVersion = useRef(0);
  const refresh = useCallback(async (accessOnly = false) => {
    const version = ++requestVersion.current;
    const response = await fetch("/api/lider/context", {
      credentials: "same-origin",
      cache: "no-store",
    });
    const context = await response.json();
    if (version !== requestVersion.current) return;
    if (!response.ok) {
      setTabs([]);
      setPayload(null);
      setTab("painel");
      accessKey.current = "";
      throw Error(context.error || "Não foi possível consultar suas permissões.");
    }
    const allowed = context.tabs || [];
    const nextKey = JSON.stringify([allowed, context.units.map((u) => u.id)]);
    const changed = accessKey.current !== nextKey;
    setTabs(allowed);
    setTab((old) => (allowed.includes(old) ? old : "painel"));
    setUnitId((old) =>
      context.units.some((u) => u.id === old) ? old : context.units[0]?.id || "",
    );
    if (changed) setPayload({ ...context, tasks: [], photos: [] });
    if (accessOnly && !changed) return;
    if (!allowed.includes("demandas") && !allowed.includes("manutencao")) {
      accessKey.current = nextKey;
      setPayload({ ...context, tasks: [], photos: [] });
      setError("");
      return;
    }
    const res = await fetch("/api/lider/demandas", {
      credentials: "same-origin",
      cache: "no-store",
    });
    const result = await res.json();
    if (version !== requestVersion.current) return;
    if (!res.ok) {
      accessKey.current = "";
      setPayload({ ...context, tasks: [], photos: [] });
      throw Error(result.error || "Não foi possível consultar as demandas.");
    }
    accessKey.current = nextKey;
    setPayload({ ...result, units: context.units });
    setError("");
  }, []);
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible") refresh(true).catch((e) => setError(e.message));
    };
    refresh().catch((e) => setError(e.message));
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    const timer = window.setInterval(check, 60000);
    return () => {
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(timer);
    };
  }, [refresh]);
  const canDemand = tabs.includes("demandas");
  const canMaintenance = tabs.includes("manutencao");
  const canUtilities = tabs.includes("medidores");
  const tasks = useMemo(
    () =>
      payload?.tasks.filter(
        (x) => x.unit_id === unitId && (x.category === "manutencao" ? canMaintenance : canDemand),
      ) || [],
    [payload, unitId, canMaintenance, canDemand],
  );
  const late = tasks.filter(
    (x) => x.status !== "concluida" && x.due_on && payload?.today && x.due_on < payload.today,
  );
  const unit = payload?.units.find((x) => x.id === unitId);
  function navigate(id) {
    if (id !== "painel" && !tabs.includes(id)) return;
    setTab(id);
    setMobileOpen(false);
  }
  const selected = visibleSections.find((x) => x[0] === tab) || sections[0];
  const SelectedIcon = selected[3];
  const activeGroup =
    visibleGroups.find(([, items]) => items.some((item) => item[0] === tab))?.[0] ||
    "Gestão da unidade";
  return (
    <section className="leader-management rh-leader-layout leader-design">
      {mobileOpen && (
        <button
          type="button"
          className="rh-nav-overlay"
          aria-label="Fechar menu"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        className={"rh-side-menu" + (mobileOpen ? " is-open" : "")}
        aria-label="Navegação da gestão de unidade"
      >
        <div className="rh-side-header">
          <div
            style={{
              background: "#fff",
              padding: "4px 8px",
              borderRadius: 10,
              display: "flex",
              alignItems: "center",
            }}
          >
            <img
              src="/velora-one-logo.svg"
              alt="Velora One"
              style={{ width: 150, height: 45, objectFit: "contain" }}
            />
          </div>
          <button
            className="rh-side-close"
            type="button"
            aria-label="Fechar menu"
            onClick={() => setMobileOpen(false)}
          >
            <X size={19} />
          </button>
        </div>
        <nav className="rh-side-links leader-nav-groups" aria-label="Ferramentas da unidade">
          {visibleGroups.map(([label, items]) => (
            <div className="leader-nav-group" key={label}>
              <div className="rh-side-section-label">{label}</div>
              {items.map(([id, title, description, Icon]) => (
                <button
                  key={id}
                  type="button"
                  className={"rh-side-link" + (tab === id ? " active" : "")}
                  aria-current={tab === id ? "page" : undefined}
                  onClick={() => navigate(id)}
                >
                  <Icon size={19} strokeWidth={1.8} />
                  <span>
                    <strong>{title}</strong>
                    <small>{description}</small>
                  </span>
                  {tab === id && <ChevronRight size={16} className="rh-side-chevron" />}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="rh-side-footer">
          <Building2 size={18} />
          <div>
            <strong>Unidade vinculada</strong>
            <small>{unit?.name || "Acesso por unidade"}</small>
          </div>
        </div>
      </aside>
      <div className="rh-leader-content">
        <div className="rh-mobile-nav-row">
          <button
            type="button"
            className="rh-mobile-nav-toggle"
            onClick={() => setMobileOpen(true)}
          >
            <Menu size={18} /> Menu
          </button>
          <span>{selected[1]}</span>
        </div>
        {tabs.includes("aulas") && (
          <RhLeaderClassChecklist onOpenClasses={() => navigate("aulas")} />
        )}
        {tab === "painel" && late.length > 0 && (
          <div
            role="status"
            style={{
              background: "#fff7eb",
              border: "1px solid #efd5b1",
              borderRadius: 12,
              padding: "12px 16px",
              marginBottom: 14,
              display: "flex",
              gap: 12,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <AlertTriangle size={20} color="#a85c1b" />
            <span style={{ flex: "1 1 220px", fontSize: 13 }}>
              <strong>{late.length} demanda(s) com prazo vencido.</strong> Confira e atualize as
              atividades pendentes.
            </span>
            <button
              type="button"
              className="btn secondary"
              onClick={() => navigate(canDemand ? "demandas" : "manutencao")}
            >
              {canDemand ? "Ver demandas" : "Ver manutenção"}
            </button>
          </div>
        )}
        <header className="heading-row leader-heading leader-hero">
          <div className="leader-hero-main">
            <span className="leader-hero-icon">
              <SelectedIcon size={30} strokeWidth={1.9} />
            </span>
            <div>
              <span className="leader-hero-category">{activeGroup}</span>
              <h1>{selected[1]}</h1>
              <p>{selected[2]}</p>
            </div>
          </div>
          <button
            className="btn leader-refresh"
            type="button"
            onClick={() => refresh().catch((e) => setError(e.message))}
          >
            <RefreshCw size={17} /> Atualizar
          </button>
        </header>
        {error && (
          <div className="validation" role="alert" style={{ marginBottom: 16 }}>
            <AlertTriangle size={17} />
            {error}
          </div>
        )}
        <div className="panel leader-unit-control">
          <span className="leader-unit-icon">
            <Building2 size={23} strokeWidth={2} />
          </span>
          <label className="field leader-unit-field">
            <span>Unidade em gestão</span>
            <select
              value={unitId}
              onChange={(e) => setUnitId(e.target.value)}
              disabled={!payload?.units.length}
            >
              {!payload?.units.length && (
                <option value="">
                  {payload ? "Nenhuma unidade disponível" : "Carregando unidades..."}
                </option>
              )}
              {(payload?.units || []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          {payload && (
            <span className="leader-unit-scope">
              <ShieldCheck size={16} /> {payload.units.length}{" "}
              {payload.units.length === 1 ? "unidade autorizada" : "unidades autorizadas"}
            </span>
          )}
        </div>
        {tab === "painel" && (
          <div style={{ display: "grid", gap: 17 }}>
            <section className="panel" style={{ padding: 22 }}>
              <h2 style={{ margin: "0 0 7px" }}>Organize sua rotina em um só lugar</h2>
              <p style={{ margin: 0, opacity: 0.72 }}>
                Bem-vindo(a), {leaderName || "líder"}. Utilize as ferramentas liberadas pela
                administração para a gestão de {unit?.name || "sua unidade"}.
              </p>
            </section>
            {(canDemand || canMaintenance) && (
              <TaskMetrics tasks={tasks} today={payload?.today} loading={!payload} />
            )}
            <section className="panel" style={{ padding: 22 }}>
              <h2 style={{ margin: "0 0 15px" }}>Acesso rápido</h2>
              {!tabs.length && (
                <p role="status">
                  Novas ferramentas serão disponibilizadas aqui conforme a administração liberar as
                  etapas de teste.
                </p>
              )}
              <div className="leader-quick-grid">
                {visibleSections
                  .filter((x) => x[0] !== "painel")
                  .map(([id, label, description, Icon]) => (
                    <button
                      type="button"
                      key={id}
                      onClick={() => navigate(id)}
                      className="leader-quick-card"
                    >
                      <span className="leader-quick-icon">
                        <Icon size={23} />
                      </span>
                      <strong>{label}</strong>
                      <small>{description}</small>
                      <ChevronRight className="leader-quick-arrow" size={19} />
                    </button>
                  ))}
              </div>
            </section>
            {(canDemand || canMaintenance) && (
              <section className="panel" style={{ padding: 22 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 10,
                    alignItems: "center",
                  }}
                >
                  <h2 style={{ margin: 0 }}>Prioridades da unidade</h2>
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => navigate(canDemand ? "demandas" : "manutencao")}
                  >
                    Ver todas <ChevronRight size={16} />
                  </button>
                </div>
                {!tasks.length ? (
                  <p style={{ marginTop: 15 }}>Ainda não há registros nesta unidade.</p>
                ) : (
                  <div style={{ display: "grid", gap: 8, marginTop: 16 }}>
                    {tasks
                      .filter((x) => x.status !== "concluida")
                      .slice(0, 6)
                      .map((x) => (
                        <div
                          key={x.id}
                          style={{
                            padding: 12,
                            border: "1px solid #e5e7eb",
                            borderRadius: 10,
                            display: "flex",
                            justifyContent: "space-between",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <div>
                            <strong>{x.title}</strong>
                            <div style={{ fontSize: 12, opacity: 0.7 }}>
                              {priorities[x.priority]} · {formatDate(x.due_on)}
                            </div>
                          </div>
                          <span className={"leader-status-badge leader-status-" + x.status}>
                            {statuses[x.status]}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
        {tab === "manutencao" && tabs.includes("orcamentos") && (
          <section className="panel leader-quote-shortcut">
            <div className="leader-quote-shortcut-icon">
              <FileSpreadsheet size={25} />
            </div>
            <div>
              <h2>Precisa comparar prestadores?</h2>
              <p>Monte a planilha de orçamentos e encaminhe pelo WhatsApp para avaliação.</p>
            </div>
            <button
              type="button"
              className="btn leader-quote-link"
              onClick={() => navigate("orcamentos")}
            >
              Abrir orçamentos <ChevronRight size={16} />
            </button>
          </section>
        )}
        {tab === "orcamentos" && (
          <MaintenanceQuoteGenerator key={unitId} unit={unit} requesterName={leaderName} />
        )}
        {(tab === "demandas" || tab === "manutencao") && (
          <TaskView
            key={tab + ":" + canMaintenance}
            data={payload}
            unitId={unitId}
            onChange={refresh}
            maintenanceOnly={tab === "manutencao"}
            canMaintenance={canMaintenance}
          />
        )}
        {tab === "compras" && <RhPurchaseSheet />}
        {tab === "ponto" && <RhWeeklyPoint supervisor={false} />}
        {tab === "aulas" && <RhClassManagement supervisor={false} />}
        {canUtilities && tab === "medidores" && <RhUtilityReadings supervisor={false} />}
        {tab === "atestados" && <RhMedicalCertificates supervisor={false} />}
        {tab === "ferias" && <RhVacationRequests supervisor={false} />}
        {tab === "documentos" && <RhSupportLibrary isSupervisor={false} />}
      </div>
    </section>
  );
}
