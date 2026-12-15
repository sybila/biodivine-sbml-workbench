/**
 * The parser-error dialog (workbench spec, section 8 F-OPEN: "A document that is not well-formed
 * XML shows the parser error message with its location as reported, not a crash").
 *
 * The message is shown **verbatim**: whatever the library's parser reported (its wording names
 * the element or the character position it stopped at) appears in the `<pre>` below exactly as
 * the worker sent it. The UI never re-formats it — inventing a line/column the parser did not
 * report would be exactly the dishonesty this dialog must not commit (see
 * `docs/API-FINDINGS.md`, C1-1: the parser reports positions as element names or character
 * offsets, not line/column).
 *
 * Other typed action failures (a file over the 20 MB cap, a fetch that failed) show here too,
 * with their kind.
 */

import { useEffect, useRef } from 'react';
import styles from './components.module.css';
import { useWorkbench } from '../state/store';

export function ErrorDialog() {
  const actionError = useWorkbench((state) => state.actionError);
  const dismissActionError = useWorkbench((state) => state.dismissActionError);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Focus moves into the dialog when it opens; Escape closes it (captured before the app-level
  // shortcut handler, which only closes the gallery and the shortcut sheet).
  useEffect(() => {
    if (actionError === null) {
      return;
    }
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        dismissActionError();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [actionError, dismissActionError]);

  if (actionError === null) {
    return null;
  }

  const isParseError = actionError.kind === 'parseError';

  return (
    <div className={styles.dialogBackdrop} data-testid="error-dialog">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="error-dialog-title"
        className={styles.dialog}
      >
        <h2 id="error-dialog-title" className={styles.dialogTitle}>
          {isParseError ? 'The document is not well-formed XML' : 'Could not open the document'}
        </h2>
        <p>
          <span className={styles.errorKind} data-testid="action-error">
            {actionError.kind}
          </span>{' '}
          {isParseError
            ? '— the message below is the parser\u2019s, with its location as reported:'
            : `(${actionError.kind})`}
        </p>
        <pre className={styles.dialogMessage} data-testid="action-error-message">
          {actionError.message}
        </pre>
        {isParseError ? (
          <p className={styles.dialogHint}>
            Check the syntax near the position the parser names. A well-formed document that is
            simply invalid SBML opens normally — its problems then appear as validation issues.
          </p>
        ) : null}
        <button
          type="button"
          ref={closeRef}
          onClick={dismissActionError}
          data-testid="error-dialog-close"
        >
          Close
        </button>
      </div>
    </div>
  );
}
