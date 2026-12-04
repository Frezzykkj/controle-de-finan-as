import { ArrowLeft, SearchX } from "lucide-react";

import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { usePageTitle } from "../hooks/usePageTitle";

export function NotFoundPage() {
  usePageTitle("Página não encontrada");
  return (
    <div className="page-stack">
      <PageHeader eyebrow="Erro 404" title="Página não encontrada" />
      <Card className="coming-soon-card">
        <span className="coming-soon-icon"><SearchX aria-hidden="true" size={26} /></span>
        <h2>Esse endereço não existe</h2>
        <p>O link pode estar desatualizado ou ter sido digitado com algum erro. Use o menu ou volte ao início.</p>
        <Button to="/dashboard"><ArrowLeft aria-hidden="true" size={17} />Voltar ao início</Button>
      </Card>
    </div>
  );
}
