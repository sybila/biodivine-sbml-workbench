/**
 * The component-table CSV export (task C4 part 2 acceptance; workbench spec sections 8 F-TABLES
 * and F-SAVE, decision D28). Everything under test is a PURE function over the protocol's
 * `ListRow` shape plus a fake page fetcher — no worker, no wasm, no DOM.
 *
 * The load-bearing assertions:
 *
 *  - the CSV mirrors the table: the given columns in the given order, one row per collected row,
 *    CRLF line endings, and RFC 4180 quoting via C2's `csvField` — a name with a comma, a name
 *    with double quotes, and a cell with an embedded newline each survive a round trip (the
 *    advisor's condition "including at least one row with a comma/quote/newline");
 *  - cell text follows what the table displays, with the two deliberate D28 differences: the
 *    rate-law/math cells carry the FULL stored XML, and a malformed value exports its raw text;
 *  - `valueColumnKeysOf` requests exactly the columns the worker must read typed (identity and
 *    equation/rate-law/issues ride on the row; `mathXml` is requested);
 *  - `collectTableRows` pages until the filtered total is reached, STOPS at the row cap and
 *    reports `truncated` (never a silently partial export), and propagates a fetch failure.
 */

import { describe, it, expect, vi } from 'vitest';
import {
  collectTableRows,
  tableCellText,
  tableRowsToCsv,
  valueColumnKeysOf,
  TABLE_EXPORT_PAGE_SIZE,
  type TableExportPage,
} from '../src/lib/tableExport';
import type { AttributeValueRead, ListRow } from '../src/protocol/messages';

/** The page fetcher `collectTableRows` drives (the store wraps `read.list` in it). */
type FetchPage = (
  offset: number,
  limit: number,
) => Promise<{ ok: true; result: TableExportPage } | { ok: false; error: { message: string } }>;

let nextNodeId = 0;
function row(overrides: Partial<ListRow> = {}): ListRow {
  nextNodeId += 1;
  const path = overrides.path ?? `sbml/model[0]/listOfSpecies[0]/species[${nextNodeId}]`;
  return {
    index: nextNodeId - 1,
    kind: 'species',
    id: `s${nextNodeId}`,
    name: null,
    metaid: null,
    listName: 'listOfSpecies',
    path,
    handle: { revision: 1, nodeId: String(nextNodeId), path, id: `s${nextNodeId}` },
    ...overrides,
  };
}

function ok(value: string | number | boolean | null): AttributeValueRead {
  return { state: 'ok', value };
}

const NO_COUNTS = new Map<string, number>();

describe('valueColumnKeysOf (which columns the worker must read typed)', () => {
  it('drops the identity columns and the equation/rate-law/issues specials, keeps the rest', () => {
    expect(
      valueColumnKeysOf([
        'id',
        'name',
        'metaid',
        'equation',
        'rateLaw',
        'issues',
        'compartment',
        'mathXml',
        'initialAmount',
      ]),
    ).toEqual(['compartment', 'mathXml', 'initialAmount']);
  });

  it('is empty when only identity/special columns are visible', () => {
    expect(valueColumnKeysOf(['id', 'name', 'metaid', 'issues'])).toEqual([]);
  });
});

describe('tableCellText (what a cell exports)', () => {
  it('exports identity values and an empty string for a missing one', () => {
    const r = row({ id: 's1', name: 'Acetate', metaid: null });
    expect(tableCellText(r, 'id', NO_COUNTS)).toBe('s1');
    expect(tableCellText(r, 'name', NO_COUNTS)).toBe('Acetate');
    expect(tableCellText(r, 'metaid', NO_COUNTS)).toBe('');
  });

  it('formats typed attribute values the way the table shows them', () => {
    const r = row({ values: { constant: ok(true), size: ok(1.5), name2: ok('x') } });
    expect(tableCellText(r, 'constant', NO_COUNTS)).toBe('true');
    expect(tableCellText(r, 'size', NO_COUNTS)).toBe('1.5');
    expect(tableCellText(r, 'missing', NO_COUNTS)).toBe('');
  });

  it('exports the RAW text of a malformed value (D28: the document content, not the error)', () => {
    const r = row({
      values: { initialAmount: { state: 'malformed', error: 'not a number', raw: 'oops' } },
    });
    expect(tableCellText(r, 'initialAmount', NO_COUNTS)).toBe('oops');
  });

  it('exports untyped raw text and the empty string for absent', () => {
    const r = row({
      values: { custom: { state: 'untyped', raw: 'abc' }, gone: { state: 'absent' } },
    });
    expect(tableCellText(r, 'custom', NO_COUNTS)).toBe('abc');
    expect(tableCellText(r, 'gone', NO_COUNTS)).toBe('');
  });

  it('exports the FULL infix text of the rate law when the bridge verdict rides the row (GAP-1)', () => {
    // The on-screen column shows the infix text (task GHGAPS, gap GAP-1); the export mirrors it
    // in full — no truncation — and falls back to the stored XML when no text form exists.
    const text = `k1 * ${'species_'.repeat(20)}x`;
    const r = row({
      kind: 'reaction',
      rateLawXml: '<math xmlns="http://www.w3.org/1998/Math/MathML"><apply><times/></apply></math>',
      rateLawInfix: { text, losslesslyEditable: true, marker: '«unsupported»', offenders: [] },
    });
    expect(tableCellText(r, 'rateLaw', NO_COUNTS)).toBe(text);
    // A flagged formula exports its text as-is (the marker is part of it); the raw column keeps
    // the source.
    const flagged = row({
      kind: 'reaction',
      rateLawXml: '<math><ci multi:speciesReference="x">k</ci></math>',
      rateLawInfix: {
        text: '«unsupported»',
        losslesslyEditable: false,
        marker: '«unsupported»',
        offenders: [{ xml: '<ci multi:speciesReference="x">k</ci>', opaque: true }],
      },
    });
    expect(tableCellText(flagged, 'rateLaw', NO_COUNTS)).toBe('«unsupported»');
  });

  it('carries the FULL rate-law XML (not the on-screen 64-character truncation)', () => {
    const xml = `<math xmlns="http://www.w3.org/1998/Math/MathML"><apply><times/><ci>${'k'.repeat(
      100,
    )}</ci></apply></math>`;
    const r = row({ kind: 'reaction', rateLawXml: xml });
    expect(tableCellText(r, 'rateLaw', NO_COUNTS)).toBe(xml);
    expect(tableCellText(r, 'rateLaw', NO_COUNTS).length).toBeGreaterThan(64);
  });

  it('formats the reaction equation and counts issues on the row', () => {
    const r = row({
      kind: 'reaction',
      equation: {
        reactants: [{ species: 'A', stoichiometry: 2 }],
        products: [{ species: 'B', stoichiometry: null }],
        modifiers: [],
        reversible: true,
      },
    });
    expect(tableCellText(r, 'equation', NO_COUNTS)).toContain('2 A');
    expect(tableCellText(r, 'equation', NO_COUNTS)).toContain('⇌');
    const counts = new Map([[r.path, 3]]);
    expect(tableCellText(r, 'issues', counts)).toBe('3');
    expect(tableCellText(r, 'issues', NO_COUNTS)).toBe('0');
  });
});

describe('tableRowsToCsv (RFC 4180, the advisor’s special-character condition)', () => {
  it('writes a header line of the column keys, then one row per collected row, CRLF-terminated', () => {
    const rows = [row({ id: 's1', name: 'Acetate' }), row({ id: 's2', name: 'Malate' })];
    const csv = tableRowsToCsv(['id', 'name'], rows, NO_COUNTS);
    expect(csv).toBe('id,name\r\ns1,Acetate\r\ns2,Malate\r\n');
  });

  it('quotes a field containing a comma', () => {
    const csv = tableRowsToCsv(
      ['id', 'name'],
      [row({ id: 's1', name: 'Citrate, trans' })],
      NO_COUNTS,
    );
    expect(csv).toContain('s1,"Citrate, trans"');
  });

  it('doubles a double quote inside a quoted field', () => {
    const csv = tableRowsToCsv(
      ['id', 'name'],
      [row({ id: 's1', name: 'Acetate, "bound"' })],
      NO_COUNTS,
    );
    expect(csv).toContain('s1,"Acetate, ""bound"""');
  });

  it('quotes a field containing a newline (the rate-law cell is the realistic carrier)', () => {
    const r = row({ kind: 'reaction', rateLawXml: '<math>\n  <ci>k1</ci>\n</math>' });
    const csv = tableRowsToCsv(['rateLaw'], [r], NO_COUNTS);
    expect(csv).toContain('"');
    expect(csv).toContain('<math>\n  <ci>k1</ci>\n</math>');
    // The embedded newline stays INSIDE one quoted field: the file still has 3 lines
    // (header + one row, each CRLF-terminated).
    expect(csv.split('\r\n').filter((line) => line.length > 0)).toHaveLength(2);
  });
});

describe('collectTableRows (paging, the cap, honest truncation)', () => {
  function page(total: number, items: ListRow[]): TableExportPage {
    return { revision: 1, listName: 'listOfSpecies', total, items };
  }

  it('collects a single page that covers the whole filtered total', async () => {
    const rows = [row(), row()];
    const fetchPage = vi.fn(async () => ({ ok: true as const, result: page(2, rows) }));
    const outcome = await collectTableRows(fetchPage);
    expect(outcome).toEqual({ ok: true, rows, total: 2, truncated: false });
    expect(fetchPage).toHaveBeenCalledExactlyOnceWith(0, TABLE_EXPORT_PAGE_SIZE);
  });

  it('pages until the filtered total is reached', async () => {
    const first = [row(), row()];
    const second = [row()];
    const fetchPage = vi
      .fn<FetchPage>()
      .mockResolvedValueOnce({ ok: true, result: page(3, first) })
      .mockResolvedValueOnce({ ok: true, result: page(3, second) });
    const outcome = await collectTableRows(fetchPage);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.rows).toHaveLength(3);
      expect(outcome.truncated).toBe(false);
    }
    expect(fetchPage).toHaveBeenNthCalledWith(2, 2, TABLE_EXPORT_PAGE_SIZE);
  });

  it('STOPS at the row cap and reports truncated=true (never a silently partial export)', async () => {
    // A cap of 5 with pages of 2: after 5 rows the next limit is 0 and the loop stops even though
    // the filtered total is larger. The fake respects `limit`, like the worker does.
    const fetchPage = vi.fn(async (offset: number, limit: number) => {
      expect(limit).toBeGreaterThan(0);
      expect(offset).toBeLessThan(5);
      const items = Array.from({ length: limit }, () => row());
      return { ok: true as const, result: page(100, items) };
    });
    const outcome = await collectTableRows(fetchPage, 5, 2);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.rows).toHaveLength(5);
      expect(outcome.total).toBe(100);
      expect(outcome.truncated).toBe(true);
    }
    // Pages of 2, 2, then the final 1 (the cap leaves room for exactly one more row).
    expect(fetchPage.mock.calls.map((call) => call[1])).toEqual([2, 2, 1]);
  });

  it('propagates a fetch failure verbatim', async () => {
    const fetchPage = vi.fn(async () => ({
      ok: false as const,
      error: { message: 'the document changed while the table was being exported' },
    }));
    const outcome = await collectTableRows(fetchPage);
    expect(outcome).toEqual({
      ok: false,
      message: 'the document changed while the table was being exported',
    });
  });

  it('stops when a page comes back empty (defensive against a shrinking filter)', async () => {
    const fetchPage = vi.fn(async () => ({ ok: true as const, result: page(10, []) }));
    const outcome = await collectTableRows(fetchPage);
    expect(outcome).toEqual({ ok: true, rows: [], total: 10, truncated: true });
  });
});
