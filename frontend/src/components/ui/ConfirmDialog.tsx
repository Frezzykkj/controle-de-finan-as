import { useCallback, useRef, useState } from "react";
import type { ReactNode } from "react";

import { Button } from "./Button";
import { Modal } from "./Modal";

export interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

/**
 * Replaces window.confirm with an in-app, accessible dialog.
 *
 *   const { confirm, confirmDialog } = useConfirm();
 *   if (!(await confirm({ title, message }))) return;
 *   ...
 *   return <>{...}{confirmDialog}</>;
 */
export function useConfirm() {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const pendingRef = useRef<PendingConfirm | null>(null);

  const settle = useCallback((value: boolean) => {
    pendingRef.current?.resolve(value);
    pendingRef.current = null;
    setPending(null);
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    pendingRef.current?.resolve(false);
    return new Promise<boolean>((resolve) => {
      const next = { ...options, resolve };
      pendingRef.current = next;
      setPending(next);
    });
  }, []);

  const confirmDialog = pending ? (
    <ConfirmDialog
      cancelLabel={pending.cancelLabel}
      confirmLabel={pending.confirmLabel}
      message={pending.message}
      onCancel={() => settle(false)}
      onConfirm={() => settle(true)}
      title={pending.title}
      tone={pending.tone}
    />
  ) : null;

  return { confirm, confirmDialog };
}

interface ConfirmDialogProps extends ConfirmOptions {
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  cancelLabel = "Cancelar",
  confirmLabel = "Confirmar",
  message,
  onCancel,
  onConfirm,
  title,
  tone = "danger",
}: ConfirmDialogProps) {
  return (
    <Modal onClose={onCancel} size="sm" title={title}>
      <div className="confirm-dialog">
        <div className="confirm-dialog-message">{message}</div>
        <div className="confirm-dialog-actions">
          <Button autoFocus onClick={onCancel} variant="secondary">{cancelLabel}</Button>
          <Button onClick={onConfirm} variant={tone === "danger" ? "danger" : "primary"}>{confirmLabel}</Button>
        </div>
      </div>
    </Modal>
  );
}
