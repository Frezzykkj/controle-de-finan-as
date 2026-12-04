import { useState } from "react";
import type { FormEvent } from "react";
import { ArrowLeft, KeyRound, Trash2 } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

import { useAuth } from "../../app/providers";
import { Modal } from "../../components/ui/Modal";
import { usePageTitle } from "../../hooks/usePageTitle";

import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Feedback } from "../../components/ui/Feedback";
import { PageHeader } from "../../components/ui/PageHeader";
import { PasswordInput } from "../../components/ui/PasswordInput";
import { api } from "../../services/api";

function DeleteAccount() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const confirmed = typed.trim().toUpperCase() === "EXCLUIR";

  function close() {
    if (busy) return;
    setOpen(false); setPassword(""); setTyped(""); setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !confirmed) return;
    setBusy(true); setError("");
    try {
      await api.deleteAccount(password, typed.trim());
      // The session is already gone on the server; clear it here too.
      await logout().catch(() => undefined);
      navigate("/", { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível excluir a conta.");
      setBusy(false);
    }
  }

  return (
    <Card className="security-card danger-zone">
      <span className="standalone-auth-icon"><Trash2 aria-hidden="true" size={22} /></span>
      <div>
        <h2>Excluir conta</h2>
        <p>Apaga a sua conta e tudo o que está nela: contas, transações, extratos importados, cartões, orçamentos, metas e configurações. Não dá para desfazer. Se quiser guardar uma cópia, use "Baixar meus dados" em Configurações antes.</p>
      </div>
      <Button onClick={() => setOpen(true)} variant="danger">Excluir minha conta</Button>
      {open ? (
        <Modal error={error} onClose={close} size="sm" title="Excluir conta">
          <form className="form-grid" onSubmit={submit}>
            <p className="field-hint">Isto apaga tudo e não pode ser desfeito.</p>
            <label>Sua senha<PasswordInput autoComplete="current-password" onChange={(event) => setPassword(event.target.value)} required value={password} /></label>
            <label>Digite EXCLUIR para confirmar<input autoCapitalize="characters" autoComplete="off" onChange={(event) => setTyped(event.target.value)} required value={typed} /></label>
            <div className="confirm-dialog-actions">
              <Button disabled={busy} onClick={close} variant="secondary">Cancelar</Button>
              <Button disabled={busy || !confirmed || !password} type="submit" variant="danger">{busy ? "Excluindo..." : "Excluir para sempre"}</Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </Card>
  );
}

export function SecurityPage() {
  usePageTitle("Segurança");
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const mismatch = confirmation.length > 0 && password !== confirmation;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    if (password !== confirmation) {
      setError("A confirmação não confere com a nova senha.");
      return;
    }
    setLoading(true); setError(""); setMessage("");
    try {
      setMessage((await api.changePassword(current, password, confirmation)).message);
      setCurrent(""); setPassword(""); setConfirmation("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível alterar a senha.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="page-stack">
      <Link className="back-link" to="/settings"><ArrowLeft aria-hidden="true" size={17} />Configurações</Link>
      <PageHeader description="Altere sua senha ou exclua a sua conta." eyebrow="Sua conta" title="Segurança" />
      <Card className="security-card">
        <span className="standalone-auth-icon"><KeyRound aria-hidden="true" size={22} /></span>
        <div><h2>Alterar senha</h2><p>Use pelo menos 12 caracteres. Este dispositivo continuará conectado; os demais serão desconectados.</p></div>
        {error ? <Feedback>{error}</Feedback> : null}
        {message ? <Feedback tone="success">{message}</Feedback> : null}
        <form className="form-grid" onSubmit={submit}>
          <label>Senha atual<PasswordInput autoComplete="current-password" onChange={(event) => setCurrent(event.target.value)} required value={current} /></label>
          <label>Nova senha<PasswordInput autoComplete="new-password" minLength={12} onChange={(event) => setPassword(event.target.value)} required value={password} /></label>
          <label>Confirmar nova senha<PasswordInput aria-invalid={mismatch} autoComplete="new-password" minLength={12} onChange={(event) => setConfirmation(event.target.value)} required value={confirmation} /></label>
          {mismatch ? <small className="field-hint field-error" role="status">As senhas não conferem.</small> : null}
          <Button disabled={loading || mismatch} type="submit">{loading ? "Alterando..." : "Alterar senha"}</Button>
        </form>
      </Card>
      <DeleteAccount />
    </div>
  );
}
