/**
 * The document session (workbench spec, sections 4.1 and 4.4): the worker owns the only live
 * document. This module holds the wasm `SbmlDocument`, the revision counter, and the object
 * handles — the `{ revision, nodeId, path, id }` triples that address elements across the worker
 * boundary.
 *
 * Handle resolution follows spec section 4.4: by `nodeId` while the handle's `revision` matches
 * the live document, otherwise by structural `path`, falling back to the `id`/`metaid` recorded
 * in the handle when the path no longer resolves.
 *
 * The wasm module is loaded lazily on the first document request, so a worker that only answers
 * `read.manifest` or `read.rules` still pays for the module load — but the main thread never
 * loads it (spec section 4.1; the e2e smoke test asserts this).
 */

import loadWasm, * as sbml from '../wasm-pkg/biodivine_sbml_workbench_wasm.js';
import wasmUrl from '../wasm-pkg/biodivine_sbml_workbench_wasm_bg.wasm?url';
import type {
  Handle,
  Issue,
  ListResult,
  ListRow,
  OutlineResult,
  PackageInfo,
  RuleInfo,
  SearchMatch,
  SearchResult,
  Summary,
} from '../protocol/messages';
import { parsePath, resolveSegments } from '../lib/structuralPath';
import type { OutlineElement } from '../lib/outline';
import {
  buildGroups,
  buildObjectIndex,
  buildPackageAtlas,
  classifyDeclaration,
  declarationsFromRoot,
  extractAnnotation,
  extractNotesXml,
  findModelElement,
  listJsName,
  modelMetaOf,
  scanNamespaceDeclarations,
  searchEntries,
  type ObjectIndexEntry,
  type PackageAtlas,
} from '../lib/outline';
import { HandleNotFound, NoDocument } from './errors';

type SbmlDocument = sbml.SbmlDocument;
type XmlElement = sbml.XmlElement;

let loaded: typeof sbml | null = null;

/** Loads the wasm module exactly once (the panic hook of the failure model, spec section 4.5,
 *  is installed by the crate's `init()`; the module itself is fetched from the URL Vite emitted
 *  for it). */
async function ensureWasm(): Promise<typeof sbml> {
  if (loaded === null) {
    await loadWasm({ module_or_path: wasmUrl });
    sbml.init();
    loaded = sbml;
  }
  return loaded;
}

function nullableString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** Reads one attribute of an element as a nullable string (core attributes are in no namespace,
 *  so the unqualified read is the right one). The binding layer answers `undefined` for an
 *  absent attribute; the protocol carries `null`. */
function attributeOrNone(element: OutlineElement, name: string): string | null {
  return element.attribute(name) ?? null;
}

export class DocumentSession {
  private doc: SbmlDocument | null = null;
  private revision = 0;
  /** `nodeId` -> live element wrapper, valid only while `revision` is current (spec section 4.4).
   *  Cleared on every document change; handles from older revisions resolve by path. */
  private registry = new Map<string, OutlineElement>();
  /** The text of the open document: the namespace-declaration scan of the navigator runs over it
   *  (the live root's attributes alone can miss a declaration no attribute uses). */
  private openText: string | null = null;
  /** The manifest-derived package atlas, built once (the manifest is static for the worker's
   *  lifetime). */
  private atlas: Promise<PackageAtlas> | null = null;
  /** Per-revision caches of the navigator reads (spec section 7.1): the outline result and the
   *  object index. Both are dropped with the document. */
  private outlineCache: { revision: number; value: OutlineResult } | null = null;
  private indexCache: { revision: number; entries: ObjectIndexEntry[] } | null = null;

  get currentRevision(): number {
    return this.revision;
  }

  get isOpen(): boolean {
    return this.doc !== null;
  }

  /** Opens (or replaces) the document. Throws the binding layer's parse error for a document that
   *  is not well-formed XML or not readable SBML; the caller maps it to a `parseError`. */
  async open(text: string): Promise<void> {
    const wasm = await ensureWasm();
    const doc = wasm.SbmlDocument.read(text);
    this.release();
    this.doc = doc;
    this.openText = text;
    this.registry.clear();
    this.outlineCache = null;
    this.indexCache = null;
    this.revision += 1;
  }

  /** Creates the blank Level 3 Version 2 document (spec section 8, F-EDIT "New model"). */
  async newDocument(): Promise<void> {
    const wasm = await ensureWasm();
    const doc = wasm.SbmlDocument.createBlank();
    this.release();
    this.doc = doc;
    this.openText = null;
    this.registry.clear();
    this.outlineCache = null;
    this.indexCache = null;
    this.revision += 1;
  }

  /** Serialises the live document (spec section 4.6: snapshot-based history re-parses exactly
   *  this string). */
  serialize(): string {
    return this.requireDoc().toXmlString();
  }

  /** Closes the document and frees its wasm objects. */
  close(): void {
    this.release();
    this.openText = null;
    this.registry.clear();
    this.outlineCache = null;
    this.indexCache = null;
    this.revision += 1;
  }

  /** The model summary (the C0 subset of spec section 8, F-OVERVIEW). `level`/`version` are
   *  `null` when the root does not carry the attribute — a broken document still summarises
   *  instead of failing the request (see `docs/API-FINDINGS.md`, C0-2). */
  summary(): Summary {
    const doc = this.requireDoc();
    let level: number | null = null;
    let version: number | null = null;
    try {
      level = doc.level();
    } catch {
      level = null;
    }
    try {
      version = doc.version();
    } catch {
      version = null;
    }
    const model = doc.model();
    let modelId: string | null = null;
    let modelName: string | null = null;
    if (model !== undefined) {
      modelId = nullableString(model.getId());
      modelName = nullableString(model.getName());
      model.free();
    }
    // `packages()` answers plain `{ name, prefix, url, version, required }` objects (the binding
    // layer builds them with `js_sys::Object`); the protocol's zod schema validates the shape at
    // the UI boundary, so the worker does not re-validate its own outgoing message.
    const packages: PackageInfo[] = doc.packages() as PackageInfo[];
    return { level, version, modelId, modelName, hasModel: model !== undefined, packages };
  }

  /** Validates and converts every issue to its protocol shape, each with a handle to its element
   *  (spec sections 4.3 and 4.4). The wasm issue and element wrappers are freed after the
   *  conversion: read, convert to JSON, drop (spec section 5.1 rule 6). */
  validate(): Issue[] {
    const doc = this.requireDoc();
    const issues = doc.validate();
    const out: Issue[] = [];
    try {
      for (const issue of issues) {
        const element = issue.element();
        const handle = this.makeHandle(element);
        out.push({
          rule: issue.rule(),
          kind: issue.kind(),
          severity: issue.severity(),
          message: issue.message(),
          notValidated: issue.notValidated(),
          ruleSummary: issue.ruleSummary() ?? null,
          rulePackage: issue.rulePackage(),
          element: handle,
        });
        element.free();
        issue.free();
      }
    } finally {
      // `issues` is a JS array of wrappers; free any that survived a mid-loop throw.
      for (const issue of issues) {
        try {
          issue.free();
        } catch {
          // already freed
        }
      }
    }
    return out;
  }

  /** The section 5.5 manifest (validated structurally by the protocol; the tasks that consume it
   *  type it deeply). The binding layer builds every entry as a plain JS object. */
  async manifest(): Promise<unknown[]> {
    await ensureWasm();
    return sbml.sbmlManifest() as unknown[];
  }

  /** The rule table (spec section 5.3). `rules()` answers `RuleInfo` class instances, so each is
   *  converted to the protocol's plain shape and freed (read, convert to JSON, drop). */
  async rules(): Promise<RuleInfo[]> {
    await ensureWasm();
    const infos = sbml.rules();
    const out: RuleInfo[] = [];
    try {
      for (const info of infos) {
        out.push({
          id: info.id(),
          kind: info.kind(),
          severity: info.severity(),
          summary: info.summary(),
          rulePackage: info.rulePackage(),
        });
        info.free();
      }
    } finally {
      for (const info of infos) {
        try {
          info.free();
        } catch {
          // already freed
        }
      }
    }
    return out;
  }

  /* ------------------------------------------------------------------------------------------ */
  /* The navigator reads (task C1): outline, one group page, identifier search                   */
  /* ------------------------------------------------------------------------------------------ */

  /** The manifest-derived package atlas (list → package, URL → package), built once. */
  private async packageAtlas(): Promise<PackageAtlas> {
    if (this.atlas === null) {
      this.atlas = (async () => {
        await ensureWasm();
        return buildPackageAtlas(sbml.sbmlManifest() as unknown[]);
      })();
    }
    return this.atlas;
  }

  /** The per-revision object index (the search's input), built by the pure walk of
   *  `lib/outline.ts`. */
  private objectIndex(): ObjectIndexEntry[] {
    const doc = this.requireDoc();
    if (this.indexCache !== null && this.indexCache.revision === this.revision) {
      return this.indexCache.entries;
    }
    const entries = buildObjectIndex(doc.root());
    this.indexCache = { revision: this.revision, entries };
    return entries;
  }

  /** The navigator outline and the overview's document facts, in one request (spec sections 7.1
   *  and 8 F-OVERVIEW). Cached per revision. */
  async outline(): Promise<OutlineResult> {
    const doc = this.requireDoc();
    if (this.outlineCache !== null && this.outlineCache.revision === this.revision) {
      return this.outlineCache.value;
    }
    const atlas = await this.packageAtlas();
    const root = doc.root();
    const model = findModelElement(root);
    const packageOf = (listName: string): string => atlas.listPackage.get(listName) ?? 'core';

    const declarations: OutlineResult['declarations'] = [];
    const seenUrls = new Set<string>();
    const addDeclaration = (prefix: string, url: string): void => {
      if (seenUrls.has(url)) {
        return;
      }
      seenUrls.add(url);
      declarations.push({ prefix, url, classification: classifyDeclaration(url, atlas) });
    };
    // The root's own namespace first (the default `xmlns`), then the `xmlns:` scan of the
    // original text, then the namespaced attributes of the live root.
    addDeclaration('', root.namespaceUri());
    if (this.openText !== null) {
      for (const decl of scanNamespaceDeclarations(this.openText)) {
        addDeclaration(decl.prefix, decl.url);
      }
    }
    for (const decl of declarationsFromRoot(root)) {
      addDeclaration(decl.prefix, decl.url);
    }

    const annotation = extractAnnotation(model);
    const value: OutlineResult = {
      revision: this.revision,
      model: modelMetaOf(model),
      groups: buildGroups(model, packageOf),
      declarations,
      notesXml: extractNotesXml(model),
      rdfStatements: annotation.rdfStatements,
      annotationTexts: annotation.annotationTexts,
    };
    this.outlineCache = { revision: this.revision, value };
    return value;
  }

  /** One page of one component group (spec section 4.3 `list(kind, ...)`). `kind` accepts the
   *  group's `js` name (`species`), its XML name (`listOfSpecies`) or the manifest's list name;
   *  the match is exact first, then case-insensitive. Rows carry handles (spec section 4.4). */
  async list(kind: string, offset: number = 0, limit: number = 100): Promise<ListResult> {
    const entries = this.objectIndex();
    const wanted = kind.trim();
    const find = (predicate: (entryName: string) => boolean): ObjectIndexEntry[] => {
      const found = entries.filter((entry) => entry.listName !== null && predicate(entry.listName));
      return found;
    };
    let group = find((name) => name === wanted || listJsName(name) === wanted);
    if (group.length === 0) {
      const lower = wanted.toLowerCase();
      group = find(
        (name) => name.toLowerCase() === lower || listJsName(name).toLowerCase() === lower,
      );
    }
    if (group.length === 0) {
      throw new HandleNotFound(`no component group named "${kind}" in this document`);
    }
    const listName = group[0].listName ?? wanted;
    const total = group.length;
    const items: ListRow[] = [];
    for (let i = offset; i < Math.min(offset + limit, total); i += 1) {
      const entry = group[i];
      if (entry === undefined) {
        break;
      }
      items.push({
        index: i,
        kind: entry.kind,
        id: entry.id,
        name: entry.name,
        metaid: entry.metaid,
        listName,
        path: entry.path,
        handle: this.makeHandle(entry.element),
      });
    }
    return { revision: this.revision, listName, total, items };
  }

  /** The identifier search (spec section 7.1): subsequence-or-substring over id, name and
   *  metaid, ranked, capped at `limit` (default 100; the UI never needs more at once). */
  async search(query: string, limit: number = 100): Promise<SearchResult> {
    const entries = this.objectIndex();
    const { hits, truncated } = searchEntries(entries, query, limit);
    const matches: SearchMatch[] = hits.map(({ entry }) => ({
      listName: entry.listName,
      kind: entry.kind,
      id: entry.id,
      name: entry.name,
      metaid: entry.metaid,
      path: entry.path,
      handle: this.makeHandle(entry.element),
    }));
    return { revision: this.revision, query, truncated, matches };
  }

  /* ------------------------------------------------------------------------------------------ */
  /* Handles (spec section 4.4)                                                                   */
  /* ------------------------------------------------------------------------------------------ */

  /** Makes a handle for a live element and registers its node id for the current revision. */
  makeHandle(element: OutlineElement): Handle {
    const handle: Handle = {
      revision: this.revision,
      nodeId: element.nodeId(),
      path: element.path(),
      id: attributeOrNone(element, 'id') ?? attributeOrNone(element, 'metaid'),
    };
    this.registry.set(handle.nodeId, element);
    return handle;
  }

  /** Resolves a handle: by node id while the revision matches, otherwise by structural path,
   *  falling back to the recorded `id`/`metaid`. Throws a `NoDocument` when nothing is open and a
   *  plain error (mapped to `notFound`) when the handle does not resolve. */
  resolveHandle(handle: Handle): OutlineElement {
    const doc = this.requireDoc();
    if (handle.revision === this.revision) {
      const registered = this.registry.get(handle.nodeId);
      if (registered !== undefined) {
        return registered;
      }
    }
    try {
      const segments = parsePath(handle.path);
      const found = resolveSegments(doc.root(), segments);
      if (found !== null) {
        return found;
      }
    } catch {
      // A malformed path falls through to the identifier fallback, like an unresolvable one.
    }
    if (handle.id !== null) {
      const byId = this.findElementById(handle.id);
      if (byId !== null) {
        return byId;
      }
    }
    throw new HandleNotFound(
      `handle ${JSON.stringify(handle)} does not resolve in revision ${this.revision}`,
    );
  }

  /* ------------------------------------------------------------------------------------------ */

  private requireDoc(): SbmlDocument {
    if (this.doc === null) {
      throw new NoDocument('this request');
    }
    return this.doc;
  }

  /** Depth-first search for an element whose `id` or `metaid` attribute matches, the last-resort
   *  handle fallback of spec section 4.4. */
  private findElementById(id: string): XmlElement | null {
    const doc = this.requireDoc();
    const stack: XmlElement[] = [doc.root()];
    while (stack.length > 0) {
      const element = stack.pop() as XmlElement;
      if (attributeOrNone(element, 'id') === id || attributeOrNone(element, 'metaid') === id) {
        return element;
      }
      for (const child of element.childElements()) {
        stack.push(child);
      }
    }
    return null;
  }

  private release(): void {
    if (this.doc !== null) {
      this.doc.free();
      this.doc = null;
    }
  }
}
