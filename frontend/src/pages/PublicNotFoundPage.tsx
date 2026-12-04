import { ArrowLeft, SearchX } from "lucide-react";

import { PublicFooter } from "../components/layout/PublicFooter";
import { Button } from "../components/ui/Button";
import { usePageTitle } from "../hooks/usePageTitle";

/** 404 for visitors who are not signed in. */
export function PublicNotFoundPage() {
  usePageTitle("Página não encontrada");
  return (
    <div className="legal-page">
      <main className="legal-document public-not-found">
        <span className="coming-soon-icon"><SearchX aria-hidden="true" size={26} /></span>
        <h1>Página não encontrada</h1>
        <p>O link pode estar desatualizado ou ter sido digitado com algum erro.</p>
        <div className="landing-cta">
          <Button to="/"><ArrowLeft aria-hidden="true" size={17} />Ir para o início</Button>
          <Button to="/login" variant="secondary">Entrar</Button>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
