"use client";
import { useState } from "react";
import { LogOut, Building2, ShieldCheck, Layers3 } from "lucide-react";
import { authClient } from "../lib/auth/client";
import SessionInactivityGuard from "./SessionInactivityGuard";
export default function RhShell({
  email,
  name,
  canSwitch,
  title = "Gestão de RH",
  subtitle = "Departamento Pessoal • 26fit",
  children,
}) {
  const [signingOut, setSigningOut] = useState(false);
  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const result = await authClient.signOut();
      if (result?.error) throw Error(result.error.message || "Não foi possível sair.");
      window.location.replace("/auth/sign-in");
    } catch {
      setSigningOut(false);
      window.alert("Não foi possível encerrar a sessão. Tente novamente.");
    }
  }
  return (
    <div className="rh-app">
      <SessionInactivityGuard userEmail={email} onExpire={signOut} />
      <header className="rh-topbar">
        <div className="rh-brand">
          <div
            style={{
              background: "#fff",
              borderRadius: 10,
              padding: "6px 10px",
              display: "flex",
              alignItems: "center",
            }}
          >
            <img
              src="/velora-one-logo.svg"
              alt="Velora One"
              width="160"
              height="44"
              style={{ objectFit: "contain", width: 160, height: 44 }}
            />
          </div>
          <div>
            <strong>{title}</strong>
            <small>{subtitle}</small>
          </div>
        </div>
        <nav aria-label="Conta e departamentos" className="rh-actions">
          {canSwitch && (
            <a href="/departamentos" className="btn secondary">
              <Layers3 size={16} /> Departamentos
            </a>
          )}
          <span className="rh-user">
            <ShieldCheck size={16} />
            {name}
          </span>
          <button type="button" className="btn secondary" onClick={signOut} disabled={signingOut}>
            <LogOut size={16} /> Sair
          </button>
        </nav>
      </header>
      <main className="rh-workspace">{children}</main>
    </div>
  );
}
