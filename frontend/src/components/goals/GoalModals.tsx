import { History, TrendingDown, TrendingUp } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { Feedback } from "../ui/Feedback";
import { Modal } from "../ui/Modal";
import type { FinancialGoal, GoalMovement } from "../../types";
import { formatCurrency, formatDate, todayISO } from "../../utils/formatters";

export interface GoalDraft {
  name: string;
  description: string | null;
  target_amount: string;
  deadline: string | null;
}

interface GoalEditorModalProps {
  goal: FinancialGoal | "new";
  saving: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (draft: GoalDraft) => void;
}

export function GoalEditorModal({ error, goal, onClose, onSubmit, saving }: GoalEditorModalProps) {
  const isNew = goal === "new";
  const [name, setName] = useState(isNew ? "" : goal.name);
  const [description, setDescription] = useState(isNew ? "" : goal.description ?? "");
  const [target, setTarget] = useState(isNew ? "" : goal.target_amount);
  const [deadline, setDeadline] = useState(isNew ? "" : goal.deadline ?? "");

  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit({ name, description: description || null, target_amount: target, deadline: deadline || null });
  }

  return (
    <Modal error={error} onClose={onClose} title={isNew ? "Nova meta" : "Editar meta"}>
      <form className="form-grid" onSubmit={submit}>
        <label>Nome<input autoFocus maxLength={120} onChange={(e) => setName(e.target.value)} required value={name} /></label>
        <label>Descrição opcional<textarea maxLength={600} onChange={(e) => setDescription(e.target.value)} value={description} /></label>
        <label>Valor-alvo<input inputMode="decimal" min="0.01" onChange={(e) => setTarget(e.target.value)} required step="0.01" type="number" value={target} /></label>
        <label>Data-limite opcional<input onChange={(e) => setDeadline(e.target.value)} type="date" value={deadline} /></label>
        <small className="field-hint">O valor reservado é lógico e não altera saldos ou transações.</small>
        <Button disabled={saving || !name.trim() || Number(target) <= 0} type="submit">{saving ? "Salvando..." : "Salvar meta"}</Button>
      </form>
    </Modal>
  );
}

export interface MovementDraft {
  type: "contribution" | "withdrawal";
  amount: string;
  effective_date: string;
  description: string | null;
}

interface MovementModalProps {
  goal: FinancialGoal;
  saving: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (draft: MovementDraft) => void;
}

export function MovementModal({ error, goal, onClose, onSubmit, saving }: MovementModalProps) {
  const [movementType, setMovementType] = useState<MovementDraft["type"]>("contribution");
  const [amount, setAmount] = useState("");
  const [effectiveDate, setEffectiveDate] = useState(() => todayISO());
  const [movementDescription, setMovementDescription] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit({ type: movementType, amount, effective_date: effectiveDate, description: movementDescription || null });
  }

  return (
    <Modal error={error} onClose={onClose} title={`Movimentar ${goal.name}`}>
      <form className="form-grid" onSubmit={submit}>
        <label>Tipo
          <select onChange={(e) => setMovementType(e.target.value as MovementDraft["type"])} value={movementType}>
            <option value="contribution">Aporte</option>
            <option value="withdrawal">Retirada</option>
          </select>
        </label>
        <label>Valor<input autoFocus inputMode="decimal" min="0.01" onChange={(e) => setAmount(e.target.value)} required step="0.01" type="number" value={amount} /></label>
        <label>Data efetiva<input onChange={(e) => setEffectiveDate(e.target.value)} required type="date" value={effectiveDate} /></label>
        <label>Descrição opcional<input maxLength={300} onChange={(e) => setMovementDescription(e.target.value)} value={movementDescription} /></label>
        <small className="field-hint">Esta reserva virtual não movimenta sua conta bancária.</small>
        <Button disabled={saving || Number(amount) <= 0} type="submit">
          {saving ? "Registrando..." : movementType === "contribution" ? "Registrar aporte" : "Registrar retirada"}
        </Button>
      </form>
    </Modal>
  );
}

interface HistoryModalProps {
  goal: FinancialGoal;
  movements: GoalMovement[] | null;
  error: string;
  onRetry: () => void;
  onClose: () => void;
}

export function HistoryModal({ error, goal, movements, onClose, onRetry }: HistoryModalProps) {
  return (
    <Modal onClose={onClose} title={`Histórico de ${goal.name}`}>
      <div aria-busy={movements === null && !error} className="goal-history">
        {error ? <Feedback onRetry={onRetry}>{error}</Feedback> : null}
        {movements === null && !error ? [1, 2, 3].map((item) => <span className="skeleton skeleton-row" key={item} />) : null}
        {movements?.length === 0 ? <EmptyState description="Aportes e retiradas aparecerão aqui." icon={History} title="Sem movimentações" /> : null}
        {movements?.map((m) => (
          <div className="goal-movement" key={m.id}>
            <span className={m.type}>
              {m.type === "contribution" ? <TrendingUp aria-hidden="true" size={17} /> : <TrendingDown aria-hidden="true" size={17} />}
            </span>
            <div>
              <strong>{m.type === "contribution" ? "Aporte" : "Retirada"}</strong>
              <small>{m.description || "Reserva lógica"} · {formatDate(m.effective_date)}{!m.effective ? " · futura" : ""}</small>
            </div>
            <b>{m.type === "contribution" ? "+" : "−"}{formatCurrency(Number(m.amount))}</b>
          </div>
        ))}
      </div>
    </Modal>
  );
}
