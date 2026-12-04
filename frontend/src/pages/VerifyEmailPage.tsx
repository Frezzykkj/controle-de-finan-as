import { useEffect, useMemo, useRef, useState } from "react";
import { BadgeCheck } from "lucide-react";
import { Link } from "react-router-dom";

import { useAuth } from "../app/providers";
import { Button } from "../components/ui/Button";
import { Feedback } from "../components/ui/Feedback";
import { api } from "../services/api";
import { usePageTitle } from "../hooks/usePageTitle";

export function VerifyEmailPage() {
  usePageTitle("Confirmar e-mail");
  const { isAuthenticated, refreshUser } = useAuth();
  const token = useMemo(() => {
    return new URLSearchParams(window.location.hash.replace(/^#/, "")).get("token") ?? "";
  }, []);
  const verificationRequest = useRef<ReturnType<typeof api.verifyEmail> | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(token ? "" : "Este link de verificação está incompleto.");
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [resendMessage, setResendMessage] = useState("");

  async function resend() {
    setResendState("sending");
    try {
      setResendMessage((await api.resendVerification()).message);
      setResendState("sent");
    } catch (reason) {
      setResendMessage(reason instanceof Error ? reason.message : "Não foi possível reenviar o e-mail.");
      setResendState("failed");
    }
  }

  useEffect(() => {
    window.history.replaceState(null, "", window.location.pathname);
    if (!token) return;
    let active = true;
    verificationRequest.current ??= api.verifyEmail(token);
    verificationRequest.current.then(async (result) => {
      try { await refreshUser(); } catch { /* O link também funciona sem sessão ativa. */ }
      if (active) setMessage(result.message);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Não foi possível verificar o e-mail.");
    });
    return () => { active = false; };
  }, [refreshUser, token]);

  return <main className="standalone-auth-page"><section className="standalone-auth-card">
    <span className="standalone-auth-icon"><BadgeCheck aria-hidden="true" size={22} /></span>
    <h1>Verificação de e-mail</h1>
    {!message && !error ? <p>Validando seu link seguro...</p> : null}
    {error ? <Feedback>{error}</Feedback> : null}{message ? <Feedback tone="success">{message}</Feedback> : null}
    {error && isAuthenticated && resendState !== "sent" ? (
      <Button disabled={resendState === "sending"} onClick={() => void resend()} variant="secondary">{resendState === "sending" ? "Reenviando..." : "Reenviar e-mail de verificação"}</Button>
    ) : null}
    {error && !isAuthenticated ? <p>Entre na sua conta para pedir um novo link de verificação.</p> : null}
    {resendMessage ? <Feedback tone={resendState === "failed" ? "error" : "success"}>{resendMessage}</Feedback> : null}
    <Link className="auth-back-link" to={isAuthenticated ? "/dashboard" : "/login"}>{isAuthenticated ? "Ir para o início" : "Voltar para entrar"}</Link>
  </section></main>;
}
