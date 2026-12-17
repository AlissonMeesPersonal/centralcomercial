import { AuthView } from "@neondatabase/auth-ui";
import { authViewPaths } from "@neondatabase/auth-ui/server";
import { redirect, notFound } from "next/navigation";
import { findInvite } from "../../../lib/invitations";
import AuthPasswordVisibility from "../../../components/AuthPasswordVisibility";
import InvitedSignup from "../../../components/InvitedSignup";
export const dynamic = "force-dynamic";
export default async function AuthPage({ params, searchParams }) {
  const { path } = await params;
  const { convite } = await searchParams;
  if (!Object.values(authViewPaths).includes(path)) notFound();
  const invitation = path === "sign-up" ? await findInvite(convite) : null;
  if (path === "sign-up" && !invitation) redirect("/auth/sign-in");
  return (
    <main className="auth-page">
      <div className="auth-shell">
        <header className="auth-brand">
          <img src="/logo_v2.png" alt="26fit" width="94" height="51" />
          <div>
            <strong>Central 26Fit</strong>
            <small>Acesso aos departamentos da rede 26fit</small>
          </div>
        </header>
        <div id="26fit-auth-fields">
          {path === "sign-up" ? (
            <InvitedSignup inviteEmail={invitation.email} inviteName={invitation.name} />
          ) : (
            <AuthView path={path} />
          )}
        </div>
        {path !== "sign-up" && <AuthPasswordVisibility />}
        {path === "sign-in" && (
          <p className="auth-invite-hint">Novos acessos são liberados por convite da gestão.</p>
        )}
      </div>
    </main>
  );
}
