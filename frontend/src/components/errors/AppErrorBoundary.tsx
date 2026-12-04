import { Component, type ErrorInfo, type ReactNode } from "react";

import { isStaleChunkError, reloadForNewRelease, reportClientError } from "../../utils/clientErrors";
import { Button } from "../ui/Button";

interface Props {
  children: ReactNode;
}

interface State {
  failed: boolean;
  code: string;
}

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, code: "" };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const message = `${error.name}: ${error.message}`;
    // A tab left open across a release asks for files that were replaced: reload once.
    if (isStaleChunkError(message) && reloadForNewRelease()) return;
    const code = reportClientError(message, "boundary");
    this.setState({ code });
    window.dispatchEvent(new CustomEvent("nivra:client-error", {
      detail: { name: error.name, componentStack: Boolean(info.componentStack) },
    }));
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="standalone-auth-page" role="alert">
        <section className="standalone-auth-card error-boundary-card">
          <span className="section-kicker">Recuperação segura</span>
          <h1>Não foi possível mostrar esta tela</h1>
          <p>Seus dados não foram alterados. Recarregue a página para tentar novamente.</p>
          {this.state.code ? <p className="field-hint">Se o problema continuar, fale conosco e informe o código <strong>{this.state.code}</strong>.</p> : null}
          <Button onClick={() => window.location.assign("/dashboard")}>Recarregar a Nivra</Button>
        </section>
      </main>
    );
  }
}
