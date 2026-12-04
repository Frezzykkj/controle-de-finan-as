import { useEffect, useState } from "react";
import { useRouteError } from "react-router-dom";

import { isStaleChunkError, reloadForNewRelease, reportClientError } from "../../utils/clientErrors";
import { Button } from "../ui/Button";

/** Error screen for a page that failed to load or render (the router catches these before AppErrorBoundary). */
export function RouteErrorPage() {
  const error = useRouteError();
  const [code, setCode] = useState("");

  useEffect(() => {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    if (isStaleChunkError(message) && reloadForNewRelease()) return;
    setCode(reportClientError(message, "boundary"));
  }, [error]);

  return (
    <main className="standalone-auth-page" role="alert">
      <section className="standalone-auth-card error-boundary-card">
        <span className="section-kicker">Recuperação segura</span>
        <h1>Não foi possível mostrar esta tela</h1>
        <p>Seus dados não foram alterados. Recarregue a página para tentar novamente.</p>
        {code ? <p className="field-hint">Se o problema continuar, fale conosco e informe o código <strong>{code}</strong>.</p> : null}
        <Button onClick={() => window.location.reload()}>Recarregar</Button>
      </section>
    </main>
  );
}
