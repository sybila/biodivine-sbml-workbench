/**
 * The document-outline logic (workbench spec, sections 7.1 and 8 F-OVERVIEW; task C1).
 *
 * This module is **pure**: it walks a minimal element-tree interface and computes the navigator's
 * facts — the component groups with their counts, the object index the identifier search runs
 * over, the model's notes and annotation statements, and the namespace-declaration scan. The
 * worker runs it on the live wasm element tree (`worker/document.ts`); the unit test
 * `tests/outlineCounts.test.ts` runs the very same code against the built wasm module and pins
 * its counts to the library's typed list lengths, so the numbers the UI shows cannot drift from
 * the numbers the library reports.
 *
 * Why a structural walk and not the typed lists (decision D9 in `docs/DECISIONS.md`): the walk
 * answers for every document the library reads — including the ones whose level it does not
 * model, where no typed model resolves at all — and it is the only source that also sees the
 * untyped packages' containers. The counts of a well-formed document are the list lengths; the
 * unit test proves that equality for the fixtures.
 */

import type { ModelMeta, NamespaceDecl, OutlineGroup, RdfStatement } from '../protocol/messages';

/* -------------------------------------------------------------------------------------------- */
/* The element-tree interface the walk runs on                                                   */
/* -------------------------------------------------------------------------------------------- */

/** One attribute as the wasm layer reports it (name, namespace URI, value). */
export interface PlainAttribute {
  name: string;
  namespaceUri: string;
  value: string;
}

/** The minimal element view the outline walk needs. The wasm `XmlElement` satisfies it
 *  structurally; a test double can too. */
export interface OutlineElement {
  localName(): string;
  attribute(name: string): string | undefined;
  attributes(): PlainAttribute[];
  childElements(): OutlineElement[];
  path(): string;
  textContent(): string;
  toXmlString(): string;
  /** The element's namespace URI (the empty string when it is in none). */
  namespaceUri(): string;
  /** A stable identifier of the element while the document is live (the wasm layer's node id):
   *  the worker registers handles by it (spec section 4.4). The outline walk itself does not
   *  read it; it is part of the interface so index entries can carry handle-ready elements. */
  nodeId(): string;
  /** The parent element, or `undefined` for the root. Optional: the outline walk does not need
   *  it; the inspector reads of task C1B do. The wasm `XmlElement` satisfies it. */
  parent?(): OutlineElement | undefined;
  /** The element's position among its parent's ELEMENT children (the wasm layer's node index —
   *  the one the structural path carries), or `undefined` for the root. Optional for the same
   *  reason as `parent`; the inspector's reordering controls of task C10.3.1 read it. */
  indexInParent?(): number | undefined;
  /** Dispatch to the element's typed wrapper class (spec section 5.2), or `undefined` for an
   *  untyped element; throws the binding layer's error when the element was freed. Optional for
   *  the same reason as `parent`. */
  typed?(): unknown;
}

/* -------------------------------------------------------------------------------------------- */
/* Groups and the object index                                                                   */
/* -------------------------------------------------------------------------------------------- */

/** One entry of the object index: every element that carries an `id` and sits directly in a
 *  `listOf*` container, plus the model element itself (`listName: null`). */
export interface ObjectIndexEntry {
  /** The XML name of the `listOf*` container, or `null` for the model element. */
  listName: string | null;
  /** The element's name (`species`, `reaction`, ...). */
  kind: string;
  id: string | null;
  name: string | null;
  metaid: string | null;
  path: string;
  /** The live element (worker side); the search turns it into rows with handles. */
  element: OutlineElement;
  /** Set when the entry comes from a `comp` model definition rather than the top-level model
   *  (task C6, API-FINDINGS B2-4): the definition's structural path. The component tables
   *  (`read.list`) stay model-scoped so their row count matches the navigator's group count; the
   *  search, the formula scope and the reference owners reach the definition entries through
   *  this marker. */
  definitionPath?: string;
}

/** The manifest-style `js` name of a list: the XML name without the `listOf` prefix, first letter
 *  lower-case (`listOfSpecies` → `species`, `listOfCompartments` → `compartments`). The manifest
 *  states the same convention (A2); the manifest's own `js` values win when they are known. */
export function listJsName(listName: string): string {
  const bare = listName.startsWith('listOf') ? listName.slice('listOf'.length) : listName;
  return bare.charAt(0).toLowerCase() + bare.slice(1);
}

/** The `itemKind` of a list with no items yet: the derived element name of the list. */
function derivedItemKind(listName: string): string {
  const js = listJsName(listName);
  return js.charAt(0).toUpperCase() + js.slice(1);
}

function isListOf(localName: string): boolean {
  return localName.startsWith('listOf');
}

/**
 * The `id`/`name`/`metaid` of an element, reading namespaced attributes too. Core attributes are
 * unqualified, but a package qualifies its own identifiers (`qual:id` in the qual fixture), and
 * the unqualified `element.attribute('id')` answers `undefined` for them — the object index and
 * the tables' rows would then show no identifier at all for package objects (task C1B). The
 * fallback scans the element's full attribute list for the local name.
 */
export function identifierOf(
  element: OutlineElement,
  which: 'id' | 'name' | 'metaid',
): string | null {
  const direct = element.attribute(which);
  if (direct !== undefined && direct.length > 0) {
    return direct;
  }
  for (const attr of element.attributes()) {
    if (attr.name === which && attr.value.length > 0) {
      return attr.value;
    }
  }
  return null;
}

/** Finds the `<model>` child of the root, or `null` (a document may have none — the blank
 *  document, and the unmodelled-level documents the typed layer refuses to resolve). The walk is
 *  structural on purpose: for a Level 1 document `doc.model()` is `undefined`, yet the outline
 *  still reports what the document structurally contains, and the `unmodelled-level` lint (in the
 *  issue stream) is what tells the user nothing was validated. */
export function findModelElement(root: OutlineElement): OutlineElement | null {
  for (const child of root.childElements()) {
    if (child.localName() === 'model') {
      return child;
    }
  }
  return null;
}

/** The component groups: every `listOf*` child of the model, with its item count. `packageOf`
 *  maps a list name to the package that contributes it (the manifest's `lists` tables); lists the
 *  manifest does not know are core. */
export function buildGroups(
  model: OutlineElement | null,
  packageOf: (listName: string) => string = () => 'core',
): OutlineGroup[] {
  if (model === null) {
    return [];
  }
  const groups: OutlineGroup[] = [];
  for (const child of model.childElements()) {
    const listName = child.localName();
    if (!isListOf(listName)) {
      continue;
    }
    const items = child.childElements();
    groups.push({
      listName,
      js: listJsName(listName),
      itemKind: items.length > 0 ? items[0].localName() : derivedItemKind(listName),
      packageName: packageOf(listName),
      count: items.length,
    });
  }
  return groups;
}

/** The object index: the model itself (when it carries an `id`) plus **every** item of every
 *  `listOf*` container of the model — the `id` is optional in SBML (the rules do not carry one:
 *  an `assignmentRule` is identified by its variable, not by an id), so entries may have
 *  `id: null`; the counts of the navigator and the rows of `read.list` need every item, the
 *  search simply cannot match one by identifier. A depth-first descent through nested `model`
 *  elements lets `comp` submodels join the index too.
 *
 *  The `comp` package's **model definitions** join the index as well (task C6, API-FINDINGS
 *  B2-4): the library's reference scan and rename walk the model AND the root's
 *  `comp:listOfModelDefinitions` subtree, so an index that stopped at the model would miss
 *  exactly the objects the reference features talk about (the `p80` parameter of a
 *  `comp:modelDefinition` is referenced by a `rateRule` inside the definition). Each
 *  `modelDefinition` is visited like a model: it enters the index itself (when it carries an
 *  `id`) and so does every item of its `listOf*` containers. */
export function buildObjectIndex(root: OutlineElement): ObjectIndexEntry[] {
  const entries: ObjectIndexEntry[] = [];
  const visitModel = (model: OutlineElement, kind = 'model', definitionPath?: string): void => {
    const scope = definitionPath === undefined ? {} : { definitionPath };
    const id = identifierOf(model, 'id');
    if (id !== null) {
      entries.push({
        listName: null,
        kind,
        id,
        name: identifierOf(model, 'name'),
        metaid: identifierOf(model, 'metaid'),
        path: model.path(),
        element: model,
        ...scope,
      });
    }
    for (const child of model.childElements()) {
      const name = child.localName();
      if (name === 'model') {
        // A composed document (the comp package): the submodel joins the index too.
        visitModel(child);
        continue;
      }
      if (!isListOf(name)) {
        continue;
      }
      for (const item of child.childElements()) {
        entries.push({
          listName: name,
          kind: item.localName(),
          id: identifierOf(item, 'id'),
          name: identifierOf(item, 'name'),
          metaid: identifierOf(item, 'metaid'),
          path: item.path(),
          element: item,
          ...scope,
        });
      }
    }
  };
  const model = findModelElement(root);
  if (model !== null) {
    visitModel(model);
  }
  // The comp model definitions live on the ROOT, beside the model (the library's fixture and the
  // comp specification put `comp:listOfModelDefinitions` there; `localName()` strips the prefix).
  for (const child of root.childElements()) {
    if (child.localName() !== 'listOfModelDefinitions') {
      continue;
    }
    for (const definition of child.childElements()) {
      visitModel(definition, definition.localName(), definition.path());
    }
  }
  return entries;
}

/* -------------------------------------------------------------------------------------------- */
/* Notes and annotations                                                                         */
/* -------------------------------------------------------------------------------------------- */

/** The model's `<notes>` subtree as XML text, or `null`. The raw subtree (wrapper included) is
 *  returned; the UI sanitises and renders it with DOMPurify (spec section 10.3). */
export function extractNotesXml(model: OutlineElement | null): string | null {
  if (model === null) {
    return null;
  }
  for (const child of model.childElements()) {
    if (child.localName() === 'notes') {
      return child.toXmlString();
    }
  }
  return null;
}

/** RDF structural elements: not qualifiers themselves. `annotation` is the container element the
 *  workbench looks for; when a document writes its qualifiers directly under it (no `rdf:RDF`
 *  wrapper), the container must not become the qualifier (task C1B). */
const RDF_STRUCTURAL = new Set([
  'RDF',
  'Description',
  'annotation',
  'li',
  'Bag',
  'Seq',
  'Alt',
  'Resource',
  'node',
  'about',
  'ID',
  'parseType',
]);

/** Dublin Core term names the overview reads as creators and dates (spec section 8 F-OVERVIEW). */
const ANNOTATION_TEXT_TERMS = new Set(['creator', 'date', 'created', 'modified', 'issued']);

/** The annotation statements of the model: every qualifier element with a resource somewhere
 *  below it, plus the text-valued Dublin Core terms. `qualifier` is the outermost qualifier's
 *  local name (`isDescribedBy`, `isDescribedBy` of `bqbiol`, ...); `about` is the nearest
 *  enclosing `rdf:about`. */
export function extractAnnotation(model: OutlineElement | null): {
  rdfStatements: RdfStatement[];
  annotationTexts: Array<{ term: string; text: string }>;
} {
  const rdfStatements: RdfStatement[] = [];
  const annotationTexts: Array<{ term: string; text: string }> = [];
  if (model === null) {
    return { rdfStatements, annotationTexts };
  }
  let annotation: OutlineElement | null = null;
  for (const child of model.childElements()) {
    if (child.localName() === 'annotation') {
      annotation = child;
      break;
    }
  }
  if (annotation === null) {
    return { rdfStatements, annotationTexts };
  }

  /** An attribute read by LOCAL name, namespaced or not: `rdf:resource` and `rdf:about` are
   *  qualified attributes, and the unqualified read answers `undefined` for them (task C1B). */
  const attributeByLocalName = (element: OutlineElement, localName: string): string | undefined => {
    const direct = element.attribute(localName);
    if (direct !== undefined) {
      return direct;
    }
    for (const attr of element.attributes()) {
      if (attr.name === localName) {
        return attr.value;
      }
    }
    return undefined;
  };

  const walk = (
    element: OutlineElement,
    about: string | null,
    qualifier: string | null,
    qualifierNamespace: string | null,
  ): void => {
    const name = element.localName();
    const aboutHere = attributeByLocalName(element, 'about') ?? about;

    // A text-valued Dublin Core term directly under a structural element.
    if (
      qualifier === null &&
      ANNOTATION_TEXT_TERMS.has(name) &&
      aboutHere !== null // text terms hang off a described object
    ) {
      const text = element.textContent().trim();
      if (text.length > 0) {
        annotationTexts.push({ term: name, text });
      }
      return;
    }

    let nextQualifier = qualifier;
    let nextNamespace = qualifierNamespace;
    if (nextQualifier === null && !RDF_STRUCTURAL.has(name)) {
      nextQualifier = name;
      // The qualifier element's own namespace is what tells `bqbiol:isDescribedBy` from
      // `bqmodel:isAbout` and plain RDF apart (task C1B's annotation parsing).
      nextNamespace = element.namespaceUri();
    }

    // A resource-bearing leaf (`rdf:Resource`, `rdf:li`, ...) closes a statement.
    const resource = attributeByLocalName(element, 'resource');
    if (resource !== undefined && resource.length > 0 && nextQualifier !== null) {
      rdfStatements.push({
        qualifier: nextQualifier,
        namespaceUri: nextNamespace ?? '',
        resource,
        about: aboutHere,
      });
    }

    for (const child of element.childElements()) {
      walk(child, aboutHere, nextQualifier, nextNamespace);
    }
  };
  walk(annotation, null, null, null);
  return { rdfStatements, annotationTexts };
}

/* -------------------------------------------------------------------------------------------- */
/* The manifest atlas: list → package and URL → package                                          */
/* -------------------------------------------------------------------------------------------- */

/** What the UI needs from the manifest to attribute groups and classify namespace declarations. */
export interface PackageAtlas {
  /** `listOfSpecies` → `core`, `listOfQualitativeSpecies` → `qual`, ... */
  listPackage: Map<string, string>;
  /** Every published namespace URL of the manifest's classes → the package name. */
  urlPackage: Map<string, string>;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Builds the atlas from the section 5.5 manifest (an array of class records). Entries the
 *  expected shape does not hold are skipped: the manifest is a build artifact of the binding
 *  layer, and a shape drift must degrade the badges, not crash the navigator. */
export function buildPackageAtlas(manifest: unknown[]): PackageAtlas {
  const listPackage = new Map<string, string>();
  const urlPackage = new Map<string, string>();
  for (const entry of manifest) {
    const record = asRecord(entry);
    if (record === null) {
      continue;
    }
    const packageName = typeof record.package === 'string' ? record.package : null;
    if (packageName === null) {
      continue;
    }
    // `mathml` is not an SBML package (A2, `lib/packages.ts`): it never gates a declaration.
    if (packageName !== 'mathml') {
      const element = asRecord(record.element);
      const namespaces = element?.['namespaces'];
      if (Array.isArray(namespaces)) {
        for (const url of namespaces) {
          if (typeof url === 'string' && !urlPackage.has(url)) {
            urlPackage.set(url, packageName);
          }
        }
      }
    }
    const lists = record.lists;
    if (Array.isArray(lists)) {
      for (const list of lists) {
        const listRecord = asRecord(list);
        const name = listRecord?.name;
        const pkg = listRecord?.package;
        if (typeof name === 'string' && typeof pkg === 'string') {
          listPackage.set(name, pkg);
        }
      }
    }
  }
  return { listPackage, urlPackage };
}

/* -------------------------------------------------------------------------------------------- */
/* Namespace declarations                                                                        */
/* -------------------------------------------------------------------------------------------- */

/** The region of the document text that holds the root element's start tag: the XML declaration,
 *  comments and doctype are skipped, then the tag is walked with quote awareness (an attribute
 *  value may contain `>`). An unterminated or missing root tag yields the empty string — the
 *  document fails to parse anyway, and the scan only feeds the navigator's badges. */
function rootTagRegion(text: string): string {
  const n = text.length;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (;;) {
    while (i < n && /\s/.test(text[i])) {
      i += 1;
    }
    if (text.startsWith('<?', i)) {
      const end = text.indexOf('?>', i);
      if (end < 0) {
        return '';
      }
      i = end + 2;
      continue;
    }
    if (text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i);
      if (end < 0) {
        return '';
      }
      i = end + 3;
      continue;
    }
    if (text.startsWith('<!', i)) {
      const end = text.indexOf('>', i);
      if (end < 0) {
        return '';
      }
      i = end + 1;
      continue;
    }
    break;
  }
  if (text[i] !== '<') {
    return '';
  }
  let j = i + 1;
  let quote = '';
  while (j < n) {
    const c = text[j];
    if (quote !== '') {
      if (c === quote) {
        quote = '';
      }
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '>') {
      return text.slice(i, j + 1);
    }
    j += 1;
  }
  return text.slice(i);
}

/** The XML namespace declarations the document root makes: `xmlns:prefix="url"` and the default
 *  `xmlns="url"`, **within the root start tag only** — declarations deeper in the document (the
 *  RDF annotation's namespaces, MathML, XHTML) are not package declarations and must not reach
 *  the navigator's package sections. A scan, not a parse: the parser proper runs in the library,
 *  and this only recovers what the root declares; a declaration no root attribute uses is picked
 *  up from the live root's namespaced attributes as well (see `declarationsFromRoot`). */
export function scanNamespaceDeclarations(text: string): Array<{ prefix: string; url: string }> {
  const head = rootTagRegion(text);
  const found: Array<{ prefix: string; url: string }> = [];
  const pattern = /xmlns(?::([A-Za-z_][\w.-]*))?\s*=\s*"([^"]+)"/g;
  for (;;) {
    const match = pattern.exec(head);
    if (match === null) {
      break;
    }
    found.push({ prefix: match[1] ?? '', url: match[2] });
  }
  return found;
}

/** The namespace URIs the live root's own attributes carry (a package's `required` flag is such
 *  an attribute even when the `xmlns:` scan missed it). Deduplicated against `scanned`. */
export function declarationsFromRoot(root: OutlineElement): Array<{ prefix: string; url: string }> {
  const seen = new Set<string>();
  const out: Array<{ prefix: string; url: string }> = [];
  for (const attr of root.attributes()) {
    const url = attr.namespaceUri;
    if (url.length > 0 && !seen.has(url)) {
      seen.add(url);
      out.push({ prefix: '', url });
    }
  }
  // The root's own namespace is a declaration too (the default `xmlns`).
  const own = root.namespaceUri();
  if (own.length > 0 && !seen.has(own)) {
    out.push({ prefix: '', url: own });
  }
  return out;
}

/** The untyped-package URL patterns (render, spatial — spec section 1.2: untyped in the library,
 *  shown as raw XML only). Matched against sbml.org package URLs. */
const UNTYPED_PACKAGE_URL =
  /sbml\.org\/sbml\/level[0-9]+(?:\/version[0-9]+)?\/(render|spatial)(\/version[0-9]+)?$/;

/** The untyped package name (render, spatial) of a namespace URL, or `null` when the URL is not
 *  one of the two untyped packages (task C8 part 2: the raw-XML sections of F-PKG). The single
 *  spelling both the declaration classification and the unmodelled-package walk use. */
export function untypedPackageOfUrl(url: string): 'render' | 'spatial' | null {
  const match = UNTYPED_PACKAGE_URL.exec(url);
  return match === null ? null : (match[1] as 'render' | 'spatial');
}

/** Classifies one namespace declaration for the navigator's package badges (spec section 7.1:
 *  "a badge saying whether the package is typed, untyped/raw, or not modelled"). */
export function classifyDeclaration(
  url: string,
  atlas: PackageAtlas,
): NamespaceDecl['classification'] {
  const known = atlas.urlPackage.get(url);
  if (known !== undefined) {
    return known === 'core'
      ? { kind: 'core', packageName: null }
      : { kind: 'typed', packageName: known };
  }
  const untyped = untypedPackageOfUrl(url);
  if (untyped !== null) {
    return { kind: 'untyped', packageName: untyped };
  }
  return { kind: 'unknown', packageName: null };
}

/* -------------------------------------------------------------------------------------------- */
/* The identifier search (spec section 7.1; decision D10: a subsequence match, no dependency)    */
/* -------------------------------------------------------------------------------------------- */

/** `true` when every character of `needle` appears in `haystack` in order (case-insensitive). */
export function isSubsequence(needle: string, haystack: string): boolean {
  let ni = 0;
  for (let hi = 0; hi < haystack.length && ni < needle.length; hi += 1) {
    if (haystack[hi]?.toLowerCase() === needle[ni]?.toLowerCase()) {
      ni += 1;
    }
  }
  return ni === needle.length;
}

/** One match of the search: the entry, whether it matched on a whole substring (ranked first) or
 *  only on a subsequence, and which field matched. */
export interface SearchHit {
  entry: ObjectIndexEntry;
  /** 0 = substring match on id/name/metaid, 1 = subsequence match. */
  rank: number;
}

/** Runs the search over the index: a match is a case-insensitive substring of the id, the name
 *  or the metaid; a weaker second tier accepts a subsequence (the "fuzzy" of spec section 7.1,
 *  implemented without a dependency — decision D10). Substring hits rank first, then document
 *  order. An empty query matches nothing. */
export function searchEntries(
  entries: ObjectIndexEntry[],
  query: string,
  limit: number,
): { hits: SearchHit[]; truncated: boolean } {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) {
    return { hits: [], truncated: false };
  }
  const hits: SearchHit[] = [];
  for (const entry of entries) {
    const fields = [entry.id, entry.name, entry.metaid].filter(
      (value): value is string => value !== null,
    );
    let rank = -1;
    for (const field of fields) {
      const lower = field.toLowerCase();
      if (lower.includes(needle)) {
        rank = 0;
        break;
      }
      if (rank === -1 && isSubsequence(needle, field)) {
        rank = 1;
      }
    }
    if (rank >= 0) {
      hits.push({ entry, rank });
    }
  }
  hits.sort((a, b) => a.rank - b.rank);
  const truncated = hits.length > limit;
  return { hits: hits.slice(0, limit), truncated };
}

/* -------------------------------------------------------------------------------------------- */
/* The model meta                                                                                */
/* -------------------------------------------------------------------------------------------- */

/** The model element's identity for the outline result, or `null`. */
export function modelMetaOf(model: OutlineElement | null): ModelMeta | null {
  if (model === null) {
    return null;
  }
  return {
    id: model.attribute('id') ?? null,
    name: model.attribute('name') ?? null,
    metaid: model.attribute('metaid') ?? null,
  };
}
