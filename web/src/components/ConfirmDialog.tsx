/**
 * The confirmation dialog (used, for example, before a delete). The destructive action names what
 * it will do, the dialog is a labeled `alertdialog` with the focus on the SAFE choice, and Escape
 * cancels — the ARIA dialog practice the axe gate holds every dialog to. The body (such as the
 * references a delete would leave dangling) comes from the caller.
 */

import { useEffect, useRef } from 'react';
import styles from './components.module.css';

export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  confirmTestId,
  onConfirm,
  onCancel,
  busy = false,
}: {
  title: string;
  children: React.ReactNode;
  confirmLabel: string;
  confirmTestId: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
}): React.ReactElement {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // The focus lands on the SAFE choice; Escape cancels (captured before the app-level handler).
    cancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        if (!busy) {
          onCancel();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onCancel, busy]);

  return (
    <div className={styles.dialogBackdrop} data-testid="confirm-dialog-backdrop">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className={styles.dialog}
        data-testid="confirm-dialog"
      >
        <h2 id="confirm-dialog-title" className={styles.dialogTitle}>
          {title}
        </h2>
        <div>{children}</div>
        <div className={styles.confirmActions}>
          <button
            type="button"
            ref={cancelRef}
            data-testid="confirm-dialog-cancel"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className={styles.dangerButton}
            data-testid={confirmTestId}
            disabled={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
