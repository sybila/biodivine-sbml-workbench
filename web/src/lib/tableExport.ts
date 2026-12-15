/**
 * The component-table CSV export (workbench spec, section 8 F-TABLES / F-SAVE; task C4 part 2).
 *
 * "Table CSV export (current table, current filter)": the export mirrors the table the user is
 * looking at — the same columns, in the same display order, with the current filter and sort
 * applied — and pages through the worker's `read.list` to collect every matching row, because the
 * table itself only loads pages lazily (spec section 4.4: the UI never pulls a whole list into
 * memory; the export does, bounded).
 *
 * The row cap and the truncation rule are decision D28: **10 000 rows**, collected **1 000 per
 * `read.list` page** (at most 11 requests). A table whose filtered total exceeds the cap exports
 * its first `cap` rows and the UI says so honestly — a truncated export is never silent (the
 * advisor's condition for C4 part 2). The cap covers the 5 000-species performance fixture in
 * full and keeps a single export bounded on the 10 MB model (34 000 species).
 *
 * Cell text follows what the table displays, with two deliberate differences recorded in D28:
 * the `rateLaw` cell carries the FULL infix text the column shows (task GHGAPS, gap GAP-1) and
 * falls back to the FULL stored XML when no text form exists; the `mathXml` cells carry the FULL
 * stored XML (the on-screen truncation is a rendering concern, not an export one), and a
 * malformed value exports its raw attribute text (the document's content; the parse error is a
 * rendering annotation). Identity columns export the empty string for a missing value where the
 * table shows an em dash.
 *
 * RFC 4180 escaping is C2's `csvField` (lib/issues.ts), reused unchanged: the advisor's condition
 * for C4 part 2 names it. Newlines cannot come from an XML attribute value (the parser
 * normalises them to spaces), so the escaping test for newlines feeds synthetic rows; commas and
 * double quotes are exercised end-to-end on a self-authored fixture.
 */

import { csvField } from './issues';
import { formatReactionEquation } from './reactionEquation';
import type { ListRow } from '../protocol/messages';

/** The maximum number of rows a single table CSV export collects (decision D28). */
export const TABLE_EXPORT_ROW_CAP = 10_000;

/** The `read.list` page size the export collector asks for (decision D28). */
export const TABLE_EXPORT_PAGE_SIZE = 1_000;

/** The column keys that are not manifest attributes: the table's identity columns and its
 *  special columns. Kept next to the export logic because the export renders cells by key. */
const IDENTITY_KEYS = new Set(['id', 'name', 'metaid']);
export const EQUATION_KEY = 'equation';
export const RATE_LAW_KEY = 'rateLaw';
export const MATH_XML_KEY = 'mathXml';
const ISSUES_KEY = 'issues';
/** The groups-membership column of task C8 (spec section 8 F-PKG groups): a UI-side special —
 *  its badges come from the `read.groups` walk, never from a `read.list` typed column. */
const GROUPS_KEY = 'groups';

/** The attribute columns a `read.list` request must name to carry the typed values for the given
 *  visible column keys: identity columns, the equation and rate-law specials and the issues badge
 *  ride on the row itself (or on the UI); everything else — including `mathXml` — is a requested
 *  column. Mirrors the table's own `valueColumns` computation (GroupTableView). */
export function valueColumnKeysOf(visibleKeys: readonly string[]): string[] {
  return visibleKeys.filter(
    (key) =>
      !IDENTITY_KEYS.has(key) &&
      key !== EQUATION_KEY &&
      key !== RATE_LAW_KEY &&
      key !== ISSUES_KEY &&
      key !== GROUPS_KEY,
  );
}

function formatAttributeValue(value: string | number | boolean): string {
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  return String(value);
}

/** The CSV text of one cell, mirroring the table's rendering (see the module docstring for the
 *  two deliberate differences: full XML for rate law / math, raw text for a malformed value). */
export function tableCellText(
  row: ListRow,
  columnKey: string,
  issueCounts: ReadonlyMap<string, number>,
  memberships?: ReadonlyMap<string, readonly string[]>,
): string {
  if (columnKey === ISSUES_KEY) {
    return String(issueCounts.get(row.path) ?? 0);
  }
  if (columnKey === GROUPS_KEY) {
    // The membership badges, as their joined group ids (task C8). Empty when the document
    // declares no groups (the column is not offered then anyway) or the row has no id.
    if (row.id === null || memberships === undefined) {
      return '';
    }
    return (memberships.get(row.id) ?? []).join('; ');
  }
  if (IDENTITY_KEYS.has(columnKey)) {
    const value = row[columnKey as 'id' | 'name' | 'metaid'];
    return value ?? '';
  }
  if (columnKey === EQUATION_KEY) {
    return row.equation === undefined ? '' : formatReactionEquation(row.equation);
  }
  if (columnKey === RATE_LAW_KEY) {
    // The infix text the column shows by default (task GHGAPS, gap GAP-1); the stored XML when
    // no honest text form exists (no kinetic law -> empty; outside the subset -> the source).
    return row.rateLawInfix?.text ?? row.rateLawXml ?? '';
  }
  const read = row.values?.[columnKey];
  if (read === undefined) {
    return '';
  }
  switch (read.state) {
    case 'ok':
      return read.value === null ? '' : formatAttributeValue(read.value);
    case 'malformed':
      return read.raw ?? '';
    case 'untyped':
      return read.raw ?? '';
    case 'absent':
      return '';
  }
}

/** Builds the CSV: a header line of the column keys, then one row per collected row, in the
 *  order the table shows them. CRLF line endings and RFC 4180 quoting, as in the issue export. */
export function tableRowsToCsv(
  columns: readonly string[],
  rows: readonly ListRow[],
  issueCounts: ReadonlyMap<string, number>,
  memberships?: ReadonlyMap<string, readonly string[]>,
): string {
  const lines: string[] = [columns.join(',')];
  for (const row of rows) {
    lines.push(
      columns.map((key) => csvField(tableCellText(row, key, issueCounts, memberships))).join(','),
    );
  }
  return lines.join('\r\n') + '\r\n';
}

/** One page of the export collector's view of `read.list`. */
export interface TableExportPage {
  revision: number;
  listName: string;
  total: number;
  items: ListRow[];
}

export type TableExportOutcome =
  { ok: true; rows: ListRow[]; total: number; truncated: boolean } | { ok: false; message: string };

/** Pages through `read.list` (offset 0, then by what was collected) until the filtered total is
 *  reached or the row cap stops the loop. `fetchPage` is the store's revision-guarded wrapper —
 *  it answers `{ok:false}` when the document moved under the export, and the collector reports
 *  that verbatim. `truncated` is true when the filtered total exceeded what was collected, so the
 *  caller can say so instead of shipping a silently partial file. */
export async function collectTableRows(
  fetchPage: (
    offset: number,
    limit: number,
  ) => Promise<{ ok: true; result: TableExportPage } | { ok: false; error: { message: string } }>,
  rowCap: number = TABLE_EXPORT_ROW_CAP,
  pageSize: number = TABLE_EXPORT_PAGE_SIZE,
): Promise<TableExportOutcome> {
  const rows: ListRow[] = [];
  let total = 0;
  for (;;) {
    const limit = Math.min(pageSize, rowCap - rows.length);
    if (limit <= 0) {
      break;
    }
    const page = await fetchPage(rows.length, limit);
    if (!page.ok) {
      return { ok: false, message: page.error.message };
    }
    total = page.result.total;
    rows.push(...page.result.items);
    if (page.result.items.length === 0 || rows.length >= total) {
      break;
    }
  }
  return { ok: true, rows, total, truncated: total > rows.length };
}
