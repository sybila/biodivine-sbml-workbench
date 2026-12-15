/**
 * The restore prompt (workbench spec, section 4.6 and section 8 F-PERSIST; task C9): "On start
 * the app offers to restore unsaved work." The offer names the document, when its snapshot was
 * taken and how large it is, and offers Restore (the work continues from the snapshot) or
 * Discard (the unsaved work is deleted). Closing the prompt (Escape, the backdrop) dismisses it
 * WITHOUT discarding — the record stays and the next start offers it again, because the work is
 * still unsaved and the prompt is honest about that (decision D45).
 *
 * The dialog is a labelled `alertdialog` with the focus on the SAFE choice... which here is
 * neither button: focus lands on the dialog itself (a labelled container), so the user chooses
 * deliberately; Tab cycles within the dialog and Escape dismisses.
 */

import { useEffect, useRef } from 'react';
import styles from './components.module.css';
import type { AutosaveRecord } from '../lib/localStore';

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function RestorePromptDialog({
  record,
  onRestore,
  onDiscard,
  onDismiss,
}: {
  record: AutosaveRecord;
  onRestore: () => void;
  onDiscard: () => void;
  onDismiss: () => void;
}): React.ReactElement {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // The focus lands on the dialog itself (a labelled container), so the user chooses
    // deliberately; Tab cycles within the dialog and Escape dismisses (the record stays — the
    // work is still unsaved). On close the focus returns to where it was (the ARIA dialog
    // practice the keyboard-only test holds it to).
    const opener = document.activeElement;
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (opener instanceof HTMLElement) {
        opener.focus();
      }
    };
  }, [onDismiss]);

  const when = new Date(record.savedAt).toLocaleString();
  const name = record.fileName ?? 'untitled document';

  return (
    <div className={styles.dialogBackdrop} data-testid="restore-prompt-backdrop">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="restore-prompt-title"
        aria-describedby="restore-prompt-body"
        tabIndex={-1}
        ref={dialogRef}
        className={styles.dialog}
        data-testid="restore-prompt-dialog"
      >
        <h2 id="restore-prompt-title" className={styles.dialogTitle}>
          Unsaved work from a previous session
        </h2>
        <div id="restore-prompt-body">
          <p>
            The workbench found an autosaved snapshot of <strong>{name}</strong> — taken {when},{' '}
            {formatBytes(record.snapshot.length)} of XML. The workbench autosaves edits to this
            browser only; nothing was uploaded anywhere.
          </p>
          <p>
            Restore to continue from that snapshot, or discard it to start fresh. Closing this
            dialog keeps the snapshot for the next start.
          </p>
        </div>
        <div className={styles.confirmActions}>
          <button
            type="button"
            data-testid="restore-discard"
            onClick={onDiscard}
            title="Delete the autosaved snapshot — the unsaved work is gone"
          >
            Discard
          </button>
          <button type="button" data-testid="restore-restore" onClick={onRestore}>
            Restore
          </button>
        </div>
      </div>
    </div>
  );
}
