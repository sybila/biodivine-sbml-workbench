/**
 * The self-contained HTML model report (workbench spec, section 8 F-SAVE P2: "a self-contained
 * HTML report of the model, in the spirit of a printable model summary"; task C10.3.2, decisions
 * D67).
 *
 * A PURE builder: it takes the data the app already has — the document summary, the navigator
 * outline (counts, declarations, notes, annotations), the validation issues and a capped page of
 * rows per component group — and returns the complete HTML of one file. No fetches, no DOM, no
 * worker: the collection side lives in `modelReport.ts`, the unit tests in
 * `tests/reportHtml.test.ts`.
 *
 * The three guarantees, each pinned by tests:
 *
 *  1. **SELF-CONTAINED** — inline CSS only; NO loadable external resource of any kind: no
 *     `<script>` (the report carries NO JavaScript at all — a printable summary does not need
 *     it, and script-free is the CSP-simplest answer, decision D67), no `<link>`, no `src`/
 *     `srcset`-family attributes, no CSS `url()`. Model notes are the one place untrusted markup
 *     enters, and they go through `sanitizeNotesForReport` (the inspector's DOMPurify
 *     configuration plus `style` forbidden — decision D67). Plain `<a href>` anchors survive from
 *     sanitised notes; an anchor navigates only when the reader clicks it, it loads nothing.
 *  2. **EVERY MODEL-SOURCED STRING ESCAPED** — ids, names, metaids, attribute text, equation
 *     text, issue messages, rule summaries, annotation URIs, creators/dates, file names: all of
 *     them pass through {@link escapeHtml}. The hostile-string fixture
 *     (`e2e/fixtures/report_hostile_selfauthored.xml`) drives the end-to-end half of this.
 *  3. **HONEST COPY** — the issues section says "No issues found by the checks this library
 *     implements" when the validator found nothing (never "valid"), carries the coverage note
 *     (what the checks are and what they skip), and a truncated table says so with the true
 *     total ("showing 200 of 5,132 rows") — a printable summary is not a 5,000-row dump.
 */

import type { Issue, ListRow, OutlineResult, Summary } from '../protocol/messages';
import { sanitizeNotesForReport } from './sanitize';
import { formatReactionEquation } from './reactionEquation';

/** The per-group row cap of the report (decision D67): a printable summary shows the first
 *  `REPORT_TABLE_ROW_CAP` rows of each component group and says how many there are in total. */
export const REPORT_TABLE_ROW_CAP = 200;

/** The issue-list cap of the report (decision D67): the same honest-truncation rule as the
 *  tables, at a larger cap — the issue list IS the report's subject, and 1,000 rows still print. */
export const REPORT_ISSUE_ROW_CAP = 1_000;

/** The data the report is built from — everything the app already holds or fetches through the
 *  EXISTING read protocol (`read.list`, one capped page per group; `modelReport.ts` collects). */
export interface ModelReportInput {
  /** The file name the open path remembered, or `null`. */
  fileName: string | null;
  /** The document revision the data describes. */
  revision: number;
  summary: Summary;
  outline: OutlineResult;
  /** The validation issues of `issuesRevision`, or `null` when validation has not produced
   *  results for this document (the report then says so — it never invents a clean bill). */
  issues: readonly Issue[] | null;
  issuesRevision: number | null;
  /** One capped page of rows per component group (in outline order). */
  tables: readonly ReportTableSection[];
  /** The generation timestamp (ISO-8601), passed in so the builder stays deterministic. */
  generatedAt: string;
}

/** One component group's capped page: `total` is the group's TRUE count (the outline's); `rows`
 *  at most `REPORT_TABLE_ROW_CAP` of them, in document order. */
export interface ReportTableSection {
  listName: string;
  js: string;
  itemKind: string;
  packageName: string;
  total: number;
  rows: readonly ListRow[];
}

/** XML/HTML text escaping: the five characters that must never appear raw in HTML text or a
 *  double-quoted attribute. EVERY model-sourced string goes through this (decision D67). */
export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/** A count with thousands separators (US grouping — the figures in an exported report are read,
 *  not computed on). */
function formatCount(value: number): string {
  return value.toLocaleString('en-US');
}

/** The honest truncation note of a capped table (decision D67: "truncate with an honest, visible
 *  note stating the total count"). */
function truncationNote(shown: number, total: number, itemKind: string): string {
  return (
    `<p class="note">Showing the first ${formatCount(shown)} of ${formatCount(total)} ` +
    `${escapeHtml(itemKind)} rows — the report is a printable summary, not a full dump. ` +
    `Open the ${escapeHtml(itemKind)} table in SBML Workbench for every row.</p>`
  );
}

function optionalCell(value: string | null | undefined): string {
  return `<td>${innerCell(value)}</td>`;
}

/** The inner HTML of an optional cell: an em dash for missing/empty, escaped text otherwise. */
function innerCell(value: string | null | undefined): string {
  return value === null || value === undefined || value === ''
    ? '<span class="muted">—</span>'
    : escapeHtml(value);
}

function table(headers: readonly string[], rowsHtml: readonly string[]): string {
  const head = headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('');
  const body = rowsHtml.length
    ? rowsHtml.map((row) => `<tr>${row}</tr>`).join('\n')
    : `<tr><td colspan="${headers.length}" class="empty">No entries.</td></tr>`;
  return `<table>\n<thead><tr>${head}</tr></thead>\n<tbody>\n${body}\n</tbody>\n</table>`;
}

function cell(value: string): string {
  return `<td>${escapeHtml(value)}</td>`;
}

/** One component group's table: identity columns plus the reaction equation when the group's rows
 *  carry equation data (spec section 8 F-TABLES's equation column, text form). */
function componentTableHtml(section: ReportTableSection): string {
  const hasEquation = section.rows.some((row) => row.equation !== undefined);
  const headers = ['#', 'id', 'name', 'metaid'];
  if (hasEquation) {
    headers.push('equation');
  }
  const rows = section.rows.map((row, index) => {
    const cells = [
      `<td>${index + 1}</td>`,
      optionalCell(row.id),
      optionalCell(row.name),
      optionalCell(row.metaid),
    ];
    if (hasEquation) {
      cells.push(
        `<td class="equation">${
          row.equation === undefined ? '' : escapeHtml(formatReactionEquation(row.equation))
        }</td>`,
      );
    }
    return cells.join('');
  });
  let html = `<h3>${escapeHtml(section.itemKind)}s <span class="muted">(${escapeHtml(section.packageName)}, ${formatCount(section.total)})</span></h3>`;
  html += table(headers, rows);
  if (section.total > section.rows.length) {
    html += truncationNote(section.rows.length, section.total, section.itemKind);
  }
  return html;
}

function issuesSectionHtml(input: ModelReportInput): string {
  if (input.issues === null) {
    return (
      '<p class="note">Validation has not produced results for this document. The app validates ' +
      'automatically after opening and after each edit; re-export the report from a validated ' +
      'document to carry its issue list.</p>'
    );
  }
  const issues = input.issues;
  const counts = { error: 0, warning: 0, info: 0, other: 0 };
  for (const issue of issues) {
    if (issue.severity === 'error') {
      counts.error += 1;
    } else if (issue.severity === 'warning') {
      counts.warning += 1;
    } else if (issue.severity === 'info') {
      counts.info += 1;
    } else {
      counts.other += 1;
    }
  }
  const summaryLine =
    issues.length === 0
      ? // The honest copy rail (spec sections 10.3 and 8 F-VALIDATE): never "valid".
        '<p class="clean"><strong>No issues found by the checks this library implements.</strong></p>'
      : `<p>Validation found <strong>${formatCount(issues.length)}</strong> ` +
        `issue${issues.length === 1 ? '' : 's'}: ` +
        `${formatCount(counts.error)} error${counts.error === 1 ? '' : 's'}, ` +
        `${formatCount(counts.warning)} warning${counts.warning === 1 ? '' : 's'}, ` +
        `${formatCount(counts.info)} info${counts.info === 1 ? '' : 's'}` +
        `${counts.other > 0 ? ` and ${formatCount(counts.other)} other` : ''}.</p>`;
  const shown = issues.slice(0, REPORT_ISSUE_ROW_CAP);
  const rows = shown.map((issue) =>
    [
      cell(issue.rule),
      `<td>${escapeHtml(issue.kind)}</td>`,
      `<td class="sev-${escapeHtml(issue.severity)}">${escapeHtml(issue.severity)}</td>`,
      cell(issue.message),
      issue.ruleSummary === null ? optionalCell(null) : cell(issue.ruleSummary),
      `<td class="path">${escapeHtml(issue.element.path)}</td>`,
    ].join(''),
  );
  let html = summaryLine;
  if (issues.length > 0) {
    html += table(['rule', 'kind', 'severity', 'message', 'rule summary', 'element path'], rows);
  }
  if (issues.length > shown.length) {
    html +=
      `<p class="note">Showing the first ${formatCount(shown.length)} of ` +
      `${formatCount(issues.length)} issues. Export the validation report (CSV or JSON) from ` +
      `the app for the complete list.</p>`;
  }
  html +=
    '<p class="coverage">The checks are the rules of the <code>biodivine-lib-sbml</code> ' +
    'validator: the specification rules it implements, plus the library’s own lint diagnostics ' +
    '(marked <code>lint</code>). Units-consistency and modelling-practice rules ' +
    '(<code>consistency</code> and <code>modeling</code> kinds) are NOT checked, and packages ' +
    'the library does not model are not covered. See the app’s “What the validator checked” box ' +
    'for the full rule table.</p>';
  if (input.issuesRevision !== null && input.issuesRevision !== input.revision) {
    html +=
      `<p class="note">The issue list belongs to revision ${formatCount(input.issuesRevision)}; ` +
      `the rest of this report describes revision ${formatCount(input.revision)}.</p>`;
  }
  return html;
}

/** Builds the complete report document. Every model-sourced string passes through
 *  {@link escapeHtml}; the notes pass through {@link sanitizeNotesForReport} (decision D67). */
export function buildModelReportHtml(input: ModelReportInput): string {
  const { summary, outline } = input;
  const titleName = input.fileName ?? summary.modelId ?? 'model';
  const parts: string[] = [];

  parts.push('<!DOCTYPE html>');
  parts.push('<html lang="en">');
  parts.push('<head>');
  parts.push('<meta charset="utf-8">');
  // The report runs nothing and loads nothing: model content is escaped or sanitized before it
  // is written, and this policy keeps a sanitizer miss inert when the file is opened.
  parts.push(
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">`,
  );
  parts.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
  parts.push(`<title>SBML model report — ${escapeHtml(titleName)}</title>`);
  // Inline CSS ONLY, and no `url()` in it: the file must load nothing external (decision D67).
  parts.push(`<style>
:root { color-scheme: light dark; }
body { font-family: Georgia, 'Times New Roman', serif; margin: 2rem auto; max-width: 60rem; padding: 0 1rem; line-height: 1.45; color: #1a1a2e; background: #ffffff; }
h1 { font-size: 1.5rem; border-bottom: 2px solid #2c5f8a; padding-bottom: 0.3rem; }
h2 { font-size: 1.2rem; color: #2c5f8a; margin-top: 2rem; }
h3 { font-size: 1rem; margin-top: 1.4rem; }
table { border-collapse: collapse; width: 100%; margin: 0.6rem 0; font-size: 0.85rem; }
th, td { border: 1px solid #b8c4cf; padding: 0.25rem 0.5rem; text-align: left; vertical-align: top; }
th { background: #eef3f7; }
tbody tr:nth-child(even) { background: #f7f9fb; }
.muted { color: #5b6b7a; }
.note { border-left: 3px solid #b58900; background: #fdf6e3; padding: 0.4rem 0.7rem; font-size: 0.85rem; }
.clean { border-left: 3px solid #2e7d32; background: #eef7ef; padding: 0.4rem 0.7rem; }
.coverage { font-size: 0.8rem; color: #44515e; border-top: 1px solid #b8c4cf; margin-top: 1.5rem; padding-top: 0.6rem; }
.equation { font-family: 'DejaVu Sans Mono', monospace; }
.path, code { font-family: 'DejaVu Sans Mono', 'Courier New', monospace; font-size: 0.95em; overflow-wrap: anywhere; }
.sev-error { color: #b3261e; font-weight: bold; }
.sev-warning { color: #b58900; font-weight: bold; }
.sev-info { color: #2c5f8a; }
.empty { color: #5b6b7a; font-style: italic; }
.notes { border: 1px solid #b8c4cf; padding: 0.5rem 0.9rem; background: #fbfcfd; }
footer { margin-top: 2.5rem; font-size: 0.75rem; color: #5b6b7a; border-top: 1px solid #b8c4cf; padding-top: 0.5rem; }
@media print { body { margin: 0; max-width: none; } h2 { page-break-after: avoid; } table { page-break-inside: auto; } tr { page-break-inside: avoid; } }
</style>`);
  parts.push('</head>');
  parts.push('<body>');

  parts.push('<header>');
  parts.push(`<h1>SBML model report</h1>`);
  parts.push(
    `<p><strong>${escapeHtml(titleName)}</strong> — level ${
      summary.level === null ? '?' : summary.level
    }, version ${summary.version === null ? '?' : summary.version} — ` +
      `revision ${formatCount(input.revision)}, generated ${escapeHtml(input.generatedAt)} by ` +
      `SBML Workbench, powered by <code>biodivine-lib-sbml</code>.</p>`,
  );
  parts.push(
    '<p class="muted">This file is self-contained: it embeds everything it shows and loads ' +
      'nothing external. It is a printable summary — the interactive app (tables, inspector, ' +
      'network view, editor) carries the full detail.</p>',
  );
  parts.push('</header>');

  /* ---- Overview facts ------------------------------------------------------------ */
  parts.push('<section id="overview">');
  parts.push('<h2>Overview</h2>');
  const overviewRows: string[] = [
    `<tr><th>SBML level / version</th><td>${
      summary.level === null ? 'not resolved' : `${summary.level} / ${summary.version ?? '?'}`
    }</td></tr>`,
    `<tr><th>Model id</th><td>${innerCell(outline.model?.id ?? null)}</td></tr>`,
    `<tr><th>Model name</th><td>${innerCell(outline.model?.name ?? null)}</td></tr>`,
    `<tr><th>Model metaid</th><td>${innerCell(outline.model?.metaid ?? null)}</td></tr>`,
    `<tr><th>File name</th><td>${innerCell(input.fileName)}</td></tr>`,
    `<tr><th>Revision</th><td>${formatCount(input.revision)}</td></tr>`,
  ];
  parts.push(`<table>\n<tbody>\n${overviewRows.join('\n')}\n</tbody>\n</table>`);

  parts.push('<h3>Declared packages</h3>');
  const declByKind = new Map<string, string>();
  for (const decl of outline.declarations) {
    const label =
      decl.classification.kind === 'typed'
        ? `typed (${decl.classification.packageName ?? '?'})`
        : decl.classification.kind === 'untyped'
          ? 'untyped — shown as raw XML only'
          : decl.classification.kind === 'unknown'
            ? 'not modelled by the library'
            : 'core';
    declByKind.set(decl.url, label);
  }
  if (summary.packages.length === 0 && outline.declarations.length === 0) {
    parts.push('<p class="muted">No package declarations found.</p>');
  } else {
    const rows = [
      ...summary.packages.map((pkg) =>
        [
          cell(pkg.prefix === '' ? '(default)' : pkg.prefix),
          cell(pkg.name),
          optionalCell(pkg.version),
          `<td>${pkg.required ? 'yes' : 'no'}</td>`,
          cell(declByKind.get(pkg.url) ?? 'not modelled by the library'),
        ].join(''),
      ),
      ...outline.declarations
        .filter((decl) => !summary.packages.some((pkg) => pkg.url === decl.url))
        .map((decl) =>
          [
            cell(decl.prefix === '' ? '(default)' : decl.prefix),
            `<td class="path">${escapeHtml(decl.url)}</td>`,
            optionalCell(null),
            optionalCell(null),
            cell(declByKind.get(decl.url) ?? 'not modelled by the library'),
          ].join(''),
        ),
    ];
    parts.push(table(['prefix', 'package', 'version', 'required', 'library coverage'], rows));
  }

  parts.push('<h3>Component counts</h3>');
  const countRows = outline.groups.map((group) =>
    [cell(group.itemKind), cell(group.packageName), `<td>${formatCount(group.count)}</td>`].join(
      '',
    ),
  );
  parts.push(table(['component', 'package', 'count'], countRows));
  parts.push('</section>');

  /* ---- Annotation ---------------------------------------------------------------- */
  if (outline.annotationTexts.length > 0 || outline.rdfStatements.length > 0) {
    parts.push('<section id="annotations">');
    parts.push('<h2>Model annotation</h2>');
    if (outline.annotationTexts.length > 0) {
      const rows = outline.annotationTexts.map((entry) =>
        [cell(entry.term), cell(entry.text)].join(''),
      );
      parts.push('<h3>Text terms</h3>');
      parts.push(table(['term', 'text'], rows));
    }
    if (outline.rdfStatements.length > 0) {
      const rows = outline.rdfStatements.map((statement) =>
        [
          cell(statement.qualifier),
          `<td class="path">${escapeHtml(statement.resource)}</td>`,
          optionalCell(statement.about),
        ].join(''),
      );
      parts.push('<h3>RDF statements</h3>');
      parts.push(table(['qualifier', 'resource', 'about'], rows));
    }
    parts.push('</section>');
  }

  /* ---- Model notes (sanitised — decision D67) ------------------------------------- */
  parts.push('<section id="notes">');
  parts.push('<h2>Model notes</h2>');
  if (outline.notesXml === null || outline.notesXml.trim() === '') {
    parts.push('<p class="muted">No notes.</p>');
  } else {
    // The ONE untrusted-markup surface of the report: sanitised with the inspector's DOMPurify
    // configuration plus `style` (decision D67). Everything else in this file is escaped text.
    parts.push(`<div class="notes">${sanitizeNotesForReport(outline.notesXml)}</div>`);
  }
  parts.push('</section>');

  /* ---- Component tables (capped — decision D67) ----------------------------------- */
  parts.push('<section id="components">');
  parts.push('<h2>Component tables</h2>');
  const nonEmpty = input.tables.filter((section) => section.total > 0);
  if (nonEmpty.length === 0) {
    parts.push('<p class="muted">The model holds no components.</p>');
  } else {
    for (const section of nonEmpty) {
      parts.push(componentTableHtml(section));
    }
  }
  parts.push('</section>');

  /* ---- Validation issues ---------------------------------------------------------- */
  parts.push('<section id="issues">');
  parts.push('<h2>Validation issues</h2>');
  parts.push(issuesSectionHtml(input));
  parts.push('</section>');

  parts.push('<footer>');
  parts.push(
    '<p>SBML Workbench report — the model never left your machine to produce it. Generated ' +
      'client-side from the open document; the issue list is exactly what the library’s validator ' +
      'reported for revision ' +
      `${formatCount(input.revision)}.` +
      '</p>',
  );
  parts.push('</footer>');
  parts.push('</body>');
  parts.push('</html>');
  return parts.join('\n');
}
