/**
 * The error banner: the supervisor's incidents (worker crashes, timeouts, protocol violations —
 * spec section 4.5) and the typed failures of UI actions (a parse error, a missing document).
 *
 * The full "report a problem" dialog with copyable incident data is task C9; this banner shows
 * the most recent incident and keeps the record in the store, and the detail block below carries
 * exactly the data that dialog will offer for copying (action, kind, message, detail).
 */

import styles from './components.module.css';
import { useWorkbench } from '../state/store';

export function ErrorBanner() {
  const incident = useWorkbench((state) => state.incident);
  const actionError = useWorkbench((state) => state.actionError);
  const validationError = useWorkbench((state) => state.validationError);
  const dismissIncident = useWorkbench((state) => state.dismissIncident);
  const dismissActionError = useWorkbench((state) => state.dismissActionError);

  if (incident === null && actionError === null && validationError === null) {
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
                <summary>
                  Incident details (for the future &ldquo;report a problem&rdquo; dialog)
                </summary>
                <pre data-testid="incident-detail">{JSON.stringify(incident, null, 2)}</pre>
              </details>
            </div>
          </div>
          <button type="button" onClick={dismissIncident} aria-label="Dismiss the incident">
            Dismiss
          </button>
        </div>
      ) : null}
      {actionError !== null ? (
        <div className={styles.banner} data-testid="action-error">
          <div className={styles.bannerBody}>
            <div className={styles.bannerTitle}>
              Could not open the document ({actionError.kind})
            </div>
            <div>{actionError.message}</div>
          </div>
          <button type="button" onClick={dismissActionError} aria-label="Dismiss the error">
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
    </div>
  );
}
