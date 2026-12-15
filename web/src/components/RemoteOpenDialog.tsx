/**
 * The remote-open dialog (task C9 part 2, workbench spec section 8 F-OPEN P1): "Open from URL"
 * and "Open from BioModels" by identifier.
 *
 * The two actions are the app's ONLY network requests beyond its own static assets (section 10.3 —
 * the privacy audit holds that line); they happen on the explicit submit only, never on focus or
 * typing. A CORS-blocked fetch gets the clear message `lib/remoteOpen.ts` writes — the workbench
 * has no proxy and says so (spec section 8 F-OPEN: "show a clear message when CORS blocks it").
 *
 * The dialog follows the settings dialog's focus practice: focus lands on the labelled container,
 * Escape closes (captured before the app-level handler), and the focus returns to the control that
 * opened it.
 */

import { useEffect, useRef, useState } from 'react';
import styles from './components.module.css';
import { useWorkbench } from '../state/store';
import { fetchBioModels, fetchRemoteText } from '../lib/remoteOpen';

export type RemoteOpenMode = 'url' | 'biomodels';

interface RemoteOpenDialogProps {
  mode: RemoteOpenMode;
  onClose: () => void;
}

export function RemoteOpenDialog({ mode, onClose }: RemoteOpenDialogProps): React.ReactElement {
  const openText = useWorkbench((state) => state.openText);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);

  useEffect(() => {
    // The focus practice of the other dialogs (the settings dialog is the pattern): focus the
    // labelled container first, Escape closes, the opener gets the focus back.
    const opener = document.activeElement;
    dialogRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (opener instanceof HTMLElement) {
        opener.focus();
      }
    };
  }, [onClose]);

  const isBioModels = mode === 'biomodels';

  const submit = async (): Promise<void> => {
    if (fetching) {
      return;
    }
    setError(null);
    setFetching(true);
    try {
      const result = isBioModels ? await fetchBioModels(value) : await fetchRemoteText(value);
      // The open path: the text goes through the SAME session open as every other path (parse
      // errors surface in the parser-error dialog, validation runs automatically). A remote open
      // does NOT establish a save-back target (decision D27's rule: only the file picker and the
      // gallery do) — the save suggests the fetched name through `saveFileNameFor`'s fallback.
      await openText(result.suggestedName, result.text);
      onClose();
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : String(openError));
      setFetching(false);
      inputRef.current?.focus();
      return;
    }
    setFetching(false);
  };

  const titleId = 'remote-open-title';
  const inputId = 'remote-open-input';

  return (
    <div className={styles.dialogBackdrop} data-testid="remote-open-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={dialogRef}
        className={styles.remoteOpenDialog}
        data-testid="remote-open-dialog"
      >
        <h2 id={titleId} className={styles.dialogTitle}>
          {isBioModels ? 'Open from BioModels' : 'Open from URL'}
        </h2>
        <p className={styles.dialogHint}>
          {isBioModels ? (
            <>
              The identifier of a BioModels model (for example <code>BIOMD0000000010</code>). The
              app downloads it from the BioModels REST API — this is one of the app&apos;s two
              explicit network actions (spec section 10.3); the CORS support of that API was
              verified before the feature was built (decision D50).
            </>
          ) : (
            <>
              The address of an SBML document over <code>http</code> or <code>https</code>. The
              browser fetches it with CORS — if the server does not allow cross-origin reads, the
              app shows why and offers no workaround (no proxy; spec section 8, F-OPEN). This is one
              of the app&apos;s two explicit network actions (spec section 10.3).
            </>
          )}
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <label className={styles.settingsOption} htmlFor={inputId}>
            {isBioModels ? 'BioModels identifier' : 'URL'}
          </label>
          <input
            ref={inputRef}
            id={inputId}
            type="text"
            className={styles.remoteOpenInput}
            data-testid="remote-open-input"
            value={value}
            disabled={fetching}
            placeholder={isBioModels ? 'BIOMD0000000010' : 'https://example.org/model.xml'}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => setValue(event.target.value)}
          />
          {error !== null ? (
            <p className={styles.remoteOpenError} role="alert" data-testid="remote-open-error">
              {error}
            </p>
          ) : null}
          <div className={styles.remoteOpenActions}>
            <button
              type="submit"
              data-testid="remote-open-submit"
              disabled={fetching || value.trim().length === 0}
              title={
                isBioModels
                  ? 'Download the model from BioModels and open it'
                  : 'Fetch the document and open it'
              }
            >
              {fetching ? 'Fetching…' : 'Open'}
            </button>
            <button type="button" data-testid="remote-open-cancel" onClick={onClose}>
              Cancel
            </button>
          </div>
        </form>
        {isBioModels ? (
          <p className={styles.dialogHint}>
            The identifier is validated before the request goes out (alphanumeric, dots, dashes,
            underscores). A 404 means BioModels has no model with that identifier.
          </p>
        ) : null}
      </div>
    </div>
  );
}
