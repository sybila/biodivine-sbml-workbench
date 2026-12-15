/**
 * The first-save formatting notice (workbench spec, section 8 F-SAVE; task C4 part 2).
 *
 * "The first time per session, a notice explains that the formatting inside tags may change
 * (attribute order, line breaks inside tags) while the content is preserved." The notice appears
 * BEFORE the first save of a tab session; confirming it performs the save, cancelling aborts it
 * (and the notice will show again on the next save request). The once-per-session mechanism is a
 * sessionStorage flag — per tab session, so a fresh browser context sees it again (decision D27);
 * the flag is set when the notice is ACKNOWLEDGED, not when it is shown.
 *
 * The wording is fixed by the spec's round-trip facts (section 2): the writer preserves the
 * content of notes, annotations, MathML and attribute values; the formatting inside tags is
 * normalised — attribute order changes, and attributes that were split across lines are joined.
 */

import { useEffect, useRef } from 'react';
import styles from './components.module.css';

export function SaveNoticeDialog({
  onConfirm,
  onCancel,
}: {
  onConfirm: () => void;
  onCancel: () => void;
}): React.ReactElement {
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // The user asked to save; the notice informs, the confirm button performs. Escape cancels
    // (captured before the app-level handler, as in the other dialogs).
    confirmRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onCancel]);

  return (
    <div className={styles.dialogBackdrop} data-testid="save-notice-backdrop">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="save-notice-title"
        aria-describedby="save-notice-body"
        className={styles.dialog}
        data-testid="save-notice-dialog"
      >
        <h2 id="save-notice-title" className={styles.dialogTitle} data-testid="save-notice-title">
          Before the first save of this session
        </h2>
        <div id="save-notice-body">
          <p>
            Saving writes the library&rsquo;s serialisation of the document. The content is
            preserved — notes, annotations, MathML and attribute values — but the formatting inside
            tags is normalised: attribute order may change, and attributes that were split across
            lines are joined. The file re-opens with the same content.
          </p>
          <p>
            You will not be asked again in this tab&rsquo;s session. Cancelling saves nothing and
            shows this notice again on the next save.
          </p>
        </div>
        <div className={styles.confirmActions}>
          <button type="button" data-testid="save-notice-cancel" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            ref={confirmRef}
            data-testid="save-notice-confirm"
            onClick={onConfirm}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
