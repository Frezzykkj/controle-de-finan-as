import { Navigate } from "react-router-dom";

import { useLumiAvailability } from "../components/assistant/useLumiAvailability";
import { Card } from "../components/ui/Card";
import { Feedback } from "../components/ui/Feedback";
import { PageHeader } from "../components/ui/PageHeader";
import { LumiPage } from "./LumiPage";
import { usePageTitle } from "../hooks/usePageTitle";

export function LumiGatePage() {
  usePageTitle("Lumi");
  const { retry, status } = useLumiAvailability();

  if (status === "enabled") return <LumiPage />;
  // Lumi is not offered to this account: it is not in the menu either.
  if (status === "disabled") return <Navigate replace to="/dashboard" />;
  return (
    <div className="page-stack">
      <PageHeader eyebrow="Assistente financeira" title="Lumi" />
      {status === "error" ? (
        <Feedback onRetry={retry}>Não foi possível verificar se a Lumi está disponível para você agora.</Feedback>
      ) : (
        <Card aria-busy="true" aria-label="Verificando a disponibilidade da Lumi" className="coming-soon-card">
          <span className="skeleton skeleton-value" />
          <span className="skeleton skeleton-row" />
        </Card>
      )}
    </div>
  );
}
