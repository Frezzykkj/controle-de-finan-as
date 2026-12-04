import { CalendarPlus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { InstallmentPlans } from "../components/finance/InstallmentPlans";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Feedback } from "../components/ui/Feedback";
import { PageHeader } from "../components/ui/PageHeader";
import { api } from "../services/api";
import type { Account, Category } from "../types";
import { usePageTitle } from "../hooks/usePageTitle";

/** The transaction form opens with "Parcelado" already selected. */
const NEW_INSTALLMENT_HREF = "/transactions?new=1&forma=parcelado#new-transaction";

export function InstallmentsPage() {
  usePageTitle("Parcelamentos");
  const [searchParams, setSearchParams] = useSearchParams();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  // ?plano=<id> (e.g. from the "3/10" badge in Transações) opens that plan.
  const [selectedPlanId, setSelectedPlanId] = useState<number | null>(() => Number(searchParams.get("plano")) || null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadReferences = useCallback(async () => {
    try {
      setLoading(true);
      const [accountData, categoryData] = await Promise.all([api.getAccounts(), api.getCategories()]);
      setAccounts(accountData);
      setCategories(categoryData);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível preparar os parcelamentos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadReferences(); }, [loadReferences]);

  function selectPlan(planId: number | null) {
    setSelectedPlanId(planId);
    if (planId === null && searchParams.has("plano")) {
      const next = new URLSearchParams(searchParams);
      next.delete("plano");
      setSearchParams(next, { replace: true });
    }
  }

  return (
    <div className="page-stack">
      <PageHeader
        action={<Button to={NEW_INSTALLMENT_HREF}><CalendarPlus aria-hidden="true" size={17} />Novo parcelamento</Button>}
        description="Acompanhe, edite e consulte todas as parcelas de cada compra ou receita parcelada."
        eyebrow="Planejamento financeiro"
        title="Parcelamentos"
      />
      {error ? <Feedback onRetry={() => void loadReferences()}>{error}</Feedback> : null}
      {loading ? (
        <Card aria-label="Carregando parcelamentos" className="installment-plans-card">
          <span className="skeleton skeleton-value" />
          <span className="skeleton skeleton-row" />
          <span className="skeleton skeleton-row" />
        </Card>
      ) : error ? null : (
        <InstallmentPlans
          accounts={accounts}
          categories={categories}
          createHref={NEW_INSTALLMENT_HREF}
          onChanged={loadReferences}
          onSelectPlan={selectPlan}
          refreshKey={0}
          selectedPlanId={selectedPlanId}
        />
      )}
    </div>
  );
}
