/**
 * The error banner: the supervisor's incidents (worker crashes, timeouts, protocol violations)
 * and failed automatic validations.
 *
 * Typed failures of *open* actions (a parse error, a file over the cap) go to the modal
 * `ErrorDialog` instead. This banner shows the most recent incident and keeps the record in the
 * store; the detail block below carries the data a "report a problem" dialog would offer for
 * copying (action, kind, message, detail).
 *
 * It also carries two non-fatal save/export notices: a failed `saveError` (the bytes did not
 * reach the disk — the document is untouched) and an `exportNotice` (most importantly the table
 * export's truncation report — a truncated export is never silent).
 */

import styles from './components.module.css';
import { useWorkbench } from '../state/store';

export function ErrorBanner() {
  const incident = useWorkbench((state) => state.incident);
  const validationError = useWorkbench((state) => state.validationError);
  const dismissIncident = useWorkbench((state) => state.dismissIncident);
  const saveError = useWorkbench((state) => state.saveError);
  const dismissSaveError = useWorkbench((state) => state.dismissSaveError);
  const exportNotice = useWorkbench((state) => state.exportNotice);
  const dismissExportNotice = useWorkbench((state) => state.dismissExportNotice);

  if (
    incident === null &&
    validationError === null &&
    saveError === null &&
    exportNotice === null
  ) {
    return null;
  }

  return (
    <div role="alert" data-testid="error-banner">
      {incident !== null ? (
        <div className={styles.banner}>
          <div className={styles.bannerBody}>
            <div className={styles.bannerTitle}>The last action failed and was rolled back</div>
            <div>
              {incident.action}: {incident.message}
            </div>
            <div className={styles.bannerDetail}>
              <details>
                <summary>Incident details</summary>
                <pre data-testid="incident-detail">{JSON.stringify(incident, null, 2)}</pre>
              </details>
            </div>
          </div>
          <button type="button" onClick={dismissIncident} aria-label="Dismiss the incident">
            Dismiss
          </button>
        </div>
      ) : null}
      {validationError !== null ? (
        <div className={styles.banner} data-testid="validation-error">
          <div className={styles.bannerBody}>
            <div className={styles.bannerTitle}>Validation did not run</div>
            <div>{validationError}</div>
          </div>
        </div>
      ) : null}
      {saveError !== null ? (
        <div className={styles.banner} data-testid="save-error">
          <div className={styles.bannerBody}>
            <div className={styles.bannerTitle}>The save did not complete</div>
            <div>{saveError}</div>
            <div>The document is unchanged — nothing was written (or not completely).</div>
          </div>
          <button type="button" onClick={dismissSaveError} aria-label="Dismiss the save error">
            Dismiss
          </button>
        </div>
      ) : null}
      {exportNotice !== null ? (
        <div className={styles.banner} data-testid="export-notice">
          <div className={styles.bannerBody}>
            <div className={styles.bannerTitle}>Export notice</div>
            <div>{exportNotice}</div>
          </div>
          <button
            type="button"
            onClick={dismissExportNotice}
            aria-label="Dismiss the export notice"
          >
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}
