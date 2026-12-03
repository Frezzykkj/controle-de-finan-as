import { useState } from "react";

import { useAuth } from "../../app/providers";
import { api } from "../../services/api";
import { browserTimeZone } from "../../utils/formatters";

// Brazil's four civil timezones, in the order people usually look for them.
export const BRAZILIAN_TIME_ZONES: { value: string; label: string }[] = [
  { value: "America/Sao_Paulo", label: "Brasília (UTC−3)" },
  { value: "America/Manaus", label: "Amazonas (UTC−4)" },
  { value: "America/Rio_Branco", label: "Acre (UTC−5)" },
  { value: "America/Noronha", label: "Fernando de Noronha (UTC−2)" },
];

export function TimezoneSetting() {
  const { user, refreshUser } = useAuth();
  const current = user?.fuso_horario ?? "America/Sao_Paulo";
  const detected = browserTimeZone();
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("");

  const options = [...BRAZILIAN_TIME_ZONES];
  for (const extra of [current, detected]) {
    if (extra && !options.some((option) => option.value === extra)) options.push({ value: extra, label: extra });
  }

  async function change(value: string) {
    if (value === current) return;
    setSaving(true);
    setStatus("");
    try {
      await api.updateTimezone(value);
      await refreshUser();
      setStatus("Fuso horário atualizado.");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Não foi possível atualizar o fuso horário.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="timezone-setting">
      <label>
        Fuso horário
        <select disabled={saving} onChange={(event) => void change(event.target.value)} value={current}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <small>Define quando uma movimentação deixa de ser futura e passa a contar no saldo.</small>
      {status ? <small aria-live="polite" role="status">{status}</small> : null}
    </div>
  );
}
