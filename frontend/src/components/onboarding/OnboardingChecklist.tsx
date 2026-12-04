import { CheckCircle2, Circle, X } from "lucide-react";
import { Link } from "react-router-dom";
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
  { key: "account", label: "Cadastre uma conta (e importe o extrato, se quiser)", to: "/accounts" },
  { key: "transaction", label: "Registre a primeira transação", to: "/transactions?new=1#new-transaction" },
  { key: "budget", label: "Defina um orçamento mensal", to: "/budgets" },
];

export function OnboardingChecklist({ userId }: Props) {
  const storageKey = `nivra:onboarding:v1:${userId}`;
  const [visible, setVisible] = useState(() => {
    try {
      return window.localStorage.getItem(storageKey) !== "done";
    } catch {
      return true;
    }
  });
  // null while unknown: steps are shown as pending, never as done by default.
  const [progress, setProgress] = useState<Progress | null>(null);
  // Shown on the dashboard only, so it is checked each time the person comes back to it.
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
  }, [visible]);

  function remember() {
    try {
      window.localStorage.setItem(storageKey, "done");
    } catch {
      // Not remembered: it shows "Tudo pronto" again next time.
    }
  }

  const finished = progress !== null && STEPS.every((step) => progress[step.key]);
  // Once everything is done, "Tudo pronto" shows this time and the guide stays away afterwards.
  useEffect(() => {
    if (finished) remember();
  }, [finished]);

  if (!visible) return null;

  function dismiss() {
    remember();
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
          : "Três passos rápidos para a Nivra mostrar o seu mês."}</p>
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
