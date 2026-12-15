/**
 * The UI state store (workbench spec, sections 4.1 and 9.3; the state model documented in
 * `docs/ARCHITECTURE.md`).
 *
 * Zustand (spec section 4.2). The store holds what the UI shows — worker status, the open
 * document's summary, the navigator's outline and search results, the validation results tagged
 * with the revision they belong to, the issues panel's state (open flag, grouping, filters, the
 * active issue of the F8 navigation), the URL-hash route, the theme — and drives the supervisor
 * with intent-level requests. It never touches wasm and never sees a wasm object: everything
 * crossed the worker boundary as validated JSON.
 *
 * Validation runs automatically after open and after each edit transaction (spec section 8,
 * F-VALIDATE), debounced by 400 ms; results are tagged with the revision they were computed for
 * and results for a revision the UI has moved past are discarded (the stale-result discipline is
 * proven by `tests/storeValidation.test.ts`). The "after each edit transaction" trigger is the
 * `afterEditTransaction()` action below; task C4 part 1 (GC4A) wired it into `applyEditResult`,
 * the single funnel every edit/undo/redo answer passes through.
 */

import { create } from 'zustand';
import { WorkerSupervisor, type Incident, type WorkerStatus } from '../lib/supervisor';
import { fetchExample } from '../lib/examples';
import { parseHash, formatHash, sameRoute, type HashRoute } from '../lib/hashRoute';
import { parseManifest, type ManifestClass } from '../lib/manifest';
import type { LabelMode } from '../math/renderMath';
import {
  NO_FILTERS,
  routeOfIssue,
  visibleIndexedIssues,
  type IndexedIssue,
  type IssueFilters,
  type IssueGrouping,
  type Severity,
} from '../lib/issues';
import type {
  EditCreateItem,
  EditResult,
  Handle,
  Issue,
  OutlineResult,
  ParseResult,
  ReadListOptions,
  SearchMatch,
  Summary,
  WorkerRequest,
} from '../protocol/messages';

/** The open document as the UI sees it: the summary plus the revision and file name. */
export interface OpenDocumentState {
  fileName: string | null;
  revision: number;
  summary: Summary;
}

/** The debounce of the automatic validation (spec section 8, F-VALIDATE: "Validation runs
 *  automatically after open and after each edit transaction, debounced by 400 ms"). */
export const VALIDATION_DEBOUNCE_MS = 400;

/** A typed failure of a UI-initiated action that was *not* a worker crash (a parse error, a
 *  not-found, ...). Crashes surface as `Incident`s instead. */
export interface ActionError {
  kind: string;
  message: string;
}

/** The outcome of one edit-transaction action (task C4 part 1): the applied result, the typed
 *  refusal's message (the field or dialog shows it inline — the global error dialog is for the
 *  open path), or `null` for a crash/timeout (the supervisor recorded the incident and rolled
 *  back; the banner shows it). */
export type EditOutcome = { ok: true; result: EditResult } | { ok: false; message: string } | null;

/** The theme (spec section 7.2: dark mode required; the full settings view is task C9's F-SETTINGS).
 *  `system` follows the OS preference through CSS; the other two pin the document's theme. */
export type Theme = 'system' | 'light' | 'dark';

/** The largest file the workbench opens (spec section 8, F-OPEN: "Files up to 20 MB MUST open"). */
export const MAX_OPEN_BYTES = 20 * 1024 * 1024;

interface WorkbenchState {
  /** The worker lifecycle (spec section 4.5). */
  status: WorkerStatus;
  /** The most recent incident, for the banner (the "report a problem" dialog is task C9). */
  incident: Incident | null;
  /** The failure of the last open/new attempt, when it was a typed protocol error. */
  actionError: ActionError | null;
  /** The failure of the last automatic validation, when there was one. */
  validationError: string | null;
  document: OpenDocumentState | null;
  /** The issues of the document's current revision, or `null` when validation has not produced
   *  results for it yet. */
  issues: Issue[] | null;
  /** The revision `issues` belongs to (spec section 8, F-VALIDATE: stale results are discarded). */
  issuesRevision: number | null;
  /** `true` while a validation request is in flight (the status bar says so honestly). */
  validating: boolean;
  /** The issues panel (bottom drawer) is open (spec section 7.1: "a bottom drawer that can be
   *  toggled"). */
  issuesPanelOpen: boolean;
  /** The issues panel's grouping axis (spec section 8 F-VALIDATE: severity, rule or package). */
  issueGrouping: IssueGrouping;
  /** The issues panel's filters — all three axes at once ("filter by any of them"). */
  issueFilters: IssueFilters;
  /** The index, in the FULL issue list, of the issue the F8 navigation selected — the panel
   *  highlights and scrolls it into view. `null` when none is selected. */
  activeIssueIndex: number | null;
  /** `true` while an open/new request is in flight (the UI shows progress over 300 ms, section
   *  7.2). */
  busy: boolean;
  /** The navigator outline of the open document (task C1): groups with counts, the model's
   *  identity, notes and annotation statements, namespace declarations. */
  outline: OutlineResult | null;
  /** The identifier search results of the open document (spec section 7.1). */
  searchResults: SearchMatch[] | null;
  /** `true` when the search stopped at its cap (the UI says so honestly). */
  searchTruncated: boolean;
  /** The URL-hash route (spec section 7.2: selection is reflected in the hash). */
  route: HashRoute;
  /** The theme. */
  theme: Theme;
  /** Whether identifiers render by name or by id (spec section 7.2: "Names are preferred in
   *  labels when present, with the id as secondary text, and the user can switch this"; the
   *  formula renderer reads it for `ci` labels, spec section 8 F-MATH). Persisted locally
   *  (spec section 8 F-SETTINGS owns the full settings view; this is the one setting F-MATH
   *  needs already, decision D19). */
  labelMode: LabelMode;
  /** The section 5.5 manifest, deeply parsed (task C1B): the tables' columns and the inspector's
   *  form are generated from it. Loaded once per worker lifetime (the manifest is static). */
  manifest: ManifestClass[] | null;
  /** The manifest could not be read (a bindings shape drift — it fails loudly, spec §10.3). */
  manifestError: string | null;
  /** `true` when the open document has edits that were not saved (task C4 part 1, spec section 8
   *  F-EDIT: "The window title and tab show a dirty marker, and closing with unsaved changes asks
   *  for confirmation"). Reset by opening or creating a document; set by every successful edit
   *  transaction. */
  dirty: boolean;
  /** The snapshot history's state (spec section 4.6): the top bar's Undo/Redo buttons read it. */
  canUndo: boolean;
  canRedo: boolean;
  /** The number of snapshots the bounded history keeps (the diagnostics and the tests read it). */
  historyDepth: number;

  openExample(file: string): Promise<void>;
  openText(fileName: string | null, text: string): Promise<void>;
  /** Opens a `File` (the file picker, drag-and-drop): the 20 MB cap of spec section 8 F-OPEN is
   *  checked here, before the text is read. */
  openFile(file: File): Promise<void>;
  newDocument(): Promise<void>;
  dismissIncident(): void;
  dismissActionError(): void;
  /** Runs the identifier search; stale results (a newer query, or a document that moved on) are
   *  discarded. */
  search(query: string): Promise<void>;
  /** Navigates to a route by assigning the hash (a history entry: back and forward walk it). */
  navigate(route: HashRoute): void;
  setTheme(theme: Theme): void;
  setLabelMode(mode: LabelMode): void;
  /** Loads the manifest once (the App calls it on mount; a second call is a no-op). */
  loadManifest(): Promise<void>;
  /** One component-group page (spec section 4.3 `read.list`): the tables' only source — filter,
   *  sort and the typed column values all run worker-side, one request per page (§4.4). */
  fetchList(kind: string, options: ReadListOptions): Promise<ParseResult<'read.list'>>;
  /** One object's inspector data (spec section 4.3 `read.object`), addressed by handle, path or
   *  identifier. */
  fetchObject(target: {
    handle?: Handle;
    path?: string;
    sid?: string;
  }): Promise<ParseResult<'read.object'>>;
  /** One formula tree (spec section 4.3 `read.math`, task C3), addressed by handle or path with
   *  the field name the object's `mathFields` carry. */
  fetchMath(target: {
    handle?: Handle;
    path?: string;
    field: string;
  }): Promise<ParseResult<'read.math'>>;
  /** One element's raw XML (the inspector's collapsible raw view), by handle or path. */
  fetchRawXml(target: { handle?: Handle; path?: string }): Promise<ParseResult<'read.rawXml'>>;
  /** One attribute edit (spec section 8 F-EDIT; decision D23: the UI commits on blur/Enter/
   *  toggle — one call is one transaction and one history entry). Answers the outcome: the
   *  applied result, the refusal's message (shown inline by the field), or `null` for a crash. */
  setAttribute(
    target: { handle?: Handle; path?: string },
    name: string,
    value: string,
  ): Promise<EditOutcome>;
  /** Clears one attribute (the repair path's escape hatch and the "unset" of an optional one). */
  clearAttribute(target: { handle?: Handle; path?: string }, name: string): Promise<EditOutcome>;
  /** Creates one object; `items` carries its structured children (a reaction's reactants, its
   *  kinetic law) in the SAME transaction (spec section 4.6). */
  createObject(params: {
    parentHandle?: Handle;
    parentPath?: string;
    listName?: string | null;
    kind: string;
    namespaceUri?: string | null;
    initial?: Record<string, string>;
    items?: EditCreateItem[];
  }): Promise<EditOutcome>;
  /** Removes one element (the dangling-reference listing needs B2 — the dialog says so). */
  removeObject(target: { handle?: Handle; path?: string }): Promise<EditOutcome>;
  /** Duplicates one element with fresh ids (the references inside the clone still point at the
   *  originals until the C6 rename refactoring; the UI says so). */
  duplicateObject(target: { handle?: Handle; path?: string }): Promise<EditOutcome>;
  /** Moves one element within its parent (the reorder UI is C10's P2). */
  moveObject(target: { handle?: Handle; path?: string }, newIndex: number): Promise<EditOutcome>;
  /** Undo / redo (spec section 4.6): re-parse the previous/next snapshot. A no-op at the ends of
   *  the history is clean (the worker answers the unchanged state). */
  undo(): Promise<void>;
  redo(): Promise<void>;
  /** Refreshes the history state (the top bar's buttons read it). */
  refreshHistory(): Promise<void>;
  /** Runs the validation NOW, bypassing the debounce (the top bar's Validate button, spec section
   *  7.1). Automatic runs are scheduled with `scheduleValidation()`. */
  validateNow(): Promise<void>;
  /** Schedules the automatic validation, debounced by 400 ms (spec section 8 F-VALIDATE). Called
   *  after open and — once task C4's edits exist — after every edit transaction. */
  scheduleValidation(): void;
  /** The clearly marked hook task C4 must call after EVERY successful edit transaction, so the
   *  validation re-runs automatically (spec section 8 F-VALIDATE: "after open and after each edit
   *  transaction, debounced by 400 ms"). Until C4 lands, nothing calls it except the open path. */
  afterEditTransaction(): void;
  toggleIssuesPanel(open?: boolean): void;
  setIssueGrouping(grouping: IssueGrouping): void;
  /** Sets one filter axis; passing `null`/`true` restores "all". */
  setIssueSeverityFilter(severity: Severity, on: boolean): void;
  setIssueRuleFilter(rule: string | null): void;
  setIssuePackageFilter(pkg: string | null): void;
  clearIssueFilters(): void;
  /** The F8 navigation (spec section 7.2): selects the next issue in the panel's visible order,
   *  wrapping around, and navigates to its element so the inspector and the table follow. */
  nextIssue(): void;
  /** Selects one issue (by its index in the full list): highlights it in the panel and navigates
   *  to its element. */
  selectIssue(index: number): void;
}

/** The store's `set`, reachable from the supervisor hooks created before the store exists. */
let setStore: ((partial: Partial<WorkbenchState>) => void) | null = null;

/** The single supervisor instance of the app (one worker per tab, spec section 4.1). */
export const supervisor = new WorkerSupervisor({
  onStatus: (status) => setStore?.({ status }),
  onIncident: (incident) => setStore?.({ incident }),
});

/** The current route, read from the URL (the store is browser-only: the hash is its input). */
function currentRoute(): HashRoute {
  return parseHash(window.location.hash);
}

/** The localStorage key of the label-mode setting. The full settings view (spec section 8
 *  F-SETTINGS) is task C9's; this is the one setting F-MATH needs already (decision D19). */
const LABEL_MODE_KEY = 'sbml-workbench:label-mode';

function initialLabelMode(): LabelMode {
  try {
    return window.localStorage.getItem(LABEL_MODE_KEY) === 'id' ? 'id' : 'name';
  } catch {
    return 'name';
  }
}

export const useWorkbench = create<WorkbenchState>((set, get) => {
  setStore = set;

  /** Bumped by every search call: an answer from an older generation is dropped (the queries can
   *  arrive out of order, and only the newest one may write the results). */
  let searchGeneration = 0;

  /** The pending debounced validation timer (spec section 8 F-VALIDATE: the debounce is 400 ms). */
  let validationTimer: ReturnType<typeof setTimeout> | null = null;

  /** Validates the current document and stores the results only if the revision did not move.
   *  The revision tag is the stale-result discipline of spec section 8 F-VALIDATE: a response that
   *  arrives after the document moved on (a second open, or C4's future edits) is dropped, and
   *  `tests/storeValidation.test.ts` pins that behaviour. */
  async function validateCurrent(): Promise<void> {
    const before = get().document;
    if (before === null) {
      return;
    }
    const requestedRevision = before.revision;
    set({ validating: true });
    try {
      const result = await supervisor.request({ requestId: '', type: 'validate' });
      // Stale-result discipline: the document may have moved on while the request was in flight.
      if (get().document?.revision !== requestedRevision) {
        return;
      }
      if (!result.ok) {
        set({
          issues: null,
          issuesRevision: null,
          validationError: result.error.message,
          validating: false,
        });
        return;
      }
      set({
        issues: result.result.issues,
        issuesRevision: result.result.revision,
        validationError: null,
        validating: false,
        // The panel's selection is an index into the issue list; a new list invalidates it.
        activeIssueIndex: null,
      });
    } catch {
      // A crash or timeout: the supervisor recorded the incident and rolled back; nothing to do.
      if (get().document?.revision === requestedRevision) {
        set({ validating: false });
      }
    }
  }

  /** Schedules the automatic validation, debounced by 400 ms (spec section 8 F-VALIDATE). */
  function scheduleValidation(): void {
    if (validationTimer !== null) {
      clearTimeout(validationTimer);
    }
    validationTimer = setTimeout(() => {
      validationTimer = null;
      void validateCurrent();
    }, VALIDATION_DEBOUNCE_MS);
  }

  /** Loads the navigator outline of the current document (task C1). */
  async function loadOutline(): Promise<void> {
    const before = get().document;
    if (before === null) {
      return;
    }
    const requestedRevision = before.revision;
    try {
      const result = await supervisor.request({ requestId: '', type: 'read.outline' });
      if (!result.ok) {
        return; // the navigator stays empty; the overview still works from the summary
      }
      if (get().document?.revision !== requestedRevision) {
        return;
      }
      set({ outline: result.result });
    } catch {
      // Crash or timeout: the supervisor recorded the incident.
    }
  }

  /* ---- The edit transactions (task C4 part 1; spec sections 4.3, 4.6 and 8 F-EDIT) ---------- */

  /** Refreshes the navigator outline and the model summary after an edit transaction: the counts
   *  the navigator and the overview show belong to the revision BEFORE the edit. Revision-guarded
   *  like every other read (the stale-result discipline of spec section 8 F-VALIDATE). */
  async function refreshDocumentFacts(requestedRevision: number): Promise<void> {
    try {
      const [summaryResult, outlineResult] = await Promise.all([
        supervisor.request({ requestId: '', type: 'read.summary' }),
        supervisor.request({ requestId: '', type: 'read.outline' }),
      ]);
      const doc = get().document;
      if (doc === null || doc.revision !== requestedRevision) {
        return;
      }
      if (summaryResult.ok) {
        set({ document: { ...doc, summary: summaryResult.result.summary } });
      }
      if (outlineResult.ok) {
        set({ outline: outlineResult.result });
      }
    } catch {
      // Crash or timeout: the supervisor recorded the incident.
    }
  }

  /** The stale-handle resilience of the advisor's condition for C4: after a transaction, a
   *  selection that names an object the document no longer has (deleted, or renamed by an `id`
   *  edit) must not strand the UI — the route lands on the overview (a replace: the dead object
   *  is not a place "back" should walk into). A selection that still resolves is untouched. */
  async function ensureSelectionStillResolves(): Promise<void> {
    const route = get().route;
    if (route.view !== 'object' && route.view !== 'objectByPath') {
      return;
    }
    const target = route.view === 'object' ? { sid: route.id } : { path: route.path };
    try {
      const result = await supervisor.request({ requestId: '', type: 'read.object', ...target });
      if (get().route !== route) {
        return; // the user navigated while the probe was in flight
      }
      if (!result.ok) {
        window.history.replaceState(null, '', formatHash({ view: 'overview' }));
        set({ route: { view: 'overview' } });
      }
    } catch {
      // Crash or timeout: the supervisor recorded the incident.
    }
  }

  /** Applies the result of ONE successful edit transaction (including undo/redo): the revision
   *  moves, the dirty marker sets (only when the transaction actually moved the document — a
   *  no-op undo at the history's end changes nothing), the history state updates, the document
   *  facts refresh, and the marked F-VALIDATE hook fires. */
  function applyEditResult(result: EditResult): void {
    const doc = get().document;
    if (doc === null) {
      return;
    }
    const moved = doc.revision !== result.revision;
    set({
      document: { ...doc, revision: result.revision },
      canUndo: result.canUndo,
      canRedo: result.canRedo,
      historyDepth: result.historyDepth,
      ...(moved ? { dirty: true } : {}),
    });
    if (!moved) {
      return; // a clean no-op (undo past the oldest kept entry): nothing to refresh
    }
    void refreshDocumentFacts(result.revision);
    // The marked hook (spec section 8 F-VALIDATE: "after each edit transaction, debounced by
    // 400 ms") — every transaction, undo and redo included.
    get().afterEditTransaction();
    void ensureSelectionStillResolves();
  }

  /** Sends one transactional request (an edit or an undo/redo) and applies its result; a typed
   *  refusal lands in `actionError` and the UI keeps its state (nothing moved). The union is
   *  written out because `Extract<WorkerRequest, {type: R}>` with a generic `R` infers badly;
   *  with the concrete union, `supervisor.request` infers `ParseResult` over the union and every
   *  member maps to `EditResult` in `ResultTypeMap`. */
  async function editRequest(
    request: Extract<
      WorkerRequest,
      {
        type:
          | 'edit.setAttribute'
          | 'edit.clearAttribute'
          | 'edit.create'
          | 'edit.remove'
          | 'edit.duplicate'
          | 'edit.move'
          | 'history.undo'
          | 'history.redo';
      }
    >,
  ): Promise<EditOutcome> {
    try {
      const result = await supervisor.request(request);
      if (!result.ok) {
        // The refusal goes back to the caller (the field or dialog shows it inline); the global
        // error dialog stays the open path's.
        return { ok: false, message: result.error.message };
      }
      applyEditResult(result.result);
      return { ok: true, result: result.result };
    } catch {
      // Crash or timeout: the supervisor recorded the incident and rolled back.
      return null;
    }
  }

  async function openDocument(fileName: string | null, text: string): Promise<void> {
    set({
      busy: true,
      actionError: null,
      validationError: null,
      outline: null,
      searchResults: null,
      searchTruncated: false,
      issues: null,
      issuesRevision: null,
      validating: false,
      activeIssueIndex: null,
      // A freshly opened document is clean and its history starts at the baseline (spec section
      // 4.6; the task C4 part 1 dirty marker).
      dirty: false,
      canUndo: false,
      canRedo: false,
      historyDepth: 0,
    });
    try {
      const result = await supervisor.request({
        requestId: '',
        type: 'session.open',
        text,
        fileName,
      });
      if (!result.ok) {
        set({
          actionError: { kind: result.error.kind, message: result.error.message },
          busy: false,
        });
        return;
      }
      set({
        document: {
          fileName,
          revision: result.result.revision,
          summary: result.result.summary,
        },
        issues: null,
        issuesRevision: null,
        busy: false,
        historyDepth: 1,
      });
      // The route of the *previous* document does not carry over: land on the overview. A
      // replace, not an assign — opening a document must not add a history entry that "back"
      // would walk into (the selection routes do; decision D8).
      window.history.replaceState(null, '', formatHash({ view: 'overview' }));
      set({ route: { view: 'overview' } });
      // Validation runs automatically after open (spec section 8 F-VALIDATE), debounced by
      // 400 ms; the debounce also means a second open supersedes a validation still in flight —
      // its answer is then dropped by the revision check above.
      scheduleValidation();
      void loadOutline();
    } catch {
      // Crash or timeout: incident recorded, rollback done; the banner shows it.
      set({ busy: false });
    }
  }

  return {
    status: supervisor.status,
    incident: null,
    actionError: null,
    validationError: null,
    document: null,
    issues: null,
    issuesRevision: null,
    validating: false,
    issuesPanelOpen: false,
    issueGrouping: 'severity',
    issueFilters: NO_FILTERS,
    activeIssueIndex: null,
    busy: false,
    outline: null,
    searchResults: null,
    searchTruncated: false,
    route: typeof window === 'undefined' ? { view: 'welcome' } : currentRoute(),
    theme: 'system',
    labelMode: typeof window === 'undefined' ? 'name' : initialLabelMode(),
    manifest: null,
    manifestError: null,
    dirty: false,
    canUndo: false,
    canRedo: false,
    historyDepth: 0,

    async openExample(file) {
      set({ busy: true, actionError: null });
      let text: string;
      try {
        text = await fetchExample(file);
      } catch (error) {
        set({
          busy: false,
          actionError: {
            kind: 'internal',
            message: error instanceof Error ? error.message : String(error),
          },
        });
        return;
      }
      await openDocument(file, text);
    },

    async openText(fileName, text) {
      await openDocument(fileName, text);
    },

    async openFile(file) {
      if (file.size > MAX_OPEN_BYTES) {
        set({
          actionError: {
            kind: 'invalidRequest',
            message:
              `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB — the workbench ` +
              `opens files up to 20 MB (spec section 8, F-OPEN).`,
          },
        });
        return;
      }
      let text: string;
      try {
        text = await file.text();
      } catch (error) {
        set({
          actionError: {
            kind: 'internal',
            message: error instanceof Error ? error.message : String(error),
          },
        });
        return;
      }
      await openDocument(file.name, text);
    },

    async newDocument() {
      set({
        busy: true,
        actionError: null,
        validationError: null,
        outline: null,
        searchResults: null,
        searchTruncated: false,
        issues: null,
        issuesRevision: null,
        validating: false,
        activeIssueIndex: null,
        // A new document is clean (it has no unsaved EDITS yet — it is unsaved by nature, but the
        // dirty marker guards against losing WORK, and there is none yet) and its history starts
        // at the baseline.
        dirty: false,
        canUndo: false,
        canRedo: false,
        historyDepth: 0,
      });
      try {
        const result = await supervisor.request({ requestId: '', type: 'session.newDocument' });
        if (!result.ok) {
          set({
            actionError: { kind: result.error.kind, message: result.error.message },
            busy: false,
          });
          return;
        }
        set({
          document: {
            fileName: null,
            revision: result.result.revision,
            summary: result.result.summary,
          },
          issues: null,
          issuesRevision: null,
          busy: false,
          route: { view: 'overview' },
          historyDepth: 1,
        });
        window.history.replaceState(null, '', formatHash({ view: 'overview' }));
        // The same automatic, debounced validation as the open path (spec section 8 F-VALIDATE.
        scheduleValidation();
        // And the same navigator outline load as the open path: without it the navigator and the
        // group tables stay on "Reading the document structure…" forever for a NEW document (the
        // blank model has groups — compartments — the outline must describe them; found by the
        // C4 editing e2e, the first test to drive a table on a blank document).
        void loadOutline();
      } catch {
        set({ busy: false });
      }
    },

    dismissIncident() {
      set({ incident: null });
    },

    dismissActionError() {
      set({ actionError: null });
    },

    async search(query) {
      const document = get().document;
      const generation = ++searchGeneration;
      if (document === null || query.trim().length === 0) {
        set({ searchResults: null, searchTruncated: false });
        return;
      }
      const requestedRevision = document.revision;
      try {
        const result = await supervisor.request({
          requestId: '',
          type: 'read.search',
          query,
          limit: 100,
        });
        if (!result.ok) {
          set({ searchResults: null, searchTruncated: false });
          return;
        }
        // Stale-result discipline: a newer search (generation moved on) or a document that moved
        // on wins, and this answer is dropped.
        if (generation !== searchGeneration) {
          return;
        }
        if (get().document?.revision !== requestedRevision) {
          return;
        }
        set({
          searchResults: result.result.matches,
          searchTruncated: result.result.truncated,
        });
      } catch {
        // Crash or timeout: the supervisor recorded the incident.
      }
    },

    navigate(route) {
      if (sameRoute(get().route, route)) {
        return;
      }
      // Assigning the hash pushes a history entry, so back and forward walk the session's
      // navigation (spec section 7.2). The hashchange listener updates the store.
      window.location.hash = formatHash(route);
    },

    setTheme(theme) {
      set({ theme });
    },

    setLabelMode(mode) {
      set({ labelMode: mode });
      try {
        window.localStorage.setItem(LABEL_MODE_KEY, mode);
      } catch {
        // A browser that refuses localStorage (private mode, quota): the setting still applies
        // for this session.
      }
    },

    async loadManifest() {
      if (get().manifest !== null || get().manifestError !== null) {
        return; // loaded (or failed) already; the manifest is static for the worker's lifetime
      }
      try {
        const result = await supervisor.request({ requestId: '', type: 'read.manifest' });
        if (!result.ok) {
          set({ manifestError: result.error.message });
          return;
        }
        // The protocol validated the records structurally; the deep parse fails loudly on a
        // shape drift (lib/manifest.ts) — a bindings bug must surface, not render garbage.
        set({ manifest: parseManifest(result.result.manifest) });
      } catch {
        // A crash or timeout: the supervisor recorded the incident.
        set({ manifestError: 'the manifest request failed (worker incident)' });
      }
    },

    async fetchList(kind, options) {
      return supervisor.request({ requestId: '', type: 'read.list', kind, options });
    },

    async fetchObject(target) {
      return supervisor.request({
        requestId: '',
        type: 'read.object',
        ...target,
      });
    },

    async fetchMath(target) {
      return supervisor.request({
        requestId: '',
        type: 'read.math',
        ...target,
      });
    },

    async fetchRawXml(target) {
      return supervisor.request({ requestId: '', type: 'read.rawXml', ...target });
    },

    async validateNow() {
      if (validationTimer !== null) {
        clearTimeout(validationTimer);
        validationTimer = null;
      }
      await validateCurrent();
    },

    scheduleValidation() {
      scheduleValidation();
    },

    // ── TASK C4 HOOK ─────────────────────────────────────────────────────────────────────────
    // The hook task C4 (part 1, GC4A) was required to call after EVERY successful edit
    // transaction, including undo and redo (spec section 8 F-VALIDATE: "after each edit
    // transaction, debounced by 400 ms"). It is now called from `applyEditResult` above — the
    // single funnel every edit/undo/redo answer passes through — and from nothing else; the open
    // and newDocument paths schedule the validation directly.
    afterEditTransaction() {
      scheduleValidation();
    },

    async setAttribute(target, name, value) {
      return editRequest({
        requestId: '',
        type: 'edit.setAttribute',
        ...target,
        name,
        value,
      });
    },

    async clearAttribute(target, name) {
      return editRequest({ requestId: '', type: 'edit.clearAttribute', ...target, name });
    },

    async createObject(params) {
      return editRequest({ requestId: '', type: 'edit.create', ...params });
    },

    async removeObject(target) {
      return editRequest({ requestId: '', type: 'edit.remove', ...target });
    },

    async duplicateObject(target) {
      return editRequest({ requestId: '', type: 'edit.duplicate', ...target });
    },

    async moveObject(target, newIndex) {
      return editRequest({ requestId: '', type: 'edit.move', ...target, newIndex });
    },

    async undo() {
      await editRequest({ requestId: '', type: 'history.undo' });
    },

    async redo() {
      await editRequest({ requestId: '', type: 'history.redo' });
    },

    async refreshHistory() {
      try {
        const result = await supervisor.request({ requestId: '', type: 'history.state' });
        if (!result.ok) {
          return;
        }
        set({
          canUndo: result.result.canUndo,
          canRedo: result.result.canRedo,
          historyDepth: result.result.depth,
        });
      } catch {
        // Crash or timeout: the supervisor recorded the incident.
      }
    },

    toggleIssuesPanel(open) {
      const next = open ?? !get().issuesPanelOpen;
      set({ issuesPanelOpen: next });
    },

    setIssueGrouping(grouping) {
      set({ issueGrouping: grouping });
    },

    setIssueSeverityFilter(severity, on) {
      const severities = { ...get().issueFilters.severities, [severity]: on };
      set({ issueFilters: { ...get().issueFilters, severities } });
    },

    setIssueRuleFilter(rule) {
      set({ issueFilters: { ...get().issueFilters, rule } });
    },

    setIssuePackageFilter(pkg) {
      set({ issueFilters: { ...get().issueFilters, pkg } });
    },

    clearIssueFilters() {
      set({ issueFilters: NO_FILTERS });
    },

    selectIssue(index) {
      const issues = get().issues;
      if (issues === null || index < 0 || index >= issues.length) {
        return;
      }
      set({ activeIssueIndex: index });
      // The element link (spec section 8 F-VALIDATE): the inspector and the table follow the
      // selection through the hash route (decision D8/D15).
      get().navigate(routeOfIssue(issues[index] as Issue));
    },

    nextIssue() {
      const { issues, issueFilters, issueGrouping, activeIssueIndex } = get();
      if (issues === null) {
        return;
      }
      const visible = visibleIndexedIssues(issues, issueFilters, issueGrouping);
      if (visible.length === 0) {
        return;
      }
      const current = visible.findIndex((entry) => entry.index === activeIssueIndex);
      const next = visible[(current + 1) % visible.length] as IndexedIssue;
      // F8 opens the drawer too: the navigation is only visible where the issues are listed.
      set({ issuesPanelOpen: true });
      get().selectIssue(next.index);
    },
  };
});

/* The hashchange listener: the back and forward buttons drive the store from the URL. Installed
 * once, for the life of the page (the store is a module singleton). */
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => {
    setStore?.({ route: currentRoute() });
  });
}

/* -------------------------------------------------------------------------------------------- */
/* The developer-console handle (a READ-ONLY subset of spec section 8 F-SHOWCASE's               */
/* `window.sbmlWorkbench`, landed with task C4 part 1): a documented async proxy for experimenting */
/* from devtools — and the serialisation oracle the editing e2e needs ("the serialisation matches */
/* at each step"). Read-only: it can look, it cannot edit; the edit surface is the protocol.     */
/* -------------------------------------------------------------------------------------------- */

/** The read-only console proxy (P2 feature, partial implementation — the rest joins C9/C10). */
export interface WorkbenchConsoleHandle {
  /** The live document's serialisation (the same string the snapshot history stores), or a
   *  rejection when no document is open. */
  serialize(): Promise<string>;
  /** The snapshot history's state (spec section 4.6). */
  historyState(): Promise<{
    revision: number;
    canUndo: boolean;
    canRedo: boolean;
    depth: number;
  }>;
}

declare global {
  interface Window {
    sbmlWorkbench?: WorkbenchConsoleHandle;
  }
}

if (typeof window !== 'undefined') {
  window.sbmlWorkbench = {
    async serialize() {
      const result = await supervisor.request({ requestId: '', type: 'session.serialize' });
      if (!result.ok) {
        throw new Error(result.error.message);
      }
      return result.result.xml;
    },
    async historyState() {
      const result = await supervisor.request({ requestId: '', type: 'history.state' });
      if (!result.ok) {
        throw new Error(result.error.message);
      }
      return result.result;
    },
  };
}
