"use client";
import { useState } from "react";
import Link from "next/link";
import { authClient } from "../lib/auth/client";
import { ShieldCheck, MailCheck, ArrowRight, CheckCircle2 } from "lucide-react";

export default function RhLeaderSelfSignup() {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function validate(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/rh/leader-registration", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const result = await res.json();
      if (!res.ok) throw Error(result.error || "Pré-cadastro não encontrado.");
      setEmail(result.email);
      setName(result.name);
      setStep("password");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function signup(e) {
    e.preventDefault();
    setError("");
    setMessage("");
    if (password.length < 8 || password !== confirm) {
      setError("A senha deve possuir pelo menos 8 caracteres e coincidir com a confirmação.");
      return;
    }
    setBusy(true);
    try {
      const result = await authClient.signUp.email({ email, name, password });
      if (result?.error) throw Error(result.error.message || "Não foi possível criar a conta.");
      setPassword("");
      setConfirm("");
      setStep("verify");
      setMessage("Enviamos um código de confirmação para seu e-mail.");
    } catch (err) {
      setError(err.message || "Não foi possível criar sua conta.");
    } finally {
      setBusy(false);
    }
  }
  async function verify(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (!/^\d{6}$/.test(otp)) throw Error("Informe o código de 6 números.");
      const result = await authClient.emailOtp.verifyEmail({ email, otp });
      if (result?.error) throw Error(result.error.message || "Código inválido.");
      setOtp("");
      setStep("done");
    } catch (err) {
      setError(err.message || "Não foi possível verificar o código.");
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    setBusy(true);
    setError("");
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email,
        type: "email-verification",
      });
      if (result?.error) throw Error(result.error.message || "Falha ao reenviar.");
      setMessage("Um novo código foi solicitado.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-page">
      <div className="auth-shell rh-self-register">
        <header className="auth-brand">
          <img src="/velora-one-logo.svg" alt="Velora One" width="94" height="51" />
          <div>
            <strong>Velora One</strong>
            <small>Cadastro de acesso RH</small>
          </div>
        </header>
        {step === "email" && (
          <>
            <h1>Ativar meu cadastro RH</h1>
            <p>
              Seu nome e e-mail precisam ter sido pré-cadastrados pela gestão. O acesso é concedido
              após a verificação do e-mail e conforme as permissões autorizadas.
            </p>
            <form onSubmit={validate}>
              <label>
                E-mail pré-cadastrado
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value.trim().toLowerCase())}
                  placeholder="lider@26fit.com.br"
                />
              </label>
              <button className="btn" disabled={busy}>
                {busy ? "Verificando..." : "Continuar"} <ArrowRight size={16} />
              </button>
            </form>
          </>
        )}
        {step === "password" && (
          <>
            <h1>Criar minha senha</h1>
            <p>
              Cadastro autorizado para <strong>{name}</strong>. Confirme que o endereço abaixo é
              seu.
            </p>
            <form onSubmit={signup}>
              <label>
                E-mail
                <input type="email" value={email} readOnly />
              </label>
              <label>
                Senha
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <label>
                Confirmar senha
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  minLength={8}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </label>
              <button className="btn" disabled={busy}>
                {busy ? "Criando..." : "Criar conta e receber código"} <ArrowRight size={16} />
              </button>
            </form>
          </>
        )}
        {step === "verify" && (
          <>
            <MailCheck size={34} />
            <h1>Verifique seu e-mail</h1>
            <p>
              Digite o código de seis dígitos enviado para <strong>{email}</strong>.
            </p>
            <form onSubmit={verify}>
              <label>
                Código de verificação
                <input
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                />
              </label>
              <button className="btn" disabled={busy || otp.length !== 6}>
                <ShieldCheck size={16} /> Confirmar código
              </button>
            </form>
            <button className="cc-otp-resend" type="button" disabled={busy} onClick={resend}>
              Reenviar código
            </button>
          </>
        )}
        {step === "done" && (
          <div className="rh-self-register-done">
            <CheckCircle2 size={40} />
            <h1>E-mail verificado!</h1>
            <p>
              Seu e-mail foi verificado. Faça login para continuar; o acesso depende das permissões
              e, para líderes, das unidades vinculadas.
            </p>
            <Link href="/auth/sign-in" className="btn">
              Ir para o login <ArrowRight size={16} />
            </Link>
          </div>
        )}
        {error && (
          <div className="cc-invite-auth-error" role="alert">
            {error}
          </div>
        )}
        {message && (
          <div className="cc-invite-auth-success" role="status">
            {message}
          </div>
        )}
        {step !== "done" && (
          <p className="cc-auth-already">
            Já tem conta? <Link href="/auth/sign-in">Entrar</Link>
          </p>
        )}
      </div>
    </main>
  );
}
