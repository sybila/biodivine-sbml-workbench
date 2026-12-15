/**
 * The pure helpers of the validation panel (workbench spec, section 8 F-VALIDATE; task C2).
 *
 * Everything here is a pure function over the protocol's {@link Issue} shape, so filtering,
 * grouping, export and the element-routing of an issue are unit-testable without a DOM, a worker
 * or wasm. The store holds the panel's state (filters, grouping, the open/closed flag, the active
 * issue) and the components render what these functions compute; the CSV/JSON export of spec
 * section 8 F-VALIDATE ("Export the issue list as CSV and as JSON") is produced here too, so the
 * exported content is exactly the current filtered list and the formatter is tested against
 * adversarial messages (commas, quotes, newlines, non-ASCII).
 */

import type { HashRoute } from './hashRoute';
import type { Issue } from '../protocol/messages';

/* -------------------------------------------------------------------------------------------- */
/* Severity and kind, as the UI states them (spec section 10.3: colour is never the only carrier) */
/* -------------------------------------------------------------------------------------------- */

export const SEVERITIES = ['error', 'warning', 'info'] as const;
export type Severity = (typeof SEVERITIES)[number];

export function severityIcon(severity: string): string {
  if (severity === 'error') return '⛔';
  if (severity === 'warning') return '⚠️';
  return 'ℹ️';
}

export function severityLabel(severity: string): string {
  if (severity === 'error') return 'error';
  if (severity === 'warning') return 'warning';
  return 'info';
}

/** The visible kind marking of spec section 8 F-VALIDATE: a rule of the SBML specification or a
 *  diagnostic of the library itself. The two must never look the same. */
export function kindLabel(kind: string): string {
  return kind === 'lint' ? 'library lint' : 'specification rule';
}

/** The inline explanation of the `notValidated` marker, in the spec's own words (section 8
 *  F-VALIDATE: "further checks on this element were skipped because of an earlier problem"). */
export const NOT_VALIDATED_EXPLANATION =
  'Not validated — further checks on this element were skipped because of an earlier problem.';

/* -------------------------------------------------------------------------------------------- */
/* Filtering and grouping                                                                        */
/* -------------------------------------------------------------------------------------------- */

/** The severity filter as the store holds it: one flag per severity, all on by default. */
export interface SeverityFilter {
  error: boolean;
  warning: boolean;
  info: boolean;
}

export const ALL_SEVERITIES: SeverityFilter = { error: true, warning: true, info: true };

export interface IssueFilters {
  severities: SeverityFilter;
  /** The rule id to show, or `null` for every rule. */
  rule: string | null;
  /** The rule package to show, or `null` for every package. */
  pkg: string | null;
}

export const NO_FILTERS: IssueFilters = {
  severities: ALL_SEVERITIES,
  rule: null,
  pkg: null,
};

/** An issue paired with its index in the full (unfiltered) list — the identity the panel and the
 *  F8 navigation track, so the active issue survives filter changes as long as it stays visible. */
export interface IndexedIssue {
  issue: Issue;
  index: number;
}

function passesFilters(issue: Issue, filters: IssueFilters): boolean {
  return (
    filters.severities[issue.severity as Severity] === true &&
    (filters.rule === null || issue.rule === filters.rule) &&
    (filters.pkg === null || issue.rulePackage === filters.pkg)
  );
}

/** The issues that pass the current filter, in the worker's order (stable). */
export function filterIssues(issues: readonly Issue[], filters: IssueFilters): Issue[] {
  return issues.filter((issue) => passesFilters(issue, filters));
}

export const GROUPINGS = ['severity', 'rule', 'package'] as const;
export type IssueGrouping = (typeof GROUPINGS)[number];

/** One group of the panel's grouped view. */
export interface IssueGroup {
  /** The grouping key: a severity, a rule id or a package name. */
  key: string;
  /** The human label of the group. */
  label: string;
  /** The rule-table summary when grouping by rule (the first issue's), else `null`. */
  detail: string | null;
  issues: Issue[];
}

const SEVERITY_ORDER: Record<string, number> = { error: 0, warning: 1, info: 2 };

function groupKeyOf(issue: Issue, grouping: IssueGrouping): string {
  if (grouping === 'severity') return issue.severity;
  if (grouping === 'rule') return issue.rule;
  return issue.rulePackage;
}

function groupLabelOf(key: string, grouping: IssueGrouping): string {
  if (grouping === 'severity') return severityLabel(key);
  if (grouping === 'rule') return key;
  return `${key} package`;
}

/** Groups the (already filtered) issues by the chosen axis. Empty groups are omitted; the order
 *  is severity (error, warning, info), then the key alphabetically, so the panel is stable
 *  across renders. */
export function groupIssues(issues: readonly Issue[], grouping: IssueGrouping): IssueGroup[] {
  const byKey = new Map<string, Issue[]>();
  for (const issue of issues) {
    const key = groupKeyOf(issue, grouping);
    const bucket = byKey.get(key);
    if (bucket === undefined) {
      byKey.set(key, [issue]);
    } else {
      bucket.push(issue);
    }
  }
  const groups: IssueGroup[] = [];
  for (const [key, bucket] of byKey) {
    groups.push({
      key,
      label: groupLabelOf(key, grouping),
      detail: grouping === 'rule' ? (bucket[0]?.ruleSummary ?? null) : null,
      issues: bucket,
    });
  }
  groups.sort((a, b) => {
    if (grouping === 'severity') {
      return (SEVERITY_ORDER[a.key] ?? 9) - (SEVERITY_ORDER[b.key] ?? 9);
    }
    return a.key.localeCompare(b.key);
  });
  return groups;
}

/** Groups of INDEXED issues — the panel renders these, so every row knows its stable identity. */
export interface IndexedIssueGroup extends Omit<IssueGroup, 'issues'> {
  indexed: IndexedIssue[];
}

export function groupIndexedIssues(
  indexed: readonly IndexedIssue[],
  grouping: IssueGrouping,
): IndexedIssueGroup[] {
  const byKey = new Map<string, IndexedIssue[]>();
  for (const entry of indexed) {
    const key = groupKeyOf(entry.issue, grouping);
    const bucket = byKey.get(key);
    if (bucket === undefined) {
      byKey.set(key, [entry]);
    } else {
      bucket.push(entry);
    }
  }
  const groups: IndexedIssueGroup[] = [];
  for (const [key, bucket] of byKey) {
    groups.push({
      key,
      label: groupLabelOf(key, grouping),
      detail: grouping === 'rule' ? (bucket[0]?.issue.ruleSummary ?? null) : null,
      indexed: bucket,
    });
  }
  groups.sort((a, b) => {
    if (grouping === 'severity') {
      return (SEVERITY_ORDER[a.key] ?? 9) - (SEVERITY_ORDER[b.key] ?? 9);
    }
    return a.key.localeCompare(b.key);
  });
  return groups;
}

/** The visible issues WITH their indices in the full list — the panel renders these (so every row
 *  keeps a stable identity across filter changes), and the F8 navigation cycles them. */
export function visibleIndexedIssues(
  issues: readonly Issue[],
  filters: IssueFilters,
  grouping: IssueGrouping,
): IndexedIssue[] {
  const indexed: IndexedIssue[] = [];
  issues.forEach((issue, index) => {
    if (passesFilters(issue, filters)) {
      indexed.push({ issue, index });
    }
  });
  const ordered: IndexedIssue[] = [];
  for (const group of groupIndexedIssues(indexed, grouping)) {
    ordered.push(...group.indexed);
  }
  return ordered;
}

/** The visible issues in display order (group by group, in the grouping's order) — the flat list
 *  the export writes out. This is what makes "the export matches the visible list" true by
 *  construction (the advisor's condition for C2), and what a filter change provably changes. */
export function visibleIssuesInDisplayOrder(
  issues: readonly Issue[],
  filters: IssueFilters,
  grouping: IssueGrouping,
): Issue[] {
  return visibleIndexedIssues(issues, filters, grouping).map((entry) => entry.issue);
}

/** The severity counts of a list, for the status bar and the panel header (icon + label + count,
 *  never colour alone). */
export function severityCounts(
  issues: readonly Issue[],
): Record<Severity, number> & { total: number } {
  const counts = { error: 0, warning: 0, info: 0, total: issues.length };
  for (const issue of issues) {
    if (issue.severity === 'error') counts.error += 1;
    else if (issue.severity === 'warning') counts.warning += 1;
    else if (issue.severity === 'info') counts.info += 1;
  }
  return counts;
}

/* -------------------------------------------------------------------------------------------- */
/* Routing an issue to its element (spec section 8 F-VALIDATE: "the element as a link")          */
/* -------------------------------------------------------------------------------------------- */

const SEGMENT = /^([A-Za-z_][\w.-]*)(?:\[\d+\])?$/;

/** Splits a structural path into its segment names (indices dropped). Throws on a malformed
 *  path — callers treat that as "no group". */
function segmentNames(path: string): string[] {
  return path.split('/').map((part) => {
    const match = SEGMENT.exec(part);
    if (match === null) {
      throw new Error(`malformed structural path segment "${part}"`);
    }
    return match[1] as string;
  });
}

/** The element kind (local name) of an issue's element, derived from the structural path: the
 *  issue's handle carries no kind, and the path is the only address the UI has (`sbml/model[0]/
 *  listOfSpecies[5]/species[0]` → `species`). */
export function elementKindOfPath(path: string): string | null {
  try {
    const names = segmentNames(path);
    return names[names.length - 1] ?? null;
  } catch {
    return null;
  }
}

/** The navigator group (a `listOf*` container directly under the model) that contains the element
 *  at `path`, or `null` when the element is not inside a component group (the model itself, the
 *  root, ...). The scan takes the FIRST `listOf*` after the model segment, so an element nested
 *  inside a reaction (`.../reaction[51]/listOfReactants[0]/speciesReference[0]`) belongs to the
 *  REACTIONS group — the table that can show it. */
export function groupListNameOfPath(path: string): string | null {
  try {
    const names = segmentNames(path);
    const modelIndex = names.indexOf('model');
    if (modelIndex < 0) {
      return null;
    }
    for (let i = modelIndex + 1; i < names.length; i += 1) {
      const name = names[i] as string;
      if (name.startsWith('listOf')) {
        return name;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/** The structural path of the table ROW that contains the element at `path`: the path truncated
 *  just after the item that sits directly in the group's `listOf*` container. For a species the
 *  row path is the species itself; for a `speciesReference` inside reaction 51 it is
 *  `.../listOfReactions[8]/reaction[51]`. `null` when the element is not in a group. */
export function rowPathOfPath(path: string): string | null {
  try {
    const parts = path.split('/');
    const names = segmentNames(path);
    const modelIndex = names.indexOf('model');
    if (modelIndex < 0) {
      return null;
    }
    let containerIndex = -1;
    for (let i = modelIndex + 1; i < names.length; i += 1) {
      if ((names[i] as string).startsWith('listOf')) {
        containerIndex = i;
        break;
      }
    }
    if (containerIndex < 0) {
      return null;
    }
    const itemIndex = containerIndex + 1;
    if (itemIndex >= names.length) {
      return null; // the container itself has no item segment — nothing to point at
    }
    return parts.slice(0, itemIndex + 1).join('/');
  } catch {
    return null;
  }
}

/** The per-row issue counts behind the table's badge column (task C1B): an issue badges the row
 *  whose path `rowPathOfPath` resolves to — its element or anything inside it. Shared by the
 *  table's rendering hook and the table CSV export (task C4 part 2) so the badge and the exported
 *  count cannot drift apart. */
export function issueCountsByRowPath(issues: readonly Issue[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const issue of issues) {
    const rowPath = rowPathOfPath(issue.element.path);
    if (rowPath !== null) {
      counts.set(rowPath, (counts.get(rowPath) ?? 0) + 1);
    }
  }
  return counts;
}

/** The hash route that selects an issue's element (decision D8, with the `@path` form of D15 for
 *  the elements that carry no `id` — most `speciesReference`s and all rules do not). */
export function routeOfIssue(issue: Issue): HashRoute {
  const kind = elementKindOfPath(issue.element.path) ?? issue.element.path;
  if (issue.element.id !== null && issue.element.id.length > 0) {
    return { view: 'object', kind, id: issue.element.id };
  }
  return { view: 'objectByPath', kind, path: issue.element.path };
}

/** The component-group table the main pane should show for a selection route, plus the row to
 *  scroll to (spec section 8 F-VALIDATE: clicking an issue "selects the element in the inspector
 *  and scrolls the table"). An object route resolves through its `id`'s kind; the `@path` form
 *  resolves through the element's structural path, so an element nested inside a reaction (a
 *  `speciesReference`) focuses the REACTIONS table — the table that contains a row for it.
 *  `null` when no group of the document can show the selection (then the overview is shown). */
export function componentGroupForRoute(
  route: HashRoute,
  groups: ReadonlyArray<{ listName: string; js: string; itemKind: string }>,
): { listName: string; js: string; focus: { rowPath?: string; rowId?: string } } | null {
  if (route.view === 'objectByPath') {
    const listName = groupListNameOfPath(route.path);
    if (listName === null) {
      return null;
    }
    const group = groups.find((candidate) => candidate.listName === listName);
    if (group === undefined) {
      return null;
    }
    const rowPath = rowPathOfPath(route.path);
    return { listName, js: group.js, focus: rowPath === null ? {} : { rowPath } };
  }
  if (route.view === 'object') {
    const group = groups.find((candidate) => candidate.itemKind === route.kind);
    if (group === undefined) {
      return null;
    }
    return { listName: group.listName, js: group.js, focus: { rowId: route.id } };
  }
  return null;
}

/* -------------------------------------------------------------------------------------------- */
/* The unmodelled-package / unmodelled-level explanations (spec section 8 F-VALIDATE: the panel
/* must "explain unmodelled packages and levels"). These two lints arrive in the issue stream;
/* the panel says in plain words what they mean for the checks. */
/* -------------------------------------------------------------------------------------------- */

/** The plain-words explanation of an `unmodelled-*` lint, or `null` for every other rule. The
 *  wording is honest about coverage (spec section 10.3): what was skipped, not a claim that the
 *  model is fine. */
export function unmodelledExplanation(rule: string): string | null {
  if (rule === 'unmodelled-level') {
    return (
      'This document declares a level the library does not model: no object model resolves for it, ' +
      'so nothing inside it was checked beyond this notice. The views are read-only.'
    );
  }
  if (rule === 'unmodelled-package') {
    return (
      'The library does not type this package: its content was not checked. It is shown as raw XML ' +
      'only, and the other checks say nothing about it.'
    );
  }
  return null;
}

/* -------------------------------------------------------------------------------------------- */
/* Export (spec section 8 F-VALIDATE: "Export the issue list as CSV and as JSON")                */
/* -------------------------------------------------------------------------------------------- */

const CSV_COLUMNS = [
  'severity',
  'kind',
  'rule',
  'rulePackage',
  'notValidated',
  'message',
  'ruleSummary',
  'elementKind',
  'elementPath',
  'elementId',
] as const;

/** RFC 4180 quoting: a field is quoted when it contains a comma, a double quote, a carriage
 *  return or a line feed; a quote inside a quoted field is doubled. Non-ASCII text crosses as
 *  UTF-8 unchanged (no BOM — the file is written by the browser as-is). */
export function csvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

/** One CSV row per issue, in the given (filtered) order, with a header line. The element kind is
 *  derived from the structural path like everywhere else in the panel. */
export function issuesToCsv(issues: readonly Issue[]): string {
  const lines: string[] = [CSV_COLUMNS.join(',')];
  for (const issue of issues) {
    const row = [
      issue.severity,
      issue.kind,
      issue.rule,
      issue.rulePackage,
      issue.notValidated ? 'true' : 'false',
      issue.message,
      issue.ruleSummary ?? '',
      elementKindOfPath(issue.element.path) ?? '',
      issue.element.path,
      issue.element.id ?? '',
    ];
    lines.push(row.map(csvField).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

/** The JSON export: an envelope with what was exported (document, revision, time, count) and the
 *  full protocol shape of every visible issue — the same objects the inspector shows. */
export function issuesToJson(
  issues: readonly Issue[],
  meta: { fileName: string | null; revision: number },
): string {
  return (
    JSON.stringify(
      {
        format: 'sbml-workbench-issues',
        fileName: meta.fileName,
        revision: meta.revision,
        exportedAt: new Date().toISOString(),
        issueCount: issues.length,
        issues,
      },
      null,
      2,
    ) + '\n'
  );
}
