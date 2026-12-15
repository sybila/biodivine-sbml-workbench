/**
 * The validation-report export (workbench spec, section 8 F-VALIDATE: "Export the issue list as
 * CSV and as JSON"; wired into the top bar's Export menu by task C4 part 2).
 *
 * The export is exactly what the issues panel shows — the CURRENT VISIBLE list, filters and
 * grouping included (the C2 semantics, kept in one place so the panel's buttons and the Export
 * menu cannot drift apart). The pure content builders live in `lib/issues.ts`; this module adds
 * the "compute the visible list and hand it to the download helper" step both callers share.
 */

import { downloadTextFile, issueExportBaseName } from './download';
import {
  issuesToJson,
  issuesToCsv,
  visibleIndexedIssues,
  type IssueFilters,
  type IssueGrouping,
} from './issues';
import type { Issue } from '../protocol/messages';

export interface IssueExportParams {
  issues: readonly Issue[];
  filters: IssueFilters;
  grouping: IssueGrouping;
  fileName: string | null;
  revision: number;
}

/** Downloads the visible issue list as CSV or JSON. The file name follows the C2 pattern
 *  (`<base>-issues-rev<revision>`) so the two entry points produce byte-identical files. */
export function exportIssueList(format: 'csv' | 'json', params: IssueExportParams): void {
  const visible = visibleIndexedIssues(params.issues, params.filters, params.grouping).map(
    (entry) => entry.issue,
  );
  const base = issueExportBaseName(params.fileName, params.revision);
  if (format === 'csv') {
    downloadTextFile(`${base}.csv`, issuesToCsv(visible), 'text/csv;charset=utf-8');
  } else {
    downloadTextFile(
      `${base}.json`,
      issuesToJson(visible, { fileName: params.fileName, revision: params.revision }),
      'application/json;charset=utf-8',
    );
  }
}
