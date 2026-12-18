"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import RhSupportLibrary from "./RhSupportLibrary";
import RhClassDeliveries from "./RhClassDeliveries";
import RhMedicalCertificates from "./RhMedicalCertificates";
import RhVacationRequests from "./RhVacationRequests";
import RhVacationNotifications from "./RhVacationNotifications";
import {
  UsersRound,
  CalendarCheck,
  FileText,
  ExternalLink,
  RefreshCw,
  Save,
  CheckCircle2,
  Clock3,
  AlertTriangle,
  ShieldCheck,
  Settings2,
  Building2,
  Menu,
  X,
  ChevronRight,
  BookOpen,
  ClipboardCheck,
  FileHeart,
} from "lucide-react";

const MANUALS =
  "https://26fitacademia-my.sharepoint.com/:f:/g/personal/veronica_dp_26fit_com_br/IgBdTE_WA0fWT4wYT_t5vd80AaWIVCYBzyQ2ygxgkJxzyFA";
const days = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const fmt = (date) =>
  date ? new Date(date).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";

export default function LeaderManagement({ accessRole }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [supervisorEmail, setSupervisorEmail] = useState("");
  const [tab, setTab] = useState("rotina");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [monthlyPending, setMonthlyPending] = useState(false);
  useEffect(() => {
    let active = true;
    const now = new Date();
    const pts = new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "2-digit",
      timeZone: "America/Sao_Paulo",
    }).formatToParts(now);
    const year = Number(pts.find((x) => x.type === "year")?.value);
    const month = Number(pts.find((x) => x.type === "month")?.value);
    const competence = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 7);
    fetch("/api/rh/classes?competence=" + competence, {
      credentials: "same-origin",
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        const docs = data.documents || [],
          submissions = data.submissions || [];
        const pending = (data.units || []).some((u) => {
          const roster = (data.teachers || []).filter((t) => t.unit_id === u.id && t.active);
          return (
            !roster.length ||
            roster.some((t) => {
              const submission = submissions.find(
                (s) => s.unit_id === u.id && s.teacher_id === t.id,
              );
              return (
                !submission ||
                !["submitted", "approved"].includes(submission.status) ||
                !docs.some((d) => d.submission_id === submission.id && d.kind === "timesheet") ||
                !docs.some((d) => d.submission_id === submission.id && d.kind === "invoice")
              );
            })
          );
        });
        setMonthlyPending(pending);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [tab]);

  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteUnits, setInviteUnits] = useState([]);
  const [invitationUrl, setInvitationUrl] = useState("");
  const [editingLeader, setEditingLeader] = useState(null);
  const [editingLeaderUnits, setEditingLeaderUnits] = useState([]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/leader-management", {
        credentials: "same-origin",
        cache: "no-store",
      });
      const payload = await response.json();
      if (!response.ok) throw Error(payload.error || "Falha ao consultar gestão de líderes.");
      setData(payload);
      setSelected((previous) =>
        payload.units.some((unit) => unit.id === previous) ? previous : payload.units[0]?.id || "",
      );
      setError("");
    } catch (err) {
      setError(err.message || "Não foi possível consultar os dados.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const checks = useMemo(() => new Map((data?.checks || []).map((x) => [x.unit_id, x])), [data]);
  const configs = useMemo(() => new Map((data?.config || []).map((x) => [x.unit_id, x])), [data]);
  const leaderByUnit = useMemo(() => {
    const m = new Map();
    for (const item of data?.leadership || []) {
      if (!item.unit_id) continue;
      if (!m.has(item.unit_id)) m.set(item.unit_id, []);
      m.get(item.unit_id).push(item.name);
    }
    return m;
  }, [data]);
  const current = data?.units.find((x) => x.id === selected);
  const config = configs.get(selected) || {
    classes_enabled: false,
    monthly_due_day: 5,
    weekly_review_weekday: 5,
  };
  const [configEdit, setConfigEdit] = useState(null);
  useEffect(() => {
    setConfigEdit({ ...config });
  }, [selected, data?.config]);
  const navigation = [
    {
      id: "rotina",
      label: "Rotina de ponto",
      description: "Conferências semanais",
      icon: ClipboardCheck,
    },
    {
      id: "coletivas",
      label: "Aulas coletivas",
      description: "Folhas-ponto e notas fiscais",
      icon: CalendarCheck,
    },
    {
      id: "atestados",
      label: "Atestados",
      description: "Envio e conferência pelo RH",
      icon: FileHeart,
    },
    {
      id: "ferias",
      label: "Solicitação de férias",
      description: "Pedidos e aprovações",
      icon: FileText,
    },
    {
      id: "documentos",
      label: "Documentos de apoio",
      description: "Manuais e orientações",
      icon: BookOpen,
    },
    ...(data?.isSupervisor
      ? [
          {
            id: "config",
            label: "Gestão de unidades",
            description: "Configurações e prazos",
            icon: Building2,
          },
          {
            id: "usuarios",
            label: "Acessos dos líderes",
            description: "Convites e permissões",
            icon: UsersRound,
          },
        ]
      : []),
  ];
  const selectTab = (id) => {
    setTab(id);
    setMobileNavOpen(false);
  };
  useEffect(() => {
    if (data && !data.isSupervisor && ["config", "usuarios"].includes(tab)) setTab("rotina");
  }, [data?.isSupervisor, tab]);
  const checkedCount = (data?.units || []).filter((u) => checks.has(u.id)).length;
  const classesCount = (data?.units || []).filter((u) => configs.get(u.id)?.classes_enabled).length;
  const request = async (method, body) => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/leader-management", {
        method,
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(body),
      });
      const payload = await response.json();
      if (!response.ok) throw Error(payload.error || "Falha ao salvar.");
      setNotice("Alteração registrada no Neon.");
      setNotes("");
      await refresh();
    } catch (e) {
      setError(e.message || "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  };
  async function inviteLeader(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    setInvitationUrl("");
    try {
      const response = await fetch("/api/leader-management/invite", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: inviteName, email: inviteEmail, unitIds: inviteUnits }),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Não foi possível convidar.");
      setInvitationUrl(result.url || "");
      setNotice(result.message || "Convite criado.");
      setInviteName("");
      setInviteEmail("");
      setInviteUnits([]);
      await refresh();
    } catch (err) {
      setError(err.message || "Não foi possível enviar o convite.");
    } finally {
      setSaving(false);
    }
  }
  if (loading && !data)
    return <div className="panel leader-loading">Carregando rotina de gestão de ponto…</div>;
  if (error && !data)
    return (
      <div className="panel leader-loading" role="alert">
        {error}
        <button className="btn secondary" onClick={refresh}>
          Tentar novamente
        </button>
      </div>
    );
  return (
    <section className="leader-management rh-leader-layout">
      {mobileNavOpen && (
        <button
          type="button"
          className="rh-nav-overlay"
          aria-label="Fechar menu de navegação"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <aside
        className={"rh-side-menu" + (mobileNavOpen ? " is-open" : "")}
        aria-label="Menu lateral do RH"
      >
        <div className="rh-side-header">
          <div className="rh-side-mark">26</div>
          <div>
            <strong>26fit</strong>
            <small>Gestão de RH</small>
          </div>
          <button
            type="button"
            className="rh-side-close"
            aria-label="Fechar menu"
            onClick={() => setMobileNavOpen(false)}
          >
            <X size={19} />
          </button>
        </div>
        <div className="rh-side-section-label">ÁREA DE TRABALHO</div>
        <nav className="rh-side-links" aria-label="Áreas do departamento pessoal">
          {navigation
            .filter((item) => !["config", "usuarios"].includes(item.id))
            .map(({ id, label, description, icon: Icon }) => (
              <button
                type="button"
                key={id}
                aria-current={tab === id ? "page" : undefined}
                className={"rh-side-link" + (tab === id ? " active" : "")}
                onClick={() => selectTab(id)}
              >
                <Icon size={19} strokeWidth={1.8} />
                <span>
                  <strong>{label}</strong>
                  <small>{description}</small>
                </span>
                {id === "coletivas" && monthlyPending && (
                  <i className="rh-side-pending" aria-label="Pendências" />
                )}
                {tab === id && <ChevronRight className="rh-side-chevron" size={15} />}
              </button>
            ))}
        </nav>
        {data?.isSupervisor && (
          <>
            <div className="rh-side-section-label rh-side-admin-label">ADMINISTRAÇÃO DO RH</div>
            <nav className="rh-side-links" aria-label="Administração do RH">
              {navigation
                .filter((item) => ["config", "usuarios"].includes(item.id))
                .map(({ id, label, description, icon: Icon }) => (
                  <button
                    type="button"
                    key={id}
                    aria-current={tab === id ? "page" : undefined}
                    className={"rh-side-link" + (tab === id ? " active" : "")}
                    onClick={() => selectTab(id)}
                  >
                    <Icon size={19} strokeWidth={1.8} />
                    <span>
                      <strong>{label}</strong>
                      <small>{description}</small>
                    </span>
                    {tab === id && <ChevronRight className="rh-side-chevron" size={15} />}
                  </button>
                ))}
            </nav>
          </>
        )}
        <div className="rh-side-footer">
          <ShieldCheck size={18} />
          <div>
            <strong>{data?.isSupervisor ? "Supervisão RH" : "Acesso de liderança"}</strong>
            <small>
              {data?.isSupervisor ? "Gestão autorizada" : "Somente unidades vinculadas"}
            </small>
          </div>
        </div>
      </aside>
      <div className="rh-leader-content">
        <div className="rh-mobile-nav-row">
          <button
            type="button"
            className="rh-mobile-nav-toggle"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Abrir menu lateral"
            aria-expanded={mobileNavOpen}
          >
            <Menu size={20} /> Menu
          </button>
          <span>{navigation.find((x) => x.id === tab)?.label || "Gestão de RH"}</span>
        </div>
        <div className="rh-vacation-alert-row">
          <RhVacationNotifications onOpenVacation={() => selectTab("ferias")} />
        </div>
        <div className="heading-row leader-heading">
          <div>
            <div className="eyebrow">26FIT • GESTÃO DE PONTO</div>
            <h1>{navigation.find((item) => item.id === tab)?.label || "Gestão de RH"}</h1>
            <p>
              {navigation.find((item) => item.id === tab)?.description ||
                "Departamento pessoal da 26fit"}
            </p>
          </div>
          <button className="btn secondary" onClick={refresh}>
            <RefreshCw size={16} /> Atualizar
          </button>
        </div>
        {tab === "rotina" && (
          <div className="leader-overview">
            <div>
              <Building2 size={20} />
              <span>Unidades no painel</span>
              <strong>{data?.units.length || 0}</strong>
            </div>
            <div>
              <CheckCircle2 size={20} />
              <span>Ponto conferido nesta semana</span>
              <strong>{checkedCount}</strong>
            </div>
            <div>
              <Clock3 size={20} />
              <span>Conferências pendentes</span>
              <strong>{Math.max(0, (data?.units.length || 0) - checkedCount)}</strong>
            </div>
            <div>
              <UsersRound size={20} />
              <span>Unidades com aulas coletivas</span>
              <strong>{classesCount}</strong>
            </div>
          </div>
        )}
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
          </div>
        )}
        {monthlyPending && tab === "coletivas" && (
          <div className="rh-class-reminder" role="status">
            <Clock3 size={19} />
            <span>
              <strong>Documentos mensais de aulas coletivas pendentes</strong>
              <small>
                Você possui entregas de folhas-ponto e notas fiscais ainda não concluídas. O
                lembrete continuará aparecendo quando acessar a página até que todas as entregas
                sejam realizadas.
              </small>
            </span>
            {tab !== "coletivas" && (
              <button type="button" className="btn secondary" onClick={() => setTab("coletivas")}>
                Enviar documentos
              </button>
            )}
          </div>
        )}
        {tab === "rotina" && (data?.units || []).some((u) => !checks.has(u.id)) && (
          <div className="leader-weekly-alert" role="status">
            <Clock3 size={19} />
            <span>
              <strong>Lembrete semanal de conferência do ponto</strong>
              <small>
                {(data.units || []).filter((u) => !checks.has(u.id)).length} unidade(s) ainda
                precisam registrar a conferência desta semana. O alerta permanece até que o ponto
                seja verificado.
              </small>
            </span>
            {tab !== "rotina" && (
              <button type="button" className="btn secondary" onClick={() => setTab("rotina")}>
                Ver pendências
              </button>
            )}
          </div>
        )}
        {tab === "rotina" && (
          <div className="panel leader-panel">
            <div className="section-title">
              <div>
                <h3>📌 Conferência semanal do ponto</h3>
                <p>
                  Semana iniciada em {data?.week?.split("-").reverse().join("/")} · Cada líder
                  registra a conferência da sua unidade.
                </p>
              </div>
              <CalendarCheck size={20} />
            </div>
            <div className="leader-units-list">
              {(data?.units || []).map((u) => (
                <button
                  key={u.id}
                  type="button"
                  className={"leader-unit-item " + (u.id === selected ? "active" : "")}
                  onClick={() => setSelected(u.id)}
                >
                  <span>
                    <strong>{u.name || u.id}</strong>
                    <small>{leaderByUnit.get(u.id)?.join(", ") || "Unidade atribuída"}</small>
                  </span>
                  <span className={"leader-status " + (checks.has(u.id) ? "done" : "pending")}>
                    {checks.has(u.id) ? "Conferido" : "Pendente"}
                  </span>
                </button>
              ))}
            </div>
            {current && (
              <div className="leader-check-card">
                <h3>{current.name}</h3>
                <p>
                  Verifique os registros de entrada e saída, intervalos, faltas, justificativas e
                  divergências antes de confirmar.
                </p>
                {checks.has(selected) ? (
                  <div className="leader-checked">
                    <CheckCircle2 size={18} /> Conferido por {checks.get(selected).reviewed_by} em{" "}
                    {fmt(checks.get(selected).reviewed_at)}
                  </div>
                ) : (
                  <>
                    <label className="field">
                      <span>Observações sobre a conferência (opcional)</span>
                      <textarea
                        value={notes}
                        maxLength={1200}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Pendências ou pontos de atenção encontrados..."
                      />
                    </label>
                    <button
                      className="btn"
                      disabled={saving}
                      onClick={() =>
                        request("POST", { action: "weekly_check", unitId: selected, notes })
                      }
                    >
                      <CheckCircle2 size={16} /> Marcar ponto como conferido
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
        {tab === "coletivas" && <RhClassDeliveries supervisor={!!data?.isSupervisor} />}
        {tab === "atestados" && <RhMedicalCertificates supervisor={!!data?.isSupervisor} />}
        {tab === "ferias" && <RhVacationRequests supervisor={!!data?.isSupervisor} />}
        {tab === "documentos" && <RhSupportLibrary isSupervisor={!!data?.isSupervisor} />}
        {tab === "config" && data?.isSupervisor && (
          <div className="panel leader-panel">
            <div className="section-title">
              <div>
                <h3>Configurações por unidade</h3>
                <p>Defina quais unidades possuem aulas coletivas e os prazos da rotina.</p>
              </div>
              <Settings2 size={20} />
            </div>
            <label className="field">
              <span>Unidade</span>
              <select value={selected} onChange={(e) => setSelected(e.target.value)}>
                {(data?.units || []).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name || u.id}
                  </option>
                ))}
              </select>
            </label>
            {configEdit && (
              <div className="leader-config-fields">
                <label className="toggle-line">
                  <input
                    type="checkbox"
                    checked={!!configEdit.classes_enabled}
                    onChange={(e) =>
                      setConfigEdit((c) => ({ ...c, classes_enabled: e.target.checked }))
                    }
                  />{" "}
                  Esta unidade possui aulas coletivas
                </label>
                <label className="field">
                  <span>Prazo mensal da documentação (dia)</span>
                  <input
                    type="number"
                    min="1"
                    max="28"
                    value={configEdit.monthly_due_day}
                    onChange={(e) =>
                      setConfigEdit((c) => ({ ...c, monthly_due_day: e.target.value }))
                    }
                  />
                </label>
                <label className="field">
                  <span>Dia semanal de conferência do ponto</span>
                  <select
                    value={configEdit.weekly_review_weekday}
                    onChange={(e) =>
                      setConfigEdit((c) => ({
                        ...c,
                        weekly_review_weekday: Number(e.target.value),
                      }))
                    }
                  >
                    {days.map((name, i) => (
                      <option key={name} value={i + 1}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="btn"
                  disabled={saving || !selected}
                  onClick={() =>
                    request("PATCH", {
                      action: "config",
                      unitId: selected,
                      classesEnabled: !!configEdit.classes_enabled,
                      monthlyDueDay: Number(configEdit.monthly_due_day),
                      weeklyReviewWeekday: Number(configEdit.weekly_review_weekday),
                    })
                  }
                >
                  <Save size={16} /> Salvar configurações
                </button>
              </div>
            )}
            {data.canAppoint && (
              <div className="leader-supervisors">
                <h3>Responsáveis pela gestão de ponto</h3>
                <p>
                  Conceda a uma usuária já ativa na Equipe acesso de supervisão deste módulo, sem
                  torná-la administradora comercial.
                </p>
                <label className="field">
                  <span>E-mail cadastrado da responsável</span>
                  <input
                    type="email"
                    value={supervisorEmail}
                    onChange={(e) => setSupervisorEmail(e.target.value)}
                    placeholder="email@26fit.com.br"
                  />
                </label>
                <button
                  className="btn secondary"
                  disabled={saving || !supervisorEmail.trim()}
                  onClick={() =>
                    request("PATCH", { action: "appoint", email: supervisorEmail, enabled: true })
                  }
                >
                  Conceder acesso de supervisão
                </button>
                {(data.supervisors || []).map((x) => (
                  <div className="leader-supervisor-row" key={x.email}>
                    <span>{x.email}</span>
                    <button
                      disabled={saving}
                      onClick={() =>
                        request("PATCH", { action: "appoint", email: x.email, enabled: false })
                      }
                    >
                      Revogar
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {tab === "usuarios" && data?.isSupervisor && (
          <div className="panel leader-panel">
            <div className="section-title">
              <div>
                <h3>Gestão de acessos dos líderes</h3>
                <p>Envie convites para novos líderes e acompanhe as unidades vinculadas.</p>
              </div>
              <UsersRound size={20} />
            </div>
            <form onSubmit={inviteLeader} className="leader-invite-form">
              <label className="field">
                <span>Nome do líder</span>
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Nome completo"
                />
              </label>
              <label className="field">
                <span>E-mail corporativo</span>
                <input
                  required
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="lider@26fit.com.br"
                />
              </label>
              <fieldset className="leader-invite-units">
                <legend>Unidades liberadas para esse líder</legend>
                {(data.units || []).map((u) => (
                  <label key={u.id}>
                    <input
                      type="checkbox"
                      checked={inviteUnits.includes(u.id)}
                      onChange={(e) =>
                        setInviteUnits((v) =>
                          e.target.checked ? [...v, u.id] : v.filter((id) => id !== u.id),
                        )
                      }
                    />
                    {u.name || u.id}
                  </label>
                ))}
              </fieldset>
              <button
                className="btn"
                disabled={
                  saving || !inviteName.trim() || !inviteEmail.trim() || !inviteUnits.length
                }
              >
                Convidar líder
              </button>
            </form>
            {invitationUrl && (
              <div className="leader-info">
                <span>
                  Convite individual criado. Caso o e-mail não chegue, copie e encaminhe este link
                  somente ao destinatário:
                  <br />
                  <input readOnly value={invitationUrl} onFocus={(e) => e.currentTarget.select()} />
                </span>
              </div>
            )}
            <h3>Líderes cadastrados</h3>
            <div className="leader-roster">
              {[
                ...new Map(
                  (data.leadership || []).map((x) => [
                    x.email,
                    { email: x.email, name: x.name, status: x.status },
                  ]),
                ).values(),
              ].map((person) => (
                <div key={person.email}>
                  <strong>{person.name}</strong>
                  <span>
                    {person.email} · {person.status === "active" ? "Ativo" : "Inativo"}
                  </span>
                  <small>
                    {(data.leadership || [])
                      .filter((x) => x.email === person.email && x.unit_id)
                      .map((x) => data.units.find((u) => u.id === x.unit_id)?.name || x.unit_id)
                      .join(" • ") || "Sem unidade atribuída"}
                  </small>
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => {
                      setEditingLeader(person.email);
                      setEditingLeaderUnits(
                        (data.leadership || [])
                          .filter((x) => x.email === person.email && x.unit_id)
                          .map((x) => x.unit_id),
                      );
                    }}
                  >
                    Gerenciar unidades
                  </button>
                  {editingLeader === person.email && (
                    <div className="leader-edit-units">
                      <strong>Unidades liberadas para {person.name}</strong>
                      <div className="leader-edit-unit-list">
                        {(data.units || []).map((u) => (
                          <label key={u.id}>
                            <input
                              type="checkbox"
                              checked={editingLeaderUnits.includes(u.id)}
                              onChange={(e) =>
                                setEditingLeaderUnits((current) =>
                                  e.target.checked
                                    ? [...current, u.id]
                                    : current.filter((id) => id !== u.id),
                                )
                              }
                            />
                            {u.name || u.id}
                          </label>
                        ))}
                      </div>
                      <div className="leader-edit-actions">
                        <button
                          type="button"
                          className="btn secondary"
                          onClick={() => setEditingLeader(null)}
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          className="btn"
                          disabled={saving || !editingLeaderUnits.length}
                          onClick={async () => {
                            await request("PATCH", {
                              action: "assign_leader",
                              email: person.email,
                              unitIds: editingLeaderUnits,
                            });
                            setEditingLeader(null);
                          }}
                        >
                          Salvar unidades
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
