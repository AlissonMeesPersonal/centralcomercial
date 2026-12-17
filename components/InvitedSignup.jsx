"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { authClient } from "../lib/auth/client";
import { CheckCircle2, MailCheck, ShieldCheck, ArrowRight } from "lucide-react";

const normalize = (value) =>
  String(value || "")
    .trim()
    .toLowerCase();

export default function InvitedSignup({ inviteEmail, inviteName }) {
  const [name, setName] = useState(inviteName || "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState("signup");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  // Retém somente a etapa (nunca senha ou código) durante a guia atual.
  const verificationKey = "26fit-invite-otp:" + normalize(inviteEmail);
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(verificationKey) === "verify") setStep("verify");
    } catch {}
  }, [verificationKey]);
  const enterVerification = () => {
    try {
      window.sessionStorage.setItem(verificationKey, "verify");
    } catch {}
    setStep("verify");
  };

  const signup = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    setMessage("");
    if (password.length < 8) {
      setError("Sua senha precisa ter pelo menos 8 caracteres.");
      return;
    }
    if (password !== confirm) {
      setError("As senhas informadas não coincidem.");
      return;
    }
    setBusy(true);
    try {
      const result = await authClient.signUp.email({
        name: name.trim(),
        email: normalize(inviteEmail),
        password,
      });
      if (result?.error) throw new Error(result.error.message || "Não foi possível criar a conta.");
      setPassword("");
      setConfirm("");
      enterVerification();
      setMessage("Enviamos um código de verificação para o e-mail cadastrado.");
    } catch (err) {
      setError(err?.message || "Não foi possível concluir o cadastro. Tente novamente.");
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email: normalize(inviteEmail),
        type: "email-verification",
      });
      if (result?.error)
        throw new Error(result.error.message || "Não foi possível reenviar o código.");
      setMessage("Novo código solicitado. Verifique também sua pasta de spam.");
    } catch (err) {
      setError(err?.message || "Não foi possível reenviar o código.");
    } finally {
      setBusy(false);
    }
  };

  const verify = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    setMessage("");
    const code = otp.replace(/\s+/g, "");
    if (!/^\d{6}$/.test(code)) {
      setError("Digite os 6 números enviados para seu e-mail.");
      return;
    }
    setBusy(true);
    try {
      const result = await authClient.emailOtp.verifyEmail({
        email: normalize(inviteEmail),
        otp: code,
      });
      if (result?.error) throw new Error(result.error.message || "O código não foi aceito.");
      setOtp("");
      try {
        window.sessionStorage.removeItem(verificationKey);
      } catch {}
      // A confirmação de e-mail não substitui a autorização da Central:
      // o convite ainda precisa ser ativado com uma sessão verificada.
      const sessionResult = await authClient.getSession();
      const session = sessionResult?.data?.session;
      const verified = sessionResult?.data?.user?.emailVerified === true;
      if (!session || !verified) {
        setStep("sign-in");
        setMessage(
          "E-mail confirmado! Entre com o e-mail e senha cadastrados para ativar seu convite.",
        );
        return;
      }
      const activation = await fetch("/api/team/activate", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!activation.ok) throw new Error("Não foi possível concluir a ativação do convite.");
      const destination = new URL(activation.url);
      if (destination.searchParams.has("acesso")) {
        setStep("sign-in");
        setMessage("E-mail confirmado. Entre na Central para concluir a ativação do convite.");
        return;
      }
      window.location.assign("/");
    } catch (err) {
      setError(err?.message || "Não foi possível verificar o código.");
    } finally {
      setBusy(false);
    }
  };

  if (step === "sign-in") {
    return (
      <div className="cc-signup-verify">
        <CheckCircle2 size={32} aria-hidden="true" />
        <h2>E-mail confirmado!</h2>
        <p role="status">{message}</p>
        <Link className="btn" href="/auth/sign-in">
          Entrar e ativar meu acesso <ArrowRight size={16} />
        </Link>
      </div>
    );
  }

  return (
    <div className="cc-invite-signup">
      {step === "signup" ? (
        <>
          <h1>Criar minha conta</h1>
          <p>Cadastre sua senha para acessar o departamento autorizado da 26Fit.</p>
          <form onSubmit={signup}>
            <label>
              Nome completo
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                required
                minLength={2}
                maxLength={120}
              />
            </label>
            <label>
              E-mail do convite
              <input type="email" value={inviteEmail} readOnly autoComplete="email" />
            </label>
            <label>
              Criar senha
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                required
                minLength={8}
              />
            </label>
            <label>
              Confirmar senha
              <input
                type="password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
                required
                minLength={8}
              />
            </label>
            <button type="submit" className="btn" disabled={busy}>
              {busy ? "Criando conta..." : "Criar conta e receber código"} <ArrowRight size={16} />
            </button>
          </form>
          <button
            type="button"
            className="cc-otp-resend"
            onClick={() => {
              setError("");
              enterVerification();
            }}
          >
            Já recebi o código de verificação
          </button>
        </>
      ) : (
        <div className="cc-signup-verify">
          <MailCheck size={34} aria-hidden="true" />
          <h1>Confirme seu e-mail</h1>
          <p>
            Digite o código de 6 dígitos enviado para <strong>{inviteEmail}</strong>.
          </p>
          <form onSubmit={verify}>
            <label>
              Código de verificação
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                autoComplete="one-time-code"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="000000"
                className="cc-otp-input"
                required
              />
            </label>
            <button type="submit" className="btn" disabled={busy || otp.length !== 6}>
              <ShieldCheck size={16} /> {busy ? "Validando..." : "Confirmar código"}
            </button>
          </form>
          <button type="button" className="cc-otp-resend" onClick={resend} disabled={busy}>
            Não recebeu? Reenviar código
          </button>
        </div>
      )}
      {error && (
        <div className="cc-invite-auth-error" role="alert">
          {error}
        </div>
      )}
      {message && step !== "sign-in" && (
        <div className="cc-invite-auth-success" role="status">
          {message}
        </div>
      )}
      <p className="cc-auth-already">
        Já possui conta? <Link href="/auth/sign-in">Entrar</Link>
      </p>
    </div>
  );
}
