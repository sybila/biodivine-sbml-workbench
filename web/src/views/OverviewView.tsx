/**
 * The model overview (workbench spec, section 8 F-OVERVIEW — the C0 subset: level and version,
 * model id and name, declared packages, and the validation summary with honest coverage copy).
 * The navigator, the component tables and the "What the validator checked" rule-coverage box are
 * task C1/C2's; the honest wording about what is *not* checked is here from day one (section
 * 10.3: never say a model "is valid").
 */

import styles from './views.module.css';
import { useWorkbench } from '../state/store';

function severityIcon(severity: string): string {
  if (severity === 'error') return '⛔';
  if (severity === 'warning') return '⚠️';
  return 'ℹ️';
}

export function OverviewView() {
  const document = useWorkbench((state) => state.document);
  const issues = useWorkbench((state) => state.issues);
  const issuesRevision = useWorkbench((state) => state.issuesRevision);

  if (document === null) {
    return null;
  }
  const { summary, fileName, revision } = document;
  const levelVersion =
    summary.level === null || summary.version === null
      ? 'the root does not declare a readable level/version'
      : `Level ${summary.level} version ${summary.version}`;

  const counts =
    issues === null
      ? null
      : {
          error: issues.filter((issue) => issue.severity === 'error').length,
          warning: issues.filter((issue) => issue.severity === 'warning').length,
          info: issues.filter((issue) => issue.severity === 'info').length,
        };

  return (
    <div className={styles.views}>
      <section className={styles.card} aria-label="Model overview">
        <h2 className={styles.cardTitle}>Model overview</h2>
        <dl className={styles.kv}>
          <dt>Level and version</dt>
          <dd data-testid="summary-level">{levelVersion}</dd>
          <dt>Model id</dt>
          <dd className={styles.mono} data-testid="summary-model-id">
            {summary.modelId ?? '—'}
          </dd>
          <dt>Model name</dt>
          <dd data-testid="summary-model-name">{summary.modelName ?? '—'}</dd>
          <dt>File</dt>
          <dd>{fileName ?? 'a new blank document'}</dd>
          <dt>Revision</dt>
          <dd>{revision}</dd>
          <dt>Declared packages</dt>
          <dd>
            {summary.packages.length === 0 ? (
              <span>none declared</span>
            ) : (
              <ul className={styles.packageList}>
                {summary.packages.map((pkg) => (
                  <li key={pkg.name} className={styles.packageBadge}>
                    {pkg.name}
                    {pkg.version === null ? '' : ` v${pkg.version}`}
                    {pkg.required ? ' (required)' : ''}
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </dl>
      </section>

      <section className={styles.card} aria-label="Validation summary">
        <h2 className={styles.cardTitle}>Validation</h2>
        {issues === null ? (
          <p data-testid="issue-count">
            Validation has not produced results for this revision yet.
          </p>
        ) : issues.length === 0 ? (
          <p className={styles.issueLine} data-testid="issue-count">
            No issues found by the checks this library implements.
          </p>
        ) : (
          <p className={styles.issueLine} data-testid="issue-count">
            {issues.length} issue{issues.length === 1 ? '' : 's'} found by the checks this library
            implements
            {counts !== null ? (
              <>
                {' — '}
                {counts.error > 0 ? `${severityIcon('error')} ${counts.error} error` : ''}
                {counts.error > 0 && (counts.warning > 0 || counts.info > 0) ? ', ' : ''}
                {counts.warning > 0 ? `${severityIcon('warning')} ${counts.warning} warning` : ''}
                {counts.warning > 0 && counts.info > 0 ? ', ' : ''}
                {counts.info > 0 ? `${severityIcon('info')} ${counts.info} info` : ''}
              </>
            ) : null}
            {issuesRevision !== null ? ` (revision ${issuesRevision})` : ''}.
          </p>
        )}
        <p className={styles.coverageNote}>
          What the validator checked: the core rules and the rules of the packages this document
          declares, as listed in the library&apos;s rule table. It does <strong>not</strong> perform
          unit-consistency or modelling-practice checks, and it does not model every package; an
          empty report means <em>no issues found by the checks this library implements</em>, not
          that the model is valid. The full coverage box lands with task C1.
        </p>
      </section>
    </div>
  );
}
