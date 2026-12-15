/**
 * The repair walkthrough's side panel (task C9 part 2, workbench spec section 8 F-SHOWCASE:
 * "a side panel that guides the user through repairing it with the editor. This demonstrates the
 * read, repair and validate loop.").
 *
 * The panel is a VIEW over `lib/walkthrough.ts`'s derivation: the steps come from the guidance
 * table (rule id → what it means, how to repair it) crossed with the issues the validator reports
 * for the CURRENT revision — a step closes when its planted rule id stops appearing, whatever the
 * user did. The completion criterion is the planted rule ids resolved (the advisor's condition —
 * not a blanket zero-issues claim); on this fixture that coincides with a clean report, and the
 * panel says exactly that.
 *
 * While the walkthrough example is open it is the fourth column of the panes grid (App renders
 * the pane; this component is its content), and on narrow screens its tab joins the tab bar. A
 * floating chip re-opens it while it is closed. Escape closes it through the shell's
 * topmost-layer chain (spec section 7.2) — the panel adds NO capture-phase listener of its own,
 * so a dialog opened on top keeps the first Escape (the dialogs' pattern).
 */

import styles from './components.module.css';
import { useWorkbench } from '../state/store';
import {
  buildWalkthroughState,
  walkthroughRouteFor,
  WALKTHROUGH_EXAMPLE_FILE,
} from '../lib/walkthrough';

/** `true` when the open document IS the walkthrough example (the gallery file name). */
export function walkthroughActive(fileName: string | null): boolean {
  return fileName === WALKTHROUGH_EXAMPLE_FILE;
}

/** The side panel (the drawer). Rendered by the shell only while the walkthrough example is
 *  open. */
export function WalkthroughPanel() {
  const issues = useWorkbench((state) => state.issues);
  const issuesRevision = useWorkbench((state) => state.issuesRevision);
  const revision = useWorkbench((state) => state.document?.revision ?? -1);
  const navigate = useWorkbench((state) => state.navigate);
  const setWalkthroughOpen = useWorkbench((state) => state.setWalkthroughOpen);

  // The issues are revision-tagged (the store discards stale ones); while the CURRENT revision
  // has no results yet, the panel says so instead of claiming the steps are open.
  const current = issuesRevision === revision;
  const state = buildWalkthroughState(current ? issues : null);

  return (
    <div className={styles.walkthroughContent} data-testid="walkthrough-panel">
      <div className={styles.walkthroughHeader}>
        <h2 className={styles.walkthroughTitle}>Repair walkthrough</h2>
        <button
          type="button"
          className={styles.walkthroughClose}
          data-testid="walkthrough-close"
          aria-label="Close the walkthrough panel (reopen it with the chip at the bottom left)"
          title="Close (Esc) — the chip at the bottom left re-opens the panel"
          onClick={() => setWalkthroughOpen(false)}
        >
          ×
        </button>
      </div>
      <p className={styles.walkthroughIntro}>
        This example carries three deliberate issues. The panel tracks the rule ids the validator
        reports: a step is repaired when its rule stops appearing — the completion criterion is the
        three planted rules resolved, not a blanket zero-issues claim.
      </p>
      {!current ? (
        <p data-testid="walkthrough-waiting">Waiting for the validation of this revision…</p>
      ) : null}
      <p className={styles.walkthroughProgress} data-testid="walkthrough-progress" role="status">
        <strong>
          {state.fixedCount} of {state.total} planted issues repaired
        </strong>
      </p>
      <ol className={styles.walkthroughSteps}>
        {state.steps.map((step) => {
          // The issue target captured in a const: the narrowing survives the onClick closure.
          const issue = step.issue;
          return (
            <li
              key={step.ruleId}
              className={styles.walkthroughStep}
              data-testid={`walkthrough-step-${step.ruleId}`}
              data-status={step.fixed ? 'fixed' : 'open'}
            >
              <span
                aria-hidden="true"
                className={step.fixed ? styles.walkthroughDone : styles.walkthroughOpen}
              >
                {step.fixed ? '✓' : '●'}
              </span>{' '}
              <span className={styles.walkthroughStepTitle}>
                <strong>{step.title}</strong>
              </span>
              <p className={styles.walkthroughRuleId}>
                rule <code>{step.ruleId}</code>
                {step.fixed ? ' — resolved' : ''}
              </p>
              {!step.fixed ? (
                <>
                  <p className={styles.walkthroughHowTo}>{step.howTo}</p>
                  {issue !== null ? (
                    <button
                      type="button"
                      className={styles.walkthroughGo}
                      data-testid={`walkthrough-go-${step.ruleId}`}
                      title={`Select the element this issue concerns (${issue.element.path})`}
                      onClick={() => navigate(walkthroughRouteFor(issue, step))}
                    >
                      Go to the element
                    </button>
                  ) : null}
                </>
              ) : null}
            </li>
          );
        })}
      </ol>
      {state.complete ? (
        <div
          className={styles.walkthroughComplete}
          data-testid="walkthrough-complete"
          role="status"
        >
          <strong>All {state.total} planted issues are repaired.</strong>
          {state.otherIssues.length === 0 ? (
            <p>
              The document now reports{' '}
              <em>no issues found by the checks this library implements</em> — on this fixture the
              planted rules resolved and the clean report coincide. (The validator does not perform
              unit-consistency or modelling-practice checks; see the overview&rsquo;s coverage box.)
            </p>
          ) : (
            <p>
              There {state.otherIssues.length === 1 ? 'is' : 'are'} {state.otherIssues.length} other
              issue
              {state.otherIssues.length === 1 ? '' : 's'} in the document — this walkthrough covers
              the three planted rules; repair the rest the same way (the inspector form, the formula
              editor, or the raw XML view).
            </p>
          )}
          {state.lintIssues.length > 0 ? (
            <p>
              {state.lintIssues.length} <code>not-validated</code> lint
              {state.lintIssues.length === 1 ? '' : 's'} remain — each resolves with the error that
              causes it.
            </p>
          ) : null}
        </div>
      ) : state.otherIssues.length > 0 ? (
        <p className={styles.walkthroughOther} data-testid="walkthrough-other">
          {state.otherIssues.length} other issue{state.otherIssues.length === 1 ? '' : 's'} in the
          document — this walkthrough covers the three planted rules; the rest are repaired the same
          way.
        </p>
      ) : null}
    </div>
  );
}

/** The floating chip that re-opens the panel while it is closed. */
export function WalkthroughChip() {
  const issues = useWorkbench((state) => state.issues);
  const issuesRevision = useWorkbench((state) => state.issuesRevision);
  const revision = useWorkbench((state) => state.document?.revision ?? -1);
  const setWalkthroughOpen = useWorkbench((state) => state.setWalkthroughOpen);
  const state = buildWalkthroughState(issuesRevision === revision ? issues : null);
  return (
    <button
      type="button"
      className={styles.walkthroughChip}
      data-testid="walkthrough-chip"
      title="Re-open the repair walkthrough panel"
      onClick={() => setWalkthroughOpen(true)}
    >
      Walkthrough — {state.fixedCount}/{state.total} repaired
      {state.complete ? ' ✓' : ''}
    </button>
  );
}
