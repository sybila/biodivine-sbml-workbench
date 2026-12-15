/**
 * The issues panel — the bottom drawer of spec section 8 F-VALIDATE (task C2).
 *
 * A labelled region (not a modal dialog: it is a persistent, toggleable drawer, so focus is never
 * trapped) holding:
 *
 *  - the severity summary (icon + label + count, never colour alone — spec section 10.3);
 *  - the grouping selector (severity | rule | package) and the three filters (severity, rule,
 *    package — "filter by any of them");
 *  - the issue list, grouped: every issue shows its rule id, the rule-table summary, the message,
 *    a visible kind marking (specification rule vs library lint), the `notValidated` marker with
 *    its inline explanation, and the element as a link that selects it (the inspector and the
 *    table follow — spec section 8 F-VALIDATE);
 *  - the CSV / JSON export of the CURRENT VISIBLE list (the export is exactly what the panel
 *    shows, filters and grouping included).
 *
 * The `unmodelled-package` / `unmodelled-level` lints carry a plain-words explanation
 * (`unmodelledExplanation`), so the panel never claims more coverage than the library has
 * (spec section 10.3: honest UI copy).
 */

import { useEffect, useMemo, useRef } from 'react';
import styles from './components.module.css';
import { useWorkbench } from '../state/store';
import { downloadTextFile, issueExportBaseName } from '../lib/download';
import {
  GROUPINGS,
  NOT_VALIDATED_EXPLANATION,
  SEVERITIES,
  groupIndexedIssues,
  issuesToJson,
  issuesToCsv,
  kindLabel,
  severityCounts,
  severityIcon,
  severityLabel,
  unmodelledExplanation,
  visibleIndexedIssues,
} from '../lib/issues';
import type { Issue } from '../protocol/messages';

export function IssuesPanel() {
  const issues = useWorkbench((state) => state.issues);
  const issuesRevision = useWorkbench((state) => state.issuesRevision);
  const fileName = useWorkbench((state) => state.document?.fileName ?? null);
  const grouping = useWorkbench((state) => state.issueGrouping);
  const filters = useWorkbench((state) => state.issueFilters);
  const activeIssueIndex = useWorkbench((state) => state.activeIssueIndex);
  const setIssueGrouping = useWorkbench((state) => state.setIssueGrouping);
  const setIssueSeverityFilter = useWorkbench((state) => state.setIssueSeverityFilter);
  const setIssueRuleFilter = useWorkbench((state) => state.setIssueRuleFilter);
  const setIssuePackageFilter = useWorkbench((state) => state.setIssuePackageFilter);
  const clearIssueFilters = useWorkbench((state) => state.clearIssueFilters);
  const selectIssue = useWorkbench((state) => state.selectIssue);
  const toggleIssuesPanel = useWorkbench((state) => state.toggleIssuesPanel);

  /** The visible issues with their stable indices, in display order (group by group). */
  const visible = useMemo(
    () => (issues === null ? [] : visibleIndexedIssues(issues, filters, grouping)),
    [issues, filters, grouping],
  );
  const groups = useMemo(() => groupIndexedIssues(visible, grouping), [visible, grouping]);

  /** The distinct rules / packages present in the FULL issue list — the filter options stay
   *  stable while a filter is applied (a filtered-out rule must remain selectable). */
  const ruleOptions = useMemo(() => distinctRules(issues ?? []), [issues]);
  const packageOptions = useMemo(() => distinctPackages(issues ?? []), [issues]);

  /** Scroll the F8-selected issue into view (spec section 7.2: F8 = next issue). */
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (activeIssueIndex === null) {
      return;
    }
    const row = listRef.current?.querySelector(`[data-issue-index="${activeIssueIndex}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }, [activeIssueIndex, visible]);

  const exportVisible = (format: 'csv' | 'json'): void => {
    const revision = issuesRevision ?? 0;
    const base = issueExportBaseName(fileName, revision);
    if (format === 'csv') {
      downloadTextFile(
        `${base}.csv`,
        issuesToCsv(visible.map((entry) => entry.issue)),
        'text/csv;charset=utf-8',
      );
    } else {
      downloadTextFile(
        `${base}.json`,
        issuesToJson(
          visible.map((entry) => entry.issue),
          { fileName, revision },
        ),
        'application/json;charset=utf-8',
      );
    }
  };

  const counts = issues === null ? null : severityCounts(issues);
  const filtersActive =
    filters.rule !== null ||
    filters.pkg !== null ||
    SEVERITIES.some((severity) => !filters.severities[severity]);

  return (
    <section
      id="issues-panel"
      className={styles.issuesPanel}
      aria-labelledby="issues-panel-title"
      data-testid="issues-panel"
    >
      <div className={styles.issuesHeader}>
        <h2 className={styles.issuesTitle} id="issues-panel-title">
          Issues
          {counts !== null ? (
            <span className={styles.issuesSummary}>
              {' '}
              — {counts.total} found by the checks this library implements
            </span>
          ) : (
            <span className={styles.issuesSummary}> — validation has not run yet</span>
          )}
        </h2>
        <div className={styles.issuesControls}>
          <label className={styles.issuesControlLabel}>
            Group by
            <select
              value={grouping}
              data-testid="issue-grouping"
              onChange={(event) => setIssueGrouping(event.target.value as typeof grouping)}
            >
              {GROUPINGS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <div
            className={styles.severityFilter}
            role="group"
            aria-label="Filter by severity"
            data-testid="severity-filter"
          >
            {SEVERITIES.map((severity) => (
              <label key={severity} className={styles.severityFilterItem}>
                <input
                  type="checkbox"
                  checked={filters.severities[severity]}
                  data-testid={`severity-filter-${severity}`}
                  onChange={(event) => setIssueSeverityFilter(severity, event.target.checked)}
                />
                <span className={`severity severity-${severity}`}>
                  <span aria-hidden="true">{severityIcon(severity)}</span> {severityLabel(severity)}
                </span>
              </label>
            ))}
          </div>
          <label className={styles.issuesControlLabel}>
            Rule
            <select
              value={filters.rule ?? ''}
              data-testid="rule-filter"
              onChange={(event) =>
                setIssueRuleFilter(event.target.value === '' ? null : event.target.value)
              }
            >
              <option value="">all rules</option>
              {ruleOptions.map((option) => (
                <option key={option.rule} value={option.rule}>
                  {option.rule} ({option.count})
                </option>
              ))}
            </select>
          </label>
          <label className={styles.issuesControlLabel}>
            Package
            <select
              value={filters.pkg ?? ''}
              data-testid="package-filter"
              onChange={(event) =>
                setIssuePackageFilter(event.target.value === '' ? null : event.target.value)
              }
            >
              <option value="">all packages</option>
              {packageOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {filtersActive ? (
            <button type="button" data-testid="clear-issue-filters" onClick={clearIssueFilters}>
              Clear filters
            </button>
          ) : null}
          <span className={styles.spacer} />
          <button
            type="button"
            data-testid="export-csv"
            disabled={issues === null || visible.length === 0}
            onClick={() => exportVisible('csv')}
            title="Download the visible issues as CSV"
          >
            Export CSV
          </button>
          <button
            type="button"
            data-testid="export-json"
            disabled={issues === null || visible.length === 0}
            onClick={() => exportVisible('json')}
            title="Download the visible issues as JSON"
          >
            Export JSON
          </button>
          <button type="button" data-testid="issues-close" onClick={() => toggleIssuesPanel(false)}>
            Close
          </button>
        </div>
      </div>
      <div className={styles.issuesList} ref={listRef} data-testid="issues-list">
        {issues === null ? (
          <p className={styles.issuesEmpty}>
            Validation has not produced results for this revision yet.
          </p>
        ) : visible.length === 0 ? (
          <p className={styles.issuesEmpty} data-testid="issues-empty">
            {issues.length === 0
              ? 'No issues found by the checks this library implements.'
              : 'No issues match the current filters.'}
          </p>
        ) : (
          groups.map((group) => (
            <div
              key={group.key}
              className={styles.issueGroup}
              data-testid="issue-group"
              data-group-key={group.key}
            >
              <h3 className={styles.issueGroupTitle}>
                {grouping === 'severity' ? (
                  <span className={`severity severity-${group.key}`}>
                    <span aria-hidden="true">{severityIcon(group.key)}</span> {group.label}
                  </span>
                ) : (
                  <span className={styles.mono}>{group.key}</span>
                )}
                <span className={styles.issueGroupCount}>
                  {' '}
                  — {group.indexed.length} issue{group.indexed.length === 1 ? '' : 's'}
                </span>
                {group.detail !== null ? (
                  <span className={styles.issueGroupDetail}> {group.detail}</span>
                ) : null}
              </h3>
              <ul className={styles.issueGroupList}>
                {group.indexed.map(({ issue, index }) => (
                  <IssueRow
                    key={`${index}-${issue.rule}`}
                    issue={issue}
                    index={index}
                    active={index === activeIssueIndex}
                    onSelect={() => selectIssue(index)}
                  />
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

function IssueRow({
  issue,
  index,
  active,
  onSelect,
}: {
  issue: Issue;
  index: number;
  active: boolean;
  onSelect: () => void;
}): React.ReactElement {
  const explanation = unmodelledExplanation(issue.rule);
  return (
    <li
      className={`${styles.issueRow} ${active ? styles.issueRowActive : ''}`}
      data-testid="issue-row"
      data-issue-index={index}
      data-issue-rule={issue.rule}
      data-issue-severity={issue.severity}
      data-element-path={issue.element.path}
      aria-current={active ? 'true' : undefined}
    >
      <span className={`severity severity-${issue.severity}`}>
        <span aria-hidden="true">{severityIcon(issue.severity)}</span>{' '}
        {severityLabel(issue.severity)}
      </span>
      <span className={`${styles.mono} ${styles.issueRule}`}>{issue.rule}</span>
      <span
        className={issue.kind === 'lint' ? styles.kindLint : styles.kindSpec}
        data-testid="issue-kind"
        data-kind={issue.kind}
      >
        {kindLabel(issue.kind)}
      </span>
      {issue.notValidated ? (
        <span className={styles.notValidatedMarker} data-testid="issue-not-validated">
          not validated
        </span>
      ) : null}
      <span className={styles.issuePackage}>{issue.rulePackage}</span>
      <p className={styles.issueMessage}>{issue.message}</p>
      {issue.notValidated ? (
        <p className={styles.notValidatedExplanation} data-testid="issue-not-validated-explanation">
          {NOT_VALIDATED_EXPLANATION}
        </p>
      ) : null}
      {issue.ruleSummary !== null ? (
        <p className={styles.issueSummary}>{issue.ruleSummary}</p>
      ) : null}
      {explanation !== null ? (
        <p className={styles.issueExplanation} data-testid="issue-unmodelled-explanation">
          {explanation}
        </p>
      ) : null}
      <button
        type="button"
        className={styles.issueElementLink}
        data-testid="issue-element-link"
        onClick={onSelect}
        title={issue.element.path}
      >
        {issue.element.id !== null ? issue.element.id : issue.element.path}
      </button>
    </li>
  );
}

function distinctRules(issues: readonly Issue[]): Array<{ rule: string; count: number }> {
  const counts = new Map<string, number>();
  for (const issue of issues) {
    counts.set(issue.rule, (counts.get(issue.rule) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([rule, count]) => ({ rule, count }))
    .sort((a, b) => a.rule.localeCompare(b.rule));
}

function distinctPackages(issues: readonly Issue[]): string[] {
  const names = new Set<string>();
  for (const issue of issues) {
    names.add(issue.rulePackage);
  }
  return [...names].sort();
}
