/**
 * The confirmation dialog (task C4 part 1; workbench spec section 8 F-EDIT: "Delete, with a
 * confirmation"). The destructive action names what it will do, the dialog is a labelled
 * `alertdialog` with the focus on the SAFE choice, and Escape cancels — the ARIA dialog practice
 * the axe gate holds every dialog to.
 *
 * The delete confirmation carries the honest note the task brief requires: the
 * dangling-reference listing needs the library's reference module (task B2, surfaced by C6), so
 * this confirmation does NOT yet list what would break — it says so.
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
