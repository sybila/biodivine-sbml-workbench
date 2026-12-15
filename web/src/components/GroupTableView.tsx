/**
 * The component table (workbench spec, section 8 F-TABLES; task C1B): one virtualised table per
 * component group, its columns generated from the section 5.5 manifest with a per-class default
 * set plus a column picker, sorting and free-text filtering that run WORKER-SIDE through
 * `read.list` (the UI never pulls a whole list into memory — spec section 4.4), and one worker
 * request per page, equation data, the infix rate law and the `x = f(...)` formula column
 * included (task GHGAPS; spec section 8 F-TABLES).
 *
 * The column and row models are TanStack Table's; the virtualiser is TanStack Virtual (decision
 * D13). The grid uses ARIA grid semantics (the D12 lesson: roles must be the ones ARIA actually
 * allows — `aria-sort` on the headers, a non-colour carrier of the malformed state: an icon plus
 * the raw text plus the parse error in the accessible name).
 *
 * Row selection navigates through the store's hash route (decision D8): `#/object/<kind>/<id>`,
 * or the `@path` form for the objects that carry no `id` — the rules (API-FINDINGS C1-4).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReactTable, getCoreRowModel, type ColumnDef } from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import styles from './components.module.css';
import { useWorkbench } from '../state/store';
import { buildClassIndex, classesForElement, type ClassIndex } from '../lib/manifest';
import {
  availableColumns,
  defaultVisibleColumns,
  EQUATION_COLUMN,
  MATH_FORMULA_COLUMN,
  MATH_XML_COLUMN,
  RATE_LAW_COLUMN,
  type TableColumn,
} from '../lib/tableColumns';
import { groupMemberships } from '../lib/groupsWalk';
import { issueCountsByRowPath } from '../lib/issues';
import { valueColumnKeysOf } from '../lib/tableExport';
import { formatReactionEquation } from '../lib/reactionEquation';
import { CreateObjectDialog } from './CreateObjectDialog';
import type { AttributeValueRead, ListRow, OutlineGroup } from '../protocol/messages';

/** The page size of one `read.list` request: big enough that scrolling a 5 000-row model needs a
 *  handful of requests, small enough that one page arrives fast (the e2e pins the count). */
const PAGE_SIZE = 200;

/** The visible column sets, kept per item kind for the life of the page (picking columns for
 *  species once should survive revisiting the group). */
const visibleByKind = new Map<string, string[]>();

/** The issues per element path (spec section 8 F-VALIDATE's badges; the full issue panel is
 *  task C2 — this is the wiring the C2 AC builds on). An issue badges the ROW that owns its
 *  element: a `speciesReference` issue badges the REACTION row containing it (the row whose path
 *  `rowPathOfPath` resolves to), so a row's badge means "issues on this element or inside it".
 *  The counting itself lives in `lib/issues.ts` so the table CSV export (task C4 part 2) reads
 *  the same numbers the badges show. */
function useIssueCounts(): Map<string, number> {
  const issues = useWorkbench((state) => state.issues);
  return useMemo(() => (issues === null ? new Map() : issueCountsByRowPath(issues)), [issues]);
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}

function formatTypedValue(value: string | number | boolean | null): string {
  if (value === null) {
    return '—';
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  return String(value);
}

/** The membership-badge column of task C8 (spec section 8 F-PKG groups): shown in every table
 *  when the document declares the groups package; its badges come from the `read.groups` walk
 *  (`groupMemberships`), the same map the groups view and the CSV export read. */
export const GROUPS_COLUMN = 'groups';

const UNSORTABLE_KEYS = new Set([
  EQUATION_COLUMN,
  RATE_LAW_COLUMN,
  MATH_FORMULA_COLUMN,
  MATH_XML_COLUMN,
  'issues',
  GROUPS_COLUMN,
]);

/** One cell's content. A malformed value is shown raw with a red marker AND the parse error
 *  (title + accessible name): colour is never the only carrier (spec section 10.3), and one
 *  broken value breaks only this cell. */
function CellContent({
  row,
  column,
  issueCounts,
  memberships,
}: {
  row: ListRow;
  column: TableColumn;
  issueCounts: Map<string, number>;
  /** The groups-membership map (task C8): object id → group ids. Empty when the document
   *  declares no groups package (the column is not offered then anyway). */
  memberships: Map<string, string[]>;
}): React.ReactElement {
  if (column.key === 'issues') {
    const count = issueCounts.get(row.path) ?? 0;
    if (count === 0) {
      return (
        <span className={styles.emDash} aria-label="no issues on this row">
          —
        </span>
      );
    }
    return (
      <span
        className={styles.issueBadge}
        title={`${count} issue${count === 1 ? '' : 's'} on this element or inside it — open the issues panel (status bar) to see and filter them`}
      >
        ⚠ {count}
      </span>
    );
  }
  if (column.key === GROUPS_COLUMN) {
    const groups = row.id === null ? [] : (memberships.get(row.id) ?? []);
    if (groups.length === 0) {
      return (
        <span className={styles.emDash} aria-label="not a member of any group">
          —
        </span>
      );
    }
    return (
      <span data-testid="membership-badges">
        {groups.map((groupKey) => (
          <span
            key={groupKey}
            className={styles.groupBadge}
            title={`member of the group “${groupKey}” — open the Groups view (navigator) for its members`}
          >
            {groupKey}
          </span>
        ))}
      </span>
    );
  }
  if (column.key === 'id' || column.key === 'name' || column.key === 'metaid') {
    const value = row[column.key];
    if (value === null) {
      return <span className={styles.emDash}>—</span>;
    }
    return <span className={styles.mono}>{value}</span>;
  }
  if (column.key === EQUATION_COLUMN) {
    if (row.equation === undefined) {
      return <span className={styles.emDash}>—</span>;
    }
    return (
      <code className={styles.equation} data-testid="equation-cell">
        {formatReactionEquation(row.equation)}
      </code>
    );
  }
  if (column.key === RATE_LAW_COLUMN) {
    // The rate law column (spec section 8 F-TABLES: "a rate law column in infix"; task GHGAPS,
    // gap GAP-1). The default rendering is the A3 bridge's infix text; a flagged (non-lossless)
    // formula keeps the honest marker — the text carries the printer's opaque marker where a
    // construct has no text form, and the cell says the loss is real and where the stored
    // source lives. A formula outside the subset the library models has no text form at all
    // (`rateLawInfix` is null): the stored source is shown, labelled as such.
    const infix = row.rateLawInfix ?? null;
    const xml = row.rateLawXml;
    if (infix === null) {
      if (xml === null || xml === undefined) {
        return (
          <span className={styles.emDash} title="no kinetic law">
            —
          </span>
        );
      }
      return (
        <code
          className={styles.codeCell}
          title={`No text form exists for this formula (it is outside the subset the library models). The stored MathML source:\n${xml}`}
        >
          {truncate(xml.replace(/\s+/g, ' '), 64)}
        </code>
      );
    }
    if (infix.losslesslyEditable) {
      return (
        <code className={styles.codeCell} title={infix.text} data-testid="rate-law-infix">
          {truncate(infix.text.replace(/\s+/g, ' '), 96)}
        </code>
      );
    }
    return (
      <span
        data-testid="rate-law-flagged"
        title={`This formula is not losslessly editable as text: the printer wrote ${infix.marker} for a construct with no text form (or kept a construct verbatim but lossily). The text below is therefore approximate; the stored MathML source is reachable through the "math (stored)" column (column picker) and the inspector's raw view.`}
      >
        <code className={styles.codeCell}>{truncate(infix.text.replace(/\s+/g, ' '), 88)}</code>{' '}
        <span
          aria-label="formula not losslessly editable as text"
          title="part of this formula has no exact text form — see the tooltip and the 'math (stored)' column"
        >
          ⚠
        </span>
      </span>
    );
  }
  if (column.key === MATH_FORMULA_COLUMN) {
    // The `x = f(...)` / `d(x)/dt = f(...)` column (spec section 8 F-TABLES; task GHGAPS,
    // gap GAP-2). The honest empty state gets the explanation: a kind with no left-hand side,
    // an absent left-hand-side attribute, or a formula outside the text subset — the stored
    // source stays reachable through the `math` column.
    const read = row.values?.[column.key];
    if (read === undefined || read.state === 'absent') {
      return (
        <span
          className={styles.emDash}
          title="No `x = f(...)` form exists for this row: the rule kind has no left-hand-side variable (or its attribute is absent, or its formula is outside the subset the library models). The stored math is in the 'math' column."
        >
          —
        </span>
      );
    }
    return (
      <code className={styles.codeCell} data-testid="math-formula-cell">
        {read.state === 'ok'
          ? truncate(
              typeof read.value === 'string'
                ? read.value.replace(/\s+/g, ' ')
                : formatTypedValue(read.value),
              96,
            )
          : (read.raw ?? '—')}
      </code>
    );
  }
  const read: AttributeValueRead | undefined = row.values?.[column.key];
  if (read === undefined) {
    return <span className={styles.emDash}>—</span>;
  }
  switch (read.state) {
    case 'ok':
      return <span className={styles.mono}>{formatTypedValue(read.value)}</span>;
    case 'malformed':
      return (
        <span
          className={styles.malformedCell}
          title={read.error}
          aria-label={`malformed value: ${read.error}`}
        >
          <span aria-hidden="true">⛔ </span>
          <code className={styles.mono}>{read.raw ?? '?'}</code>
        </span>
      );
    case 'untyped':
      return read.raw === null ? (
        <span className={styles.emDash}>—</span>
      ) : (
        <span className={styles.mono}>{read.raw}</span>
      );
    case 'absent':
      return <span className={styles.emDash}>—</span>;
  }
}

/** The grid template: identity and special columns get the room they need; the rest share. */
function gridTemplate(columns: readonly TableColumn[]): string {
  return columns
    .map((column) => {
      switch (column.key) {
        case 'id':
          return 'minmax(130px, 1.1fr)';
        case 'name':
          return 'minmax(150px, 1.6fr)';
        case EQUATION_COLUMN:
          return 'minmax(200px, 2fr)';
        case RATE_LAW_COLUMN:
        case MATH_XML_COLUMN:
          return 'minmax(150px, 1.6fr)';
        case MATH_FORMULA_COLUMN:
          return 'minmax(180px, 1.8fr)';
        case 'issues':
          return '84px';
        case GROUPS_COLUMN:
          return 'minmax(90px, 1fr)';
        default:
          return 'minmax(100px, 1fr)';
      }
    })
    .join(' ');
}

export function GroupTableView({
  group,
  focus,
}: {
  group: OutlineGroup;
  /** Set when this table was reached through an object selection (task C2): the row matching
   *  `rowPath` (or `rowId`) is scrolled into view and marked, so clicking an issue's element
   *  link lands the user on it (spec section 8 F-VALIDATE). */
  focus?: { rowPath?: string; rowId?: string } | null;
}) {
  const manifest = useWorkbench((state) => state.manifest);
  const manifestError = useWorkbench((state) => state.manifestError);
  const outline = useWorkbench((state) => state.outline);
  const route = useWorkbench((state) => state.route);
  const revision = useWorkbench((state) => state.document?.revision ?? -1);
  const fetchList = useWorkbench((state) => state.fetchList);
  const navigate = useWorkbench((state) => state.navigate);
  const setActiveTable = useWorkbench((state) => state.setActiveTable);
  /** The unmodelled-level gate (spec section 8 F-OPEN): no resolved model → read-only. */
  const readOnlyLevel = useWorkbench((state) => state.document?.summary.hasModel === false);

  const [filterInput, setFilterInput] = useState('');
  const [debouncedFilter, setDebouncedFilter] = useState('');
  /** The "Add …" dialog is open (task C4 part 1, spec section 8 F-EDIT). */
  const [createOpen, setCreateOpen] = useState(false);
  const [sort, setSort] = useState<{ by: string; direction: 'asc' | 'desc' }>({
    by: 'index',
    direction: 'asc',
  });
  const [rows, setRows] = useState<ListRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [visible, setVisible] = useState<Set<string>>(() => new Set());
  /** The item kind the visible set belongs to: switching groups re-picks the defaults (the
   *  per-kind memory lives in `visibleByKind`), and until the first pick lands, the table does
   *  not fetch — one page request per view, not one per state change. */
  const [visibleKind, setVisibleKind] = useState<string | null>(null);

  // The free-text filter is typed, not applied per keystroke: the worker is asked once, 250 ms
  // after the typing stops (one bounded request per filter change; the e2e pins it).
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedFilter(filterInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [filterInput]);

  /** The declared packages: the outline's namespace-declaration scan classified against the
   *  manifest (API-FINDINGS C1-2 — `packages()` is not the declaration source). */
  const declaredPackages = useMemo(() => {
    const declared = new Set<string>();
    for (const decl of outline?.declarations ?? []) {
      if (decl.classification.kind === 'typed' && decl.classification.packageName !== null) {
        declared.add(decl.classification.packageName);
      }
    }
    return declared;
  }, [outline]);

  /** The groups-membership map (task C8): fetched when the document declares the groups package,
   *  re-fetched per revision. A fetch failure leaves the badges empty (the supervisor recorded
   *  the incident) — the table itself never depends on it. */
  const fetchGroups = useWorkbench((state) => state.fetchGroups);
  const [memberships, setMemberships] = useState<Map<string, string[]>>(() => new Map());
  useEffect(() => {
    if (!declaredPackages.has('groups')) {
      setMemberships(new Map());
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetchGroups();
        if (
          !cancelled &&
          response.ok &&
          response.result.revision === (useWorkbench.getState().document?.revision ?? -2)
        ) {
          setMemberships(groupMemberships(response.result));
        }
      } catch {
        // A crash or timeout: the supervisor recorded the incident; the badges stay empty.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [revision, declaredPackages, fetchGroups]);

  const classIndex: ClassIndex | null = useMemo(
    () => (manifest === null ? null : buildClassIndex(manifest)),
    [manifest],
  );
  const columns = useMemo<TableColumn[]>(() => {
    if (classIndex === null) {
      return [];
    }
    const base = availableColumns(group.itemKind, classesForElement(classIndex, group.itemKind));
    const special: TableColumn[] = [];
    // The membership badges of task C8 (spec section 8 F-PKG groups): offered in EVERY table
    // when the document declares the groups package (the declaration scan — API-FINDINGS
    // C1-2; decision D40).
    if (declaredPackages.has('groups')) {
      special.push({ key: GROUPS_COLUMN, label: 'groups', origin: 'special', typed: false });
    }
    special.push({ key: 'issues', label: 'issues', origin: 'special', typed: false });
    return [...base, ...special];
  }, [classIndex, group.itemKind, declaredPackages]);

  // The per-kind memory key: the item kind PLUS the declaration set — the fbc species columns
  // (task C8) join the defaults only for a document that declares fbc, and the memory must not
  // leak that across documents.
  const kindKey = `${group.itemKind}|${[...declaredPackages].sort().join(',')}`;

  // The visible set: on the first render for a group, the per-kind memory or the hand-picked
  // default set of `lib/tableColumns.ts`; switching groups re-picks it.
  useEffect(() => {
    if (columns.length === 0 || visibleKind === kindKey) {
      return;
    }
    const stored = visibleByKind.get(kindKey);
    const defaults = stored ?? defaultVisibleColumns(group.itemKind, columns, declaredPackages);
    // The issues column is always on (the picker shows it checked AND disabled): spec section 8
    // F-VALIDATE wants "issue badges in the tables", so it is part of every default column set.
    const withIssues =
      columns.some((column) => column.key === 'issues') && !defaults.includes('issues')
        ? [...defaults, 'issues']
        : defaults;
    // The groups-membership column (task C8) joins the issues column in every default set: it
    // is offered whenever the document declares the groups package (the columns memo adds it).
    const withGroups =
      columns.some((column) => column.key === GROUPS_COLUMN) && !withIssues.includes(GROUPS_COLUMN)
        ? [...withIssues, GROUPS_COLUMN]
        : withIssues;
    setVisible(new Set(withGroups.filter((key) => columns.some((column) => column.key === key))));
    setVisibleKind(kindKey);
  }, [columns, group.itemKind, visibleKind, declaredPackages, kindKey]);

  const visibleColumns = useMemo(
    () => columns.filter((column) => visible.has(column.key)),
    [columns, visible],
  );

  /** The columns whose values the worker must read typed for this page: the attribute columns
   *  plus `mathXml` (identity and equation/rate-law ride on the row itself). The computation is
   *  shared with the table CSV export (`lib/tableExport.ts`) so the export requests exactly the
   *  columns the table shows. */
  const valueColumns = useMemo(
    () => valueColumnKeysOf(visibleColumns.map((column) => column.key)),
    [visibleColumns],
  );
  const columnsSignature = valueColumns.join(',');

  // Publish the query state to the store (task C4 part 2): the Export menu's "current table,
  // current filter" reads it. The cleanup clears it on unmount and on every change, so the
  // export always reflects the table that is on screen — never a previous group's query.
  useEffect(() => {
    setActiveTable({
      listName: group.listName,
      itemKind: group.itemKind,
      filter: debouncedFilter,
      sort,
      columns: visibleColumns.map((column) => column.key),
    });
    return () => setActiveTable(null);
  }, [group.listName, group.itemKind, debouncedFilter, sort, visibleColumns, setActiveTable]);

  /** The page fetch: ONE `read.list` request answers the page — rows, typed values, equation
   *  data and rate-law MathML included (spec section 4.4; the one-request-per-page invariant). */
  const fetchPage = useCallback(
    async (offset: number, append: boolean): Promise<void> => {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setError(null);
      }
      try {
        const result = await fetchList(group.listName, {
          offset,
          limit: PAGE_SIZE,
          sort,
          filter: debouncedFilter === '' ? undefined : debouncedFilter,
          columns: columnsSignature === '' ? undefined : columnsSignature.split(','),
        });
        if (!result.ok) {
          setError(result.error.message);
          if (!append) {
            setRows([]);
            setTotal(0);
          }
          return;
        }
        // Stale-result discipline: a document that moved on wins over this page.
        if ((useWorkbench.getState().document?.revision ?? -1) !== revision) {
          return;
        }
        if (append) {
          setRows((previous) => [...previous, ...result.result.items]);
        } else {
          setRows(result.result.items);
        }
        setTotal(result.result.total);
      } catch {
        // A crash or timeout: the supervisor recorded the incident; the table shows its error.
        setError('the request failed (worker incident)');
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [fetchList, group.listName, sort, debouncedFilter, columnsSignature, revision],
  );

  useEffect(() => {
    if (manifest === null && manifestError === null) {
      return; // the manifest is still loading; the effect re-runs when it lands
    }
    if (visibleKind !== kindKey) {
      return; // the columns are not picked yet; picking them re-runs this effect — one fetch
    }
    void fetchPage(0, false);
  }, [fetchPage, manifest, manifestError, visibleKind, kindKey]);

  const issueCounts = useIssueCounts();

  /** The selection: the hash route of decision D8; the rules carry no `id` (API-FINDINGS C1-4),
   *  so they are addressed by their structural path. */
  const selectRow = useCallback(
    (row: ListRow): void => {
      if (row.id === null) {
        navigate({ view: 'objectByPath', kind: row.kind, path: row.path });
      } else {
        navigate({ view: 'object', kind: row.kind, id: row.id });
      }
    },
    [navigate],
  );

  const isSelected = useCallback(
    (row: ListRow): boolean => {
      if (route.view === 'object') {
        return route.kind === row.kind && route.id === row.id;
      }
      if (route.view === 'objectByPath') {
        return route.kind === row.kind && route.path === row.path;
      }
      return false;
    },
    [route],
  );

  const toggleSort = useCallback((key: string): void => {
    setSort((previous) =>
      previous.by === key
        ? { by: key, direction: previous.direction === 'asc' ? 'desc' : 'asc' }
        : { by: key, direction: 'asc' },
    );
  }, []);

  const toggleColumn = useCallback(
    (key: string): void => {
      setVisible((previous) => {
        const next = new Set(previous);
        if (next.has(key)) {
          next.delete(key);
        } else {
          next.add(key);
        }
        visibleByKind.set(group.itemKind, [...next]);
        return next;
      });
    },
    [group.itemKind],
  );

  // The TanStack Table models (decision D13): the column model drives the header and the
  // visibility state; the row model feeds the virtualiser. Sorting and pagination are manual —
  // both run worker-side through `read.list`.
  const tanstackColumns = useMemo<ColumnDef<ListRow>[]>(
    () =>
      columns.map((column) => ({
        id: column.key,
        header: column.label,
        columns: [],
        cell: ({ row }) => (
          <CellContent
            row={row.original}
            column={column}
            issueCounts={issueCounts}
            memberships={memberships}
          />
        ),
      })),
    [columns, issueCounts, memberships],
  );
  const table = useReactTable({
    data: rows,
    columns: tanstackColumns,
    getRowId: (row) => row.path,
    manualSorting: true,
    manualPagination: true,
    state: {
      columnVisibility: Object.fromEntries(columns.map((c) => [c.key, visible.has(c.key)])),
    },
    getCoreRowModel: getCoreRowModel(),
  });
  const rowModel = table.getRowModel().rows;

  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rowModel.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 34,
    overscan: 12,
    getItemKey: (index) => rowModel[index]?.original.path ?? index,
  });

  const onScroll = useCallback(() => {
    const virtualItems = virtualizer.getVirtualItems();
    const last = virtualItems[virtualItems.length - 1];
    if (
      last !== undefined &&
      last.index >= rowModel.length - 40 &&
      rowModel.length < total &&
      !loading &&
      !loadingMore
    ) {
      void fetchPage(rowModel.length, true);
    }
  }, [virtualizer, rowModel.length, total, loading, loadingMore, fetchPage]);

  // ── Focus (task C2): scroll the row an issue points at into view ────────────────────────────
  // The row may sit beyond the loaded pages, so keep fetching (bounded) until it is loaded. The
  // handled-focus ref makes the scroll fire ONCE per focus key: a re-render of the App (which
  // rebuilds the focus object) must not yank the user back to the row while they scroll.
  const focusKey =
    focus == null
      ? null
      : focus.rowPath !== undefined
        ? `p:${focus.rowPath}`
        : `i:${focus.rowId ?? ''}`;
  const [focusedRowPath, setFocusedRowPath] = useState<string | null>(null);
  const focusAttempts = useRef(0);
  const handledFocus = useRef<string | null>(null);
  useEffect(() => {
    focusAttempts.current = 0;
    handledFocus.current = null;
  }, [focusKey]);
  useEffect(() => {
    if (focusKey === null || focus == null) {
      setFocusedRowPath(null);
      return;
    }
    if (handledFocus.current === focusKey) {
      return; // already scrolled to this focus
    }
    const matches = (row: ListRow): boolean =>
      focus.rowPath !== undefined ? row.path === focus.rowPath : row.id === focus.rowId;
    const index = rowModel.findIndex((modelRow) => matches(modelRow.original));
    if (index >= 0) {
      setFocusedRowPath(rowModel[index].original.path);
      virtualizer.scrollToIndex(index, { align: 'center' });
      handledFocus.current = focusKey;
      return;
    }
    // Not loaded yet: fetch the next page, bounded so a stale focus cannot loop forever.
    if (rows.length < total && !loading && !loadingMore && focusAttempts.current < 50) {
      focusAttempts.current += 1;
      void fetchPage(rows.length, true);
    }
    // NOTE: `focus` is intentionally NOT a dependency of this effect: its object identity changes
    // on every App render (componentGroupForRoute rebuilds it), and the effect must only re-run
    // when the focus KEY, the loaded rows, or the loading state change. The handledFocus ref
    // above makes the scroll fire once per focus key regardless.
  }, [focusKey, rowModel, rows.length, total, loading, loadingMore, virtualizer, fetchPage]);

  if (manifestError !== null) {
    return (
      <div className={styles.tableCard} data-testid="group-table-error">
        <p>The manifest could not be read ({manifestError}). The tables are generated from it.</p>
      </div>
    );
  }
  if (manifest === null || classIndex === null) {
    return (
      <div className={styles.tableCard} data-testid="group-table-loading">
        <p>Reading the manifest…</p>
      </div>
    );
  }

  const template = gridTemplate(visibleColumns);
  const virtualRows = virtualizer.getVirtualItems();

  return (
    <div className={styles.tableCard} aria-label={`${group.itemKind} table`}>
      <div className={styles.tableToolbar}>
        <h2 className={styles.tableTitle}>
          {group.itemKind}
          <span className={styles.tableCount}>
            {' '}
            — {total} row{total === 1 ? '' : 's'}
          </span>
        </h2>
        <div className={styles.tableControls}>
          {/* The Add control lands with task C4 part 1 (spec section 8 F-EDIT); an unmodelled
              level (no resolved model) stays read-only (spec section 8 F-OPEN). Package groups
              joined the control with task C8 part 2: the dialog creates the object (and its
              listOf* container) in the package's namespace, with the namespaced attribute keys
              the library itself writes (the declaration supplies the URL and the prefix). */}
          {!readOnlyLevel ? (
            <button
              type="button"
              className={styles.pickerButton}
              data-testid="add-object-button"
              title={`Create a new ${group.itemKind}${
                group.packageName === 'core' ? '' : ` (${group.packageName} object)`
              } (one transaction; undo removes it in one step)`}
              onClick={() => setCreateOpen(true)}
            >
              + Add {group.itemKind}
            </button>
          ) : (
            <button
              type="button"
              className={styles.pickerButton}
              disabled
              title="This document's level is not modelled by the library, so it opens read-only (spec section 8 F-OPEN)"
            >
              + Add {group.itemKind}
            </button>
          )}
          <label className={styles.filterLabel}>
            Filter (id, name)
            <input
              type="search"
              className={styles.filterInput}
              value={filterInput}
              data-testid="table-filter"
              placeholder="e.g. s0012"
              onChange={(event) => setFilterInput(event.target.value)}
            />
          </label>
          <button
            type="button"
            className={styles.pickerButton}
            aria-expanded={pickerOpen}
            data-testid="column-picker-button"
            onClick={() => setPickerOpen((open) => !open)}
          >
            Columns
          </button>
        </div>
      </div>
      {pickerOpen ? (
        <div
          className={styles.pickerPanel}
          role="group"
          aria-label="Table columns"
          data-testid="column-picker"
        >
          {columns.map((column) => {
            const gated =
              column.origin === 'attribute' &&
              column.packageName !== undefined &&
              column.packageName !== 'core' &&
              !declaredPackages.has(column.packageName);
            return (
              <label key={column.key} className={styles.pickerItem}>
                <input
                  type="checkbox"
                  checked={column.key === 'issues' ? true : visible.has(column.key)}
                  disabled={column.key === 'issues'}
                  data-testid={`column-toggle-${column.key}`}
                  onChange={() => toggleColumn(column.key)}
                />
                <span className={styles.mono}>{column.key}</span>
                {column.origin === 'attribute' ? (
                  <span className={styles.pickerPackage}>
                    {column.packageName}
                    {gated ? ' — not declared in this document' : ''}
                  </span>
                ) : null}
              </label>
            );
          })}
        </div>
      ) : null}
      <p className={styles.tableNote}>
        Filtering and sorting run in the worker; each page arrives in one request (spec section
        4.4). Showing {rowModel.length} of {total} row{total === 1 ? '' : 's'}.
      </p>
      {error !== null ? (
        <p className={styles.tableError} role="alert" data-testid="table-error">
          {error}
        </p>
      ) : null}
      <div
        className={styles.tableScroll}
        ref={scrollRef}
        onScroll={onScroll}
        role="grid"
        aria-label={`${group.itemKind} table`}
        aria-rowcount={total}
        aria-colcount={visibleColumns.length}
        data-testid="group-table"
      >
        <div
          className={`${styles.tableRow} ${styles.tableHeaderRow}`}
          role="row"
          style={{ gridTemplateColumns: template } as React.CSSProperties}
        >
          {visibleColumns.map((column) => {
            const sortable = !UNSORTABLE_KEYS.has(column.key);
            const ariaSort =
              sort.by === column.key
                ? sort.direction === 'asc'
                  ? ('ascending' as const)
                  : ('descending' as const)
                : sortable
                  ? ('none' as const)
                  : undefined;
            return (
              <div
                key={column.key}
                className={styles.tableHeaderCell}
                role="columnheader"
                aria-sort={ariaSort}
                data-testid={`header-${column.key}`}
              >
                {sortable ? (
                  <button
                    type="button"
                    className={styles.sortButton}
                    onClick={() => toggleSort(column.key)}
                    title={
                      sort.by === column.key
                        ? `sorted ${sort.direction === 'asc' ? 'ascending' : 'descending'} — click to reverse`
                        : `sort by ${column.key}`
                    }
                  >
                    {column.label}
                    {sort.by === column.key ? (sort.direction === 'asc' ? ' ▲' : ' ▼') : ''}
                  </button>
                ) : (
                  column.label
                )}
              </div>
            );
          })}
        </div>
        <div
          className={styles.tableBodySizer}
          style={{ height: virtualizer.getTotalSize() } as React.CSSProperties}
        >
          {virtualRows.map((virtualRow) => {
            const modelRow = rowModel[virtualRow.index];
            if (modelRow === undefined) {
              return null;
            }
            const row = modelRow.original;
            const selected = isSelected(row);
            const focused = focusedRowPath !== null && row.path === focusedRowPath;
            return (
              <div
                key={virtualRow.key}
                className={`${styles.tableRow} ${styles.tableBodyRow} ${selected ? styles.tableRowSelected : ''} ${focused ? styles.tableRowFocused : ''}`}
                role="row"
                aria-rowindex={virtualRow.index + 2}
                aria-selected={selected}
                tabIndex={0}
                data-testid="table-row"
                data-row-path={row.path}
                data-focused-row={focused ? 'true' : undefined}
                style={
                  {
                    transform: `translateY(${virtualRow.start}px)`,
                    gridTemplateColumns: template,
                  } as React.CSSProperties
                }
                onClick={() => selectRow(row)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    selectRow(row);
                  }
                }}
              >
                {visibleColumns.map((column) => (
                  <div key={column.key} className={styles.tableCell} role="gridcell">
                    <CellContent
                      row={row}
                      column={column}
                      issueCounts={issueCounts}
                      memberships={memberships}
                    />
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
      {loading ? (
        <p className={styles.tableNote} role="status" data-testid="table-loading">
          Reading a page from the worker…
        </p>
      ) : null}
      {loadingMore ? (
        <p className={styles.tableNote} role="status" data-testid="table-loading-more">
          Reading the next page…
        </p>
      ) : null}
      {!loading && rowModel.length === 0 && error === null ? (
        <p className={styles.tableNote} data-testid="table-empty">
          {total === 0 ? 'The document has no rows in this group.' : 'No rows match the filter.'}
        </p>
      ) : null}
      {createOpen && group.packageName === 'core' ? (
        <CreateObjectDialog group={group} onClose={() => setCreateOpen(false)} />
      ) : null}
    </div>
  );
}
