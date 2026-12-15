/**
 * The HTML model report's collection side (workbench spec, section 8 F-SAVE P2; task C10.3.2,
 * decision D67).
 *
 * The builder (`reportHtml.ts`) is pure; this module gathers its input from the data the app
 * ALREADY holds (the store's document summary, the navigator outline and the revision-tagged
 * issue list) plus ONE capped `read.list` page per non-empty component group — the existing read
 * protocol, the same revision-guarded pattern the table CSV export uses (decision D28). No new
 * protocol message: the report is a client-side composition of reads the UI makes anyway.
 *
 * The module is LAZY-LOADED: the store's `exportHtmlReport` action reaches it through a dynamic
 * `import()`, so neither it nor the builder rides the initial-JS budget (decision D34's pattern).
 *
 * Honesty rails (the advisor's conditions for this task):
 *  - a group whose true count exceeds the page cap is truncated WITH A VISIBLE NOTE carrying the
 *    total (the builder renders it; this module only refuses to pretend the page is complete);
 *  - a document that moved under the export (revision mismatch) fails with an honest message and
 *    downloads NOTHING — the same rule as the CSV exports;
 *  - validation that has not produced results is reported as such, never as a clean bill.
 */

import type { ListResult, OutlineResult } from '../protocol/messages';
import { downloadTextFile, safeDocumentBaseName } from './download';
import {
  buildModelReportHtml,
  REPORT_TABLE_ROW_CAP,
  type ModelReportInput,
  type ReportTableSection,
} from './reportHtml';

/** One capped page of one component group, as the collector asks for it. */
export type ListPageFetcher = (
  kind: string,
  limit: number,
) => Promise<{ ok: true; result: ListResult } | { ok: false; message: string }>;

export interface CollectReportInput {
  fileName: string | null;
  revision: number;
  summary: ModelReportInput['summary'];
  outline: OutlineResult;
  issues: ModelReportInput['issues'];
  issuesRevision: number | null;
  /** Fetches one capped page of one component group (the store's revision-guarded wrapper). */
  fetchListPage: ListPageFetcher;
  /** The generation timestamp (ISO-8601); passed in for determinism in tests. */
  generatedAt: string;
}

export type CollectReportOutcome =
  { ok: true; html: string; fileName: string } | { ok: false; message: string };

/** Gathers the capped pages, builds the HTML and downloads it. Resolves with the file name on
 *  success; on any failure (a group whose page could not be fetched, a revision that moved) it
 *  resolves `{ok:false}` with the honest message and downloads NOTHING. */
export async function exportModelReportHtml(
  input: CollectReportInput,
): Promise<CollectReportOutcome> {
  const tables: ReportTableSection[] = [];
  for (const group of input.outline.groups) {
    if (group.count === 0) {
      // An empty group renders as a count row only; no page is fetched for it.
      continue;
    }
    const limit = Math.min(REPORT_TABLE_ROW_CAP, group.count);
    const page = await input.fetchListPage(group.listName, limit);
    if (!page.ok) {
      return { ok: false, message: page.message };
    }
    tables.push({
      listName: group.listName,
      js: group.js,
      itemKind: group.itemKind,
      packageName: group.packageName,
      total: group.count,
      rows: page.result.items,
    });
  }
  const html = buildModelReportHtml({
    fileName: input.fileName,
    revision: input.revision,
    summary: input.summary,
    outline: input.outline,
    issues: input.issues,
    issuesRevision: input.issuesRevision,
    tables,
    generatedAt: input.generatedAt,
  });
  const fileName = `${safeDocumentBaseName(input.fileName)}-report-rev${input.revision}.html`;
  downloadTextFile(fileName, html, 'text/html;charset=utf-8');
  return { ok: true, html, fileName };
}

/** The report's file name for a document (exported for the tests and any future UI hint). */
export function modelReportFileName(fileName: string | null, revision: number): string {
  return `${safeDocumentBaseName(fileName)}-report-rev${revision}.html`;
}
