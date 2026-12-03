import { AlertCircle, CheckCircle2, Info, RotateCw, X } from "lucide-react";
import type { ReactNode } from "react";

interface FeedbackProps {
  children: ReactNode;
  tone?: "error" | "success" | "info";
  /** Re-runs whatever failed; shown as "Tentar novamente". */
  onRetry?: () => void;
  retryLabel?: string;
  onDismiss?: () => void;
}

export function Feedback({ children, onDismiss, onRetry, retryLabel = "Tentar novamente", tone = "error" }: FeedbackProps) {
  const Icon = tone === "success" ? CheckCircle2 : tone === "info" ? Info : AlertCircle;

  return (
    <div className={`feedback feedback-${tone}`} role={tone === "error" ? "alert" : "status"}>
      <Icon aria-hidden="true" size={18} />
      <span className="feedback-message">{children}</span>
      {onRetry ? (
        <button className="feedback-action" onClick={onRetry} type="button">
          <RotateCw aria-hidden="true" size={14} />
          {retryLabel}
        </button>
      ) : null}
      {onDismiss ? (
        <button aria-label="Fechar aviso" className="feedback-dismiss" onClick={onDismiss} type="button">
          <X aria-hidden="true" size={15} />
        </button>
      ) : null}
    </div>
  );
}
