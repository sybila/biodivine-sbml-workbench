/**
 * The worker-side group query (task C1B; the advisor's condition: sort and filter run worker-side
 * through `read.list`'s params, the UI never pulls a whole list into memory). The e2e pins the
 * request count; this test pins the semantics: the free-text filter over id/name/metaid, the
 * sorts (identity fields and attributes), the null-last discipline, and the pagination window.
 */

import { describe, it, expect } from 'vitest';
import {
  compareSortable,
  matchesFilter,
  queryEntries,
  type SortableValue,
} from '../src/lib/listQuery';
import type { ObjectIndexEntry, OutlineElement } from '../src/lib/outline';

/** A stand-in element: `queryEntries` never reads the tree, only the identity fields. */
function fakeElement(): OutlineElement {
  const element = {
    localName: () => 'species',
    attribute: () => undefined,
    attributes: () => [],
    childElements: () => [],
    path: () => 'sbml/model[0]/listOfSpecies[0]/species[0]',
    textContent: () => '',
    toXmlString: () => '<species/>',
    namespaceUri: () => '',
    nodeId: () => 'node',
  };
  return element as unknown as OutlineElement;
}

function entry(partial: {
  id?: string | null;
  name?: string | null;
  metaid?: string | null;
  value?: SortableValue;
}): ObjectIndexEntry {
  return {
    listName: 'listOfSpecies',
    kind: 'species',
    id: partial.id ?? null,
    name: partial.name ?? null,
    metaid: partial.metaid ?? null,
    path: 'sbml/model[0]/listOfSpecies[0]/species[0]',
    element: fakeElement(),
    // The attribute value lives outside the entry shape; the resolver closes over it.
    ...(partial.value !== undefined ? { __value: partial.value } : {}),
  } as ObjectIndexEntry & { __value?: SortableValue };
}

const ENTRIES = [
  entry({ id: 'b', name: 'Bravo', value: 2 }),
  entry({ id: 'a', name: 'alpha', value: null }),
  entry({ id: 'c', name: null, metaid: 'meta-c', value: 10 }),
  entry({ id: null, name: null, value: 1.5 }),
];

/** The attribute-sort resolver the worker builds: the typed value the entry's sort attribute
 *  read answered (null for absent/malformed). */
function valueResolver(_field: string) {
  return (e: ObjectIndexEntry): SortableValue => (e as { __value?: SortableValue }).__value ?? null;
}

describe('matchesFilter (the free-text filter over id and name, spec section 8 F-TABLES)', () => {
  it('matches the id, the name and the metaid, case-insensitively', () => {
    expect(matchesFilter(ENTRIES[0]!, 'b')).toBe(true);
    expect(matchesFilter(ENTRIES[0]!, 'BRA')).toBe(true);
    expect(matchesFilter(ENTRIES[2]!, 'meta-c')).toBe(true);
    expect(matchesFilter(ENTRIES[0]!, 'zzz')).toBe(false);
  });

  it('an empty or blank filter matches everything', () => {
    expect(matchesFilter(ENTRIES[0]!, '')).toBe(true);
    expect(matchesFilter(ENTRIES[0]!, '   ')).toBe(true);
  });
});

describe('queryEntries (filter + sort + page, all worker-side)', () => {
  it('filters, then pages, reporting the filtered total', () => {
    const result = queryEntries(ENTRIES, { filter: 'alpha', offset: 0, limit: 10 });
    expect(result.total).toBe(1);
    expect(result.items[0]?.id).toBe('a');
    // A substring matches inside the name too (case-insensitive): 'bra' is in 'Bravo'.
    expect(queryEntries(ENTRIES, { filter: 'bra', offset: 0, limit: 10 }).total).toBe(1);
    // And a filter matching nothing reports total 0.
    expect(queryEntries(ENTRIES, { filter: 'zzz', offset: 0, limit: 10 }).total).toBe(0);
  });

  it('sorts by an identity field, ascending and descending', () => {
    const asc = queryEntries(ENTRIES, {
      sort: { by: 'id', direction: 'asc' },
      offset: 0,
      limit: 10,
    });
    // nulls last in both directions: the null-id entry stays at the end.
    expect(asc.items.map((e) => e.id)).toEqual(['a', 'b', 'c', null]);
    const desc = queryEntries(ENTRIES, {
      sort: { by: 'id', direction: 'desc' },
      offset: 0,
      limit: 10,
    });
    expect(desc.items.map((e) => e.id)).toEqual(['c', 'b', 'a', null]);
  });

  it('sorts by an attribute value through the resolver, nulls last', () => {
    const asc = queryEntries(ENTRIES, {
      sort: { by: 'initialAmount', direction: 'asc' },
      offset: 0,
      limit: 10,
      attributeValue: valueResolver('initialAmount'),
    });
    expect(asc.items.map((e) => (e as { __value?: number | null }).__value ?? null)).toEqual([
      1.5,
      2,
      10,
      null,
    ]);
    const desc = queryEntries(ENTRIES, {
      sort: { by: 'initialAmount', direction: 'desc' },
      offset: 0,
      limit: 10,
      attributeValue: valueResolver('initialAmount'),
    });
    expect(desc.items.map((e) => (e as { __value?: number | null }).__value ?? null)).toEqual([
      10,
      2,
      1.5,
      null,
    ]);
  });

  it('the index sort keeps document order', () => {
    const result = queryEntries(ENTRIES, {
      sort: { by: 'index', direction: 'asc' },
      offset: 0,
      limit: 10,
    });
    expect(result.items.map((e) => e.id)).toEqual(['b', 'a', 'c', null]);
  });

  it('pages without losing or duplicating rows', () => {
    const first = queryEntries(ENTRIES, { offset: 0, limit: 2 });
    const second = queryEntries(ENTRIES, { offset: 2, limit: 2 });
    expect(first.total).toBe(4);
    expect(first.items).toHaveLength(2);
    expect(second.items).toHaveLength(2);
    expect([...first.items, ...second.items].map((e) => e.id)).toEqual(['b', 'a', 'c', null]);
  });

  it('an offset past the end yields an empty page and the true total', () => {
    const result = queryEntries(ENTRIES, { offset: 99, limit: 10 });
    expect(result.total).toBe(4);
    expect(result.items).toHaveLength(0);
  });
});

describe('compareSortable', () => {
  it('orders nulls last, numbers numerically, strings ordinally', () => {
    expect(compareSortable(null, 1)).toBe(1);
    expect(compareSortable(1, null)).toBe(-1);
    expect(compareSortable(null, null)).toBe(0);
    expect(compareSortable(1, 2)).toBeLessThan(0);
    expect(compareSortable('a', 'b')).toBeLessThan(0);
    expect(compareSortable(false, true)).toBeLessThan(0);
  });
});
