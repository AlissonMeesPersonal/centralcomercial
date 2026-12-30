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
} from "lucide-react";
export default function DepartmentHub({ canManage, canCommercial = true, canRh = true }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  async function load() {
    if (!canManage) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/departments", {
        credentials: "same-origin",
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Falha ao carregar.");
      setUsers(data.users || []);
    } catch (err) {
      setError(err.message || "Não foi possível carregar a equipe.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, [canManage]);
  const edit = (email, key, value) =>
    setUsers((list) => list.map((u) => (u.email === email ? { ...u, [key]: value } : u)));
  async function save(user) {
    setSaving(user.email);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/departments", {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: user.email, commercial: user.commercial, rh: user.rh }),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Não foi possível salvar.");
      setNotice("Permissões de " + user.name + " atualizadas.");
      await load();
    } catch (err) {
      setError(err.message || "Erro ao atualizar permissões.");
    } finally {
      setSaving("");
    }
  }
  return (
    <main className="department-hub">
      <div className="department-hub-header">
        <div>
          <img src="/velora-one-logo.svg" width="160" height="54" alt="Velora One" />
          <div>
            <strong>Velora One</strong>
            <small>Gestão empresarial integrada</small>
          </div>
        </div>
        <a href="/auth/sign-in" className="department-hub-signin">
          Minha conta
        </a>
      </div>
      <div className="department-hub-body">
        <span className="eyebrow">SEUS AMBIENTES DE TRABALHO</span>
        <h1>Qual departamento deseja acessar?</h1>
        <p>As informações e permissões de cada departamento são administradas separadamente.</p>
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
        </div>
        {canManage && (
          <section className="panel department-admin">
            <div className="section-title">
              <div>
                <h3>
                  <ShieldCheck size={18} /> Controle geral de usuários
                </h3>
                <p>
                  Determine quais departamentos cada pessoa pode acessar. A gestão de líderes por
                  unidade fica com a responsável do RH.
                </p>
              </div>
              <button className="btn secondary" onClick={load} disabled={loading}>
                <RefreshCcw size={15} /> Atualizar
              </button>
            </div>
            {notice && <div className="leader-success">{notice}</div>}
            {error && (
              <div className="validation" role="alert">
                {error}
              </div>
            )}
            <label className="department-search">
              <Search size={16} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Pesquisar usuário ou e-mail"
                aria-label="Pesquisar usuário"
              />
            </label>
            <div className="department-user-table">
              <table>
                <thead>
                  <tr>
                    <th>Usuário</th>
                    <th>Perfil</th>
                    <th>Comercial</th>
                    <th>RH</th>
                    <th>Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {users
                    .filter((u) =>
                      (u.name + " " + u.email).toLowerCase().includes(search.toLowerCase()),
                    )
                    .map((u) => (
                      <tr key={u.email}>
                        <td>
                          <strong>{u.name}</strong>
                          <small>{u.email}</small>
                        </td>
                        <td>
                          {u.role} · {u.status === "active" ? "ativo" : "inativo"}
                        </td>
                        <td>
                          <label>
                            <input
                              type="checkbox"
                              checked={!!u.commercial}
                              onChange={(e) => edit(u.email, "commercial", e.target.checked)}
                            />{" "}
                            Acesso
                          </label>
                        </td>
                        <td>
                          <label>
                            <input
                              type="checkbox"
                              checked={!!u.rh}
                              onChange={(e) => edit(u.email, "rh", e.target.checked)}
                            />{" "}
                            Acesso
                          </label>
                        </td>
                        <td>
                          <button
                            className="btn secondary"
                            disabled={!!saving || (!u.commercial && !u.rh)}
                            onClick={() => save(u)}
                          >
                            <Save size={15} />
                            {saving === u.email ? "Salvando..." : "Salvar"}
                          </button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {!loading && !users.length && <p>Não há usuários cadastrados na equipe.</p>}
          </section>
        )}
      </div>
    </main>
  );
}
