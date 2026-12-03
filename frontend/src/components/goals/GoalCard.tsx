import { Archive, CalendarDays, History, Pencil, Target, TrendingUp } from "lucide-react";

import { clampProgress } from "../budgets/budgetPresentation";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { IconButton } from "../ui/IconButton";
import type { FinancialGoal } from "../../types";
import { formatCurrency, formatDate } from "../../utils/formatters";

interface GoalCardProps {
  goal: FinancialGoal;
  onHistory: (goal: FinancialGoal) => void;
  onMove: (goal: FinancialGoal) => void;
  onEdit: (goal: FinancialGoal) => void;
  onRemove: (goal: FinancialGoal) => void;
  onReactivate: (goal: FinancialGoal) => void;
}

function goalStatus(goal: FinancialGoal) {
  if (goal.completed) return "Meta atingida";
  return goal.lifecycle_status === "archived" ? "Arquivada" : "Em andamento";
}

export function GoalCard({ goal, onEdit, onHistory, onMove, onReactivate, onRemove }: GoalCardProps) {
  const percentage = Number(goal.progress_percentage);
  const active = goal.lifecycle_status === "active";

  return (
    <Card className={`goal-card ${active ? "" : "goal-card-archived"}`.trim()}>
      <div className="goal-heading">
        <span className="goal-icon"><Target aria-hidden="true" size={19} /></span>
        <div>
          <h2>{goal.name}</h2>
          <small>{goalStatus(goal)}</small>
        </div>
      </div>
      {goal.description ? <p className="goal-description">{goal.description}</p> : null}
      <div className="goal-values">
        <strong>{formatCurrency(Number(goal.saved_amount))}</strong>
        <span>de {formatCurrency(Number(goal.target_amount))}</span>
        <b>{percentage.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%</b>
      </div>
      <div
        aria-label={`${percentage}% da meta alcançada`}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={clampProgress(percentage)}
        className="goal-progress"
        role="progressbar"
      >
        <i style={{ width: `${clampProgress(percentage)}%` }} />
      </div>
      <div className="goal-meta">
        <span>{goal.remaining_amount === "0.00" ? "Objetivo alcançado" : `${formatCurrency(Number(goal.remaining_amount))} restantes`}</span>
        {goal.deadline ? (
          <span><CalendarDays aria-hidden="true" size={14} />Até {formatDate(goal.deadline, { year: "always" })}</span>
        ) : <span>Sem prazo</span>}
      </div>
      <div className="goal-actions">
        <Button onClick={() => onHistory(goal)} size="sm" variant="ghost"><History aria-hidden="true" size={16} />Histórico</Button>
        {active ? (
          <>
            <Button onClick={() => onMove(goal)} size="sm" variant="secondary"><TrendingUp aria-hidden="true" size={16} />Movimentar</Button>
            <span className="goal-actions-icons">
              <IconButton icon={Pencil} label={`Editar ${goal.name}`} onClick={() => onEdit(goal)} size={16} />
              <IconButton icon={Archive} label={`Arquivar ou excluir ${goal.name}`} onClick={() => onRemove(goal)} size={16} tone="danger" />
            </span>
          </>
        ) : (
          <Button onClick={() => onReactivate(goal)} size="sm" variant="secondary">Reativar</Button>
        )}
      </div>
    </Card>
  );
}
