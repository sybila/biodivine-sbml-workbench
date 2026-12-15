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
 * `afterEditTransaction()` action below — task C4's edit handlers call it (the marked call site).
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
  Handle,
  Issue,
  OutlineResult,
  ParseResult,
  ReadListOptions,
  SearchMatch,
  Summary,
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
        });
        window.history.replaceState(null, '', formatHash({ view: 'overview' }));
        // The same automatic, debounced validation as the open path (spec section 8 F-VALIDATE.
        scheduleValidation();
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
    // Task C4 (spec section 9.1, row 9) implements the edit family. Its acceptance criterion
    // "an edit → validate → undo → redo cycle restores identical serialisations" and spec section
    // 8 F-VALIDATE ("Validation runs automatically after open and after each edit transaction,
    // debounced by 400 ms") require that EVERY successful edit transaction — including undo and
    // redo — calls this. Nothing else in the app does; until C4 lands, the only caller is the
    // open/newDocument path above.
    afterEditTransaction() {
      scheduleValidation();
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
