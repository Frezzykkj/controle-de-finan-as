import { ArrowLeft, Construction } from "lucide-react";

import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";

interface ComingSoonPageProps {
  title: string;
  description: string;
  /** One line under the title; defaults to a neutral product message. */
  summary?: string;
}

export function ComingSoonPage({ description, summary = "Este recurso ainda não está disponível na sua conta.", title }: ComingSoonPageProps) {
  return (
    <div className="page-stack">
      <PageHeader description={summary} eyebrow="Em breve" title={title} />
      <Card className="coming-soon-card">
        <span className="coming-soon-icon"><Construction aria-hidden="true" size={26} /></span>
        <h2>Em breve</h2>
        <p>{description}</p>
        <Button to="/dashboard" variant="secondary"><ArrowLeft aria-hidden="true" size={17} />Voltar ao início</Button>
      </Card>
    </div>
  );
}
