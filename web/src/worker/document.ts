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
  Issue,
  ListResult,
  ListRow,
  MathJsonNode,
  MathResult,
  ObjectAttribute,
  ObjectResult,
  OutlineResult,
  PackageInfo,
  RawXmlResult,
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
  firstMathXml,
  isReactionItem,
  kineticLawMathXml,
  mathFieldsOf,
  notesXmlOf,
  reactionEquationOf,
  typedAttributeRead,
  type TypedContext,
} from '../lib/elementData';
import { queryEntries } from '../lib/listQuery';
import { HandleNotFound, InvalidRequest, NoDocument, rethrowEditError } from './errors';
import { SnapshotHistory, type HistoryLimits } from './history';
import type { EditCreateItem, EditResult } from '../protocol/messages';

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
        row.values = this.readColumnValues(entry.element, columns, attributeByName);
      }
      if (isReaction) {
        // The equation column's data and the read-only rate-law column ride along in the same
        // page request (the advisor's one-request-per-page invariant, equations included).
        row.equation = reactionEquationOf(entry.element);
        row.rateLawXml = kineticLawMathXml(entry.element);
      }
      items.push(row);
    }
    return { revision: this.revision, listName, total, items };
  }

  /** The typed values of the requested columns of one element (the table cells). The special
   *  `mathXml` column reads the first `<math>` descendant; `equation`/`rateLaw` are reaction row
   *  fields and are ignored here. Unknown column names answer `untyped` with the raw text. */
  private readColumnValues(
    element: OutlineElement,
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
    // `<child>.math` (`kineticLaw.math`, `trigger.math`, ...).
    let current: OutlineElement | null = element;
    for (const segment of target.field.split('.')) {
      if (current === null) {
        break;
      }
      current = current.childElements().find((child) => child.localName() === segment) ?? null;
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
      };
    }
    const problems = new Set<string>();
    const labels = this.ciLabelIndex();
    const toFree: Array<{ free(): void }> = [];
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
      // `sbml:units` on a `cn` (the L3 style renders it after the number). The wrapper has no
      // units accessor (API-FINDINGS C3-1), so the raw element answers it; the local-name-first
      // scan mirrors the library's own `Cn::units`.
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
    try {
      const tree = walk(node);
      if (problems.size > 0) {
        const listed = [...problems].join(', ');
        return {
          ...base,
          representable: false,
          reason: `the formula contains ${listed}. The workbench typesets only what the formula tree can represent faithfully, so the stored XML is shown instead of a rendering that would be wrong.`,
          tree: null,
        };
      }
      return { ...base, representable: true, reason: null, tree };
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
    // Parse first: the session changes only once the new state is known to be readable.
    const next = wasm.SbmlDocument.read(envelope.xml);
    this.history.push(envelope.xml);
    this.release();
    this.doc = next;
    this.openText = envelope.xml;
    this.registry.clear();
    this.outlineCache = null;
    this.indexCache = null;
    this.revision += 1;
    const result: EditResult = {
      revision: this.revision,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      historyDepth: this.history.depth,
      path: envelope.path,
    };
    if (envelope.renamed !== undefined) {
      result.renamed = envelope.renamed;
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
  ): Promise<EditResult> {
    const address = this.editAddress(target);
    const valueType = await this.valueTypeFor(address.kind, name);
    return this.applyEditTransaction({
      op: 'setAttribute',
      path: address.path,
      name,
      value,
      valueType,
    });
  }

  /** Clears one attribute: the malformed-value repair path's escape hatch and the "unset" of an
   *  optional attribute. */
  async clearAttribute(
    target: { handle?: Handle; path?: string },
    name: string,
  ): Promise<EditResult> {
    const address = this.editAddress(target);
    return this.applyEditTransaction({ op: 'clearAttribute', path: address.path, name });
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

  /** Removes one element from its parent (the dangling-reference listing that would make the
   *  confirmation dialog informative needs task B2 — the UI says so; decision noted in
   *  PROGRESS.md). */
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
   *  children AFTER the move). The reordering UI is task C10's P2; the operation and its test
   *  land with C4 part 1 because the protocol defined it (spec section 4.3). */
  async move(target: { handle?: Handle; path?: string }, newIndex: number): Promise<EditResult> {
    const address = this.editAddress(target);
    return this.applyEditTransaction({ op: 'move', path: address.path, newIndex });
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
