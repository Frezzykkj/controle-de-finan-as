import { ArrowRight, Download, KeyRound, MessageSquareHeart, Palette, Smartphone, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import { useAuth, useTheme, type ThemePreference } from "../app/providers";
import { NotificationPreferences } from "../components/notifications/NotificationPreferences";
import { TimezoneSetting } from "../components/settings/TimezoneSetting";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Feedback } from "../components/ui/Feedback";
import { PageHeader } from "../components/ui/PageHeader";
import { usePageTitle } from "../hooks/usePageTitle";
import { api } from "../services/api";
import { todayISO } from "../utils/formatters";
import { downloadBlob } from "../utils/download";
import { canPromptInstall, isAppleMobile, isRunningInstalled, onInstallAvailabilityChange, promptInstall } from "../utils/pwa";

const themeOptions: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "Automático" },
  { value: "light", label: "Claro" },
  { value: "dark", label: "Escuro" },
];

function ProfileName() {
  const { refreshUser, user } = useAuth();
  const [name, setName] = useState(user?.usuario ?? "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const unchanged = name.trim() === (user?.usuario ?? "");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || unchanged) return;
    setSaving(true); setError(""); setMessage("");
    try {
      await api.updateProfile(name.trim());
      await refreshUser();
      setMessage("Nome atualizado.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível salvar o nome.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="profile-name-form" onSubmit={save}>
      <label>Seu nome
        <input autoComplete="name" maxLength={50} minLength={2} onChange={(event) => { setName(event.target.value); setMessage(""); }} required value={name} />
      </label>
      <Button disabled={saving || unchanged} size="sm" type="submit" variant="secondary">{saving ? "Salvando..." : "Salvar"}</Button>
      {message ? <small className="field-hint" role="status">{message}</small> : null}
      {error ? <small className="field-hint field-error" role="alert">{error}</small> : null}
    </form>
  );
}

function DataExport() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setBusy(true); setError("");
    try {
      downloadBlob(await api.exportMyData(), `nivra-meus-dados-${todayISO()}.zip`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível preparar seus dados.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="settings-card">
      <span className="settings-icon"><Download aria-hidden="true" size={21} /></span>
      <div>
        <h2>Seus dados</h2>
        <p>Baixe uma cópia de tudo o que está na sua conta: um arquivo .zip com uma planilha (CSV) para cada tipo de registro.</p>
        {error ? <Feedback onDismiss={() => setError("")}>{error}</Feedback> : null}
        <Button disabled={busy} onClick={() => void download()} size="sm" variant="secondary">{busy ? "Preparando..." : "Baixar meus dados"}</Button>
      </div>
    </Card>
  );
}

function InstallApp() {
  const [available, setAvailable] = useState(canPromptInstall);
  const [installed, setInstalled] = useState(isRunningInstalled);
  useEffect(() => onInstallAvailabilityChange(() => {
    setAvailable(canPromptInstall());
    setInstalled(isRunningInstalled());
  }), []);

  async function install() {
    const accepted = await promptInstall();
    if (accepted) setInstalled(true);
  }

  return (
    <Card className="settings-card">
      <span className="settings-icon"><Smartphone aria-hidden="true" size={21} /></span>
      <div>
        <h2>App no celular</h2>
        {installed ? (
          <p>Você já está usando a Nivra instalada. Ela abre pelo ícone na tela inicial.</p>
        ) : available ? (
          <>
            <p>Instale a Nivra para abrir pelo ícone na tela inicial, em tela cheia e mais rápido.</p>
            <Button onClick={() => void install()} size="sm" variant="secondary">Instalar a Nivra</Button>
          </>
        ) : isAppleMobile() ? (
          <p>No iPhone, abra este site no Safari, toque em Compartilhar e depois em <strong>Adicionar à Tela de Início</strong>.</p>
        ) : (
          <p>No celular, abra o menu do navegador (⋮) e escolha <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.</p>
        )}
      </div>
    </Card>
  );
}

export function SettingsPage() {
  const { user } = useAuth();
  const { preference, setPreference } = useTheme();
  usePageTitle("Configurações");

  return (
    <div className="page-stack">
      <PageHeader description="Seu perfil, aparência, segurança e notificações." eyebrow="Seu espaço" title="Configurações" />
      <div className="settings-grid">
        <Card className="settings-card">
          <span className="settings-icon"><UserRound aria-hidden="true" size={21} /></span>
          <div><h2>Perfil</h2><p>{user?.email}</p><ProfileName /><TimezoneSetting /></div>
        </Card>
        <Card className="settings-card">
          <span className="settings-icon"><Palette aria-hidden="true" size={21} /></span>
          <div>
            <h2>Aparência</h2>
            <p>Automático segue o tema do seu aparelho.</p>
            <div aria-label="Tema" className="segmented-control theme-choice" role="radiogroup">
              {themeOptions.map((option) => (
                <button aria-checked={preference === option.value} className={preference === option.value ? "is-active" : ""} key={option.value} onClick={() => setPreference(option.value)} role="radio" type="button">{option.label}</button>
              ))}
            </div>
          </div>
        </Card>
        <Card className="settings-card">
          <span className="settings-icon"><KeyRound aria-hidden="true" size={21} /></span>
          <div><h2>Segurança</h2><p>Altere sua senha, encerre outras sessões ou exclua a conta.</p></div>
          <Link aria-label="Abrir segurança" className="icon-button" to="/settings/security"><ArrowRight aria-hidden="true" size={19} /></Link>
        </Card>
        <DataExport />
        <InstallApp />
        <Card className="settings-card">
          <span className="settings-icon"><MessageSquareHeart aria-hidden="true" size={21} /></span>
          <div><h2>Sugestões</h2><p>Encontrou um problema ou tem uma ideia? Conte para a gente.</p></div>
          <Link aria-label="Enviar sugestão" className="icon-button" to="/contact#sugestao"><ArrowRight aria-hidden="true" size={19} /></Link>
        </Card>
      </div>
      <NotificationPreferences />
      <p className="app-version">Nivra {__APP_VERSION__} · <Link to="/terms">Termos</Link> · <Link to="/privacy">Privacidade</Link> · <Link to="/contact">Ajuda</Link></p>
    </div>
  );
}
