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
import { downloadBlobFile, downloadTextFile, safeDocumentBaseName } from '../lib/download';
import { getGraphExporter } from '../lib/graphExport';
import { CURRENCY_METABOLITES_DEFAULT } from '../lib/networkGraph';
import {
  hasSeenSaveNotice,
  markSaveNoticeSeen,
  saveDocumentXml,
  saveFileNameFor,
} from '../lib/saveFile';
import { groupMemberships } from '../lib/groupsWalk';
import {
  createWorkbenchConsoleHandle,
  type ConsoleRequestOutcome,
  type WorkbenchConsoleHandle,
} from '../lib/consoleProxy';
import {
  SHARE_FILE_NAME,
  createShareLink,
  isShareFragment,
  readShareFragment,
  type ShareOutcome,
} from '../lib/shareLink';
import { WALKTHROUGH_EXAMPLE_FILE } from '../lib/walkthrough';
import {
  createIndexedDbBackend,
  createLocalData,
  createUnavailableBackend,
  UNTITLED_FILE_NAME,
  type AutosaveRecord,
  type LocalData,
  type RecentFileRecord,
} from '../lib/localStore';
import {
  collectTableRows,
  tableRowsToCsv,
  valueColumnKeysOf,
  TABLE_EXPORT_ROW_CAP,
} from '../lib/tableExport';
import {
  NO_FILTERS,
  issueCountsByRowPath,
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
  ListResult,
  OutlineResult,
  ParseResult,
  ReadListOptions,
  SaveLayoutNodePosition,
  SearchMatch,
  Summary,
  WorkerError,
  WorkerRequest,
} from '../protocol/messages';

/** The open document as the UI sees it: the summary plus the revision and file name. */
export interface OpenDocumentState {
  fileName: string | null;
  revision: number;
  summary: Summary;
  /** The filename a save suggests (task C4 part 2, F-SAVE): the name the open path remembered —
   *  the file picker and the gallery remember it, drag-and-drop and paste do not (decision D27) —
   *  or `null`, which saves as `model.xml`. */
  saveFileName: string | null;
}

/** The query state of the component table currently on screen (task C4 part 2): published by
 *  GroupTableView so the Export menu can offer "current table, current filter" without the menu
 *  reaching into the table's internals. `columns` are the visible column keys in display order. */
export interface ActiveTableView {
  listName: string;
  itemKind: string;
  /** The applied (debounced) filter, '' when none. */
  filter: string;
  sort: { by: string; direction: 'asc' | 'desc' };
  columns: string[];
}

/** The DEFAULT debounce of the automatic validation (spec section 8, F-VALIDATE: "Validation
 *  runs automatically after open and after each edit transaction, debounced by 400 ms"). The
 *  setting is user-adjustable within the clamp below (spec section 8 F-SETTINGS, task C9); this
 *  constant stays the default the settings view offers and the tests pin. */
export const VALIDATION_DEBOUNCE_MS = 400;

/** The validation-debounce setting's bounds (task C9, F-SETTINGS): below ~100 ms the debounce
 *  stops being a debounce on fast machines, above 2 s the validation lags visibly behind the
 *  edit — a pathological configuration the settings view refuses (the input clamps). */
export const VALIDATION_DEBOUNCE_MIN_MS = 100;
export const VALIDATION_DEBOUNCE_MAX_MS = 2000;

/** A typed failure of a UI-initiated action that was *not* a worker crash (a parse error, a
 *  not-found, ...). Crashes surface as `Incident`s instead. */
export interface ActionError {
  kind: string;
  message: string;
}

/** The outcome of one edit-transaction action (task C4 part 1): the applied result, the typed
 *  refusal's message (the field or dialog shows it inline — the global error dialog is for the
 *  open path), or `null` for a crash/timeout (the supervisor recorded the incident and rolled
 *  back; the banner shows it). The refusal also carries the protocol's `WorkerError` (task C6):
 *  the rename dialog branches on its structured `detail` (the A4 bridge's `rename` marker),
 *  never on the message text. */
export type EditOutcome =
  { ok: true; result: EditResult } | { ok: false; message: string; error?: WorkerError } | null;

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
  /** The autosave record waiting to be offered (spec section 4.6 / F-PERSIST, task C9): the last
   *  good serialisation of a previous session's work, read from IndexedDB on mount. `null` when
   *  nothing is stored or the user dismissed the prompt (the record itself stays until a
   *  successful save or an explicit discard). */
  restoreCandidate: AutosaveRecord | null;
  /** The recent-files list (spec section 8 F-PERSIST, task C9): up to 10 entries, newest first,
   *  loaded from IndexedDB (the File menu reads it; {@link refreshRecentFiles} reloads). */
  recentFiles: RecentFileRecord[];
  /** The settings dialog (spec section 8 F-SETTINGS, task C9) is open. */
  settingsOpen: boolean;
  /** Automatic validation is on (spec section 8 F-SETTINGS): the automatic runs (after open and
   *  after each edit transaction) are scheduled only while it is `true`; the top bar's Validate
   *  button always works — turning the setting off never hides a way to check. */
  validationEnabled: boolean;
  /** The debounce of the automatic validation, in milliseconds (spec section 8 F-SETTINGS);
   *  clamped to [{@link VALIDATION_DEBOUNCE_MIN_MS}, {@link VALIDATION_DEBOUNCE_MAX_MS}]. */
  validationDebounceMs: number;
  /** Whether identifiers render by name or by id (spec section 7.2: "Names are preferred in
   *  labels when present, with the id as secondary text, and the user can switch this"; the
   *  formula renderer reads it for `ci` labels, spec section 8 F-MATH). Persisted locally
   *  (spec section 8 F-SETTINGS owns the full settings view; this is the one setting F-MATH
   *  needs already, decision D19). */
  labelMode: LabelMode;
  /** The currency-metabolite identifiers of the F-NET filter (task C7): editable and persisted
   *  locally (the labelMode pattern, decision D19; the persistence choice is recorded in D38 —
   *  task C9's settings view surfaces it). Matching is exact against species `id`s. */
  currencyMetabolites: string[];
  /** The network graph's selected node (task C7): set by a component-list row click in the
   *  network view (the highlight-without-navigate path, decision D38) and by a graph-node click
   *  (which also navigates to the object). `null` when nothing is selected. */
  graphSelection: string | null;
  /** The section 5.5 manifest, deeply parsed (task C1B): the tables' columns and the inspector's
   *  form are generated from it. Loaded once per worker lifetime (the manifest is static). */
  manifest: ManifestClass[] | null;
  /** The manifest could not be read (a bindings shape drift — it fails loudly, spec §10.3). */
  manifestError: string | null;
  /** `true` when the open document has edits that were not saved (task C4 part 1, spec section 8
   *  F-EDIT: "The window title and tab show a dirty marker, and closing with unsaved changes asks
   *  for confirmation"). Reset by opening or creating a document; set by every successful edit
   *  transaction. Cleared by a successful save (task C4 part 2). */
  dirty: boolean;
  /** The snapshot history's state (spec section 4.6): the top bar's Undo/Redo buttons read it. */
  canUndo: boolean;
  canRedo: boolean;
  /** The number of snapshots the bounded history keeps (the diagnostics and the tests read it). */
  historyDepth: number;
  /** The formatting-change notice of spec section 8 F-SAVE is open: "The first time per session, a
   *  notice explains that the formatting inside tags may change (attribute order, line breaks
   *  inside tags) while the content is preserved." The notice is shown BEFORE the first save of a
   *  tab session (sessionStorage flag — decision D27); confirming it performs the save. */
  saveNoticeOpen: boolean;
  /** `true` while a save is in flight (the File System Access picker may be open). */
  saving: boolean;
  /** The failure of the last save, when there was one (a typed serialize failure or a failed
   *  write) — shown as a dismissible banner, never as a crash. */
  saveError: string | null;
  /** An honest notice about the last export (task C4 part 2): currently the table CSV export's
   *  truncation report (decision D28) — a truncated export is never silent. */
  exportNotice: string | null;
  /** The query state of the table currently on screen, published by GroupTableView (task C4 part
   *  2): the Export menu's "current table, current filter" reads it. `null` when no table is
   *  mounted. */
  activeTable: ActiveTableView | null;

  openExample(file: string): Promise<void>;
  openText(fileName: string | null, text: string): Promise<void>;
  /** Opens a `File` (the file picker, drag-and-drop): the 20 MB cap of spec section 8 F-OPEN is
   *  checked here, before the text is read. `source` says which open path it came from — only
   *  `'picker'` remembers the file's name as a save target (decision D27); `'drop'` saves as
   *  `model.xml`. */
  openFile(file: File, source: 'picker' | 'drop'): Promise<void>;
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
  /** Reads the autosave record from IndexedDB and, when one exists, offers it (spec section
   *  4.6: "On start the app offers to restore unsaved work"). Called once on mount. */
  checkForRestore(): Promise<void>;
  /** Restores the offered autosave: opens its snapshot as the document (the work continues;
   *  the record stays until a successful save clears it — the work is still unsaved). */
  restoreAutosave(): Promise<void>;
  /** Discards the offered autosave (the record is deleted — the unsaved work is gone). */
  discardRestore(): Promise<void>;
  /** Dismisses the prompt WITHOUT discarding: the record stays, and the next start offers it
   *  again (the work is still unsaved; the prompt is honest about that). */
  dismissRestore(): void;
  /** (Re)loads the recent-files list (the File menu calls it when it opens). */
  refreshRecentFiles(): Promise<void>;
  /** Reopens a recent file from its stored snapshot. An entry without a snapshot (too large,
   *  decision D45) is refused honestly. */
  openRecentFile(record: RecentFileRecord): Promise<void>;
  /** Empties the recent-files list (spec section 8 F-PERSIST: "the user can clear it"). */
  clearRecentFilesList(): Promise<void>;
  /** Opens or closes the settings dialog. */
  setSettingsOpen(open: boolean): void;
  /** The repair walkthrough's side panel is open (task C9 part 2, spec section 8 F-SHOWCASE).
   *  It opens automatically when the walkthrough example ("Fix a broken model") is opened and
   *  closes on every other document; the chip re-opens it while the example is open. */
  walkthroughOpen: boolean;
  /** Opens or closes the walkthrough panel (the chip and the close button drive it). */
  setWalkthroughOpen(open: boolean): void;
  /** Turns the automatic validation on or off (spec section 8 F-SETTINGS); persisted. */
  setValidationEnabled(enabled: boolean): void;
  /** Sets the validation debounce in milliseconds, clamped to the sane range; persisted. */
  setValidationDebounceMs(ms: number): void;
  /** "Clearing local data" (spec section 8 F-SETTINGS): wipes the IndexedDB stores (autosave,
   *  recent files) and every `sbml-workbench:` localStorage key, and resets the in-memory
   *  settings to their defaults. */
  clearAllLocalData(): Promise<void>;
  /** Replaces the currency-metabolite list (task C7, F-NET): normalised (trimmed, de-blanked,
   *  de-duplicated, order kept) and persisted for the next session. */
  setCurrencyMetabolites(list: readonly string[]): void;
  /** Restores the spec section 8 F-NET default list (H2O, ATP, ADP, NAD(P)(H), H+, Pi — the
   *  `NAD(P)(H)` expansion lives in `lib/networkGraph.ts`). */
  resetCurrencyMetabolites(): void;
  /** Sets or clears the network graph's selection (task C7). */
  setGraphSelection(nodeId: string | null): void;
  /** The stored layout of the open document (task C7, `read.layout`): the network view's "Use
   *  model layout" and the layout-drawing view read it. A document without layout content answers
   *  `present: false` — a fact, never an error. */
  fetchLayout(): Promise<ParseResult<'read.layout'>>;
  /** The qual-package content of the open document (task C8, `read.qual`, spec section 8 F-PKG
   *  qual): the regulatory graph and the transition table read it. A document without qual
   *  content answers `present: false` — a fact, never an error. */
  fetchQual(): Promise<ParseResult<'read.qual'>>;
  /** The fbc-package content of the open document (task C8, `read.fbc`, spec section 8 F-PKG
   *  fbc): flux bounds (parameters resolved), objectives, gene products and the parsed
   *  gene-product associations. */
  fetchFbc(): Promise<ParseResult<'read.fbc'>>;
  /** The groups-package content of the open document (task C8, `read.groups`, spec section 8
   *  F-PKG groups): every group with its members resolved against the object index. The
   *  component tables read it too (the membership badges). */
  fetchGroups(): Promise<ParseResult<'read.groups'>>;
  /** The comp-package content of the open document (task C8 part 2, `read.comp`, spec section 8
   *  F-PKG comp): model definitions with their ports, external model definitions, submodels and
   *  the replacement sites with their references resolved. A document without comp content
   *  answers `present: false` — a fact, never an error. */
  fetchComp(): Promise<ParseResult<'read.comp'>>;
  /** The multi-package content of the open document (task C10.2.2, `read.multi`, spec section 8
   *  F-PKG multi): species types with their instances, component indexes, in-type bonds and
   *  feature types (with possible values), the species feature trees and outward binding sites,
   *  the compartment type annotations and the ci annotations of the package's MathML extension. A
   *  document without multi content answers `present: false` — a fact, never an error. */
  fetchMulti(): Promise<ParseResult<'read.multi'>>;
  /** The raw-XML content of one of the two untyped packages (task C8 part 2,
   *  `read.unmodelledPackage`, spec section 8 F-PKG render/spatial, section 1.2): the
   *  declaration, the root's package attributes and every element in the package's namespace. */
  fetchUnmodelled(pkg: 'render' | 'spatial'): Promise<ParseResult<'read.unmodelledPackage'>>;
  /** The document comparison (task C10.1.1, spec section 8 F-DIFF, P2): the STATELESS
   *  `diff.compare` request — the worker parses `text` into a temporary document, diffs it
   *  against a read-only index of the open document and drops the temporary one (decision D56).
   *  The open document never moves (no revision, no history entry, no autosave); a malformed
   *  comparison text answers a typed `parseError` carrying the parse message. */
  compareWith(text: string): Promise<ParseResult<'diff.compare'>>;
  /** Builds the share link of the OPEN document (task C10.1.2, spec section 8 F-SHARE, P2):
   *  serialises it, gzips the serialisation, applies the 200 KB-compressed threshold (decision
   *  D58 — the gzip byte count, not the base64url fragment) and returns the link, the refusal
   *  with the size shown, or the honest failure. No network request: the payload rides the URL
   *  fragment (decision D59, spec section 10.3). */
  computeShareLink(): Promise<ShareOutcome>;
  /** The INITIAL-LOAD bootstrap of a share link (task C10.1.2, decision D59 — the GM2
   *  reopen-race lesson: a share-link open is NOT a navigation). Called once on mount: when
   *  `location.hash` carries a `#share-` fragment it decodes it and opens the reconstructed
   *  document through the ordinary open path (which replaces the fragment with `#/overview` via
   *  `replaceState` — no history entry, the payload never lingers). A corrupt payload is refused
   *  with an honest error and the fragment is cleared; the app stays usable. A no-op when the
   *  fragment is not a share link. */
  bootstrapShareLink(): Promise<void>;
  /** Declares one of the ten typed packages on the document (task C8 part 2; spec section 8
   *  F-EDIT "Enable package"): ONE transaction; the declaration scan re-runs afterwards (the
   *  navigator's package sections and the tables' column gating follow the document's
   *  declarations). */
  enablePackage(pkg: string, required?: boolean): Promise<EditOutcome>;
  /** Saves the network view's ON-SCREEN node positions into the layout package (task C10.2.1;
   *  spec section 8 F-NET P2): ONE transaction — the helper enables the package when the document
   *  does not declare it and writes/updates the glyphs in the same call (decision D61), so one
   *  undo restores the document exactly. A save of the positions the document already stores is a
   *  clean no-op (no history entry). */
  saveLayoutPositions(nodes: readonly SaveLayoutNodePosition[]): Promise<EditOutcome>;
  /** Exports the MOUNTED network graph as SVG (task C7, F-NET). A no-op with an honest notice
   *  when no graph is mounted — the menu entry is disabled in that case too (the C4 part 2
   *  rule: never promise what the app cannot do). */
  exportGraphSvg(): void;
  /** Exports the mounted network graph as PNG — the same SVG rasterised (decision D38). */
  exportGraphPng(): Promise<void>;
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
  /** The identifiers in scope for the formula at `target` (task C5): the autocomplete source of
   *  the infix editor — model-wide species, parameters, compartments, reactions and function
   *  definitions, plus the kinetic law's local parameters when the target addresses one. */
  fetchMathScope(target: {
    handle?: Handle;
    path?: string;
  }): Promise<ParseResult<'read.mathScope'>>;
  /** The formula-syntax check behind the infix editor (task C5): the parser's findings (spans in
   *  UTF-16 offsets) plus the parsed tree for the live preview. NOT a transaction — the document
   *  does not move; "Apply" is {@link setMath}. */
  checkMath(infixText: string): Promise<ParseResult<'edit.checkMath'>>;
  /** One element's raw XML (the inspector's collapsible raw view), by handle or path. */
  fetchRawXml(target: { handle?: Handle; path?: string }): Promise<ParseResult<'read.rawXml'>>;
  /** Every site that refers to `sid` (task C6; the A4 bridge's `referencesTo`, spec section
   *  6.2): the inspector's "Used by" list, the rename dialog's preview and the safe delete's
   *  dangling-reference listing. A user-action read (the scan walks the model once per call). */
  fetchReferences(sid: string, scope?: string): Promise<ParseResult<'read.references'>>;
  /** One attribute edit (spec section 8 F-EDIT; decision D23: the UI commits on blur/Enter/
   *  toggle — one call is one transaction and one history entry). Answers the outcome: the
   *  applied result, the refusal's message (shown inline by the field), or `null` for a crash. */
  setAttribute(
    target: { handle?: Handle; path?: string },
    name: string,
    value: string,
    ns?: string,
  ): Promise<EditOutcome>;
  /** Clears one attribute (the repair path's escape hatch and the "unset" of an optional one).
   *  `ns` is the attribute's namespace URI (task C8 part 2: namespaced attributes — `fbc:charge`,
   *  `qual:compartment` — edit through the same path; absent = unqualified). */
  clearAttribute(
    target: { handle?: Handle; path?: string },
    name: string,
    ns?: string,
  ): Promise<EditOutcome>;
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
  /** Removes one element. The delete confirmation lists the references that would be left
   *  dangling (task C6, spec section 8 F-EDIT "Delete, with a confirmation listing dangling
   *  references"); the removal itself is one transaction. */
  removeObject(target: { handle?: Handle; path?: string }): Promise<EditOutcome>;
  /** Duplicates one element with fresh ids (the references inside the clone still point at the
   *  originals; the rename refactoring — task C6 — rewrites identifiers everywhere when the user
   *  asks for it, and the duplicate button's note points at it). */
  duplicateObject(target: { handle?: Handle; path?: string }): Promise<EditOutcome>;
  /** Moves one element within its parent (spec section 8 F-EDIT P2 "Reorder within a list",
   *  task C10.3.1): ONE transaction, one history entry. The result carries the moved element's
   *  NEW structural path — the inspector re-routes the selection through it (reordering changes
   *  the index the path carries). */
  moveObject(target: { handle?: Handle; path?: string }, newIndex: number): Promise<EditOutcome>;
  /** Replaces (or creates) a formula site's `<math>` with the tree the infix text denotes (task
   *  C5, spec section 8 F-MATH): the editor's "Apply" — EXACTLY ONE transaction, one history
   *  entry, then the normal validation hook fires. */
  setMath(
    target: { handle?: Handle; path?: string },
    field: string,
    infixText: string,
  ): Promise<EditOutcome>;
  /** Replaces (or creates) an element's `<notes>` content with the XHTML source (task C9, spec
   *  section 8 F-EDIT "Edit notes (P1)"): EXACTLY ONE transaction, one history entry — undo
   *  restores the previous notes in one step. The source is the `<notes>` CONTENT (the wrapper
   *  excluded); an empty source clears the notes. Rendering stays DOMPurify-sanitised (section
   *  10.3): sanitising happens at render time, never on the stored bytes. */
  setNotes(target: { handle?: Handle; path?: string }, xhtml: string): Promise<EditOutcome>;
  /** Swaps the object's whole `<annotation>` element for the source element (task C10.3.1, spec
   *  section 8 F-EDIT "Edit annotations (P2)"): EXACTLY ONE transaction, one history entry. The
   *  source is the FULL `<annotation>` element; a source that is not well-formed XML is refused
   *  by the worker with NOTHING moved (no history entry, no revision move). An empty source
   *  removes the annotation. */
  setAnnotation(target: { handle?: Handle; path?: string }, xml: string): Promise<EditOutcome>;
  /** Adds or removes ONE qualifier statement (`bqbiol:*`/`bqmodel:*`) on the object's annotation
   *  (task C10.3.1): ONE transaction, one history entry; the helper creates or prunes the RDF
   *  structure around the statement. `resource` is required by an add and optional on a remove
   *  (absent = the whole qualifier property). */
  editAnnotationQualifier(
    target: { handle?: Handle; path?: string },
    action: 'add' | 'remove',
    namespaceUri: string,
    qualifier: string,
    resource?: string,
  ): Promise<EditOutcome>;
  /** Renames one identifier everywhere — the declaration and every reference, the MathML `<ci>`
   *  texts included (task C6, spec section 8 F-EDIT "Rename identifier with refactoring"): ONE
   *  transaction, ONE history entry, undoable in one step. A refusal comes back as the typed
   *  `EditOutcome` failure carrying the protocol error whose `detail.rename` is the A4 bridge's
   *  marker (`invalidNewId` / `alreadyTaken` / `unknown`) — the dialog branches on the marker. */
  renameSid(old: string, next: string, scope?: string): Promise<EditOutcome>;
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
  /** Publishes (or clears, with `null`) the query state of the table on screen (task C4 part 2). */
  setActiveTable(view: ActiveTableView | null): void;
  /** The Save entry point (the File menu item and Ctrl/Cmd+S): shows the once-per-session
   *  formatting notice first when it has not been acknowledged in this tab session, then saves
   *  (spec section 8 F-SAVE). A no-op with no document open. */
  requestSave(): void;
  /** Acknowledges the formatting notice and performs the save. */
  confirmSaveNotice(): void;
  /** Dismisses the formatting notice without saving (nothing changed; the notice will show again
   *  on the next save request). */
  cancelSaveNotice(): void;
  /** Dismisses the save-error banner. */
  dismissSaveError(): void;
  /** Dismisses the export-notice banner. */
  dismissExportNotice(): void;
  /** Exports the table on screen — its columns, its filter, its sort — as CSV (task C4 part 2,
   *  the F-SAVE "tables (CSV)" export). Pages through `read.list` up to the row cap (decision
   *  D28) and reports a truncated export honestly via `exportNotice`. A no-op with no table
   *  mounted. Saving-adjacent, but NOT a transaction: it does not touch the history, the revision
   *  or the validation. */
  exportTableCsv(): Promise<void>;
  /** Exports the self-contained HTML model report (task C10.3.2, spec section 8 F-SAVE P2,
   *  decision D67): a single-file printable summary — overview facts, capped component tables
   *  with honest truncation notes, the sanitised model notes and the validation issues — built
   *  from the data the app already holds plus one capped `read.list` page per non-empty group
   *  (the existing protocol; no new message). The report module is LAZY-LOADED (decision D34's
   *  pattern), so neither it nor the builder rides the initial-JS budget. A no-op with no
   *  document; a document that moved under the export downloads nothing and says so via
   *  `exportNotice`. NOT a transaction, like the other exports. */
  exportHtmlReport(): Promise<void>;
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

/** The localStorage key of the currency-metabolite list (task C7; decision D38 — the same
 *  persistence story as the label mode, and task C9's settings view surfaces both). */
const CURRENCY_METABOLITES_KEY = 'sbml-workbench:currency-metabolites';

function initialCurrencyMetabolites(): string[] {
  try {
    const raw = window.localStorage.getItem(CURRENCY_METABOLITES_KEY);
    if (raw === null) {
      return [...CURRENCY_METABOLITES_DEFAULT];
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.some((entry) => typeof entry !== 'string')) {
      return [...CURRENCY_METABOLITES_DEFAULT];
    }
    // Every entry is a string (checked above); the cast carries that fact.
    return parsed as string[];
  } catch {
    return [...CURRENCY_METABOLITES_DEFAULT];
  }
}

/** The localStorage key of the theme setting (task C9, F-SETTINGS: settings persist across
 *  reload — the theme joins the label mode and the currency list). */
const THEME_KEY = 'sbml-workbench:theme';

function initialTheme(): Theme {
  try {
    const raw = window.localStorage.getItem(THEME_KEY);
    return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system';
  } catch {
    return 'system';
  }
}

/** The localStorage key of the automatic-validation switch (task C9, F-SETTINGS). */
const VALIDATION_ENABLED_KEY = 'sbml-workbench:validation-enabled';

function initialValidationEnabled(): boolean {
  try {
    return window.localStorage.getItem(VALIDATION_ENABLED_KEY) !== '0';
  } catch {
    return true;
  }
}

/** The localStorage key of the validation debounce (task C9, F-SETTINGS). */
const VALIDATION_DEBOUNCE_KEY = 'sbml-workbench:validation-debounce';

/** Clamps a debounce value into the sane range (task C9: the settings view refuses pathological
 *  configurations — below 100 ms the debounce stops being one, above 2 s validation lags
 *  visibly behind the edit). */
export function clampValidationDebounce(ms: number): number {
  if (!Number.isFinite(ms)) {
    return VALIDATION_DEBOUNCE_MS;
  }
  return Math.min(VALIDATION_DEBOUNCE_MAX_MS, Math.max(VALIDATION_DEBOUNCE_MIN_MS, Math.round(ms)));
}

function initialValidationDebounceMs(): number {
  try {
    const raw = window.localStorage.getItem(VALIDATION_DEBOUNCE_KEY);
    if (raw === null) {
      return VALIDATION_DEBOUNCE_MS;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? clampValidationDebounce(parsed) : VALIDATION_DEBOUNCE_MS;
  } catch {
    return VALIDATION_DEBOUNCE_MS;
  }
}

/** The persistence facade (task C9, F-PERSIST): IndexedDB in the browser, an honest no-op
 *  backend where IndexedDB is unavailable (private mode, the unit tests' jsdom). */
export const localData: LocalData =
  typeof window !== 'undefined' && typeof indexedDB !== 'undefined'
    ? createLocalData(createIndexedDbBackend())
    : createLocalData(createUnavailableBackend());

export const useWorkbench = create<WorkbenchState>((set, get) => {
  setStore = set;

  /** Bumped by every search call: an answer from an older generation is dropped (the queries can
   *  arrive out of order, and only the newest one may write the results). */
  let searchGeneration = 0;

  /** The pending debounced validation timer (spec section 8 F-VALIDATE: the debounce is 400 ms
   *  by default; the setting adjusts it within the clamp, task C9). */
  let validationTimer: ReturnType<typeof setTimeout> | null = null;

  /** The pending autosave timer (spec section 4.6: "the current snapshot is saved to IndexedDB,
   *  debounced by 2 s"; task C9). */
  const AUTOSAVE_DEBOUNCE_MS = 2000;
  let autosaveTimer: ReturnType<typeof setTimeout> | null = null;

  /** Writes the current document's serialisation to the autosave record (spec section 4.6).
   *  The record IS the last good serialisation: it is taken from the same `session.serialize`
   *  the snapshot history and the save path use, so restoring it restores exactly this state
   *  (the advisor's persistence-fidelity condition). */
  async function writeAutosaveSnapshot(): Promise<void> {
    const document = get().document;
    if (document === null) {
      return;
    }
    try {
      const result = await supervisor.request({ requestId: '', type: 'session.serialize' });
      if (!result.ok) {
        return; // a serialisation failure is not an autosave failure worth a banner
      }
      await localData.writeAutosave(result.result.xml, document.fileName);
    } catch {
      // Crash or timeout: the supervisor recorded the incident; the autosave simply misses
      // this round (the next edit retries).
    }
  }

  /** Schedules the debounced autosave after a successful edit transaction (spec section 4.6). */
  function scheduleAutosave(): void {
    if (autosaveTimer !== null) {
      clearTimeout(autosaveTimer);
    }
    autosaveTimer = setTimeout(() => {
      autosaveTimer = null;
      if (get().dirty) {
        void writeAutosaveSnapshot();
      }
    }, AUTOSAVE_DEBOUNCE_MS);
  }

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

  /** Schedules the automatic validation, debounced (spec section 8 F-VALIDATE; the interval is
   *  the user's setting within the clamp, task C9 F-SETTINGS). Automatic validation OFF (the
   *  setting) schedules nothing — the top bar's Validate button still runs on demand. */
  function scheduleValidation(): void {
    if (!get().validationEnabled) {
      return;
    }
    if (validationTimer !== null) {
      clearTimeout(validationTimer);
    }
    validationTimer = setTimeout(() => {
      validationTimer = null;
      void validateCurrent();
    }, get().validationDebounceMs);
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
    // The autosave of spec section 4.6 (task C9): the snapshot lands in IndexedDB debounced by
    // 2 s after the edit; the record is the last good serialisation.
    scheduleAutosave();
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
          | 'edit.setMath'
          | 'edit.setNotes'
          | 'edit.setAnnotation'
          | 'edit.annotationQualifier'
          | 'edit.renameSid'
          | 'edit.enablePackage'
          | 'edit.saveLayoutPositions'
          | 'history.undo'
          | 'history.redo';
      }
    >,
  ): Promise<EditOutcome> {
    try {
      const result = await supervisor.request(request);
      if (!result.ok) {
        // The refusal goes back to the caller (the field or dialog shows it inline); the global
        // error dialog stays the open path's. The structured error rides along (task C6): the
        // rename dialog branches on its `detail`, never on the message.
        return { ok: false, message: result.error.message, error: result.error };
      }
      applyEditResult(result.result);
      return { ok: true, result: result.result };
    } catch {
      // Crash or timeout: the supervisor recorded the incident and rolled back.
      return null;
    }
  }

  /** Opens a document. `saveFileName` is the name a SAVE suggests (task C4 part 2, F-SAVE): the
   *  open paths that name a real file (the picker, the gallery) pass it; drag-and-drop, paste and
   *  new documents pass `null` and save as `model.xml` (decision D27). */
  async function openDocument(
    fileName: string | null,
    text: string,
    saveFileName: string | null,
  ): Promise<void> {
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
      // The network graph's selection belonged to the previous document (decision D38).
      graphSelection: null,
      activeIssueIndex: null,
      // A freshly opened document is clean and its history starts at the baseline (spec section
      // 4.6; the task C4 part 1 dirty marker).
      dirty: false,
      canUndo: false,
      canRedo: false,
      historyDepth: 0,
      // A save in flight or a save error belongs to the PREVIOUS document (task C4 part 2).
      saving: false,
      saveError: null,
      saveNoticeOpen: false,
      // The repair walkthrough (task C9 part 2, spec section 8 F-SHOWCASE): its side panel
      // opens automatically with the walkthrough example and closes with every other document.
      walkthroughOpen: fileName === WALKTHROUGH_EXAMPLE_FILE,
      // The previous table's query state does not carry over (task C4 part 2): its GroupTableView
      // unmounts and clears `activeTable` itself; the reset here only covers the case where the
      // new document has no table either.
      exportNotice: null,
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
          saveFileName,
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
      // The recent-files list (spec section 8 F-PERSIST, task C9): the open is recorded (name,
      // size, date, snapshot) and the in-memory list refreshes for the File menu — the refresh
      // waits for the record, so the menu never shows the pre-open list.
      void (async () => {
        await localData.recordOpenedFile(fileName ?? UNTITLED_FILE_NAME, text);
        await get().refreshRecentFiles();
      })();
    } catch {
      // Crash or timeout: incident recorded, rollback done; the banner shows it.
      set({ busy: false });
    }
  }

  /** Performs the save (task C4 part 2): serialises the live document (a READ-ONLY request — no
   *  history entry, no revision bump, no re-validation: saving is not a transaction), writes the
   *  bytes (File System Access picker when the browser offers it, download otherwise), and on
   *  success clears the dirty marker. A cancelled picker changes nothing; a failed write surfaces
   *  as `saveError`. */
  async function performSave(): Promise<void> {
    const document = get().document;
    if (document === null || get().saving) {
      return;
    }
    set({ saving: true, saveError: null });
    try {
      const result = await supervisor.request({ requestId: '', type: 'session.serialize' });
      if (!result.ok) {
        set({ saving: false, saveError: result.error.message });
        return;
      }
      const name = saveFileNameFor(document.saveFileName);
      const outcome = await saveDocumentXml(result.result.xml, name);
      if (outcome.kind === 'cancelled') {
        // The user dismissed the picker: nothing was written, nothing changed — the document
        // stays dirty and the notice flag stays as it was.
        set({ saving: false });
        return;
      }
      if (outcome.kind === 'error') {
        set({ saving: false, saveError: outcome.message });
        return;
      }
      set({ saving: false, dirty: false });
      // A successful save means the work is saved: the autosave record (spec section 4.6) is
      // cleared, so a later start does not offer "unsaved work" that was saved (task C9).
      void localData.clearAutosave();
      if (outcome.kind === 'fs-access' && outcome.name !== undefined) {
        // The picker's own name wins: the next save suggests the same file again (the spec's
        // "Save back to the same file" continuity).
        const current = get().document;
        if (current !== null) {
          set({ document: { ...current, saveFileName: outcome.name } });
        }
      }
    } catch {
      // A crash or timeout: the supervisor recorded the incident and rolled back.
      set({ saving: false });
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
    theme: typeof window === 'undefined' ? 'system' : initialTheme(),
    restoreCandidate: null,
    recentFiles: [],
    settingsOpen: false,
    walkthroughOpen: false,
    validationEnabled: typeof window === 'undefined' ? true : initialValidationEnabled(),
    validationDebounceMs:
      typeof window === 'undefined' ? VALIDATION_DEBOUNCE_MS : initialValidationDebounceMs(),
    labelMode: typeof window === 'undefined' ? 'name' : initialLabelMode(),
    currencyMetabolites:
      typeof window === 'undefined'
        ? [...CURRENCY_METABOLITES_DEFAULT]
        : initialCurrencyMetabolites(),
    graphSelection: null,
    manifest: null,
    manifestError: null,
    dirty: false,
    canUndo: false,
    canRedo: false,
    historyDepth: 0,
    saveNoticeOpen: false,
    saving: false,
    saveError: null,
    exportNotice: null,
    activeTable: null,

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
      // The gallery opens a bundled file by name, so a save suggests that name (decision D27).
      await openDocument(file, text, file);
    },

    async openText(fileName, text) {
      // Paste (and any text open): no file identity to save back to — a save suggests
      // `model.xml` (spec section 8 F-SAVE, decision D27).
      await openDocument(fileName, text, null);
    },

    async openFile(file, source) {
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
      // Only the file picker establishes a save-back identity (decision D27): a dropped file's
      // name is not treated as a save target, so a save suggests `model.xml` for it.
      await openDocument(file.name, text, source === 'picker' ? file.name : null);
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
        // As in the open path: the previous document's graph selection does not carry over.
        graphSelection: null,
        activeIssueIndex: null,
        // A new document is clean (it has no unsaved EDITS yet — it is unsaved by nature, but the
        // dirty marker guards against losing WORK, and there is none yet) and its history starts
        // at the baseline.
        dirty: false,
        canUndo: false,
        canRedo: false,
        historyDepth: 0,
        saving: false,
        // The walkthrough belongs to its example (task C9 part 2): a new document is not it.
        walkthroughOpen: false,
        saveError: null,
        saveNoticeOpen: false,
        exportNotice: null,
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
            // A new document has no file to save back to — a save suggests `model.xml`
            // (decision D27).
            saveFileName: null,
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
      // Persisted (task C9, F-SETTINGS: settings take effect live and persist across reload).
      try {
        window.localStorage.setItem(THEME_KEY, theme);
      } catch {
        // A browser that refuses localStorage: the theme still applies for this session.
      }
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

    setCurrencyMetabolites(list) {
      // Normalise: trim, drop blanks, de-duplicate (first spelling wins), keep the order — the
      // list is the user's, and the graph filter reads it as-is.
      const seen = new Set<string>();
      const normalized: string[] = [];
      for (const entry of list) {
        const trimmed = entry.trim();
        if (trimmed.length === 0 || seen.has(trimmed)) {
          continue;
        }
        seen.add(trimmed);
        normalized.push(trimmed);
      }
      set({ currencyMetabolites: normalized });
      try {
        window.localStorage.setItem(CURRENCY_METABOLITES_KEY, JSON.stringify(normalized));
      } catch {
        // A browser that refuses localStorage: the list still applies for this session.
      }
    },

    resetCurrencyMetabolites() {
      const defaults = [...CURRENCY_METABOLITES_DEFAULT];
      set({ currencyMetabolites: defaults });
      try {
        window.localStorage.setItem(CURRENCY_METABOLITES_KEY, JSON.stringify(defaults));
      } catch {
        // As above.
      }
    },

    /* ---- Persistence and settings (task C9; spec sections 4.6, 8 F-PERSIST and F-SETTINGS) ---- */

    async checkForRestore() {
      try {
        const record = await localData.readAutosave();
        if (record !== null) {
          set({ restoreCandidate: record });
        }
      } catch {
        // Storage unreadable: no offer (the honest degradation of the facade).
      }
    },

    async restoreAutosave() {
      const record = get().restoreCandidate;
      if (record === null) {
        return;
      }
      set({ restoreCandidate: null });
      // The restored document IS the snapshot (the advisor's persistence-fidelity condition:
      // the restore test asserts content equality against the pre-reload serialisation). The
      // autosave record stays: the work is open but still unsaved, and the next start offers it
      // again — the prompt never pretends work is safe when it is not.
      await openDocument(record.fileName, record.snapshot, record.fileName);
    },

    async discardRestore() {
      set({ restoreCandidate: null });
      await localData.clearAutosave();
    },

    dismissRestore() {
      set({ restoreCandidate: null });
    },

    async refreshRecentFiles() {
      try {
        set({ recentFiles: await localData.listRecentFiles() });
      } catch {
        set({ recentFiles: [] });
      }
    },

    async openRecentFile(record) {
      if (record.snapshot === null) {
        // The honest refusal (decision D45): the entry exists, its snapshot does not.
        return;
      }
      // A reopen goes through the normal open path: it re-records the entry (fresh date, at the
      // front) and lands the document like any other open.
      await openDocument(record.name, record.snapshot, record.name);
    },

    async clearRecentFilesList() {
      await localData.clearRecentFiles();
      set({ recentFiles: [] });
    },

    setSettingsOpen(open) {
      set({ settingsOpen: open });
    },

    setWalkthroughOpen(open) {
      set({ walkthroughOpen: open });
    },

    setValidationEnabled(enabled) {
      set({ validationEnabled: enabled });
      try {
        window.localStorage.setItem(VALIDATION_ENABLED_KEY, enabled ? '1' : '0');
      } catch {
        // As above: the setting applies for this session.
      }
    },

    setValidationDebounceMs(ms) {
      const clamped = clampValidationDebounce(ms);
      set({ validationDebounceMs: clamped });
      try {
        window.localStorage.setItem(VALIDATION_DEBOUNCE_KEY, String(clamped));
      } catch {
        // As above.
      }
    },

    async clearAllLocalData() {
      await localData.clearAllLocalData();
      // The in-memory settings reset to their defaults too — "clearing local data" means the
      // next load AND this session start from the defaults (no reload needed, task C9).
      set({
        restoreCandidate: null,
        recentFiles: [],
        theme: 'system',
        labelMode: 'name',
        currencyMetabolites: [...CURRENCY_METABOLITES_DEFAULT],
        validationEnabled: true,
        validationDebounceMs: VALIDATION_DEBOUNCE_MS,
      });
    },

    setGraphSelection(nodeId) {
      set({ graphSelection: nodeId });
    },

    async fetchLayout() {
      return supervisor.request({ requestId: '', type: 'read.layout' });
    },

    async fetchQual() {
      return supervisor.request({ requestId: '', type: 'read.qual' });
    },

    async fetchFbc() {
      return supervisor.request({ requestId: '', type: 'read.fbc' });
    },

    async fetchGroups() {
      return supervisor.request({ requestId: '', type: 'read.groups' });
    },

    async fetchComp() {
      return supervisor.request({ requestId: '', type: 'read.comp' });
    },

    async fetchMulti() {
      return supervisor.request({ requestId: '', type: 'read.multi' });
    },

    async fetchUnmodelled(pkg) {
      return supervisor.request({ requestId: '', type: 'read.unmodelledPackage', pkg });
    },

    async compareWith(text) {
      return supervisor.request({ requestId: '', type: 'diff.compare', text });
    },

    async computeShareLink() {
      // The serialisation is the SAME artifact the snapshot history and the save path store
      // (spec section 8 F-SAVE's round trip) — the share link round-trips it byte for byte.
      const result = await supervisor.request({ requestId: '', type: 'session.serialize' });
      if (!result.ok) {
        return { status: 'error', message: result.error.message };
      }
      return createShareLink(window.location.href, result.result.xml);
    },

    async bootstrapShareLink() {
      const hash = window.location.hash;
      if (!isShareFragment(hash)) {
        return; // not a share link: the ordinary start (the restore offer, the welcome route)
      }
      const read = await readShareFragment(hash);
      if (!read.ok) {
        // The corrupt payload is refused honestly and the fragment is cleared (decision D59):
        // a refresh must not re-offer a link that cannot work, and the app stays on the welcome
        // screen, fully usable.
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        set({
          actionError: {
            kind: 'internal',
            message: `The share link could not be opened: ${read.error}.`,
          },
        });
        return;
      }
      // The shared document takes the place of the restore offer: the prompt must not cover it
      // (the autosave record itself stays — clearing local data or the next start still sees it).
      set({ restoreCandidate: null });
      // The ordinary open path: validation, the outline, the recent-files record and the
      // fragment's replacement with `#/overview` (a replaceState, decision D59) all come with it.
      await openDocument(SHARE_FILE_NAME, read.text, null);
      if (get().document === null) {
        // The payload decoded but the document did not open (malformed SBML): the open path's
        // own parse error is on screen with the parser's wording. The fragment is cleared too —
        // decision D59's rule: a FAILED bootstrap never leaves the payload in the URL (a
        // refresh shows the welcome screen, not a re-offered broken link).
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    },

    async enablePackage(pkg, required) {
      return editRequest({
        requestId: '',
        type: 'edit.enablePackage',
        pkg,
        ...(required === undefined ? {} : { required }),
      });
    },

    async saveLayoutPositions(nodes) {
      return editRequest({
        requestId: '',
        type: 'edit.saveLayoutPositions',
        nodes: [...nodes],
      });
    },

    exportGraphSvg() {
      const exporter = getGraphExporter();
      if (exporter === null) {
        // The menu entry is disabled without a mounted graph; this is the belt-and-braces path
        // (an export requested while the graph unmounts mid-click). Honest, never silent.
        set({
          exportNotice:
            'The graph export needs the network view on screen — open it (Reaction network in the navigator) and try again.',
        });
        return;
      }
      try {
        const svg = exporter.exportSvg();
        const fileName = get().document?.fileName ?? null;
        downloadTextFile(`${safeDocumentBaseName(fileName)}-network.svg`, svg, 'image/svg+xml');
      } catch (error) {
        set({
          exportNotice: `The graph SVG export failed: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    },

    async exportGraphPng() {
      const exporter = getGraphExporter();
      if (exporter === null) {
        set({
          exportNotice:
            'The graph export needs the network view on screen — open it (Reaction network in the navigator) and try again.',
        });
        return;
      }
      try {
        const blob = await exporter.exportPng();
        const fileName = get().document?.fileName ?? null;
        downloadBlobFile(`${safeDocumentBaseName(fileName)}-network.png`, blob, 'image/png');
      } catch (error) {
        set({
          exportNotice: `The graph PNG export failed: ${error instanceof Error ? error.message : String(error)}`,
        });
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

    async fetchMathScope(target) {
      return supervisor.request({
        requestId: '',
        type: 'read.mathScope',
        ...target,
      });
    },

    async checkMath(infixText) {
      return supervisor.request({ requestId: '', type: 'edit.checkMath', infixText });
    },

    async fetchRawXml(target) {
      return supervisor.request({ requestId: '', type: 'read.rawXml', ...target });
    },

    async fetchReferences(sid, scope) {
      return supervisor.request({
        requestId: '',
        type: 'read.references',
        sid,
        ...(scope === undefined ? {} : { scope }),
      });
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

    async setAttribute(target, name, value, ns) {
      return editRequest({
        requestId: '',
        type: 'edit.setAttribute',
        ...target,
        name,
        value,
        ...(ns === undefined ? {} : { ns }),
      });
    },

    async clearAttribute(target, name, ns) {
      return editRequest({
        requestId: '',
        type: 'edit.clearAttribute',
        ...target,
        name,
        ...(ns === undefined ? {} : { ns }),
      });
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

    async setMath(target, field, infixText) {
      return editRequest({ requestId: '', type: 'edit.setMath', ...target, field, infixText });
    },

    async setNotes(target, xhtml) {
      return editRequest({ requestId: '', type: 'edit.setNotes', ...target, xhtml });
    },

    async setAnnotation(target, xml) {
      return editRequest({ requestId: '', type: 'edit.setAnnotation', ...target, xml });
    },

    async editAnnotationQualifier(target, action, namespaceUri, qualifier, resource) {
      return editRequest({
        requestId: '',
        type: 'edit.annotationQualifier',
        ...target,
        action,
        namespaceUri,
        qualifier,
        ...(resource === undefined ? {} : { resource }),
      });
    },

    async renameSid(old, next, scope) {
      return editRequest({
        requestId: '',
        type: 'edit.renameSid',
        old,
        new: next,
        ...(scope === undefined ? {} : { scope }),
      });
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

    /* ---- Saving and exporting (task C4 part 2; spec section 8 F-SAVE) ----------------------- */

    setActiveTable(view) {
      set({ activeTable: view });
    },

    requestSave() {
      if (get().document === null) {
        return; // the menu item is disabled without a document; the shortcut must not crash.
      }
      if (!hasSeenSaveNotice()) {
        // The first save of this tab session: the formatting notice goes FIRST (spec section 8
        // F-SAVE: "The first time per session, a notice explains that the formatting inside tags
        // may change ... while the content is preserved"). Confirming it performs the save.
        set({ saveNoticeOpen: true });
        return;
      }
      void performSave();
    },

    confirmSaveNotice() {
      // The flag is set when the notice is ACKNOWLEDGED — a cancelled notice has not saved
      // anything and will show again (decision D27).
      markSaveNoticeSeen();
      set({ saveNoticeOpen: false });
      void performSave();
    },

    cancelSaveNotice() {
      set({ saveNoticeOpen: false });
    },

    dismissSaveError() {
      set({ saveError: null });
    },

    dismissExportNotice() {
      set({ exportNotice: null });
    },

    async exportTableCsv() {
      const view = get().activeTable;
      const document = get().document;
      if (view === null || document === null) {
        return; // the menu item is disabled without a mounted table
      }
      const revision = document.revision;
      set({ exportNotice: null });
      // The export pages through `read.list` with the table's OWN query state — same list, same
      // filter, same sort, same typed columns — so the file matches the view (the table only
      // loads pages lazily; the export collects them, bounded by the cap, decision D28).
      const valueColumns = valueColumnKeysOf(view.columns);
      const fetchPage = async (
        offset: number,
        limit: number,
      ): Promise<{ ok: true; result: ListResult } | { ok: false; error: { message: string } }> => {
        const result = await supervisor.request({
          requestId: '',
          type: 'read.list',
          kind: view.listName,
          options: {
            offset,
            limit,
            sort: view.sort,
            filter: view.filter === '' ? undefined : view.filter,
            columns: valueColumns.length > 0 ? valueColumns : undefined,
          },
        });
        if (!result.ok) {
          return { ok: false, error: { message: result.error.message } };
        }
        if (result.result.revision !== revision) {
          // The document moved under the export: a half-old, half-new file would be worse than
          // none. Say so instead of shipping it.
          return {
            ok: false,
            error: {
              message:
                'the document changed while the table was being exported — nothing was downloaded',
            },
          };
        }
        return { ok: true, result: result.result };
      };
      const outcome = await collectTableRows(fetchPage);
      if (!outcome.ok) {
        set({ exportNotice: outcome.message });
        return;
      }
      // WYSIWYG: the CSV carries exactly the table's visible columns, in its display order —
      // including the issues column, whose counts come from the same shared helper the badges
      // use (lib/issues.ts), so the file and the screen cannot disagree. The groups-membership
      // column (task C8) reads the same `read.groups` walk the badges do.
      let memberships: Map<string, string[]> | undefined;
      if (view.columns.includes('groups')) {
        const groupsResponse = await supervisor.request({
          requestId: '',
          type: 'read.groups',
        });
        if (groupsResponse.ok) {
          memberships = groupMemberships(groupsResponse.result);
        }
      }
      const csv = tableRowsToCsv(
        view.columns,
        outcome.rows,
        issueCountsByRowPath(get().issues ?? []),
        memberships,
      );
      const base = `${safeDocumentBaseName(document.fileName)}-${view.itemKind}-rev${revision}`;
      downloadTextFile(`${base}.csv`, csv, 'text/csv;charset=utf-8');
      if (outcome.truncated) {
        // A truncated export is NEVER silent (the advisor's condition for C4 part 2): the file
        // holds the first `cap` rows and the UI says the file is partial and why.
        set({
          exportNotice:
            `The table export is TRUNCATED: the current filter matches ${outcome.total} row${outcome.total === 1 ? '' : 's'}, ` +
            `but one export is capped at ${TABLE_EXPORT_ROW_CAP} rows — the file holds the first ` +
            `${TABLE_EXPORT_ROW_CAP} in the current sort order. Narrow the filter and export again ` +
            `for the rest.`,
        });
      }
    },

    async exportHtmlReport() {
      const state = get();
      const document = state.document;
      if (document === null || state.outline === null) {
        // The menu item is disabled without a document; the guard keeps a stray call harmless.
        // The outline is the report's source of counts, declarations and notes.
        return;
      }
      const revision = document.revision;
      set({ exportNotice: null });
      // The report module (and the pure builder inside it) is LAZY-LOADED (decision D34's
      // pattern): the initial-JS budget never sees it — it loads when the user asks for a
      // report, at most once per session.
      const { exportModelReportHtml } = await import('../lib/modelReport');
      const outcome = await exportModelReportHtml({
        fileName: document.fileName,
        revision,
        summary: document.summary,
        outline: state.outline,
        issues: state.issues,
        issuesRevision: state.issuesRevision,
        generatedAt: new Date().toISOString(),
        fetchListPage: async (kind, limit) => {
          const result = await supervisor.request({
            requestId: '',
            type: 'read.list',
            kind,
            options: { offset: 0, limit },
          });
          if (!result.ok) {
            return { ok: false, message: result.error.message };
          }
          if (result.result.revision !== revision) {
            // The document moved under the export: a half-old, half-new report would be worse
            // than none (the table export's rule, decision D28). Say so; download nothing.
            return {
              ok: false,
              message:
                'the document changed while the report was being collected — nothing was downloaded',
            };
          }
          return { ok: true, result: result.result };
        },
      });
      if (!outcome.ok) {
        set({ exportNotice: outcome.message });
      }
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
/* The developer-console handle (spec section 8 F-SHOWCASE's `window.sbmlWorkbench`; landed with */
/* task C4 part 1 as the two-method D26 subset — the editing e2e's serialisation oracle — and   */
/* expanded by task C10.3.2 into the full read-only surface of `lib/consoleProxy.ts`, decision  */
/* D68: an ENFORCED read-only allowlist at the client boundary, not read-only by omission).    */
/* -------------------------------------------------------------------------------------------- */

export type { WorkbenchConsoleHandle };

declare global {
  interface Window {
    sbmlWorkbench?: WorkbenchConsoleHandle;
  }
}

if (typeof window !== 'undefined') {
  window.sbmlWorkbench = createWorkbenchConsoleHandle((request) =>
    // The double cast is honest and narrow: the proxy's allowlist (decision D68) restricts
    // `type` to the read family before it gets here, and the supervisor validates every
    // RESPONSE against the zod schema of the request type (parseWorkerResponse) — so the
    // `unknown` result below is the validated JSON, and the error arm is the protocol's typed
    // error. The generic signature of `supervisor.request` cannot express "any allowlisted
    // type" without distributing the union, hence the cast.
    (supervisor.request as unknown as (r: WorkerRequest) => Promise<ConsoleRequestOutcome>)(
      request,
    ),
  );
}
