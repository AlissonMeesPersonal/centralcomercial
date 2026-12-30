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
          {title === "Gestão da Unidade" ? (
            <div
              style={{
                padding: "8px 12px",
                borderRadius: 9,
                background: "#222A31",
                fontWeight: 800,
                letterSpacing: "0.04em",
                color: "#fff",
                whiteSpace: "nowrap",
              }}
            >
              VELORA <span style={{ color: "#F3923D" }}>ONE</span>
            </div>
          ) : (
            <img src="/logo_v2.png" alt="26fit" width="88" height="48" />
          )}
          <div>
            <strong>{title}</strong>
            <small>{subtitle}</small>
          </div>
        </div>
        <nav aria-label="Acesso do RH" className="rh-actions">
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
