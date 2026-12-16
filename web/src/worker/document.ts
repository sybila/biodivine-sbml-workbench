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
  AttributeValueRead,
  ChildElement,
  ReadListOptions,
  ChildrenResult,
  Handle,
  InfixVerdict,
  Issue,
  LayoutResult,
  ListResult,
  ListRow,
  MathCheckResult,
  MathJsonNode,
  MathResult,
  MathScopeResult,
  ObjectAttribute,
  ObjectResult,
  OutlineResult,
  PackageInfo,
  RawXmlResult,
  RuleInfo,
  SearchMatch,
  SearchResult,
  Summary,
  DiffResult,
  QualResult,
  FbcResult,
  GroupsResult,
  CompResult,
  MultiResult,
  UnmodelledResult,
} from '../protocol/messages';
import { parsePath, resolveSegments } from '../lib/structuralPath';
import {
  diffDocuments,
  type DiffIndexedAttribute,
  type DiffIndexedDocument,
  type DiffIndexedEntry,
} from '../lib/docDiff';
import type { OutlineElement } from '../lib/outline';
import { walkLayouts } from '../lib/layoutWalk';
import { walkQual } from '../lib/qualWalk';
import { walkFbc } from '../lib/fbcWalk';
import { walkGroups } from '../lib/groupsWalk';
import { walkComp } from '../lib/compWalk';
import { walkMulti } from '../lib/multiWalk';
import { walkUnmodelled } from '../lib/unmodelledWalk';
import {
  referenceSiteSchema,
  renameSiteSchema,
  type ReferenceSite,
  type RenameSite,
} from '../protocol/messages';
import {
  buildGroups,
  buildObjectIndex,
  buildPackageAtlas,
  classifyDeclaration,
  declarationsFromRoot,
  extractAnnotation,
  extractNotesXml,
  findModelElement,
  identifierOf,
  listJsName,
  modelMetaOf,
  scanNamespaceDeclarations,
  searchEntries,
  type ObjectIndexEntry,
  type PackageAtlas,
} from '../lib/outline';
import {
  buildClassIndex,
  classesForElement,
  parseManifest,
  unifiedAttributes,
  type ClassIndex,
  type ManifestAttribute,
  type UnifiedAttribute,
} from '../lib/manifest';
import {
  childListsOf,
  firstMathElement,
  firstMathXml,
  isReactionItem,
  kineticLawMathElement,
  mathFieldsOf,
  notesXmlOf,
  reactionEquationOf,
  reactionSidesOf,
  typedAttributeRead,
  type TypedContext,
} from '../lib/elementData';
import { formatRuleFormula, ruleFormulaLhs } from '../lib/ruleFormula';
import { queryEntries } from '../lib/listQuery';
import { HandleNotFound, InvalidRequest, NoDocument, rethrowEditError } from './errors';
import { SnapshotHistory, type HistoryLimits } from './history';
import type { EditCreateItem, EditResult, SaveLayoutNodePosition } from '../protocol/messages';

/** The address of a `read.object` request: handle, structural path or identifier (spec section
 *  4.3; the path form addresses the id-less rules, API-FINDINGS C1-4). */
export interface ObjectTarget {
  handle?: Handle;
  path?: string;
  sid?: string;
}

type SbmlDocument = sbml.SbmlDocument;
type XmlElement = sbml.XmlElement;

/** The MathML kinds that have no typeset form: a formula containing one of them is not
 *  representable, and the inspector shows the stored XML with the explanation instead (task C3,
 *  spec section 8 F-MATH: "Formulas the printer cannot render losslessly ... open in raw XML mode
 *  with an explanation"). */
const UNREPRESENTABLE_MATH_KINDS = new Set(['semantics', 'annotation', 'annotation-xml']);

/** Validates the A3 bridge's `toInfix` answer (a plain JS object) against the protocol's shape:
 *  a malformed verdict is a worker-internal problem, never a cast through (spec section 10.3). */
function toInfixVerdict(raw: unknown): InfixVerdict {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('the infix bridge answered a value that is not an object');
  }
  const record = raw as {
    text?: unknown;
    losslesslyEditable?: unknown;
    marker?: unknown;
    offenders?: unknown;
  };
  if (
    typeof record.text !== 'string' ||
    typeof record.losslesslyEditable !== 'boolean' ||
    typeof record.marker !== 'string' ||
    !Array.isArray(record.offenders)
  ) {
    throw new Error('the infix bridge answered an object without the A3 contract fields');
  }
  const offenders = record.offenders.flatMap((entry) => {
    if (
      typeof entry === 'object' &&
      entry !== null &&
      typeof (entry as { xml?: unknown }).xml === 'string' &&
      typeof (entry as { opaque?: unknown }).opaque === 'boolean'
    ) {
      return [
        { xml: (entry as { xml: string }).xml, opaque: (entry as { opaque: boolean }).opaque },
      ];
    }
    return [];
  });
  return {
    text: record.text,
    losslesslyEditable: record.losslesslyEditable,
    marker: record.marker,
    offenders,
  };
}

/** Reads the structured syntax-error list off a thrown `SbmlValueError` (the A3 bridge's
 *  `parseInfix` failure model): `null` when the thrown value is not that shape, so the caller
 *  rethrows anything else untouched. The spans are the UTF-16 code-unit offsets the bridge
 *  exposes (task A3) — they slice the editor's JavaScript string directly. */
function syntaxSpansOf(
  error: unknown,
): Array<{ start: number; end: number; message: string }> | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const record = error as { name?: unknown; errors?: unknown };
  if (record.name !== 'SbmlValueError' || !Array.isArray(record.errors)) {
    return null;
  }
  const spans = record.errors.flatMap((entry) => {
    if (
      typeof entry === 'object' &&
      entry !== null &&
      typeof (entry as { start?: unknown }).start === 'number' &&
      typeof (entry as { end?: unknown }).end === 'number' &&
      typeof (entry as { message?: unknown }).message === 'string'
    ) {
      return [
        {
          start: (entry as { start: number }).start,
          end: (entry as { end: number }).end,
          message: (entry as { message: string }).message,
        },
      ];
    }
    return [];
  });
  return spans;
}

/** The bridge's reference-site fields as the protocol schema states them (task C6): the worker
 *  validates the A4 bridge's plain objects at its own boundary like anywhere else (spec section
 *  10.3 — no unchecked casts). `owner` is the workbench's own addition and is not part of the
 *  bridge's answer, hence the `pick`. */
const BRIDGE_SITE_FIELDS = referenceSiteSchema.pick({
  kind: true,
  class: true,
  classNamespace: true,
  attribute: true,
  attributeNamespace: true,
  refKind: true,
  path: true,
  nodeId: true,
  value: true,
});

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

/** The raw text of an attribute by local name, unqualified reads winning (a package attribute
 *  with the same local name is the fallback). `null` when the element does not carry it. */
function rawAttributeOf(element: OutlineElement, name: string): string | null {
  const direct = element.attribute(name);
  if (direct !== undefined) {
    return direct;
  }
  for (const attr of element.attributes()) {
    if (attr.name === name) {
      return attr.value;
    }
  }
  return null;
}

export class DocumentSession {
  private doc: SbmlDocument | null = null;
  private revision = 0;
  /** The snapshot history of spec section 4.6 (decision D24): `stack[cursor]` is the live
   *  document's serialisation; every edit transaction pushes one snapshot, undo/redo re-parse.
   *  The limits are configurable so the unit test can lower the byte cap (D24). */
  private readonly history: SnapshotHistory;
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

  constructor(limits?: HistoryLimits) {
    this.history = new SnapshotHistory(limits);
  }

  get currentRevision(): number {
    return this.revision;
  }

  get isOpen(): boolean {
    return this.doc !== null;
  }

  /** The live document's current serialisation — the snapshot the history holds and the worker
   *  pushes to the supervisor as the last good state after every transaction (spec section 4.5:
   *  a restart reloads "the last good snapshot"). `null` when no document is open. */
  get currentSnapshot(): string | null {
    return this.history.current;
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
    // The baseline of the snapshot history: the serialisation of the freshly parsed document (not
    // the raw text — the history stores serialisations, so undoing to the baseline answers the
    // same bytes the baseline was made of).
    this.history.reset(doc.toXmlString());
  }

  /** Creates the blank Level 3 Version 2 document of spec section 8 F-EDIT "New model": a model
   *  and one compartment, which validates cleanly (the unit test pins it). The binding layer's
   *  `createBlank` yields the empty root; the app's New menu item opens THIS document (decision
   *  D22, `wasm/src/edit.rs::create_blank_model_xml`). */
  async newDocument(): Promise<void> {
    const wasm = await ensureWasm();
    const text = wasm.createBlankModelXml();
    const doc = wasm.SbmlDocument.read(text);
    this.release();
    this.doc = doc;
    this.openText = text;
    this.registry.clear();
    this.outlineCache = null;
    this.indexCache = null;
    this.revision += 1;
    this.history.reset(doc.toXmlString());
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
    this.history.clear();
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

  /** The version of `biodivine-lib-sbml` compiled into this wasm module (task C9 part 2, spec
   *  section 8 F-SHOWCASE). The module's `build.rs` baked it out of `Cargo.lock` — cargo's own
   *  resolved metadata — so the About page never hardcodes it. */
  async libraryVersion(): Promise<string> {
    await ensureWasm();
    return sbml.libraryVersion();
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
   *  the match is exact first, then case-insensitive. Rows carry handles (spec section 4.4).
   *
   *  The filter, the sort and the pagination all run HERE, worker-side (the advisor's condition
   *  for C1B: the UI never pulls a whole list into memory to sort or filter), and the requested
   *  `columns` travel with the rows as typed values — one request answers a whole table page,
   *  equation data for reactions included (spec section 4.4; the e2e pins the request count). */
  async list(kind: string, options: ReadListOptions = {}): Promise<ListResult> {
    const entries = this.objectIndex();
    const wanted = kind.trim();
    const find = (predicate: (entryName: string) => boolean): ObjectIndexEntry[] => {
      // Model-scoped only (task C6): the `comp` model definitions join the OBJECT INDEX (so the
      // search, the formula scope and the reference owners reach them — API-FINDINGS B2-4), but
      // the component tables keep the navigator's group counts: a definition's `listOfParameters`
      // is not the model's `listOfParameters` group.
      const found = entries.filter(
        (entry) =>
          entry.listName !== null &&
          entry.definitionPath === undefined &&
          predicate(entry.listName),
      );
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
    const itemKind = group[0].kind;
    const isReaction = isReactionItem(listName, itemKind);

    // The manifest records of this group's items: the attribute table the typed column reads and
    // the attribute sort go through (core first, so a core `id` wins over a package `id`).
    const { attributes: unified } = await this.groupAttributes(itemKind);
    const attributeByName = new Map<string, ManifestAttribute>();
    for (const attribute of unified) {
      if (!attributeByName.has(attribute.name)) {
        attributeByName.set(attribute.name, {
          name: attribute.name,
          js: attribute.js,
          type: attribute.type,
          required: attribute.required,
          package: attribute.packageName,
        });
      }
    }

    const offset = options.offset ?? 0;
    const limit = options.limit ?? 100;
    const sort = options.sort;
    const identityFields = new Set(['index', 'id', 'name', 'metaid']);
    const sortByAttribute = sort !== undefined && !identityFields.has(sort.by) ? sort.by : null;
    const { total, items: sliced } = queryEntries(group, {
      filter: options.filter,
      sort,
      offset,
      limit,
      attributeValue:
        sortByAttribute !== null
          ? (entry) => {
              const attribute = attributeByName.get(sortByAttribute);
              if (attribute === undefined) {
                return null;
              }
              const context = this.typedContextFor(entry.element);
              try {
                const read = typedAttributeRead(attribute, context);
                // A malformed value sorts as absent (last): the sort must never fail on a broken
                // document, and the cell itself still shows the malformed state.
                return read.state === 'ok' ? read.value : null;
              } finally {
                this.releaseTyped(context);
              }
            }
          : undefined,
    });

    const columns = options.columns ?? [];
    const items: ListRow[] = [];
    for (let i = 0; i < sliced.length; i += 1) {
      const entry = sliced[i];
      const handle = this.makeHandle(entry.element);
      const row: ListRow = {
        index: offset + i,
        kind: entry.kind,
        id: entry.id,
        name: entry.name,
        metaid: entry.metaid,
        listName,
        path: entry.path,
        handle,
      };
      if (columns.length > 0) {
        row.values = this.readColumnValues(entry.element, entry.kind, columns, attributeByName);
      }
      if (isReaction) {
        // The equation column's data and the rate-law column ride along in the same page request
        // (the advisor's one-request-per-page invariant, equations included). The rate law ships
        // BOTH renderings (task GHGAPS, gap GAP-1): the stored MathML source (`rateLawXml`) and
        // the A3 bridge's infix verdict (`rateLawInfix`) the column shows by default. The bridge
        // walk is read-convert-drop like `math()`'s (spec section 5.1 rule 6); the row-build cost
        // is measured and recorded in the GHGAPS block of /sandbox/TASK-LOG.md.
        row.equation = reactionEquationOf(entry.element);
        const mathElement = kineticLawMathElement(entry.element);
        row.rateLawXml = mathElement === null ? null : mathElement.toXmlString();
        row.rateLawInfix = this.infixVerdictOf(mathElement);
      }
      items.push(row);
    }
    return { revision: this.revision, listName, total, items };
  }

  /** The A3 bridge's infix verdict on one `<math>` element (task GHGAPS, gaps GAP-1/GAP-2), or
   *  `null` when there is no element or it sits outside the subset the library models (then
   *  `MathNode.fromElement` answers nothing and no honest text form exists). Read-convert-drop:
   *  the wrapper the walk creates is freed before the method returns (spec section 5.1 rule 6),
   *  exactly like `math()`'s bridge use. */
  private infixVerdictOf(mathElement: OutlineElement | null): InfixVerdict | null {
    if (mathElement === null) {
      return null;
    }
    // `OutlineElement` is the structural subset the wasm `XmlElement` satisfies (lib/outline.ts);
    // the binding's `fromElement` takes the concrete type.
    const node = sbml.MathNode.fromElement(mathElement as sbml.XmlElement);
    if (node === undefined || node === null) {
      return null;
    }
    try {
      return toInfixVerdict(node.toInfix());
    } finally {
      try {
        node.free();
      } catch {
        // A wrapper the garbage collector already finalised; nothing to drop.
      }
    }
  }

  /** The typed values of the requested columns of one element (the table cells). The special
   *  `mathXml` column reads the first `<math>` descendant; `mathFormula` renders the
   *  `x = f(...)` / `d(x)/dt = f(...)` form of the MathML-carrying kinds (task GHGAPS, gap GAP-2;
   *  `lib/ruleFormula.ts` decides the left-hand side per kind, the A3 bridge the right-hand
   *  side); `equation`/`rateLaw` are reaction row fields and are ignored here. Unknown column
   *  names answer `untyped` with the raw text. */
  private readColumnValues(
    element: OutlineElement,
    itemKind: string,
    columns: readonly string[],
    attributeByName: ReadonlyMap<string, ManifestAttribute>,
  ): Record<string, AttributeValueRead> {
    const values: Record<string, AttributeValueRead> = {};
    const context = this.typedContextFor(element);
    try {
      for (const column of columns) {
        if (column === 'equation' || column === 'rateLaw') {
          continue; // reaction row fields
        }
        if (column === 'mathFormula') {
          values[column] = this.mathFormulaRead(element, itemKind);
          continue;
        }
        if (column === 'mathXml') {
          const xml = firstMathXml(element);
          values[column] = xml === null ? { state: 'absent' } : { state: 'ok', value: xml };
          continue;
        }
        const attribute = attributeByName.get(column);
        if (attribute === undefined) {
          values[column] = { state: 'untyped', raw: rawAttributeOf(element, column) };
          continue;
        }
        const read = typedAttributeRead(attribute, context);
        values[column] =
          read.state === 'untyped'
            ? { state: 'untyped', raw: rawAttributeOf(element, column) }
            : read;
      }
    } finally {
      this.releaseTyped(context);
    }
    return values;
  }

  /** The `mathFormula` cell of one row (task GHGAPS, gap GAP-2; spec section 8 F-TABLES:
   *  "Rules and assignments show `x = f(...)` or `d(x)/dt = f(...)`"). The left-hand side comes
   *  from the kind and the raw attribute (`lib/ruleFormula.ts`); the right-hand side is the A3
   *  bridge's infix text of the first `<math>` descendant. The honest empty state (`absent`) is
   *  answered when there is nothing to show: a kind with no left-hand side (algebraic rule,
   *  constraint, delay, local parameter), an absent left-hand-side attribute, no `<math>`, or a
   *  `<math>` outside the subset the library models. The stored source stays reachable through
   *  the `mathXml` column either way — never a silent gap. */
  private mathFormulaRead(element: OutlineElement, itemKind: string): AttributeValueRead {
    const lhs = ruleFormulaLhs(itemKind, (name) => rawAttributeOf(element, name));
    if (lhs === null) {
      return { state: 'absent' };
    }
    const verdict = this.infixVerdictOf(firstMathElement(element));
    if (verdict === null) {
      return { state: 'absent' };
    }
    const formula = formatRuleFormula(lhs, verdict.text);
    return formula === null ? { state: 'absent' } : { state: 'ok', value: formula };
  }

  /* ------------------------------------------------------------------------------------------ */
  /* The inspector reads (task C1B): read.object, read.children, read.rawXml                     */
  /* ------------------------------------------------------------------------------------------ */

  /** Everything the inspector's typed form needs for one element, in one request (spec section
   *  8 F-INSPECT). The element is addressed by handle, structural path or identifier; the raw
   *  attributes carry their typed read, so a malformed value is one field's problem, never the
   *  request's. */
  async object(target: ObjectTarget): Promise<ObjectResult> {
    const element = this.resolveObjectTarget(target);
    const kind = element.localName();
    const { attributes: unified } = await this.groupAttributes(kind);
    const attributeByName = new Map<string, ManifestAttribute>();
    for (const attribute of unified) {
      if (!attributeByName.has(attribute.name)) {
        attributeByName.set(attribute.name, {
          name: attribute.name,
          js: attribute.js,
          type: attribute.type,
          required: attribute.required,
          package: attribute.packageName,
        });
      }
    }

    const context = this.typedContextFor(element);
    const attributes: ObjectAttribute[] = [];
    try {
      for (const attr of element.attributes()) {
        const record = attributeByName.get(attr.name);
        let typed =
          record === undefined
            ? { state: 'untyped' as const, raw: attr.value }
            : typedAttributeRead(record, context);
        if (typed.state === 'untyped') {
          typed = { state: 'untyped', raw: attr.value };
        }
        attributes.push({
          name: attr.name,
          namespaceUri: attr.namespaceUri,
          value: attr.value,
          typed,
        });
      }
    } finally {
      this.releaseTyped(context);
    }

    const parent = element.parent?.();
    const listName =
      parent !== undefined && parent.localName().startsWith('listOf') ? parent.localName() : null;
    // The reordering facts (task C10.3.1, spec section 8 F-EDIT P2): the element's position
    // among its parent's element children and the parent's element-child count — the inspector's
    // up/down controls address the parent list through them. The wasm element answers the index
    // directly; the fallback keeps the read total for any other `OutlineElement` implementation.
    const indexInParent =
      element.indexInParent?.() ??
      (parent === undefined
        ? 0
        : parent.childElements().findIndex((sibling) => sibling.path() === element.path()));
    const siblingCount = parent === undefined ? 1 : parent.childElements().length;
    const annotation = extractAnnotation(element);
    let annotationXml: string | null = null;
    for (const child of element.childElements()) {
      if (child.localName() === 'annotation') {
        annotationXml = child.toXmlString();
        break;
      }
    }

    return {
      revision: this.revision,
      kind,
      listName,
      indexInParent: Math.max(indexInParent, 0),
      siblingCount,
      path: element.path(),
      id: identifierOf(element, 'id'),
      name: identifierOf(element, 'name'),
      metaid: identifierOf(element, 'metaid'),
      sboTerm: rawAttributeOf(element, 'sboTerm'),
      attributes,
      mathFields: mathFieldsOf(element),
      notesXml: notesXmlOf(element),
      annotation: {
        rdfStatements: annotation.rdfStatements,
        annotationTexts: annotation.annotationTexts,
        rawXml: annotationXml,
      },
      childLists: childListsOf(element, listJsName),
      // The reaction reference sides (task GHGAPS, gap GAP-3; spec section 8 F-EDIT "Reaction
      // editor"): present for reactions only; the inspector's section renders them and every
      // add/remove/stoichiometry edit goes through the generic edit surface by each reference's
      // path, one transaction each.
      reactionSides: kind === 'reaction' ? reactionSidesOf(element) : undefined,
    };
  }

  /** The direct children of one element and its `listOf*` containers (spec section 4.3). */
  async children(handle: Handle): Promise<ChildrenResult> {
    const element = this.resolveHandle(handle);
    const children: ChildElement[] = [];
    const lists: ObjectResult['childLists'] = [];
    for (const child of element.childElements()) {
      const name = child.localName();
      if (name.startsWith('listOf')) {
        const items = child.childElements();
        lists.push({
          listName: name,
          js: listJsName(name),
          itemKind: items.length > 0 ? items[0].localName() : name.slice('listOf'.length),
          count: items.length,
        });
      } else {
        children.push({
          kind: name,
          id: identifierOf(child, 'id'),
          name: identifierOf(child, 'name'),
          path: child.path(),
          handle: this.makeHandle(child),
        });
      }
    }
    return { revision: this.revision, children, lists };
  }

  /** The element's subtree as XML text (the inspector's collapsible raw view), addressed by
   *  handle or by structural path. */
  rawXml(target: ObjectTarget): RawXmlResult {
    const element = this.resolveObjectTarget(target);
    return { revision: this.revision, xml: element.toXmlString() };
  }

  /** The stored layout of the document (task C7; spec section 8 F-PKG layout and F-NET "Use model
   *  layout"): a structural walk of the `<listOfLayouts>` content (`lib/layoutWalk.ts`, decision
   *  D36), answered as plain JSON — the network view places its nodes from it, the layout-drawing
   *  view renders it. A document without layout content answers `present: false` (never an
   *  error: the absence is a fact about the document, and both views say so honestly). */
  layout(): LayoutResult {
    const doc = this.requireDoc();
    return { revision: this.revision, ...walkLayouts(doc.root()) };
  }

  /** The qual-package content of the document (task C8; spec section 8 F-PKG qual): a structural
   *  walk (`lib/qualWalk.ts`, decision D39) answered as plain JSON — every value the STORED text,
   *  so a malformed value renders raw instead of breaking the view. */
  qual(): QualResult {
    const doc = this.requireDoc();
    return { revision: this.revision, ...walkQual(doc.root()) };
  }

  /** The fbc-package content of the document (task C8; spec section 8 F-PKG fbc): a structural
   *  walk (`lib/fbcWalk.ts`, decision D39) — flux bounds resolved against the model's parameters,
   *  gene-product associations parsed into the boolean AST with the raw-XML fallback. */
  fbc(): FbcResult {
    const doc = this.requireDoc();
    return { revision: this.revision, ...walkFbc(doc.root()) };
  }

  /** The groups-package content of the document (task C8; spec section 8 F-PKG groups): a
   *  structural walk (`lib/groupsWalk.ts`, decision D39); member references resolved against the
   *  per-revision object index (an `idRef` matches any indexed object `id`, a `metaIdRef` any
   *  indexed `metaid`), so the UI renders the members as clickable routes without re-deriving
   *  anything. */
  groups(): GroupsResult {
    const doc = this.requireDoc();
    const index = this.objectIndex();
    const byId = new Map<string, ObjectIndexEntry>();
    const byMetaid = new Map<string, ObjectIndexEntry>();
    for (const entry of index) {
      if (entry.id !== null && !byId.has(entry.id)) {
        byId.set(entry.id, entry);
      }
      if (entry.metaid !== null && !byMetaid.has(entry.metaid)) {
        byMetaid.set(entry.metaid, entry);
      }
    }
    const resolve = ({ idRef, metaIdRef }: { idRef: string | null; metaIdRef: string | null }) => {
      const entry =
        (idRef !== null ? byId.get(idRef) : undefined) ??
        (metaIdRef !== null ? byMetaid.get(metaIdRef) : undefined);
      if (entry === undefined) {
        return null;
      }
      // The route the resolved target opens: the D8 sid form when the object carries an id, the
      // D15 `@path` form when it does not (the rules, API-FINDINGS C1-4).
      const routable = entry.id !== null || entry.listName !== null;
      return {
        id: entry.id,
        kind: routable ? entry.kind : null,
        path: entry.path,
        clickable: routable,
      };
    };
    return { revision: this.revision, ...walkGroups(doc.root(), resolve) };
  }

  /** The comp-package content of the document (task C8 part 2; spec section 8 F-PKG comp item): a
   *  structural walk (`lib/compWalk.ts`, decision D39) — model definitions with their ports,
   *  external model definitions, submodels with their deletions, and every replacement site with
   *  its references resolved STRUCTURALLY inside the walk (the comp chain attributes are among
   *  the reference-table rows the manifest does not type — API-FINDINGS A4 — so they are read off
   *  the raw elements, as the task brief prescribes). */
  comp(): CompResult {
    const doc = this.requireDoc();
    return { revision: this.revision, ...walkComp(doc.root()) };
  }

  /** The multi-package content of the document (task C10.2.2; spec section 8 F-PKG multi item): a
   *  structural walk (`lib/multiWalk.ts`, decision D39 extended by D63) — species types with their
   *  instances, component indexes, in-type bonds and feature types (with possible values), the
   *  species feature trees and outward binding sites, the compartment type annotations and the ci
   *  annotations of the package's MathML extension (read off the RAW elements, degraded honestly by
   *  the view — the raw-XML fallback is the sanctioned path). A document without multi content
   *  answers `present: false` — a fact, never an error. */
  multi(): MultiResult {
    const doc = this.requireDoc();
    return { revision: this.revision, ...walkMulti(doc.root()) };
  }

  /** The raw-XML content of one of the two UNTYPED packages (task C8 part 2; spec section 8
   *  F-PKG render/spatial items, section 1.2): the declaration, the root's package attributes and
   *  every element in the package's namespace (`lib/unmodelledWalk.ts`). A document that declares
   *  the package but carries no content in it answers an empty `elements` list — the honest empty
   *  state, never an error. */
  unmodelledPackage(pkg: 'render' | 'spatial'): UnmodelledResult {
    const doc = this.requireDoc();
    return { revision: this.revision, ...walkUnmodelled(doc.root(), pkg) };
  }

  /** One MathML field as a formula tree (task C3, spec section 8 F-MATH): the worker walks the
   *  A1 `MathNode` wrapper of the field's `<math>` element and answers a plain JSON tree
   *  (read-convert-drop: every wrapper the walk creates is freed before the method returns).
   *
   *  A formula the renderer cannot typeset honestly — a `<math>` outside the library's MathML
   *  subset, a subtree containing `semantics`/`annotation`/`annotation-xml` (no typeset form), or
   *  any child element outside the subset (`MathNode::children` skips those; the walk checks the
   *  raw children, so nothing is silently dropped) — answers `representable: false` with the
   *  reason and a `null` tree, and always carries the stored XML for the fallback view. */
  math(target: ObjectTarget & { field: string }): MathResult {
    const element = this.resolveObjectTarget(target);
    // The field addresses the `<math>` element below the object: `math` (a direct child), or
    // `<child>.math` (`kineticLaw.math`, `trigger.math`, ...). A segment that is not a direct
    // child resolves through a `listOf*` container's items (task C5: an event's trigger sits in
    // `listOfTriggers`, and `mathFieldsOf` names the field after the item).
    let current: OutlineElement | null = element;
    for (const segment of target.field.split('.')) {
      if (current === null) {
        break;
      }
      const direct: OutlineElement | undefined = current
        .childElements()
        .find((child) => child.localName() === segment);
      if (direct !== undefined) {
        current = direct;
        continue;
      }
      let throughList: OutlineElement | null = null;
      for (const child of current.childElements()) {
        if (!child.localName().startsWith('listOf')) {
          continue;
        }
        const item = child.childElements().find((candidate) => candidate.localName() === segment);
        if (item !== undefined) {
          throughList = item;
          break;
        }
      }
      current = throughList;
    }
    if (current === null || current.localName() !== 'math') {
      throw new InvalidRequest(`read.math: the object has no field "${target.field}"`);
    }
    const xml = current.toXmlString();
    const base = { revision: this.revision, field: target.field, xml };
    // `OutlineElement` is the structural subset the wasm `XmlElement` satisfies (lib/outline.ts);
    // the binding's `fromElement` takes the concrete type.
    const node = sbml.MathNode.fromElement(current as sbml.XmlElement);
    if (node === undefined || node === null) {
      return {
        ...base,
        representable: false,
        reason:
          'the <math> element is outside the MathML subset the library models, so no typeset form exists; the stored XML is shown instead.',
        tree: null,
        infix: null,
      };
    }
    const toFree: Array<{ free(): void }> = [];
    toFree.push(node);
    try {
      // The A3 bridge's verdict on the same formula (task C5): the infix text, the lossless
      // editability verdict and the offenders — computed here so the editor's open/refuse
      // decision needs no second request. `toInfix` answers a plain object; validate it at the
      // boundary (spec section 10.3).
      const infixVerdict = toInfixVerdict(node.toInfix());
      const { tree, problems } = this.walkFormula(node, this.ciLabelIndex(), toFree);
      if (problems.size > 0) {
        const listed = [...problems].join(', ');
        return {
          ...base,
          representable: false,
          reason: `the formula contains ${listed}. The workbench typesets only what the formula tree can represent faithfully, so the stored XML is shown instead of a rendering that would be wrong.`,
          tree: null,
          infix: infixVerdict,
        };
      }
      return { ...base, representable: true, reason: null, tree, infix: infixVerdict };
    } finally {
      // Read-convert-drop (spec section 5.1 rule 6): nothing the walk created outlives the call.
      for (const wrapper of toFree) {
        try {
          wrapper.free();
        } catch {
          // A wrapper the garbage collector already finalised; nothing to drop.
        }
      }
    }
  }

  /** The shared walk of a `MathNode` tree into the protocol's JSON tree, with the renderer's
   *  representability verdict accumulated in `problems` (task C3; task C5 reuses it for the
   *  editor's live preview). Every wrapper the walk touches is pushed onto `toFree` by the
   *  caller's ownership (read-convert-drop, spec section 5.1 rule 6). */
  private walkFormula(
    node: sbml.MathNode,
    labels: Map<string, string>,
    toFree: Array<{ free(): void }>,
  ): { tree: MathJsonNode; problems: Set<string> } {
    const problems = new Set<string>();
    const walk = (formula: sbml.MathNode): MathJsonNode => {
      const kind = formula.kind();
      if (UNREPRESENTABLE_MATH_KINDS.has(kind)) {
        problems.add(`<${kind}>`);
      }
      const ci = formula.ciName() ?? null;
      const entry: MathJsonNode = {
        kind,
        ci,
        label: ci !== null ? (labels.get(ci) ?? null) : null,
        cn: formula.cnValue() ?? null,
        cnType: formula.cnType() ?? null,
        cnUnits: null,
        csymbol: formula.csymbolName() ?? null,
        csymbolUrl: formula.csymbolUrl() ?? null,
        children: [],
      };
      const owner = formula.element();
      toFree.push(owner);
      // `sbml:units` on a `cn` (the L3 style renders it after the number). The wrapper has a
      // units accessor since task A3 (`cnUnits`), but the raw element's local-name scan is the
      // reading C3 pinned (API-FINDINGS C3-1) and stays: one source for both request types.
      if (kind === 'cn') {
        for (const attribute of owner.attributes()) {
          if (attribute.name === 'units') {
            entry.cnUnits = attribute.value;
            break;
          }
        }
      }
      for (const raw of owner.childElements()) {
        toFree.push(raw);
        const child = sbml.MathNode.fromElement(raw);
        if (child === undefined || child === null) {
          // Outside the subset: the typed tree would skip it silently; the formula is not
          // representable, and the fallback view shows the stored XML.
          problems.add(`<${raw.localName()}>`);
          continue;
        }
        toFree.push(child);
        const walked = walk(child);
        entry.children.push(walked);
        if (
          kind === 'cn' &&
          walked.kind === 'sep' &&
          // A `rational` or `e-notation` number is two tokens around a `<sep/>`; the tree API's
          // `cnValue` concatenates the tokens and loses the separator's position, so printing the
          // payload would render wrong math (API-FINDINGS C3-2). Fall back to the stored XML.
          !problems.has('<cn> with a <sep> separator')
        ) {
          problems.add('<cn> with a <sep> separator');
        }
      }
      return entry;
    };
    return { tree: walk(node), problems };
  }

  /** Parses formula text for the infix editor's diagnostics (task C5, spec section 8 F-MATH):
   *  the library's `math::infix` parser through the A3 bridge, in a throwaway probe document —
   *  the check is stateless, needs no open document and is never a transaction. Syntax errors
   *  come back as DATA (`{start, end, message}`, spans in UTF-16 code-unit offsets — the bridge's
   *  conversion, slice-able in the editor), never as protocol errors. On success the parsed tree
   *  rides along as the live preview, or `null` when the renderer cannot typeset it faithfully
   *  (the same representability verdict `read.math` applies). */
  checkMath(infixText: string): MathCheckResult {
    const probe = sbml.SbmlDocument.createBlank();
    try {
      let node: sbml.MathNode;
      try {
        node = sbml.MathNode.parseInfix(probe, infixText);
      } catch (error) {
        const spans = syntaxSpansOf(error);
        if (spans === null) {
          throw error;
        }
        return { errors: spans, tree: null };
      }
      const toFree: Array<{ free(): void }> = [];
      toFree.push(node);
      try {
        // The preview resolves ci labels against the OPEN document when there is one (the probe
        // document holds no objects); the parse itself does not depend on it.
        const labels = this.doc === null ? new Map<string, string>() : this.ciLabelIndex();
        const { tree, problems } = this.walkFormula(node, labels, toFree);
        return { errors: [], tree: problems.size > 0 ? null : tree };
      } finally {
        for (const wrapper of toFree) {
          try {
            wrapper.free();
          } catch {
            // already finalised
          }
        }
      }
    } finally {
      probe.free();
    }
  }

  /** The identifiers in scope for a formula at `target` (task C5): the object index's species,
   *  parameters, compartments, reactions and function definitions — derived from the index,
   *  never hardcoded — plus the kinetic law's own local parameters when the target addresses a
   *  reaction or a kinetic law with them. */
  mathScope(target: { handle?: Handle; path?: string }): MathScopeResult {
    const scopeKind = (listName: string): MathScopeResult['identifiers'][number]['kind'] | null => {
      switch (listName) {
        case 'listOfSpecies':
          return 'species';
        case 'listOfParameters':
          return 'parameter';
        case 'listOfCompartments':
          return 'compartment';
        case 'listOfReactions':
          return 'reaction';
        case 'listOfFunctionDefinitions':
          return 'functionDefinition';
        default:
          return null;
      }
    };
    const identifiers: MathScopeResult['identifiers'] = [];
    for (const entry of this.objectIndex()) {
      if (entry.id === null || entry.listName === null) {
        continue;
      }
      const kind = scopeKind(entry.listName);
      if (kind !== null) {
        identifiers.push({ name: entry.id, kind, label: entry.name });
      }
    }
    // The kinetic law's local parameters are scoped to THAT law only: they join the scope when
    // the editor addresses a reaction (or the kinetic law itself).
    if (target.handle !== undefined || target.path !== undefined) {
      let resolved: OutlineElement | null = null;
      try {
        resolved = this.resolveObjectTarget(target);
      } catch {
        resolved = null; // an unresolvable target simply has no local scope
      }
      if (resolved !== null) {
        const kineticLaw =
          resolved.localName() === 'kineticLaw'
            ? resolved
            : (resolved.childElements().find((child) => child.localName() === 'kineticLaw') ??
              null);
        if (kineticLaw !== null) {
          // The kinetic law's local parameters live in `listOfLocalParameters` (the SBML name;
          // `listOfParameters` is the MODEL's parameter list, a different scope).
          const parameters = kineticLaw
            .childElements()
            .find((child) => child.localName() === 'listOfLocalParameters');
          if (parameters !== undefined) {
            for (const parameter of parameters.childElements()) {
              const name = identifierOf(parameter, 'id');
              if (name !== null) {
                identifiers.push({
                  name,
                  kind: 'localParameter',
                  label: identifierOf(parameter, 'name'),
                });
              }
            }
          }
        }
      }
    }
    return { revision: this.revision, identifiers };
  }

  /** The `ci` → object-name map of the open document (the renderer's "labels by name" mode):
   *  every indexed object's `id` to its `name`, first declaration winning. */
  private ciLabelIndex(): Map<string, string> {
    const map = new Map<string, string>();
    for (const entry of this.objectIndex()) {
      if (entry.id !== null && entry.name !== null && !map.has(entry.id)) {
        map.set(entry.id, entry.name);
      }
    }
    return map;
  }

  /** Resolves a `read.object` address: handle first, then structural path, then the identifier
   *  (the last-resort lookup of spec section 4.4; it is also what a cold load of an object URL
   *  uses). */
  private resolveObjectTarget(target: ObjectTarget): OutlineElement {
    if (target.handle !== undefined) {
      return this.resolveHandle(target.handle);
    }
    if (target.path !== undefined) {
      try {
        const segments = parsePath(target.path);
        const found = resolveSegments(this.requireDoc().root(), segments);
        if (found !== null) {
          return found;
        }
      } catch {
        // A malformed path falls through to the identifier lookup, like an unresolvable one.
      }
    }
    if (target.sid !== undefined) {
      const byId = this.findElementById(target.sid);
      if (byId !== null) {
        return byId;
      }
    }
    throw new HandleNotFound(
      `read.object: none of handle/path/sid (${JSON.stringify(target)}) resolves in revision ${this.revision}`,
    );
  }

  /** The manifest attributes of the elements named `localName`, deduplicated (core first). */
  private async groupAttributes(localName: string): Promise<{ attributes: UnifiedAttribute[] }> {
    const index = await this.classes();
    const classes = classesForElement(index, localName);
    return { attributes: unifiedAttributes(classes) };
  }

  /** The manifest class index, built once (the manifest is static for the worker's lifetime). */
  private classIndex: Promise<ClassIndex> | null = null;
  private classes(): Promise<ClassIndex> {
    if (this.classIndex === null) {
      this.classIndex = (async () => {
        await ensureWasm();
        return buildClassIndex(parseManifest(sbml.sbmlManifest() as unknown[]));
      })();
    }
    return this.classIndex;
  }

  /** The typed wrapper instances an element dispatches to (most specific first, with the core
   *  upcast), or `null` for an untyped element. The caller MUST release the context with
   *  {@link releaseTyped} (read-convert-drop, spec section 5.1 rule 6). */
  private typedContextFor(element: OutlineElement): TypedContext | null {
    let instance: unknown;
    try {
      instance = element.typed?.();
    } catch {
      return null; // a freed or failing dispatch reads as untyped; the raw value still shows
    }
    if (instance === undefined || instance === null) {
      return null;
    }
    const instances: unknown[] = [instance];
    const withUpcast = instance as { upcast?: () => unknown };
    if (typeof withUpcast.upcast === 'function') {
      try {
        const base = withUpcast.upcast();
        if (base !== undefined && base !== null && base !== instance) {
          instances.push(base);
        }
      } catch {
        // Keep the most-specific instance alone.
      }
    }
    return { instances };
  }

  private releaseTyped(context: TypedContext | null): void {
    if (context === null) {
      return;
    }
    for (const instance of context.instances) {
      const freeable = instance as { free?: () => void };
      if (typeof freeable.free === 'function') {
        try {
          freeable.free();
        } catch {
          // already freed
        }
      }
    }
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
  /* The references bridge (task A4 → C6; workbench spec sections 6.2 and 8 F-INSPECT/F-EDIT)    */
  /* ------------------------------------------------------------------------------------------ */

  /** Every site of the open document that refers to `sid` (spec section 4.3 `references(sid)`;
   *  task C6): the A4 bridge's `referencesTo` answer, each site validated against the protocol's
   *  schema at this boundary (spec section 10.3 — no unchecked casts, the bridge included) and
   *  carrying the workbench's `owner`: the nearest indexed object at or above the site, which is
   *  what the "Used by" rows link to (a MathML `<ci>` site belongs to the reaction, rule or
   *  function definition whose formula spells the identifier).
   *
   *  COST (task A4's note, honoured): one model walk per call — sub-millisecond on the 320 KB
   *  fixture — so this is a USER-ACTION read (inspector selection, dialog opening, the delete
   *  confirmation), never per keystroke. */
  references(sid: string, scope?: string): { revision: number; sites: ReferenceSite[] } {
    const doc = this.requireDoc();
    const definition = modelDefinitionAround(doc.root(), scope);
    const raw = definition === null ? doc.referencesTo(sid) : doc.referencesToIn(definition, sid);
    const byPath = this.indexByPath();
    const sites: ReferenceSite[] = [];
    for (const entry of raw) {
      const parsed = BRIDGE_SITE_FIELDS.parse(entry);
      sites.push({ ...parsed, owner: this.ownerOfSite(parsed.path, byPath) });
    }
    return { revision: this.revision, sites };
  }

  /** The object index keyed by structural path (the owner walk's lookup; first entry per path
   *  wins — paths are unique per element, the map only guards a pathological document). */
  private indexByPath(): Map<string, ObjectIndexEntry> {
    const byPath = new Map<string, ObjectIndexEntry>();
    for (const entry of this.objectIndex()) {
      if (!byPath.has(entry.path)) {
        byPath.set(entry.path, entry);
      }
    }
    return byPath;
  }

  /** The nearest indexed object at or above the element the structural path addresses: the
   *  carrier itself when it is an indexed item (a `speciesReference`, a rule), otherwise the
   *  closest indexed ancestor (the reaction whose formula holds the `<ci>`, ...). `null` when no
   *  indexed ancestor exists or the path does not resolve — the UI then shows the path as text.
   *  The walk uses the SAME structural-path machinery the handle fallback uses (spec section
   *  4.4); package elements' qualified segments are accepted since task C6 (API-FINDINGS C4-4). */
  private ownerOfSite(
    path: string,
    byPath: ReadonlyMap<string, ObjectIndexEntry>,
  ): ReferenceSite['owner'] {
    const doc = this.requireDoc();
    let segments;
    try {
      segments = parsePath(path);
    } catch {
      return null; // a path this parser cannot read: the site stays unlinked, honestly
    }
    const resolved = resolveSegments(doc.root(), segments);
    if (resolved === null) {
      return null;
    }
    let current: OutlineElement | undefined = resolved;
    while (current !== undefined) {
      const entry = byPath.get(current.path());
      if (entry !== undefined) {
        return { path: entry.path, id: entry.id, kind: entry.kind };
      }
      current = current.parent?.();
    }
    return null;
  }

  /* ------------------------------------------------------------------------------------------ */
  /* The document comparison (task C10.1.1; workbench spec section 8 F-DIFF, P2; decision D56)   */
  /* ------------------------------------------------------------------------------------------ */

  /** The STATELESS document comparison: parse `text` into a TEMPORARY document, extract one
   *  structured index per side, diff them with the pure {@link diffDocuments} and free the
   *  temporary document. The live document is only READ (its object index and typed getters are
   *  walk-and-read calls): the revision, the registry, the outline cache, the selection and the
   *  snapshot history never move, and no snapshot notification is posted — `diff.compare` is not
   *  in the worker's `TRANSACTIONAL_EDITS`. A comparison text that is not well-formed XML or not
   *  readable SBML throws the binding layer's error, which `toWorkerError` maps to a typed
   *  `parseError` carrying the message as reported (the advisor's condition: honest error, app
   *  stays usable). The invariant test (`tests/workerDiff.test.ts`) pins serialisation +
   *  revision + history depth around a diff. */
  async compare(text: string): Promise<DiffResult> {
    const live = this.requireDoc();
    const wasm = await ensureWasm();
    const probe = wasm.SbmlDocument.read(text);
    try {
      const left = await this.diffSideOf(live);
      const right = await this.diffSideOf(probe);
      const diff = diffDocuments(left, right);
      return {
        left: { ...left.facts, objectCount: left.entries.length },
        right: { ...right.facts, objectCount: right.entries.length },
        ...diff,
      };
    } finally {
      probe.free(); // read, extract, drop (spec section 5.1 rule 6)
    }
  }

  /** One side's structured index: the document facts plus every indexed object with its
   *  attributes, each carrying its typed read (the ok/malformed/untyped states — a malformed
   *  value crosses as its raw text and the parse error, so the diff shows it honestly). The
   *  manifest lookup is per element KIND and cached for the walk; the typed dispatch is
   *  released per element (read-convert-drop). */
  private async diffSideOf(doc: SbmlDocument): Promise<DiffIndexedDocument> {
    let level: number | null = null;
    let version: number | null = null;
    try {
      level = doc.level();
    } catch {
      level = null; // a broken root still compares (the C0 pattern)
    }
    try {
      version = doc.version();
    } catch {
      version = null;
    }
    const model = doc.model();
    const modelId = model === undefined ? null : nullableString(model.getId());
    const modelName = model === undefined ? null : nullableString(model.getName());
    const hasModel = model !== undefined;
    model?.free();

    const classIndex = await this.classes();
    const attributesByKind = new Map<string, Map<string, ManifestAttribute>>();
    const entries: DiffIndexedEntry[] = [];
    for (const indexed of buildObjectIndex(doc.root())) {
      let attributeByName = attributesByKind.get(indexed.kind);
      if (attributeByName === undefined) {
        attributeByName = new Map();
        const unified = unifiedAttributes(classesForElement(classIndex, indexed.kind));
        for (const attribute of unified) {
          if (!attributeByName.has(attribute.name)) {
            attributeByName.set(attribute.name, {
              name: attribute.name,
              js: attribute.js,
              type: attribute.type,
              required: attribute.required,
              package: attribute.packageName,
            });
          }
        }
        attributesByKind.set(indexed.kind, attributeByName);
      }
      const context = this.typedContextFor(indexed.element);
      const attributes: DiffIndexedAttribute[] = [];
      try {
        for (const attr of indexed.element.attributes()) {
          const record = attributeByName.get(attr.name);
          let typed =
            record === undefined
              ? ({ state: 'untyped', raw: attr.value } as AttributeValueRead)
              : typedAttributeRead(record, context);
          if (typed.state === 'untyped') {
            typed = { state: 'untyped', raw: attr.value };
          }
          attributes.push({
            name: attr.name,
            namespaceUri: attr.namespaceUri,
            raw: attr.value,
            typed,
          });
        }
      } finally {
        this.releaseTyped(context);
      }
      entries.push({
        listName: indexed.listName,
        kind: indexed.kind,
        id: indexed.id,
        name: indexed.name,
        metaid: indexed.metaid,
        path: indexed.path,
        ...(indexed.definitionPath === undefined ? {} : { definitionPath: indexed.definitionPath }),
        attributes,
      });
    }
    return { facts: { modelId, modelName, level, version, hasModel }, entries };
  }

  /* ------------------------------------------------------------------------------------------ */
  /* The edit family and the snapshot history (task C4 part 1, spec sections 4.3, 4.4 and 4.6;   */
  /* decision D22). Every edit is ONE transaction: one `editApply` call on the current snapshot, */
  /* one re-parse of the answer, one history entry. The multi-step edits (a reaction created      */
  /* together with its reactants) travel in a single request's `items` tree, so they are ONE     */
  /* history entry too.                                                                           */
  /* ------------------------------------------------------------------------------------------ */

  /** The address of an edit target: the structural path of the element (handles resolve to it —
   *  the edit helpers work on paths, and the path survives the re-parse the transaction ends
   *  with) plus the element's kind, for the manifest lookup of the value syntax. */
  private editAddress(target: { handle?: Handle; path?: string }): { path: string; kind: string } {
    if (target.handle !== undefined) {
      const element = this.resolveHandle(target.handle);
      return { path: element.path(), kind: element.localName() };
    }
    if (target.path !== undefined) {
      // The path form: the kind is the last segment's name without its index. The Rust helper
      // resolves the path itself and answers `notFound` when it does not resolve, so no
      // re-resolution happens here (and prefixed package names — which the TS path parser does
      // not accept — keep working).
      const last = target.path.split('/').pop() ?? '';
      return { path: target.path, kind: last.replace(/\[\d+\]$/, '') };
    }
    throw new InvalidRequest('the edit request needs at least one of handle or path');
  }

  /** The manifest type of one attribute of elements named `kind`, mapped to the value-syntax the
   *  edit helper validates (`SId`/`MetaId`/`SboTerm`; `null` = no syntax check — the repair path
   *  must be able to write a raw string back). */
  private async valueTypeFor(kind: string, name: string): Promise<string | null> {
    const { attributes } = await this.groupAttributes(kind);
    const attribute = attributes.find((candidate) => candidate.name === name);
    const type =
      attribute !== undefined && typeof attribute.type === 'string' ? attribute.type : null;
    switch (type) {
      case 'SId':
      case 'SIdRef':
        return 'SId';
      case 'MetaId':
        return 'MetaId';
      case 'SboTerm':
        return 'SboTerm';
      default:
        return null;
    }
  }

  /** The parsed answer of one `editApply` call. The helper is ours (decision D22), but the
   *  boundary discipline of spec section 10.3 applies to it like anywhere else: the shape is
   *  checked here, not cast through. */
  private parseEditEnvelope(raw: string): {
    xml: string;
    path: string | null;
    renamed?: { old: string; new: string }[];
  } {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('the edit helper answered a message that is not valid JSON');
    }
    if (typeof parsed !== 'object' || parsed === null) {
      throw new Error('the edit helper answered a message that is not an object');
    }
    const record = parsed as { xml?: unknown; result?: unknown };
    if (typeof record.xml !== 'string') {
      throw new Error('the edit helper answered a message without an "xml" string');
    }
    const result =
      typeof record.result === 'object' && record.result !== null
        ? (record.result as { path?: unknown; renamed?: unknown })
        : {};
    const path = typeof result.path === 'string' ? result.path : null;
    let renamed: { old: string; new: string }[] | undefined;
    if (Array.isArray(result.renamed)) {
      renamed = result.renamed.flatMap((entry) => {
        if (
          typeof entry === 'object' &&
          entry !== null &&
          typeof (entry as { old?: unknown }).old === 'string' &&
          typeof (entry as { new?: unknown }).new === 'string'
        ) {
          return [{ old: (entry as { old: string }).old, new: (entry as { new: string }).new }];
        }
        return [];
      });
    }
    return renamed === undefined ? { xml: record.xml, path } : { xml: record.xml, path, renamed };
  }

  /** Runs ONE edit transaction: the helper applies the request to the current snapshot, the answer
   *  is validated, the new state is parsed BEFORE anything changes (a failure leaves the session
   *  untouched), then the history takes the snapshot and the revision moves. Answers the protocol
   * 's edit result: the new revision, the history state, and the created element's path (and the
   *  renamed identifiers of a `duplicate`) when the operation produced them. */
  private async applyEditTransaction(request: Record<string, unknown>): Promise<EditResult> {
    const wasm = await ensureWasm();
    const current = this.history.current;
    if (current === null) {
      throw new NoDocument('this edit');
    }
    let raw: string;
    try {
      raw = wasm.editApply(current, JSON.stringify(request));
    } catch (error) {
      rethrowEditError(error);
    }
    const envelope = this.parseEditEnvelope(raw);
    if (envelope.xml === current) {
      // The operation changed nothing (e.g. an empty notes source on an object that never had
      // notes): answered as a clean no-transaction, like the other no-ops — no history entry, no
      // revision move, no dirty marker.
      return this.noopHistoryResult();
    }
    return this.commitEditedState(envelope.xml, {
      path: envelope.path,
      ...(envelope.renamed === undefined ? {} : { renamed: envelope.renamed }),
    });
  }

  /** The commit half of ONE edit transaction (shared with the rename refactoring, task C6): the
   *  new serialisation is parsed BEFORE anything changes (a failure leaves the session untouched
   *  and the history intact — the "parse first" discipline of `applyEditTransaction`), then the
   *  history takes the snapshot, the registry and the per-revision caches go, and the revision
   *  moves. */
  private commitEditedState(
    xml: string,
    extras: {
      path?: string | null;
      renamed?: { old: string; new: string }[];
      renameSites?: RenameSite[];
    },
  ): EditResult {
    const wasm = loaded;
    if (wasm === null) {
      throw new Error('the wasm module is not loaded (an internal worker error)');
    }
    const next = wasm.SbmlDocument.read(xml);
    this.history.push(xml);
    this.release();
    this.doc = next;
    this.openText = xml;
    this.registry.clear();
    this.outlineCache = null;
    this.indexCache = null;
    this.revision += 1;
    const result: EditResult = {
      revision: this.revision,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      historyDepth: this.history.depth,
      path: extras.path ?? null,
    };
    if (extras.renamed !== undefined) {
      result.renamed = extras.renamed;
    }
    if (extras.renameSites !== undefined) {
      result.renameSites = extras.renameSites;
    }
    return result;
  }

  /** The result of a no-op undo/redo (nothing to move): the current state, unchanged. */
  private noopHistoryResult(): EditResult {
    return {
      revision: this.revision,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      historyDepth: this.history.depth,
      path: null,
    };
  }

  /** Sets one attribute (spec section 8 F-EDIT; decision D23: the UI commits on blur/Enter/
   *  toggle, so one call is one history entry). The value syntax (SId/metaid/sboTerm) is checked
   *  against the manifest type of the attribute; a malformed value throws `valueError`. */
  async setAttribute(
    target: { handle?: Handle; path?: string },
    name: string,
    value: string,
    ns?: string,
  ): Promise<EditResult> {
    const address = this.editAddress(target);
    const valueType = await this.valueTypeFor(address.kind, name);
    return this.applyEditTransaction({
      op: 'setAttribute',
      path: address.path,
      name,
      value,
      valueType,
      // The namespaced-attribute path (task C8 part 2): the inspector passes the raw attribute's
      // namespaceUri; absent/empty keeps the unqualified (core) spelling.
      ...(ns === undefined || ns.length === 0 ? {} : { ns }),
    });
  }

  /** Clears one attribute: the malformed-value repair path's escape hatch and the "unset" of an
   *  optional attribute. */
  async clearAttribute(
    target: { handle?: Handle; path?: string },
    name: string,
    ns?: string,
  ): Promise<EditResult> {
    const address = this.editAddress(target);
    return this.applyEditTransaction({
      op: 'clearAttribute',
      path: address.path,
      name,
      ...(ns === undefined || ns.length === 0 ? {} : { ns }),
    });
  }

  /** Creates one object (spec section 8 F-EDIT). The `items` tree carries the structured children
   *  (a reaction's reactants, its kinetic law) in the SAME transaction — one history entry
   *  (spec section 4.6). Answers the new element's structural path. */
  async create(params: {
    parentHandle?: Handle;
    parentPath?: string;
    listName?: string | null;
    kind: string;
    namespaceUri?: string | null;
    initial?: Record<string, string>;
    items?: EditCreateItem[];
  }): Promise<EditResult> {
    let parentPath: string | null = null;
    if (params.parentHandle !== undefined) {
      parentPath = this.resolveHandle(params.parentHandle).path();
    } else if (params.parentPath !== undefined) {
      parentPath = params.parentPath;
    }
    return this.applyEditTransaction({
      op: 'create',
      parentPath,
      listName: params.listName ?? null,
      kind: params.kind,
      namespaceUri: params.namespaceUri ?? null,
      initial: params.initial ?? {},
      items: params.items ?? [],
    });
  }

  /** Removes one element from its parent. The confirmation dialog's dangling-reference listing
   *  (task C6, spec section 8 F-EDIT) is a `read.references` scan the UI runs BEFORE the removal;
   *  the removal itself is one transaction like every edit. */
  async remove(target: { handle?: Handle; path?: string }): Promise<EditResult> {
    const address = this.editAddress(target);
    return this.applyEditTransaction({ op: 'remove', path: address.path });
  }

  /** Duplicates one element: a deep clone in the same list with fresh `id`/`metaid` values
   *  (`<old>_copy`, …). The references inside the clone still point at the ORIGINAL objects —
   *  rewiring them is the rename refactoring of task C6 (needs B2); the UI says so. */
  async duplicate(target: { handle?: Handle; path?: string }): Promise<EditResult> {
    const address = this.editAddress(target);
    return this.applyEditTransaction({ op: 'duplicate', path: address.path });
  }

  /** Moves one element within its parent to `newIndex` (the position among the parent's element
   *  children AFTER the move). ONE transaction, one history entry. The result carries the moved
   *  element's NEW structural path (task C10.3.1): reordering changes the index the path
   *  carries, and the inspector re-routes the selection through it. The reordering UI (the
   *  inspector's up/down controls) landed with task C10.3.1; the protocol and the operation
   *  landed with C4 part 1 because the protocol defined it (spec section 4.3). */
  async move(target: { handle?: Handle; path?: string }, newIndex: number): Promise<EditResult> {
    const address = this.editAddress(target);
    return this.applyEditTransaction({ op: 'move', path: address.path, newIndex });
  }

  /** Replaces (or creates) a formula site's `<math>` with the tree the infix text denotes (task
   *  C5, spec section 8 F-MATH). ONE transaction: the helper parses the text with the library's
   *  `math::infix` parser and attaches the tree in a single `editApply` call, so "Apply" in the
   *  editor is exactly one history entry. The field addresses the site like `read.math` does
   *  (`math`, `kineticLaw.math`, `trigger.math`); the helper checks the addressed element
   *  actually owns that site. */
  async setMath(
    target: { handle?: Handle; path?: string },
    field: string,
    infixText: string,
  ): Promise<EditResult> {
    const address = this.editAddress(target);
    return this.applyEditTransaction({
      op: 'setMath',
      path: address.path,
      field,
      infixText,
    });
  }

  /** Replaces (or creates) an element's `<notes>` content with the XHTML source (task C9, spec
   *  section 8 F-EDIT "Edit notes (P1)"). ONE transaction, one history entry: the helper parses
   *  the source as an XML fragment (unqualified elements land in the XHTML namespace the content
   *  model requires; the source's own declarations are honoured as written) and swaps the
   *  children of the element's `<notes>` — created as the element's first child when it does not
   *  have one. An empty source clears the notes; with no `<notes>` and an empty source nothing
   *  moves (the worker answers it as a clean no-transaction, like the other no-ops). */
  async setNotes(target: { handle?: Handle; path?: string }, xhtml: string): Promise<EditResult> {
    const address = this.editAddress(target);
    return this.applyEditTransaction({
      op: 'setNotes',
      path: address.path,
      xhtml,
    });
  }

  /** Swaps the object's whole `<annotation>` element for the source element the request carries
   *  (task C10.3.1, spec section 8 F-EDIT "Edit annotations (P2)"). ONE transaction, one history
   *  entry. The helper parses the source BEFORE anything is touched (the text→text transport: the
   *  snapshot string is only replaced when the whole edit succeeds), so a source that is not
   *  well-formed XML is a clean `valueError` with the parser's message — no history entry, no
   *  revision move, no half-applied swap. An empty source removes the annotation; with no
   *  annotation and an empty source nothing moves (the worker answers it as a clean
   *  no-transaction, like the other no-ops). The swap preserves position and re-binds every
   *  namespace URI the source uses that is not in scope at the insertion point (the C9 lesson). */
  async setAnnotation(
    target: { handle?: Handle; path?: string },
    xml: string,
  ): Promise<EditResult> {
    const address = this.editAddress(target);
    return this.applyEditTransaction({
      op: 'setAnnotation',
      path: address.path,
      xml,
    });
  }

  /** Adds or removes ONE qualifier statement (`bqbiol:*`/`bqmodel:*` by URI) on the object's
   *  annotation (task C10.3.1, spec section 8 F-EDIT "Edit annotations (P2)"). ONE transaction,
   *  one history entry; the helper creates or prunes the RDF structure around the statement (the
   *  emptied containers included) and reuses the document's existing prefix bindings (the C8B
   *  lesson). A no-op add (the statement is already there) or remove (nothing matches) changes
   *  nothing, so the worker answers it as a clean no-transaction. */
  async annotationQualifier(
    target: { handle?: Handle; path?: string },
    action: 'add' | 'remove',
    namespaceUri: string,
    qualifier: string,
    resource?: string,
  ): Promise<EditResult> {
    const address = this.editAddress(target);
    return this.applyEditTransaction({
      op: 'annotationQualifier',
      path: address.path,
      action,
      namespaceUri,
      qualifier,
      ...(resource === undefined ? {} : { resource }),
    });
  }

  /** Renames one identifier everywhere — the declaration and every reference, the MathML `<ci>`
   *  texts included (task C6, spec section 8 F-EDIT "Rename identifier with refactoring"). ONE
   *  transaction, ONE history entry, like every edit.
   *
   *  The A4 bridge runs on a PROBE document parsed from the current snapshot (decision D31): the
   *  live document is untouched unless the whole transaction succeeds. A refusal (the bridge
   *  throws its `SbmlValueError` with the `rename` marker) propagates before anything is written
   *  — the document stays byte-identical and no history entry is made, which the bridge's own
   *  check-before-write contract guarantees and this test asserts. `old === new` is the bridge's
   *  no-op: answered as a clean no-transaction result (the current state, unchanged). */
  async renameSid(oldSid: string, newSid: string, scope?: string): Promise<EditResult> {
    if (oldSid === newSid) {
      return this.noopHistoryResult();
    }
    const wasm = await ensureWasm();
    const current = this.history.current;
    if (current === null) {
      throw new NoDocument('edit.renameSid');
    }
    // The probe: the rename walks and writes HERE, so a refusal (or a failure to serialise or
    // re-parse) leaves the live document and the history untouched.
    const probe = wasm.SbmlDocument.read(current);
    let sites: RenameSite[];
    let xml: string;
    try {
      const definition = modelDefinitionAround(probe.root(), scope);
      const raw =
        definition === null
          ? probe.renameSid(oldSid, newSid)
          : probe.renameSidIn(definition, oldSid, newSid);
      sites = [];
      for (const entry of raw) {
        sites.push(renameSiteSchema.parse(entry));
      }
      xml = probe.toXmlString();
    } finally {
      probe.free();
    }
    // The commit half: parse first, then history + revision (the applyEditTransaction discipline).
    return this.commitEditedState(xml, { renameSites: sites });
  }

  /** Declares one of the ten typed packages on the document (task C8 part 2; spec section 8
   *  F-EDIT "Enable package"): ONE transaction through the helper's `enablePackage` op — the
   *  library's `activate_package` plus the per-package `required` policy (task B3's finding
   *  B3-1: arrays/comp/distrib/dyn/multi carry a rule that REQUIRES `"true"`, so the helper
   *  writes it whatever is requested; the other five honour the request, default `"false"`).
   *  Enabling a package an already-declared one with the same values is a clean no-op: no history
   *  entry, the revision does not move (the dialog disables declared packages, so the path is a
   *  backstop, not the flow). */
  async enablePackage(pkg: string, required?: boolean): Promise<EditResult> {
    const wasm = await ensureWasm();
    const current = this.history.current;
    if (current === null) {
      throw new NoDocument('edit.enablePackage');
    }
    let raw: string;
    try {
      raw = wasm.editApply(
        current,
        JSON.stringify({
          op: 'enablePackage',
          package: pkg,
          ...(required === undefined ? {} : { required }),
        }),
      );
    } catch (error) {
      rethrowEditError(error);
    }
    const envelope = this.parseEditEnvelope(raw);
    if (envelope.xml === current) {
      return this.noopHistoryResult();
    }
    return this.commitEditedState(envelope.xml, {});
  }

  /** Saves the network view's on-screen node positions into the layout package (task C10.2.1;
   *  workbench spec section 8 F-NET P2). ONE transaction, one history entry: the helper enables
   *  the layout package when the document does not declare it and writes/updates the glyphs in
   *  the SAME `editApply` call — so the enable-and-create of an undeclared document is ONE undo
   *  (decision D61; the escape-valve rationale is recorded there too). Saving the positions a
   *  document already stores is a clean no-transaction (the helper's output is byte-identical —
   *  the `applyEditTransaction` no-change rule). */
  async saveLayoutPositions(nodes: readonly SaveLayoutNodePosition[]): Promise<EditResult> {
    return this.applyEditTransaction({ op: 'saveLayoutPositions', nodes });
  }

  /** Undo (spec section 4.6): re-parses the previous snapshot. A clean no-op (the current state,
   *  unchanged) when the history has nothing to undo — undoing past the oldest kept entry is not
   *  an error (decision D24). */
  async undo(): Promise<EditResult> {
    const xml = this.history.undo();
    if (xml === null) {
      return this.noopHistoryResult();
    }
    await this.reparseSnapshot(xml);
    return this.noopHistoryResult();
  }

  /** Redo (spec section 4.6): re-parses the next snapshot; a clean no-op at the redo head. */
  async redo(): Promise<EditResult> {
    const xml = this.history.redo();
    if (xml === null) {
      return this.noopHistoryResult();
    }
    await this.reparseSnapshot(xml);
    return this.noopHistoryResult();
  }

  /** The `history.state` answer (spec section 4.3): the revision plus the history state. */
  historyState(): { revision: number; canUndo: boolean; canRedo: boolean; depth: number } {
    return { revision: this.revision, ...this.history.state() };
  }

  /** Re-parses a snapshot into the live session (undo/redo): the node ids change, so the
   *  registry goes; handles from older revisions resolve by their structural path — the §4.4
   *  fallback the bounded-history unit test exercises. */
  private async reparseSnapshot(xml: string): Promise<void> {
    const wasm = await ensureWasm();
    const doc = wasm.SbmlDocument.read(xml);
    this.release();
    this.doc = doc;
    this.openText = xml;
    this.registry.clear();
    this.outlineCache = null;
    this.indexCache = null;
    this.revision += 1;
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
      id: identifierOf(element, 'id') ?? identifierOf(element, 'metaid'),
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

  /** Depth-first search for an element whose `id` or `metaid` matches, the last-resort handle
   *  fallback of spec section 4.4. The identifier read falls back to namespaced attributes
   *  (`qual:id`), so package objects are findable by their identifier too (task C1B). */
  private findElementById(id: string): XmlElement | null {
    const doc = this.requireDoc();
    const stack: XmlElement[] = [doc.root()];
    while (stack.length > 0) {
      const element = stack.pop() as XmlElement;
      if (identifierOf(element, 'id') === id || identifierOf(element, 'metaid') === id) {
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

/** The `comp` model definition that contains the element at the structural path `scope`, or
 *  `null` when the element belongs to the main model (or `scope` is absent or does not resolve).
 *
 *  Each model definition is its own identifier namespace: the library's scans and renames cover
 *  one namespace at a time, so a reference read or a rename about an object of a model definition
 *  names that definition, and every other object uses the main model's. */
function modelDefinitionAround(root: XmlElement, scope: string | undefined): XmlElement | null {
  if (scope === undefined) {
    return null;
  }
  let current: XmlElement | null;
  try {
    current = resolveSegments(root, parsePath(scope));
  } catch {
    return null;
  }
  while (current !== null && current !== undefined) {
    if (current.localName() === 'model' && current.namespaceUri() === root.namespaceUri()) {
      return null;
    }
    if (current.localName() === 'modelDefinition' && current.namespaceUri().includes('/comp/')) {
      return current;
    }
    current = current.parent() ?? null;
  }
  return null;
}
