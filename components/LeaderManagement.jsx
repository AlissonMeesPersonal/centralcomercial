"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import RhSupportLibrary from "./RhSupportLibrary";
import RhClassManagement from "./RhClassManagement";
import RhLeaderClassChecklist from "./RhLeaderClassChecklist";
import RhMedicalCertificates from "./RhMedicalCertificates";
import RhVacationRequests from "./RhVacationRequests";
import RhVacationNotifications from "./RhVacationNotifications";
import RhWeeklyPoint from "./RhWeeklyPoint";
import RhPurchaseSheet from "./RhPurchaseSheet";
import RhUnitSelector from "./RhUnitSelector";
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
  ArrowLeftRight,
  ShoppingCart,
} from "lucide-react";

const MANUALS =
  "https://26fitacademia-my.sharepoint.com/:f:/g/personal/veronica_dp_26fit_com_br/IgBdTE_WA0fWT4wYT_t5vd80AaWIVCYBzyQ2ygxgkJxzyFA";
const days = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
const fmt = (date) =>
  date ? new Date(date).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—";

export default function LeaderManagement({ accessRole, initialPermissions = [] }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [supervisorEmail, setSupervisorEmail] = useState("");
  const [requestedTab, setTab] = useState("rotina");
  const permissions = data?.permissions || initialPermissions;
  const permitted = (key) => permissions.includes(key);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [monthlyPending, setMonthlyPending] = useState(false);
  useEffect(() => {
    if (!permitted("classes_read")) {
      setMonthlyPending(false);
      return;
    }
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
  }, [requestedTab, permissions]);

  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteUnits, setInviteUnits] = useState([]);
  const [invitationUrl, setInvitationUrl] = useState("");
  const [editingLeader, setEditingLeader] = useState(null);
  const [editingLeaderUnits, setEditingLeaderUnits] = useState([]);
  const [transferUnit, setTransferUnit] = useState("");
  const [transferFrom, setTransferFrom] = useState("");
  const [transferTo, setTransferTo] = useState("");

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
      setData(null);
      setError(err.message || "Não foi possível consultar os dados.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    refresh();
    const update = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const timer = setInterval(update, 60000);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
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
  const activeLeaders = useMemo(
    () =>
      [
        ...new Map(
          (data?.leadership || [])
            .filter((x) => x.status === "active")
            .map((x) => [x.email.toLowerCase(), { email: x.email.toLowerCase(), name: x.name }]),
        ).values(),
      ].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [data?.leadership],
  );
  const selectedTransferUnit = (data?.units || []).find((u) => u.id === transferUnit);
  const leadersAtUnit = activeLeaders.filter((leader) =>
    (data?.leadership || []).some(
      (link) => link.unit_id === transferUnit && link.email.toLowerCase() === leader.email,
    ),
  );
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
      id: "compras",
      label: "Solicitação de compras",
      description: "Gerar Excel e enviar ao Compras",
      icon: ShoppingCart,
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
  const permissionByTab = {
    rotina: "weekly_point",
    coletivas: "classes_read",
    compras: "purchases",
    atestados: "certificates",
    ferias: "vacations",
    documentos: "library",
    config: "units_config",
    usuarios: "leaders_read",
  };
  const visibleNavigation = navigation.filter((item) => permitted(permissionByTab[item.id]));
  const tab = visibleNavigation.some((item) => item.id === requestedTab)
    ? requestedTab
    : visibleNavigation[0]?.id || "none";
  const selectTab = (id) => {
    if (!visibleNavigation.some((item) => item.id === id)) return;
    setTab(id);
    setMobileNavOpen(false);
  };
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
      return { ok: true };
    } catch (e) {
      setError(e.message || "Não foi possível salvar.");
      return { ok: false };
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
          <img
            className="rh-side-brand-symbol"
            src="/velora-one-symbol.svg"
            alt=""
            width="42"
            height="42"
          />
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
          {visibleNavigation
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
              {visibleNavigation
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
          <span>{visibleNavigation.find((x) => x.id === tab)?.label || "Gestão de RH"}</span>
        </div>
        {data && !data.isSupervisor && (
          <RhLeaderClassChecklist onOpenClasses={() => selectTab("coletivas")} />
        )}
        {permitted("vacations") && (
          <div className="rh-vacation-alert-row">
            <RhVacationNotifications onOpenVacation={() => selectTab("ferias")} />
          </div>
        )}
        <div className="heading-row leader-heading">
          <div>
            <div className="eyebrow">26FIT • GESTÃO DE PONTO</div>
            <h1>{visibleNavigation.find((item) => item.id === tab)?.label || "Gestão de RH"}</h1>
            <p>
              {visibleNavigation.find((item) => item.id === tab)?.description ||
                "Departamento pessoal da 26fit"}
            </p>
          </div>
          <button className="btn secondary" onClick={refresh}>
            <RefreshCw size={16} /> Atualizar
          </button>
        </div>
        {tab === "none" && (
          <p>Nenhuma funcionalidade está autorizada. Solicite acesso à administração.</p>
        )}
        {tab === "rotina" && <RhWeeklyPoint supervisor={!!data?.isSupervisor} />}
        {tab === "coletivas" && (
          <RhClassManagement
            supervisor={!!data?.isSupervisor}
            onPendingChange={setMonthlyPending}
          />
        )}
        {tab === "compras" && <RhPurchaseSheet supervisor={!!data?.isSupervisor} />}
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
                <p>
                  Pré-cadastre líderes, vincule unidades e libere acessos somente após validação.
                </p>
              </div>
              <UsersRound size={20} />
            </div>
            <section className="leader-transfer-panel">
              <div className="leader-transfer-title">
                <ArrowLeftRight size={21} />
                <div>
                  <h3>Trocar líder de uma unidade</h3>
                  <p>
                    Transfira o acesso da unidade para outro líder sem apagar documentos ou
                    históricos anteriores.
                  </p>
                </div>
              </div>
              <div className="leader-transfer-fields">
                <label className="field">
                  <span>Unidade *</span>
                  <select
                    value={transferUnit}
                    onChange={(e) => {
                      setTransferUnit(e.target.value);
                      setTransferFrom("");
                      setTransferTo("");
                    }}
                  >
                    <option value="">Selecione a unidade</option>
                    {(data.units || []).map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name || u.id}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Líder atual *</span>
                  <select
                    value={transferFrom}
                    disabled={!transferUnit}
                    onChange={(e) => setTransferFrom(e.target.value)}
                  >
                    <option value="">Selecione o responsável atual</option>
                    {leadersAtUnit.map((leader) => (
                      <option key={leader.email} value={leader.email}>
                        {leader.name} ({leader.email})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Novo líder *</span>
                  <select
                    value={transferTo}
                    disabled={!transferFrom}
                    onChange={(e) => setTransferTo(e.target.value)}
                  >
                    <option value="">Selecione o novo responsável</option>
                    {activeLeaders
                      .filter((leader) => leader.email !== transferFrom)
                      .map((leader) => (
                        <option key={leader.email} value={leader.email}>
                          {leader.name} ({leader.email})
                        </option>
                      ))}
                  </select>
                </label>
              </div>
              <div className="leader-transfer-bottom">
                <span>
                  O líder anterior perderá o acesso <strong>somente a esta unidade</strong>. Outros
                  acessos permanecerão ativos.
                </span>
                <button
                  type="button"
                  className="btn"
                  disabled={saving || !transferUnit || !transferFrom || !transferTo}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        "Confirmar troca de líder da unidade " +
                          (selectedTransferUnit?.name || "selecionada") +
                          "? O responsável anterior perderá acesso à unidade.",
                      )
                    )
                      return;
                    const response = await request("PATCH", {
                      action: "transfer_leader",
                      unitId: transferUnit,
                      fromEmail: transferFrom,
                      toEmail: transferTo,
                    });
                    if (response?.ok) {
                      setTransferFrom("");
                      setTransferTo("");
                    }
                  }}
                >
                  <ArrowLeftRight size={16} /> Confirmar troca
                </button>
              </div>
            </section>
            <form
              className="leader-invite-form rh-leader-pre-register"
              onSubmit={async (e) => {
                e.preventDefault();
                const result = await request("POST", {
                  action: "register_leader",
                  name: inviteName,
                  email: inviteEmail,
                });
                if (result?.ok) {
                  setInviteName("");
                  setInviteEmail("");
                  setNotice(
                    "Líder pré-cadastrado, sem acesso. Agora escolha as unidades e, depois da verificação do e-mail, ative o perfil.",
                  );
                }
              }}
            >
              <div className="rh-leader-pre-register-heading">
                <ShieldCheck size={20} />
                <div>
                  <h3>1. Pré-cadastrar novo líder</h3>
                  <p>
                    Cadastre nome e e-mail, sem envio de convite e sem liberar acesso à plataforma.
                  </p>
                </div>
              </div>
              <label className="field">
                <span>Nome completo *</span>
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  autoComplete="off"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Nome completo do líder"
                />
              </label>
              <label className="field">
                <span>E-mail do líder *</span>
                <input
                  required
                  type="email"
                  autoComplete="off"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="lider@26fit.com.br"
                />
              </label>
              <div className="rh-leader-register-actions">
                <button
                  className="btn"
                  disabled={saving || inviteName.trim().length < 2 || !inviteEmail.trim()}
                >
                  <UsersRound size={16} /> Cadastrar sem liberar acesso
                </button>
                <small>
                  Após cadastrar, utilize “Gerenciar unidades”. O líder poderá criar sua senha em
                  <a href="/cadastro-lider" target="_blank" rel="noopener noreferrer">
                    {" "}
                    Cadastro de líder
                  </a>
                  , confirmando seu próprio e-mail.
                </small>
              </div>
            </form>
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
                    disabled={saving}
                    onClick={async () => {
                      const enable = person.status !== "active";
                      if (
                        !window.confirm(
                          enable
                            ? "Ativar o acesso de " +
                                person.name +
                                "? O e-mail deve estar verificado e uma unidade vinculada."
                            : "Suspender o acesso de " + person.name + "?",
                        )
                      )
                        return;
                      await request("PATCH", {
                        action: "leader_access",
                        email: person.email,
                        enabled: enable,
                      });
                    }}
                  >
                    {person.status === "active" ? "Suspender acesso" : "Ativar acesso"}
                  </button>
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
                      <RhUnitSelector
                        units={data.units || []}
                        value={editingLeaderUnits}
                        onChange={setEditingLeaderUnits}
                        disabled={saving}
                      />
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
                          disabled={saving}
                          onClick={async () => {
                            const result = await request("PATCH", {
                              action: "assign_leader",
                              email: person.email,
                              unitIds: editingLeaderUnits,
                            });
                            if (result?.ok) setEditingLeader(null);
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
