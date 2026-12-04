import { Plus, Target } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "../app/providers";
import { GoalCard } from "../components/goals/GoalCard";
import { GoalEditorModal, HistoryModal, MovementModal } from "../components/goals/GoalModals";
import type { GoalDraft, MovementDraft } from "../components/goals/GoalModals";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { useConfirm } from "../components/ui/ConfirmDialog";
import { EmptyState } from "../components/ui/EmptyState";
import { Feedback } from "../components/ui/Feedback";
import { PageHeader } from "../components/ui/PageHeader";
import { useFlash } from "../components/ui/useFlash";
import { api } from "../services/api";
import type { FinancialGoal, GoalMovement } from "../types";
import { keyForAttempt } from "../utils/idempotency.js";
import { usePageTitle } from "../hooks/usePageTitle";

function errorMessage(err: unknown, fallback: string) {
  return err instanceof Error ? err.message : fallback;
}

export function GoalsPage() {
  usePageTitle("Metas");
  const { user } = useAuth();
  const { confirm, confirmDialog } = useConfirm();
  const success = useFlash();
  const [goals, setGoals] = useState<FinancialGoal[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const movementAttemptRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [modalError, setModalError] = useState("");
  const [editor, setEditor] = useState<FinancialGoal | "new" | null>(null);
  const [moving, setMoving] = useState<FinancialGoal | null>(null);
  const [historyGoal, setHistoryGoal] = useState<FinancialGoal | null>(null);
  const [movements, setMovements] = useState<GoalMovement[] | null>(null);
  const [historyError, setHistoryError] = useState("");

  async function load() {
    if (!user) return;
    try {
      setLoading(true);
      setGoals(await api.getGoals());
      setError("");
      setLoadFailed(false);
    } catch (err) {
      setError(errorMessage(err, "Não foi possível carregar as metas."));
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); }, [user?.id]);

  function openEditor(goal: FinancialGoal | "new") {
    success.clear();
    setModalError("");
    setEditor(goal);
  }

  async function submitGoal(draft: GoalDraft) {
    try {
      setSaving(true);
      if (editor === "new") await api.createGoal(draft);
      else if (editor) await api.updateGoal(editor.id, draft);
      success.flash(editor === "new" ? "Meta criada." : "Meta atualizada.");
      setEditor(null);
      await load();
    } catch (err) {
      setModalError(errorMessage(err, "Não foi possível salvar a meta."));
    } finally {
      setSaving(false);
    }
  }

  function openMovement(goal: FinancialGoal) {
    success.clear();
    setModalError("");
    movementAttemptRef.current = null;
    setMoving(goal);
  }

  async function submitMovement(payload: MovementDraft) {
    if (!moving) return;
    try {
      setSaving(true);
      await api.addGoalMovement(moving.id, { ...payload, idempotency_key: keyForAttempt(movementAttemptRef, { goal: moving.id, ...payload }) });
      movementAttemptRef.current = null;
      success.flash(payload.type === "contribution" ? "Aporte registrado." : "Retirada registrada.");
      setMoving(null);
      await load();
    } catch (err) {
      setModalError(errorMessage(err, "Não foi possível registrar a movimentação."));
    } finally {
      setSaving(false);
    }
  }

  async function loadHistory(goal: FinancialGoal) {
    setMovements(null);
    setHistoryError("");
    try {
      setMovements(await api.getGoalMovements(goal.id));
    } catch (err) {
      setHistoryError(errorMessage(err, "Não foi possível carregar o histórico."));
    }
  }

  function openHistory(goal: FinancialGoal) {
    setHistoryGoal(goal);
    void loadHistory(goal);
  }

  async function archiveOrDelete(goal: FinancialGoal) {
    const ok = await confirm({
      title: "Remover meta",
      message: <>Remover a meta <strong>{goal.name}</strong>? Metas com histórico serão arquivadas, e o histórico fica preservado.</>,
      confirmLabel: "Remover",
    });
    if (!ok) return;
    try {
      const result = await api.deleteGoal(goal.id);
      success.flash(result.outcome === "archived" ? "Meta arquivada e histórico preservado." : "Meta excluída.");
      setError("");
      await load();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível remover a meta."));
    }
  }

  async function reactivate(goal: FinancialGoal) {
    try {
      await api.updateGoal(goal.id, { lifecycle_status: "active" });
      success.flash("Meta reativada.");
      setError("");
      await load();
    } catch (err) {
      setError(errorMessage(err, "Não foi possível reativar a meta."));
    }
  }

  const newGoalButton = (label: string) => <Button onClick={() => openEditor("new")}><Plus aria-hidden="true" size={18} />{label}</Button>;

  return (
    <div className="page-stack">
      <PageHeader action={newGoalButton("Nova meta")} description="Acompanhe valores reservados de forma lógica, sem alterar saldos bancários." eyebrow="Planejamento" title="Metas" />
      {error ? <Feedback onDismiss={loadFailed ? undefined : () => setError("")} onRetry={loadFailed ? () => void load() : undefined}>{error}</Feedback> : null}
      {success.message ? <Feedback onDismiss={success.clear} tone="success">{success.message}</Feedback> : null}
      <section aria-busy={loading} aria-label="Metas" className="goal-grid">
        {loading ? [1, 2, 3].map((item) => <span className="surface-card skeleton goal-card-skeleton" key={item} />) : null}
        {!loading && !loadFailed && goals.length === 0 ? (
          <Card className="goal-empty-card">
            <EmptyState action={newGoalButton("Criar meta")} description="Crie uma meta e registre aportes virtuais para acompanhar seu progresso." icon={Target} title="Nenhuma meta criada" />
          </Card>
        ) : null}
        {!loading && goals.map((goal) => (
          <GoalCard
            goal={goal}
            key={goal.id}
            onEdit={openEditor}
            onHistory={openHistory}
            onMove={openMovement}
            onReactivate={(item) => void reactivate(item)}
            onRemove={(item) => void archiveOrDelete(item)}
          />
        ))}
      </section>
      {editor ? <GoalEditorModal error={modalError} goal={editor} onClose={() => setEditor(null)} onSubmit={(draft) => void submitGoal(draft)} saving={saving} /> : null}
      {moving ? <MovementModal error={modalError} goal={moving} onClose={() => setMoving(null)} onSubmit={(draft) => void submitMovement(draft)} saving={saving} /> : null}
      {historyGoal ? (
        <HistoryModal
          error={historyError}
          goal={historyGoal}
          movements={movements}
          onClose={() => setHistoryGoal(null)}
          onRetry={() => void loadHistory(historyGoal)}
        />
      ) : null}
      {confirmDialog}
    </div>
  );
}
