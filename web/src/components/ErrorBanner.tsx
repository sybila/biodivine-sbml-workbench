/**
 * The error banner: the supervisor's incidents (worker crashes, timeouts, protocol violations —
 * spec section 4.5) and failed automatic validations.
 *
 * Typed failures of *open* actions (a parse error, a file over the cap) moved to the modal
 * `ErrorDialog` at C1 (spec section 8 F-OPEN: the parser error gets a dialog, not a banner).
 * The full "report a problem" dialog with copyable incident data is task C9; this banner shows
 * the most recent incident and keeps the record in the store, and the detail block below carries
 * exactly the data that dialog will offer for copying (action, kind, message, detail).
 */

import styles from './components.module.css';
import { useWorkbench } from '../state/store';

export function ErrorBanner() {
  const incident = useWorkbench((state) => state.incident);
  const validationError = useWorkbench((state) => state.validationError);
  const dismissIncident = useWorkbench((state) => state.dismissIncident);

  if (incident === null && validationError === null) {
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
