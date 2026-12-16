/**
 * The developer-console handle `window.sbmlWorkbench` (workbench spec, section 8 F-SHOWCASE P2:
 * "a documented, read-only async proxy for experimenting from devtools"; task C10.3.2, decision
 * D68). It landed with task C4 part 1 as the two-method D26 subset (`serialize`,
 * `historyState` — the editing e2e's serialisation oracle); C10.3.2 expands it into the full
 * read-only surface and — the advisor's condition for this task — makes the read-only guarantee
 * ENFORCED, not merely omitted:
 *
 *  - every request the handle can make goes through ONE gate, {@link consoleRequestAllowed}: an
 *    **allowlist of read-family protocol types**. A type that is not on the list is REFUSED with
 *    a `window.sbmlWorkbench is read-only` error BEFORE anything reaches the worker — including
 *    a raw `edit.*` type constructed by the caller through {@link
 *    WorkbenchConsoleHandle.request};
 *  - the allowlist holds the `read.*` family plus the three genuinely read-only non-read types
 *    (`session.serialize`, `validate`, `history.state`). Everything else is edit or session
 *    state: `session.open`/`newDocument`/`close` would REPLACE the document, `edit.*` and
 *    `history.undo`/`redo` would change it, and `diff.compare` — although stateless — stays off
 *    the surface to keep it minimal (decision D56 keeps the comparison document away from the
 *    console handle anyway).
 *
 * The convenience methods mirror the read protocol one-to-one and simply delegate to the same
 * gate; `request(type, args)` is the low-level passthrough the tests (and curious devtools users)
 * drive. The handle never holds wasm objects: every answer is the worker's validated JSON.
 *
 * `window.sbmlNetworkGraph` (decision D35) is a SEPARATE handle on the network view's canvas;
 * this module does not touch it. Note for anyone exposing graph positions: the fcose layout is
 * seeded (42) but not pixel-stable across runs (the GM3 finding) — do not treat its coordinates
 * as part of any contract.
 *
 * The documentation a devtools user needs (the method list, examples, the read-only guarantee)
 * lives in `README.md` (§ "The developer console handle") and `docs/ARCHITECTURE.md` (§4r).
 */

import type {
  ChildrenResult,
  Handle,
  Issue,
  LayoutResult,
  LibraryInfoResult,
  ListResult,
  MathResult,
  ObjectResult,
  OutlineResult,
  RawXmlResult,
  ReadListOptions,
  ReferenceSite,
  RuleInfo,
  SearchResult,
  Summary,
  WorkerError,
  WorkerRequest,
} from '../protocol/messages';

/** What the underlying sender answers: the worker's zod-validated result, or the typed error. */
export type ConsoleRequestOutcome =
  // `unknown` by design: the gate types each convenience method's answer, and the low-level
  // `request` passthrough answers whatever the request type's schema validated.
  { ok: true; result: unknown } | { ok: false; error: WorkerError };

/** The sender the store wires to its supervisor (the only place that knows the worker). */
export type ConsoleSend = (request: WorkerRequest) => Promise<ConsoleRequestOutcome>;

/** The read-only allowlist (decision D68): the `read.*` family plus the three read-only
 *  non-read types. NOTHING else may cross the boundary through the console handle. */
export const CONSOLE_READ_ONLY_ALLOWLIST: readonly WorkerRequest['type'][] = [
  'read.summary',
  'read.list',
  'read.object',
  'read.children',
  'read.rawXml',
  'read.math',
  'read.mathScope',
  'read.references',
  'read.manifest',
  'read.rules',
  'read.libraryInfo',
  'read.layout',
  'read.qual',
  'read.fbc',
  'read.groups',
  'read.comp',
  'read.multi',
  'read.unmodelledPackage',
  'read.outline',
  'read.search',
  'session.serialize',
  'validate',
  'history.state',
];

/** The refusal message's stable prefix (the e2e asserts on it). */
export const CONSOLE_REFUSAL_PREFIX = 'window.sbmlWorkbench is read-only';

/** `true` when `type` may cross the console boundary (decision D68's enforcement). */
export function consoleRequestAllowed(type: string): boolean {
  return (CONSOLE_READ_ONLY_ALLOWLIST as readonly string[]).includes(type);
}

/** The history-state answer (the D26 shape, kept). */
export interface ConsoleHistoryState {
  revision: number;
  canUndo: boolean;
  canRedo: boolean;
  depth: number;
}

/** An object address: at least one of handle / structural path / sid (the `read.object` and
 *  `read.rawXml` conventions; spec section 4.4). */
export interface ConsoleObjectAddress {
  handle?: Handle;
  path?: string;
  sid?: string;
}

/**
 * The read-only async proxy (spec section 8 F-SHOWCASE P2). Every method answers a Promise of
 * the worker's validated JSON for the CURRENT document, and rejects with an `Error` — a
 * read-only refusal for a non-allowlisted type, the protocol's error message otherwise.
 */
export interface WorkbenchConsoleHandle {
  /* ---- The D26 pair (kept byte-compatible: the editing e2e drives these) ------------ */

  /** The live document's serialisation (the same string the snapshot history stores), or a
   *  rejection when no document is open. */
  serialize(): Promise<string>;
  /** The snapshot history's state (spec section 4.6). */
  historyState(): Promise<ConsoleHistoryState>;

  /* ---- The read family (one method per read-only protocol request) ------------------ */

  /** The document summary: level, version, model identity, declared packages. */
  summary(): Promise<{ revision: number; summary: Summary }>;
  /** The navigator outline: model meta, component groups with counts, declarations, notes, RDF
   *  statements, annotation texts. */
  outline(): Promise<OutlineResult>;
  /** One page of one component group (`kind` is the list's XML name, `listOfSpecies`, ...). */
  list(kind: string, options?: ReadListOptions): Promise<ListResult>;
  /** The typed form data of one object (by handle, structural path or sid). */
  object(address: ConsoleObjectAddress): Promise<ObjectResult>;
  /** The child elements of the object behind `handle`. */
  children(handle: Handle): Promise<ChildrenResult>;
  /** The stored XML of one object's subtree (by handle or structural path). */
  rawXml(address: Omit<ConsoleObjectAddress, 'sid'>): Promise<RawXmlResult>;
  /** One formula field of an object as the `MathNode` tree JSON (by handle or path). */
  math(address: Omit<ConsoleObjectAddress, 'sid'>, field: string): Promise<MathResult>;
  /** Every site that refers to the identifier `sid`, in the main model, or in the `comp` model
   *  definition that contains the object at the structural path `scope`. */
  references(sid: string, scope?: string): Promise<{ revision: number; sites: ReferenceSite[] }>;
  /** The identifier search (fuzzy, by id/name/metaid). */
  search(query: string, limit?: number): Promise<SearchResult>;
  /** The validation run: `Issue[]` tagged with the revision they belong to. */
  issues(): Promise<{ revision: number; issues: Issue[] }>;
  /** The complete rule table. */
  rules(): Promise<{ rules: RuleInfo[] }>;
  /** The manifest: every typed class with its attributes, children and lists. */
  manifest(): Promise<{ manifest: Record<string, unknown>[] }>;
  /** The stored layout of the document (spec section 8 F-PKG layout). */
  layout(): Promise<LayoutResult>;
  /** The compiled-in library identity (the About page's version source). */
  libraryInfo(): Promise<LibraryInfoResult>;

  /* ---- The enforcement boundary ------------------------------------------------------ */

  /** The low-level gated passthrough: `request(type, args)` runs `type` through the SAME
   *  read-only allowlist as every convenience method and REFUSES anything else with a
   *  `${CONSOLE_REFUSAL_PREFIX}` error. Documented so devtools users can reach the whole read
   *  family (including the package walks `read.qual` … `read.multi`); the refusal is the
   *  guarantee, and `tests/consoleProxy.test.ts` + `e2e/consoleHandle.spec.ts` pin it. */
  request(type: string, args?: Record<string, unknown>): Promise<unknown>;
  /** The allowlist itself, for introspection (`window.sbmlWorkbench.readOnlyRequestTypes`). */
  readOnlyRequestTypes: readonly string[];
}

/** Builds the console handle over a sender. The store wires `send` to its supervisor; the tests
 *  wire it to a fake (that is how the refusal is pinned without a worker). */
export function createWorkbenchConsoleHandle(send: ConsoleSend): WorkbenchConsoleHandle {
  /** The one gate (decision D68): refuse, then send, then unwrap. */
  async function gated(type: string, args: Record<string, unknown> = {}): Promise<unknown> {
    if (!consoleRequestAllowed(type)) {
      throw new Error(
        `${CONSOLE_REFUSAL_PREFIX}: the request type "${type}" is not on the read-only ` +
          `allowlist. The console handle can look; it cannot edit — every change goes through ` +
          `the app's UI. Allowed types: ${CONSOLE_READ_ONLY_ALLOWLIST.join(', ')}.`,
      );
    }
    // The cast is honest: `type` passed the allowlist (so it is a known protocol type), the
    // args are the caller's (devtools) business, and the supervisor validates every RESPONSE
    // against the zod schema of the request type before it gets here.
    const request = { requestId: '', type, ...args } as WorkerRequest;
    const outcome = await send(request);
    if (!outcome.ok) {
      throw new Error(outcome.error.message);
    }
    return outcome.result;
  }

  async function gatedTyped<T>(type: string, args: Record<string, unknown> = {}): Promise<T> {
    // The answer was validated by the request type's zod schema in the supervisor; the cast
    // re-states the type the schema produces (see ResultTypeMap in protocol/messages.ts).
    return (await gated(type, args)) as T;
  }

  return {
    async serialize() {
      const result = await gatedTyped<{ xml: string }>('session.serialize');
      return result.xml;
    },
    historyState() {
      return gatedTyped<ConsoleHistoryState>('history.state');
    },
    summary() {
      return gatedTyped<{ revision: number; summary: Summary }>('read.summary');
    },
    outline() {
      return gatedTyped<OutlineResult>('read.outline');
    },
    list(kind, options) {
      return gatedTyped<ListResult>('read.list', { kind, options });
    },
    object(address) {
      return gatedTyped<ObjectResult>('read.object', { ...address });
    },
    children(handle) {
      return gatedTyped<ChildrenResult>('read.children', { handle });
    },
    rawXml(address) {
      return gatedTyped<RawXmlResult>('read.rawXml', { ...address });
    },
    math(address, field) {
      return gatedTyped<MathResult>('read.math', { ...address, field });
    },
    references(sid, scope) {
      return gatedTyped<{ revision: number; sites: ReferenceSite[] }>('read.references', {
        sid,
        ...(scope === undefined ? {} : { scope }),
      });
    },
    search(query, limit) {
      return gatedTyped<SearchResult>('read.search', { query, limit });
    },
    issues() {
      return gatedTyped<{ revision: number; issues: Issue[] }>('validate');
    },
    rules() {
      return gatedTyped<{ rules: RuleInfo[] }>('read.rules');
    },
    manifest() {
      return gatedTyped<{ manifest: Record<string, unknown>[] }>('read.manifest');
    },
    layout() {
      return gatedTyped<LayoutResult>('read.layout');
    },
    libraryInfo() {
      return gatedTyped<LibraryInfoResult>('read.libraryInfo');
    },
    request(type, args) {
      return gated(type, args);
    },
    readOnlyRequestTypes: CONSOLE_READ_ONLY_ALLOWLIST,
  };
}
