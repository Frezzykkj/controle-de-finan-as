import { ArrowLeft, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";

import { Feedback } from "./Feedback";

interface ModalProps {
  children: ReactNode;
  onClose: () => void;
  title: string;
  /** Error shown inside the dialog, where the user is looking. */
  error?: string | null;
  size?: "md" | "sm";
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Modal({ children, error, onClose, size = "md", title }: ModalProps) {
  const titleId = useId();
  const backdropRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Captured during render: by the time effects run, a child with autoFocus
  // has already moved focus into the dialog.
  const [previouslyFocused] = useState(() => document.activeElement as HTMLElement | null);

  useEffect(() => {
    const panel = panelRef.current;
    // A child with autoFocus (e.g. "Cancelar", a form's first field) already
    // took focus during commit; otherwise start on the first form field, not
    // on the close button.
    if (panel && !panel.contains(document.activeElement)) {
      const firstField = panel.querySelector<HTMLElement>("input:not([disabled]):not([type=\"hidden\"]), select:not([disabled]), textarea:not([disabled])");
      (firstField ?? panel).focus();
    }

    function handleKeyDown(event: KeyboardEvent) {
      // Only the topmost dialog (e.g. a confirmation over an invoice) reacts.
      const open = document.querySelectorAll(".modal-backdrop");
      if (open[open.length - 1] !== backdropRef.current) return;
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) => element.offsetParent !== null);
      if (focusable.length === 0) return;
      const firstElement = focusable[0];
      const lastElement = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    document.body.classList.add("modal-open");
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      // Another modal may still be open underneath (e.g. a confirmation).
      if (!document.querySelector(".modal-backdrop")) document.body.classList.remove("modal-open");
      // Deferred so a StrictMode re-run (panel still mounted) keeps focus in
      // the dialog; only a real close hands focus back to the trigger.
      window.setTimeout(() => {
        if (!panel?.isConnected && previouslyFocused?.isConnected) previouslyFocused.focus();
      });
    };
  }, [previouslyFocused]);

  return (
    <div
      aria-labelledby={titleId}
      aria-modal="true"
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      ref={backdropRef}
      role="dialog"
    >
      <div className={`modal-panel${size === "sm" ? " modal-panel-sm" : ""}`} ref={panelRef} tabIndex={-1}>
        <div className="modal-heading">
          <h2 id={titleId}>{title}</h2>
          <button aria-label="Voltar e fechar" className="icon-button modal-close-button" onClick={onClose} type="button">
            <ArrowLeft aria-hidden="true" className="modal-back-icon" size={18} />
            <X aria-hidden="true" className="modal-close-icon" size={18} />
            <span className="modal-close-label">Voltar</span>
          </button>
        </div>
        {error ? <div className="modal-error"><Feedback>{error}</Feedback></div> : null}
        {children}
      </div>
    </div>
  );
}
