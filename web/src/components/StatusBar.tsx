/**
 * The status bar (workbench spec, section 7.1: "The issues panel is a bottom drawer that can be
 * toggled, with a severity summary in the status bar"; task C2).
 *
 * Holds the validation summary — severity counts as icon + label + count (never colour alone,
 * spec section 10.3) — plus the toggle for the issues drawer and the "next issue" (F8) action.
 * The wording stays honest (spec section 10.3): an empty report is *no issues found by the checks
 * this library implements* — never say the model "is valid"; the app has no such claim to make.
 */

import styles from './components.module.css';
import { useWorkbench } from '../state/store';
import { severityCounts, severityIcon, severityLabel, SEVERITIES } from '../lib/issues';

export function StatusBar() {
  const document = useWorkbench((state) => state.document);
  const issues = useWorkbench((state) => state.issues);
  const issuesRevision = useWorkbench((state) => state.issuesRevision);
  const validating = useWorkbench((state) => state.validating);
  const validationError = useWorkbench((state) => state.validationError);
  const panelOpen = useWorkbench((state) => state.issuesPanelOpen);
  const toggleIssuesPanel = useWorkbench((state) => state.toggleIssuesPanel);
  const nextIssue = useWorkbench((state) => state.nextIssue);

  if (document === null) {
    return null;
  }

  const counts = issues === null ? null : severityCounts(issues);

  return (
    <div className={styles.statusBar} data-testid="status-bar">
      <div className={styles.statusSummary} data-testid="status-issue-summary">
        {validating ? (
          <span role="status">Validating…</span>
        ) : validationError !== null ? (
          <span role="alert" data-testid="status-validation-error">
            Validation failed: {validationError}
          </span>
        ) : issues === null ? (
          <span>Validation has not produced results for this revision yet.</span>
        ) : issues.length === 0 ? (
          <span>
            No issues found by the checks this library implements — see the coverage box on the
            overview.
          </span>
        ) : (
          <span>
            {counts !== null ? (
              <>
                <span data-testid="status-issue-count">
                  {counts.total} issue{counts.total === 1 ? '' : 's'} found by the checks this
                  library implements
                </span>
                {' — '}
                {SEVERITIES.filter((severity) => (counts[severity] ?? 0) > 0).map((severity) => (
                  <span
                    key={severity}
                    className={`severity severity-${severity}`}
                    data-testid={`status-severity-${severity}`}
                  >
                    <span aria-hidden="true">{severityIcon(severity)}</span> {counts[severity]}{' '}
                    {severityLabel(severity)}
                    {counts[severity] === 1 ? '' : 's'}
                  </span>
                ))}
                {issuesRevision !== null ? <span> (revision {issuesRevision})</span> : null}
              </>
            ) : null}
          </span>
        )}
      </div>
      <div className={styles.statusActions}>
        <button
          type="button"
          data-testid="next-issue"
          disabled={issues === null || issues.length === 0}
          onClick={nextIssue}
          title="Select the next issue (F8)"
        >
          Next issue <span className={styles.kbdHint}>F8</span>
        </button>
        <button
          type="button"
          data-testid="issues-toggle"
          aria-expanded={panelOpen}
          aria-controls="issues-panel"
          onClick={() => toggleIssuesPanel()}
        >
          {panelOpen
            ? 'Hide issues panel'
            : `Issues${issues === null ? '' : ` (${issues.length})`}`}
        </button>
      </div>
    </div>
  );
}
