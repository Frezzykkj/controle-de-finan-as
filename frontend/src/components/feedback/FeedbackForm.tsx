import { Send } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

import { api } from "../../services/api";
import { Button } from "../ui/Button";
import { Feedback } from "../ui/Feedback";

type Kind = "sugestao" | "problema" | "elogio";

const KINDS: Array<{ value: Kind; label: string }> = [
  { value: "sugestao", label: "Sugestão" },
  { value: "problema", label: "Problema" },
  { value: "elogio", label: "Elogio" },
];

/** "Enviar sugestão": goes to the support inbox with the person's name and e-mail, so they can get a reply. */
export function FeedbackForm({ fromPage }: { fromPage: string }) {
  const [kind, setKind] = useState<Kind>("sugestao");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const length = message.trim().length;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (length < 10) {
      setError("Escreva pelo menos 10 caracteres.");
      return;
    }
    try {
      setSending(true);
      setError("");
      await api.sendFeedback({ tipo: kind, mensagem: message.trim(), pagina: fromPage });
      setSent(true);
      setMessage("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar agora.");
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <div className="feedback-form">
        <Feedback tone="success">Obrigado! Sua mensagem foi enviada. Se precisar de resposta, ela chega no seu e-mail.</Feedback>
        <Button onClick={() => setSent(false)} size="sm" variant="secondary">Enviar outra</Button>
      </div>
    );
  }

  return (
    <form className="feedback-form form-grid" onSubmit={(event) => void submit(event)}>
      {error ? <Feedback onDismiss={() => setError("")}>{error}</Feedback> : null}
      <div aria-label="Tipo da mensagem" className="segmented-control" role="radiogroup">
        {KINDS.map((option) => (
          <button aria-checked={kind === option.value} className={kind === option.value ? "is-active" : ""} key={option.value} onClick={() => setKind(option.value)} role="radio" type="button">{option.label}</button>
        ))}
      </div>
      <label>Mensagem
        <textarea
          maxLength={2000}
          onChange={(event) => setMessage(event.target.value)}
          placeholder={kind === "problema" ? "O que você estava fazendo e o que aconteceu? Se apareceu um código de erro, inclua aqui." : kind === "elogio" ? "O que você mais gostou?" : "O que deixaria a Nivra melhor para você?"}
          rows={5}
          value={message}
        />
        <small className="field-hint">{length}/2000 · Não inclua senhas nem números de cartão.</small>
      </label>
      <Button disabled={sending || length < 10} type="submit"><Send aria-hidden="true" size={16} />{sending ? "Enviando…" : "Enviar"}</Button>
    </form>
  );
}
