/**
 * The component-group query: filter, sort and page — all of it worker-side (workbench spec,
 * sections 4.3 and 4.4; task C1B).
 *
 * The advisor's condition for C1B: sort and filter run worker-side through `read.list`'s
 * `{offset, limit, sort, filter}` params, and the UI never pulls a whole list into memory to
 * sort or filter client-side. This module is the pure part of that: the worker applies it to the
 * object index, the unit tests apply it to hand-built entries, and a filtering request over a
 * 5 000-species model issues ONE bounded request (the e2e pins that).
 *
 * The free-text filter matches the id, the name or the metaid (case-insensitive substring — the
 * spec's "free-text filtering over the id and name"); the sort field is `index` (document
 * order), `id`, `name`, `metaid`, or the XML name of an attribute whose typed value the caller
 * supplies through `attributeValue` (the worker reads it through the generated wrappers; absent
 * values sort last in both directions, so a broken document's nulls do not vanish).
 */

import type { ObjectIndexEntry } from './outline';

/** A comparable value of the attribute-sort resolver: the typed read's answer, or `null` when
 *  the attribute is absent or unreadable (sorts last). */
export type SortableValue = string | number | boolean | null;

export interface ListQuery {
  /** The free-text filter (id/name/metaid substring); absent or empty → no filtering. */
  filter?: string;
  sort?: { by: string; direction: 'asc' | 'desc' };
  offset: number;
  limit: number;
  /** The attribute-sort resolver: the typed value of the sort attribute for one entry. Required
   *  when `sort.by` is an attribute name; ignored otherwise. */
  attributeValue?: (entry: ObjectIndexEntry) => SortableValue;
}

/** The result: the total number of entries the filter matched, and the page slice. */
export interface QueryResult {
  total: number;
  items: ObjectIndexEntry[];
}

/** `true` when the entry matches the free-text filter (id, name or metaid, case-insensitive
 *  substring). An empty filter matches everything. */
export function matchesFilter(entry: ObjectIndexEntry, filter: string): boolean {
  const needle = filter.trim().toLowerCase();
  if (needle.length === 0) {
    return true;
  }
  for (const field of [entry.id, entry.name, entry.metaid]) {
    if (field !== null && field.toLowerCase().includes(needle)) {
      return true;
    }
  }
  return false;
}

/** Compares two sortable values: `null` last in both directions, then numbers numerically,
 *  booleans false-first, strings ordinally, and values of different kinds deterministically by
 *  their type name (a mixed document sorts, it does not crash). */
export function compareSortable(a: SortableValue, b: SortableValue): number {
  if (a === null || a === undefined) {
    return b === null || b === undefined ? 0 : 1; // nulls last, both directions
  }
  if (b === null || b === undefined) {
    return -1;
  }
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return Number(a) - Number(b);
  }
  if (typeof a === 'string' && typeof b === 'string') {
    return a < b ? -1 : a > b ? 1 : 0;
  }
  const typeNameA = Array.isArray(a) ? 'array' : typeof a;
  const typeNameB = Array.isArray(b) ? 'array' : typeof b;
  return typeNameA < typeNameB ? -1 : typeNameA > typeNameB ? 1 : 0;
}

/** Runs the filter, the sort and the pagination over the group's entries, in document order.
 *  Returns the total match count (the table's row count) and the page slice. */
export function queryEntries(entries: ObjectIndexEntry[], query: ListQuery): QueryResult {
  const filter = query.filter ?? '';
  const filtered =
    filter.trim().length === 0 ? entries : entries.filter((e) => matchesFilter(e, filter));

  const sort = query.sort;
  let sorted = filtered;
  if (sort !== undefined && sort.by !== 'index') {
    const read = (entry: ObjectIndexEntry): SortableValue =>
      sort.by === 'id' || sort.by === 'name' || sort.by === 'metaid'
        ? entry[sort.by]
        : query.attributeValue !== undefined
          ? query.attributeValue(entry)
          : null;
    sorted = [...filtered].sort((left, right) => {
      const a = read(left);
      const b = read(right);
      // Absent values (`null`) sort last in BOTH directions: a broken document's missing
      // values must not flip to the top of a descending sort.
      const aNull = a === null;
      const bNull = b === null;
      if (aNull || bNull) {
        return aNull && bNull ? 0 : aNull ? 1 : -1;
      }
      const comparison = compareSortable(a, b);
      return sort.direction === 'desc' ? -comparison : comparison;
    });
  }

  const total = sorted.length;
  const start = Math.min(query.offset, total);
  const end = Math.min(start + Math.max(query.limit, 0), total);
  return { total, items: sorted.slice(start, end) };
}
