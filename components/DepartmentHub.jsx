"use client";
import { useEffect, useState } from "react";
import {
  Building2,
  UsersRound,
  ShieldCheck,
  ArrowRight,
  RefreshCcw,
  Save,
  Search,
  UserPlus,
  Settings,
  History,
  X,
  Droplets,
} from "lucide-react";
import RhUnitSelector from "./RhUnitSelector";
import { LEADER_TABS, LEADER_TAB_KEYS, validLeaderTabs } from "../lib/leader-tabs.mjs";
import {
  WORKSPACE_TABS,
  eligibleWorkspaceTabs,
  grantedWorkspaceTabs,
  memberWorkspaceAccess,
} from "../lib/workspace-tabs.mjs";
import { RH_PERMISSIONS, RH_KEYS } from "../lib/rh-permissions.mjs";

export default function DepartmentHub({
  canManage,
  canCommercial = true,
  canRh = true,
  canRegional = false,
}) {
  const [users, setUsers] = useState([]),
    [units, setUnits] = useState([]),
    [loading, setLoading] = useState(false),
    [saving, setSaving] = useState(false);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all"),
    [status, setStatus] = useState("all"),
    [department, setDepartment] = useState("all");
  const [modal, setModal] = useState(null),
    [history, setHistory] = useState(null);
  const [tabModal, setTabModal] = useState(null);
  async function call(url, method = "GET", body) {
    const response = await fetch(url, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      ...(body
        ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
        : {}),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || "Não foi possível concluir a operação.");
    return data;
  }
  async function load() {
    if (!canManage) return;
    setLoading(true);
    setError("");
    try {
      const data = await call("/api/departments");
      setUsers(data.users || []);
      setUnits(data.units || []);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, [canManage]);
  const edit = (patch) => setModal((m) => ({ ...m, ...patch }));
  const visible = users.filter(
    (u) =>
      (u.name + " " + u.email + " " + u.company).toLowerCase().includes(search.toLowerCase()) &&
      (filter === "all" ||
        (filter === "regional"
          ? u.regional
          : filter === "rh_admin"
            ? u.rh_manager
            : u.role === filter && !u.rh_manager && !u.regional)) &&
      (status === "all" || status === u.status) &&
      (department === "all" || u[department]),
  );
  function open(u) {
    setError("");
    setHistory(null);
    setModal({
      ...u,
      permissions: (u.rh_permissions || []).filter((key) => RH_KEYS.includes(key)),
      rhManager: u.rh_manager,
      regional: !!u.regional,
      regionalUnits: u.regional_unit_ids || [],
    });
  }
  function add(regional = false) {
    setError("");
    setHistory(null);
    setModal({
      new: true,
      name: "",
      email: "",
      commercial: false,
      rh: !regional,
      rhManager: !regional,
      regional,
      regionalUnits: [],
      permissions: regional ? [] : [...RH_KEYS],
      status: "active",
    });
  }
  async function save(e) {
    e.preventDefault();
    if (!modal || saving) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await call("/api/departments", modal.new ? "POST" : "PATCH", {
        email: modal.email,
        name: modal.name,
        commercial: modal.commercial,
        rh: modal.rh,
        rhManager: modal.rhManager,
        permissions: modal.regional ? [] : modal.permissions,
        regional: modal.regional,
        regionalUnits: modal.regional ? modal.regionalUnits : [],
        status: modal.status,
      });
      setNotice(
        modal.new
          ? "Pré-cadastro concluído. Oriente o usuário a acessar /cadastro-lider."
          : "Permissões atualizadas.",
      );
      setModal(null);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  function openTabs(u, kind = "leader") {
    setError("");
    setNotice("");
    setTabModal({
      name: u.name,
      email: u.email,
      kind,
      keys: kind === "leader" ? LEADER_TAB_KEYS : eligibleWorkspaceTabs(memberWorkspaceAccess(u)),
      tabs:
        kind === "leader"
          ? validLeaderTabs(u.leader_tabs)
            ? [...u.leader_tabs]
            : []
          : grantedWorkspaceTabs(memberWorkspaceAccess(u)),
    });
  }
  async function saveTabs(e) {
    e.preventDefault();
    if (!tabModal || saving) return;
    setSaving(true);
    setError("");
    try {
      await call(
        tabModal.kind === "leader"
          ? "/api/departments/leader-tabs"
          : "/api/departments/workspace-tabs",
        "PATCH",
        {
          email: tabModal.email,
          tabs: tabModal.tabs,
        },
      );
      setNotice("Ferramentas do usuário atualizadas. As alterações já são aplicadas no servidor.");
      setTabModal(null);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }
  async function showHistory(u) {
    setError("");
    setModal(null);
    setHistory({ name: u.name, rows: null });
    try {
      const data = await call("/api/departments?history=" + encodeURIComponent(u.email));
      setHistory({ name: u.name, rows: data.history || [] });
    } catch (e) {
      setError(e.message);
      setHistory(null);
    }
  }
  return (
    <main className="department-hub">
      <header className="department-hub-header">
        <div>
          <img src="/velora-one-symbol.svg" width="44" height="44" alt="Velora One" />
          <div>
            <strong>Velora One</strong>
            <small>Gestão empresarial integrada</small>
          </div>
        </div>
        <a href="/auth/sign-out" className="department-hub-signin">
          Sair da conta
        </a>
      </header>
      <div className="department-hub-body">
        <header className="department-intro">
          <h1>Qual departamento deseja acessar?</h1>
          <p>As informações e permissões de cada departamento são administradas separadamente.</p>
        </header>
        <div className="department-cards">
          {canCommercial && (
            <a href="/comercial">
              <div className="department-card-icon">
                <Building2 size={28} />
              </div>
              <h2>Gestão Comercial</h2>
              <p>Demandas, campanhas, calendário, unidades, Churn e indicadores comerciais.</p>
              <span>
                Acessar Comercial <ArrowRight size={18} />
              </span>
            </a>
          )}
          {canRh && (
            <a href="/rh">
              <div className="department-card-icon">
                <UsersRound size={28} />
              </div>
              <h2>Gestão de RH</h2>
              <p>
                Rotina de ponto, líderes, aulas coletivas, documentação e acompanhamento das
                unidades.
              </p>
              <span>
                Acessar RH <ArrowRight size={18} />
              </span>
            </a>
          )}
          {canRegional && (
            <a href="/regional">
              <div className="department-card-icon">
                <Droplets size={28} />
              </div>
              <h2>Coordenação Regional</h2>
              <p>Controle de água e energia, medidores, evidências e consumo por unidade.</p>
              <span>
                Acessar Coordenação Regional <ArrowRight size={18} />
              </span>
            </a>
          )}
        </div>
        {canManage && (
          <section className="panel department-admin">
            <div className="section-title">
              <div>
                <h3>
                  <ShieldCheck size={18} /> Controle geral de usuários
                </h3>
                <p>
                  Gerencie acessos, poderes por departamento e a liberação gradual de ferramentas
                  dos líderes.
                </p>
              </div>
              <div className="department-actions">
                <button className="btn secondary" onClick={load} disabled={loading}>
                  <RefreshCcw size={15} /> Atualizar
                </button>
                <button className="btn" onClick={() => add(false)}>
                  <UserPlus size={15} /> Pré-cadastrar gestor RH
                </button>
                <button className="btn" onClick={() => add(true)}>
                  <UserPlus size={15} /> Pré-cadastrar coordenador regional
                </button>
              </div>
            </div>
            {notice && (
              <div className="leader-success" role="status">
                {notice}
              </div>
            )}
            {error && !modal && !tabModal && (
              <div className="validation" role="alert">
                {error}
              </div>
            )}
            <div className="department-filters">
              <label className="department-search">
                <Search size={16} />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Pesquisar usuário ou e-mail"
                  aria-label="Pesquisar usuário"
                />
              </label>
              <select
                aria-label="Perfil"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="all">Todos os perfis</option>
                {[
                  ["rh_admin", "Gestor de RH"],
                  ["regional", "Coordenador regional"],
                  ["admin", "Administrador"],
                  ["gestor", "Gestor"],
                  ["lider", "Líder"],
                  ["colaborador", "Colaborador"],
                ].map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
              <select
                aria-label="Departamento"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              >
                <option value="all">Departamentos</option>
                <option value="rh">RH</option>
                <option value="commercial">Comercial</option>
                <option value="regional">Coordenação Regional</option>
              </select>
              <select
                aria-label="Status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="all">Todos os status</option>
                <option value="active">Ativo</option>
                <option value="suspended">Bloqueado</option>
              </select>
            </div>
            <div className="department-user-table">
              <table>
                <thead>
                  <tr>
                    {[
                      "Usuário",
                      "Empresa",
                      "Perfil / situação",
                      "Comercial",
                      "RH",
                      "Gestor de RH",
                      "Regional",
                      "Ações",
                    ].map((t) => (
                      <th key={t}>{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((u) => (
                    <tr key={u.email}>
                      <td>
                        <strong>{u.name}</strong>
                        <small>{u.email}</small>
                      </td>
                      <td>{u.company}</td>
                      <td>
                        {u.regional
                          ? "Coordenador regional"
                          : u.rh_manager
                            ? "Gestor de RH"
                            : u.role}
                        <small
                          className={
                            "department-status " +
                            (u.status === "suspended"
                              ? "blocked"
                              : u.verified
                                ? "active"
                                : "pending")
                          }
                        >
                          {u.status === "suspended"
                            ? "Bloqueado"
                            : u.verified
                              ? "Ativo"
                              : "Pré-cadastrado"}
                        </small>
                      </td>
                      <td>
                        <span
                          className={"department-access " + (u.commercial ? "granted" : "denied")}
                        >
                          {u.commercial ? "Sim" : "Não"}
                        </span>
                      </td>
                      <td>
                        <span className={"department-access " + (u.rh ? "granted" : "denied")}>
                          {u.rh ? "Sim" : "Não"}
                        </span>
                      </td>
                      <td>
                        <span
                          className={"department-access " + (u.rh_manager ? "granted" : "denied")}
                        >
                          {u.rh_manager ? "Sim" : "Não"}
                        </span>
                      </td>
                      <td>
                        <span
                          className={"department-access " + (u.regional ? "granted" : "denied")}
                        >
                          {u.regional ? (u.regional_unit_ids || []).length + " unidade(s)" : "Não"}
                        </span>
                      </td>
                      <td>
                        <div className="department-actions">
                          <button className="btn secondary" onClick={() => open(u)}>
                            <Settings size={14} /> Editar
                          </button>
                          {u.role === "lider" && (
                            <button
                              className="btn secondary"
                              aria-label={"Liberar abas de " + u.name}
                              onClick={() => openTabs(u)}
                            >
                              <ShieldCheck size={14} /> Abas ({(u.leader_tabs || []).length}/
                              {LEADER_TAB_KEYS.length})
                            </button>
                          )}
                          {eligibleWorkspaceTabs(memberWorkspaceAccess(u)).length > 0 && (
                            <button
                              className="btn secondary"
                              aria-label={"Configurar abas de " + u.name}
                              onClick={() => openTabs(u, "workspace")}
                            >
                              <ShieldCheck size={14} /> Abas{u.role === "lider" ? " de gestão" : ""}{" "}
                              ({grantedWorkspaceTabs(memberWorkspaceAccess(u)).length}/
                              {eligibleWorkspaceTabs(memberWorkspaceAccess(u)).length})
                            </button>
                          )}
                          <button
                            className="btn secondary"
                            aria-label={"Histórico de " + u.name}
                            onClick={() => showHistory(u)}
                          >
                            <History size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!loading && !visible.length && <p>Nenhum usuário encontrado.</p>}
          </section>
        )}
      </div>
      {modal && (
        <div className="department-modal-backdrop">
          <section
            className="department-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Permissões do usuário"
          >
            <form onSubmit={save}>
              <div className="section-title">
                <h3>
                  {modal.new
                    ? modal.regional
                      ? "Pré-cadastrar coordenador regional"
                      : "Pré-cadastrar Gestor de RH"
                    : modal.name}
                </h3>
                <button
                  type="button"
                  aria-label="Fechar"
                  className="btn secondary"
                  onClick={() => setModal(null)}
                  disabled={saving}
                >
                  <X size={18} />
                </button>
              </div>
              {modal.new ? (
                <div className="department-modal-fields">
                  <label>
                    Nome
                    <input
                      required
                      value={modal.name}
                      onChange={(e) => edit({ name: e.target.value })}
                    />
                  </label>
                  <label>
                    E-mail
                    <input
                      required
                      type="email"
                      value={modal.email}
                      onChange={(e) => edit({ email: e.target.value })}
                    />
                  </label>
                </div>
              ) : (
                <p>{modal.email} · 26Fit</p>
              )}
              {!modal.new && (
                <div className="department-modal-fields">
                  <label>
                    <input
                      type="checkbox"
                      checked={modal.commercial}
                      disabled={modal.rhManager || modal.regional}
                      onChange={(e) => edit({ commercial: e.target.checked })}
                    />{" "}
                    Comercial
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={modal.rh}
                      disabled={modal.rhManager || modal.regional}
                      onChange={(e) => edit({ rh: e.target.checked })}
                    />{" "}
                    RH
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={modal.rhManager}
                      disabled={modal.role !== "colaborador" || modal.regional}
                      onChange={(e) =>
                        edit(
                          e.target.checked
                            ? { rhManager: true, rh: true, commercial: false }
                            : { rhManager: false },
                        )
                      }
                    />{" "}
                    Gestor de RH
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={modal.regional}
                      disabled={modal.role !== "colaborador"}
                      onChange={(e) =>
                        edit(
                          e.target.checked
                            ? {
                                regional: true,
                                rh: false,
                                commercial: false,
                                rhManager: false,
                                permissions: [],
                              }
                            : { regional: false, regionalUnits: [] },
                        )
                      }
                    />{" "}
                    Coordenação Regional
                  </label>
                  <label>
                    Situação
                    <select value={modal.status} onChange={(e) => edit({ status: e.target.value })}>
                      <option value="active">Ativo</option>
                      <option value="suspended">Bloqueado</option>
                    </select>
                  </label>
                </div>
              )}
              {modal.regional && (
                <fieldset className="department-grants">
                  <legend>Unidades da região</legend>
                  <p>
                    O coordenador só pode consultar, configurar e exportar água e energia destas
                    unidades.
                  </p>
                  <RhUnitSelector
                    units={units}
                    value={modal.regionalUnits}
                    onChange={(regionalUnits) => edit({ regionalUnits })}
                    disabled={saving}
                    subject="coordenador"
                  />
                </fieldset>
              )}
              {modal.rhManager && (
                <fieldset className="department-grants">
                  <legend>Permissões do gestor</legend>
                  {Object.entries(RH_PERMISSIONS).map(([key, label]) => (
                    <label key={key}>
                      <input
                        type="checkbox"
                        checked={modal.permissions.includes(key)}
                        onChange={(e) =>
                          edit({
                            permissions: e.target.checked
                              ? [...modal.permissions, key]
                              : modal.permissions.filter((v) => v !== key),
                          })
                        }
                      />
                      {label}
                    </label>
                  ))}
                </fieldset>
              )}
              {error && (
                <div className="validation" role="alert">
                  {error}
                </div>
              )}
              <button
                className="btn"
                type="submit"
                disabled={
                  saving ||
                  (!modal.rh && !modal.commercial && !modal.regional) ||
                  (modal.regional && !modal.regionalUnits.length)
                }
              >
                <Save size={15} />
                {saving ? "Salvando..." : "Salvar permissões"}
              </button>
            </form>
          </section>
        </div>
      )}
      {tabModal && (
        <div className="department-modal-backdrop">
          <section
            className="department-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Abas do usuário"
          >
            <form onSubmit={saveTabs}>
              <div className="section-title">
                <div>
                  <h3>
                    {tabModal.kind === "leader" ? "Ferramentas do líder" : "Ferramentas do usuário"}
                  </h3>
                  <p>
                    {tabModal.name} · {tabModal.email}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn secondary"
                  aria-label="Fechar"
                  disabled={saving}
                  onClick={() => {
                    setTabModal(null);
                    setError("");
                  }}
                >
                  <X size={18} />
                </button>
              </div>
              <p>
                Libere as ferramentas que o usuário irá utilizar. As permissões do perfil,
                departamento e unidade continuam valendo.
              </p>
              <fieldset className="department-grants">
                <legend>
                  Abas liberadas ({tabModal.tabs.length}/{tabModal.keys.length})
                </legend>
                <label>
                  <input type="checkbox" checked disabled /> Acesso inicial (sempre disponível)
                </label>
                {tabModal.keys.map((key) => (
                  <label key={key}>
                    <input
                      type="checkbox"
                      checked={tabModal.tabs.includes(key)}
                      disabled={saving}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setTabModal((m) => ({
                          ...m,
                          tabs: checked ? [...m.tabs, key] : m.tabs.filter((v) => v !== key),
                        }));
                      }}
                    />
                    {(tabModal.kind === "leader" ? LEADER_TABS : WORKSPACE_TABS)[key]}
                  </label>
                ))}
              </fieldset>
              <div className="department-actions" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="btn secondary"
                  disabled={saving}
                  onClick={() => setTabModal((m) => ({ ...m, tabs: [...m.keys] }))}
                >
                  Liberar todas
                </button>
                <button
                  type="button"
                  className="btn secondary"
                  disabled={saving}
                  onClick={() => setTabModal((m) => ({ ...m, tabs: [] }))}
                >
                  Limpar seleção
                </button>
              </div>
              {error && (
                <div className="validation" role="alert">
                  {error}
                </div>
              )}
              <div className="department-actions" style={{ marginTop: 16 }}>
                <button type="submit" className="btn" disabled={saving}>
                  <Save size={15} /> {saving ? "Salvando..." : "Salvar abas"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {history && (
        <div className="department-modal-backdrop">
          <section
            className="department-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Histórico"
          >
            <div className="section-title">
              <h3>Histórico · {history.name}</h3>
              <button
                className="btn secondary"
                onClick={() => setHistory(null)}
                aria-label="Fechar"
              >
                <X size={18} />
              </button>
            </div>
            {history.rows === null ? (
              <p>Carregando...</p>
            ) : history.rows.length ? (
              history.rows.map((h, i) => (
                <article className="department-history" key={i}>
                  <strong>{h.action}</strong>
                  <small>
                    {new Date(h.created_at).toLocaleString("pt-BR")} · {h.actor_email}
                  </small>
                  <details>
                    <summary>Detalhes da alteração</summary>
                    <pre>
                      {JSON.stringify({ anterior: h.old_value, atual: h.new_value }, null, 2)}
                    </pre>
                  </details>
                </article>
              ))
            ) : (
              <p>Nenhum evento registrado.</p>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
