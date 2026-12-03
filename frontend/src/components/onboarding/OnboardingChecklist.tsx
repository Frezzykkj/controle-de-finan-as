import { CheckCircle2, Circle, X } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";

import { api } from "../../services/api";
import { todayISO } from "../../utils/formatters";

interface Props {
  userId: number;
}

interface Progress {
  account: boolean;
  transaction: boolean;
  budget: boolean;
}

const STEPS: { key: keyof Progress; label: string; to: string }[] = [
  { key: "account", label: "Cadastre ou conecte uma conta", to: "/accounts" },
  { key: "transaction", label: "Registre a primeira transação", to: "/transactions?new=1#new-transaction" },
  { key: "budget", label: "Defina um orçamento mensal", to: "/budgets" },
];

export function OnboardingChecklist({ userId }: Props) {
  const storageKey = `nivra:onboarding:v1:${userId}`;
  const [visible, setVisible] = useState(() => window.localStorage.getItem(storageKey) !== "done");
  // null while unknown: steps are shown as pending, never as done by default.
  const [progress, setProgress] = useState<Progress | null>(null);
  const { pathname } = useLocation();

  // Re-checked on navigation, so a step turns green after the user completes it.
  useEffect(() => {
    if (!visible) return;
    let active = true;
    Promise.allSettled([
      api.getAccounts(),
      api.getMovementPage({ limit: 1, offset: 0 }),
      api.getBudgets(todayISO().slice(0, 7)),
    ]).then(([accounts, movements, budgets]) => {
      if (!active) return;
      setProgress({
        account: accounts.status === "fulfilled" && accounts.value.length > 0,
        transaction: movements.status === "fulfilled" && movements.value.total > 0,
        budget: budgets.status === "fulfilled" && budgets.value.length > 0,
      });
    });
    return () => { active = false; };
  }, [pathname, visible]);

  if (!visible) return null;

  function dismiss() {
    window.localStorage.setItem(storageKey, "done");
    setVisible(false);
  }

  const doneCount = progress ? STEPS.filter((step) => progress[step.key]).length : 0;
  const allDone = doneCount === STEPS.length;

  return (
    <section aria-labelledby="onboarding-title" className="onboarding-card">
      <div>
        <span className="section-kicker">Primeiros passos · {doneCount} de {STEPS.length}</span>
        <h2 id="onboarding-title">{allDone ? "Tudo pronto" : "Prepare sua visão financeira"}</h2>
        <p>{allDone
          ? "Sua visão financeira está configurada. Você pode fechar este guia."
          : "Conclua estes passos com dados de demonstração ou informações que você escolher registrar."}</p>
      </div>
      <ol>
        {STEPS.map((step) => {
          const done = Boolean(progress?.[step.key]);
          const Icon = done ? CheckCircle2 : Circle;
          return (
            <li className={done ? "is-done" : ""} key={step.key}>
              <Icon aria-hidden="true" size={18} />
              <Link to={step.to}>{step.label}</Link>
              <span className="sr-only">{done ? " (concluído)" : " (pendente)"}</span>
            </li>
          );
        })}
      </ol>
      <button aria-label="Fechar guia de primeiros passos" className="icon-button onboarding-close" onClick={dismiss} type="button"><X aria-hidden="true" size={17} /></button>
    </section>
  );
}
