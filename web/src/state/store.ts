/**
 * The UI state store (workbench spec, sections 4.1 and 9.3; the state model documented in
 * `docs/ARCHITECTURE.md`).
 *
 * Zustand (spec section 4.2). The store holds what the UI shows — worker status, the open
 * document's summary, the navigator's outline and search results, the validation results tagged
 * with the revision they belong to, the URL-hash route, the theme — and drives the supervisor
 * with intent-level requests. It never touches wasm and never sees a wasm object: everything
 * crossed the worker boundary as validated JSON.
 *
 * Validation runs automatically after open (spec section 8, F-VALIDATE: the debounce is C2's;
 * the revision tagging is already here — results for a revision the UI has moved past are
 * discarded).
 */

import { create } from 'zustand';
import { WorkerSupervisor, type Incident, type WorkerStatus } from '../lib/supervisor';
import { fetchExample } from '../lib/examples';
import { parseHash, formatHash, sameRoute, type HashRoute } from '../lib/hashRoute';
import { parseManifest, type ManifestClass } from '../lib/manifest';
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
  /** One element's raw XML (the inspector's collapsible raw view), by handle or path. */
  fetchRawXml(target: { handle?: Handle; path?: string }): Promise<ParseResult<'read.rawXml'>>;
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

export const useWorkbench = create<WorkbenchState>((set, get) => {
  setStore = set;

  /** Bumped by every search call: an answer from an older generation is dropped (the queries can
   *  arrive out of order, and only the newest one may write the results). */
  let searchGeneration = 0;

  /** Validates the current document and stores the results only if the revision did not move. */
  async function validateCurrent(): Promise<void> {
    const before = get().document;
    if (before === null) {
      return;
    }
    const requestedRevision = before.revision;
    try {
      const result = await supervisor.request({ requestId: '', type: 'validate' });
      if (!result.ok) {
        set({ issues: null, issuesRevision: null, validationError: result.error.message });
        return;
      }
      // Stale-result discipline (spec section 8, F-VALIDATE): the document may have moved on.
      if (get().document?.revision !== requestedRevision) {
        return;
      }
      set({
        issues: result.result.issues,
        issuesRevision: result.result.revision,
        validationError: null,
      });
    } catch {
      // A crash or timeout: the supervisor recorded the incident and rolled back; nothing to do.
    }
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
      void validateCurrent();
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
    busy: false,
    outline: null,
    searchResults: null,
    searchTruncated: false,
    route: typeof window === 'undefined' ? { view: 'welcome' } : currentRoute(),
    theme: 'system',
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
        void validateCurrent();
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

    async fetchRawXml(target) {
      return supervisor.request({ requestId: '', type: 'read.rawXml', ...target });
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
