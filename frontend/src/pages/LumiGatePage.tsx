import { useLumiAvailability } from "../components/assistant/useLumiAvailability";
import { Card } from "../components/ui/Card";
import { Feedback } from "../components/ui/Feedback";
import { PageHeader } from "../components/ui/PageHeader";
import { ComingSoonPage } from "./ComingSoonPage";
import { LumiPage } from "./LumiPage";

export function LumiGatePage() {
  const { retry, status } = useLumiAvailability();

  if (status === "enabled") return <LumiPage />;
  if (status === "disabled") {
    return (
      <ComingSoonPage
        description="A assistente financeira da Nivra está em desenvolvimento. As ações financeiras ainda não estão disponíveis nesta versão."
        summary="A Lumi ainda não está liberada para a sua conta."
        title="Lumi"
      />
    );
  }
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
