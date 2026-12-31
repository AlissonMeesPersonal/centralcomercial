import { AuthView } from "@neondatabase/auth-ui";
import { authViewPaths } from "@neondatabase/auth-ui/server";
import { redirect, notFound } from "next/navigation";
import { findInvite } from "../../../lib/invitations";
import AuthPasswordVisibility from "../../../components/AuthPasswordVisibility";
import InvitedSignup from "../../../components/InvitedSignup";
import "./auth-premium.css";
export const dynamic = "force-dynamic";
export async function generateMetadata({ params }) {
  const { path } = await params;
  const titles = {
    "sign-in": "Login",
    "sign-up": "Cadastro",
    "forgot-password": "Recuperação de senha",
    "reset-password": "Redefinir senha",
    "verify-email": "Verificação de e-mail",
  };
  return { title: titles[path] || "Autenticação", alternates: { canonical: "/auth/" + path } };
}

function Icon({ name }) {
  if (name === "lock")
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="5" y="10" width="14" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </svg>
    );
  if (name === "layers")
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m12 3 9 5-9 5-9-5 9-5Z" />
        <path d="m3 12 9 5 9-5M3 16l9 5 9-5" />
      </svg>
    );
  if (name === "users")
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="9" cy="8" r="3" />
        <path d="M2.5 20v-2a6.5 6.5 0 0 1 13 0v2" />
        <path d="M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3.5 5" />
      </svg>
    );
  if (name === "building")
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="4" y="3" width="16" height="18" rx="2" />
        <path d="M9 21v-4h6v4M8 8h2m4 0h2M8 12h2m4 0h2" />
      </svg>
    );
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m12 2 2.7 6.3 6.8.6-5.2 4.5 1.6 6.6-5.9-3.5-5.9 3.5 1.6-6.6-5.2-4.5 6.8-.6L12 2Z" />
    </svg>
  );
}

export default async function AuthPage({ params, searchParams }) {
  const { path } = await params;
  const { convite } = await searchParams;
  if (!Object.values(authViewPaths).includes(path)) notFound();
  const invitation = path === "sign-up" ? await findInvite(convite) : null;
  if (path === "sign-up" && !invitation) redirect("/auth/sign-in");

  return (
    <main className="velora-auth">
      <section className="velora-auth__intro" aria-label="Apresentação da Velora One">
        <div className="velora-auth__mesh" aria-hidden="true" />
        <div className="velora-auth__orb velora-auth__orb--one" aria-hidden="true" />
        <div className="velora-auth__orb velora-auth__orb--two" aria-hidden="true" />
        <div className="velora-auth__topline">
          <span className="velora-auth__topline-icon">
            <img src="/velora-one-symbol.svg" alt="" width="36" height="36" />
          </span>
          <strong>VELORA ONE</strong>
        </div>
        <div className="velora-auth__middle">
          <span className="velora-auth__eyebrow">PLATAFORMA DE GESTÃO INTEGRADA</span>
          <h1>
            Toda a sua gestão.
            <br />
            <span>Em um só lugar.</span>
          </h1>
          <p>
            Conecte pessoas, processos e resultados em uma experiência inteligente. Mais organização
            para sua equipe, mais controle para sua empresa.
          </p>
          <div className="velora-auth__features">
            <span className="velora-auth__feature">
              <Icon name="layers" /> Gestão comercial
            </span>
            <span className="velora-auth__feature">
              <Icon name="users" /> Recursos humanos
            </span>
            <span className="velora-auth__feature">
              <Icon name="building" /> Gestão de unidades
            </span>
          </div>
        </div>
        <div className="velora-auth__footer">
          <span>© 2026 Velora One. Todos os direitos reservados.</span>
          <span>Gestão simples. Resultados reais.</span>
        </div>
      </section>
      <section className="velora-auth__stage" aria-label="Acesso à plataforma">
        <div className="velora-auth__glass">
          <header className="velora-auth__brand">
            <div className="velora-auth__brand-plate">
              <img src="/velora-one-logo.svg" alt="Velora One" width="280" height="72" />
            </div>
            <span className="velora-auth__brand-desc">
              <Icon name="lock" /> Seu ambiente de trabalho seguro
            </span>
          </header>
          <div className="velora-auth__form-shell">
            <div id="26fit-auth-fields">
              {path === "sign-up" ? (
                <InvitedSignup inviteEmail={invitation.email} inviteName={invitation.name} />
              ) : (
                <AuthView path={path} />
              )}
            </div>
            {path !== "sign-up" && <AuthPasswordVisibility />}
            {path === "sign-in" && (
              <p className="auth-invite-hint">
                O acesso é disponibilizado por convite ou pré-cadastro da administração.
                <br />
                <a href="/cadastro-lider">Já fui pré-cadastrado(a)</a>
              </p>
            )}
          </div>
          <div className="velora-auth__security">
            <Icon name="lock" /> Acesso protegido e privativo
          </div>
        </div>
      </section>
    </main>
  );
}
