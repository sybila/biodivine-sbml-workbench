/**
 * The worker protocol: the typed request/response messages shared by the UI thread and the
 * Web Worker (workbench spec, sections 4.1, 4.3 and 10.3).
 *
 * Every request carries a `requestId`; every response carries the same `requestId` and either an
 * `ok` result or a typed `error`. Document-changing requests also return the new `revision`
 * number. The UI sends **intent** ("set this attribute"), never XML, except for the explicit
 * raw-XML import of an annotation.
 *
 * Both sides validate at the boundary with these zod schemas (spec section 10.3: no unchecked
 * casts of worker responses). The full message set of spec section 4.3 is defined here; the
 * messages whose implementing task has not landed yet (the notes/rename/package edits of C6–C8
 * and the `read.references` read) are accepted by the schema and answered by the worker
 * with a typed `notImplemented` error, so the protocol surface is complete from C0 on.
 * `read.summary`/`read.manifest`/`read.rules` landed at C0, `read.list`/`read.outline`/
 * `read.search` at C1 (task GC1A), `read.object`/`read.children`/`read.rawXml` — plus the
 * `read.list` filter/sort/columns options and the typed row values — at C1 (task GC1B),
 * `read.math` at C3 (task GC3: the formula tree as JSON, rendered by `web/src/math/`), and the
 * attribute-edit family (`edit.setAttribute`/`clearAttribute`/`create`/`remove`/`duplicate`/
 * `move`) plus the snapshot history (`history.undo`/`redo`/`state`) at C4 part 1 (task GC4A).
 * Task C5 (GC5) added the formula editing: `edit.setMath` (one transaction, like the other
 * edits), the stateless `edit.checkMath` diagnostics (parse-on-keystroke; never a transaction),
 * the `read.mathScope` autocomplete source, and the A3 verdict (`infix`) on `read.math`.
 * Task C6 (GC6) implemented the references bridge family: `read.references` (the A4 bridge's
 * `referencesTo` sites, each with the workbench's `owner` addition) and `edit.renameSid` (ONE
 * transaction; its result carries the `renameSites` the rename acted on). Task C8 (GC8A) added
 * the dedicated package views' reads: `read.qual`/`read.fbc`/`read.groups` (structural walks,
 * decision D39; every value crosses as the stored text). Task C9 (GC9A) implemented the last
 * `notImplemented` stub, `edit.setNotes` (spec section 8 F-EDIT "Edit notes (P1)"); with it every
 * protocol message has an implementation. Task C10.3.1 (GC10.3.1) added the annotation-editing
 * family (spec section 8 F-EDIT "Edit annotations (P2)"): `edit.setAnnotation` (the raw-annotation
 * swap — ONE transaction, well-formedness gated BEFORE anything moves) and
 * `edit.annotationQualifier` (add/remove one `bqbiol:`/`bqmodel:` statement); `read.object`
 * carries `indexInParent`/`siblingCount` for the inspector's reordering controls, and `edit.move`
 * answers the moved element's NEW structural path so the selection survives a reorder.
 */

import { z } from 'zod';

/* -------------------------------------------------------------------------------------------- */
/* Handles (spec section 4.4)                                                                     */
/* -------------------------------------------------------------------------------------------- */

/**
 * An object handle: `{ revision, nodeId, path }` plus the `id`/`metaid` recorded for the last
 * fallback. The worker resolves a handle by `nodeId` while `revision` matches the live document,
 * and otherwise by `path`, falling back to the recorded identifier when the path no longer
 * resolves.
 */
export const handleSchema = z.object({
  revision: z.number().int().nonnegative(),
  nodeId: z.string(),
  path: z.string(),
  /** The element's `id` or `metaid`, recorded when the handle was made; the last-resort lookup. */
  id: z.string().nullable(),
});
export type Handle = z.infer<typeof handleSchema>;

/* -------------------------------------------------------------------------------------------- */
/* Result payloads                                                                                */
/* -------------------------------------------------------------------------------------------- */

/** One declared package, as `SbmlDocument.packages()` reports it (spec section 5.3). */
export const packageSchema = z.object({
  name: z.string(),
  prefix: z.string(),
  url: z.string(),
  version: z.string().nullable(),
  required: z.boolean(),
});
export type PackageInfo = z.infer<typeof packageSchema>;

/** The model summary (spec section 8, F-OVERVIEW; the C0 subset). */
export const summarySchema = z.object({
  level: z.number().nullable(),
  version: z.number().nullable(),
  modelId: z.string().nullable(),
  modelName: z.string().nullable(),
  hasModel: z.boolean(),
  packages: z.array(packageSchema),
});
export type Summary = z.infer<typeof summarySchema>;

/**
 * One validation issue (spec sections 4.3 and 8, F-VALIDATE), each with a handle to its element.
 * `kind` is `"spec"` (a rule of the SBML specification) or `"lint"` (a library diagnostic);
 * `severity` is `"error"`, `"warning"` or `"info"` — the spellings the binding layer states.
 */
export const issueSchema = z.object({
  rule: z.string(),
  kind: z.string(),
  severity: z.string(),
  message: z.string(),
  notValidated: z.boolean(),
  ruleSummary: z.string().nullable(),
  rulePackage: z.string(),
  element: handleSchema,
});
export type Issue = z.infer<typeof issueSchema>;

/** One entry of the rule table (spec section 5.3, `RuleInfo`). */
export const ruleInfoSchema = z.object({
  id: z.string(),
  kind: z.string(),
  severity: z.string(),
  summary: z.string(),
  rulePackage: z.string(),
});
export type RuleInfo = z.infer<typeof ruleInfoSchema>;

/** The result of `session.open` and `session.newDocument`. */
export const openResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  fileName: z.string().nullable(),
  summary: summarySchema,
});
export type OpenResult = z.infer<typeof openResultSchema>;

/** The result of `session.serialize`. */
export const serializeResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  xml: z.string(),
});

/** The result of `read.summary`. */
export const summaryResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  summary: summarySchema,
});

/** The result of `validate`. */
export const validateResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  issues: z.array(issueSchema),
});

/** The result of `read.manifest` (the section 5.5 schema; validated structurally, deeply typed
 *  by the tasks that consume it). */
export const manifestResultSchema = z.object({
  manifest: z.array(z.record(z.string(), z.unknown())),
});

/** The result of `read.rules`. */
export const rulesResultSchema = z.object({
  rules: z.array(ruleInfoSchema),
});

/* -------------------------------------------------------------------------------------------- */
/* The navigator reads (task C1): the document outline, a page of one component group, and the
/* identifier search. All three are derived from the document's structure by the pure module
/* `src/lib/outline.ts`, which the worker runs on the wasm element tree; the unit test
/* `tests/outlineCounts.test.ts` pins its counts against the library's typed list lengths.       */
/* -------------------------------------------------------------------------------------------- */

/** One component group: a `listOf*` container under the model, with its item count. `listName` is
 *  the XML name (`listOfSpecies`), `js` the manifest-style name without the `listOf` prefix
 *  (`species`, `compartments`), `itemKind` the element name of the items (`species`), and
 *  `packageName` the package that contributes the group (`core` for the core lists). */
export const outlineGroupSchema = z.object({
  listName: z.string(),
  js: z.string(),
  itemKind: z.string(),
  packageName: z.string(),
  count: z.number().int().nonnegative(),
});
export type OutlineGroup = z.infer<typeof outlineGroupSchema>;

/** How a namespace declaration on the document root classifies: the SBML core, a package the
 *  library types, a package it deliberately leaves untyped (render, spatial), or anything else
 *  ("not modelled" — the honest badge of spec section 7.1). */
export const DECLARATION_KINDS = ['core', 'typed', 'untyped', 'unknown'] as const;
export const namespaceDeclSchema = z.object({
  /** The namespace prefix; the empty string for the default `xmlns`. */
  prefix: z.string(),
  url: z.string(),
  classification: z.object({
    kind: z.enum(DECLARATION_KINDS),
    packageName: z.string().nullable(),
  }),
});
export type NamespaceDecl = z.infer<typeof namespaceDeclSchema>;

/** One RDF statement of the model annotation: a qualifier element whose child carries an
 *  `rdf:resource`. `about` is the `rdf:about` of the nearest enclosing `Description`, when there
 *  is one. The UI turns these into the qualifier → URI lists of spec section 8 F-INSPECT. */
export const rdfStatementSchema = z.object({
  qualifier: z.string(),
  /** The namespace URI of the qualifier element — what tells `bqbiol:isDescribedBy` from
   *  `bqmodel:isAbout` and plain RDF apart (task C1B). */
  namespaceUri: z.string(),
  resource: z.string(),
  about: z.string().nullable(),
});
export type RdfStatement = z.infer<typeof rdfStatementSchema>;

/** The model element's identity, as the navigator and overview show it. */
export const modelMetaSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  metaid: z.string().nullable(),
});
export type ModelMeta = z.infer<typeof modelMetaSchema>;

/** The result of `read.outline`: everything the navigator and the overview dashboard need in one
 *  round trip (spec sections 7.1 and 8 F-OVERVIEW). */
export const outlineResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  /** The `<model>` element's identity, or `null` when the document resolves no model — the
   *  unmodelled-level case (a Level 1 document resolves none; the `unmodelled-level` lint says
   *  so in the issue stream). */
  model: modelMetaSchema.nullable(),
  groups: z.array(outlineGroupSchema),
  /** The namespace declarations found on the document root (the `xmlns:` scan of the original
   *  text, plus the namespaced attributes of the live root), each classified. */
  declarations: z.array(namespaceDeclSchema),
  /** The `<notes>` subtree of the model as XML text, or `null`. The UI sanitises it with
   *  DOMPurify before rendering (spec section 10.3). */
  notesXml: z.string().nullable(),
  rdfStatements: z.array(rdfStatementSchema),
  /** The text-valued terms of the model annotation (`dc:creator`, `dc:date`, ...): the
   *  creators and dates of spec section 8 F-OVERVIEW "when present". */
  annotationTexts: z.array(z.object({ term: z.string(), text: z.string() })),
});
export type OutlineResult = z.infer<typeof outlineResultSchema>;

/* -------------------------------------------------------------------------------------------- */
/* Typed attribute values (task C1B: the inspector form and the table cells, spec section 8
/* F-INSPECT / F-TABLES). The worker reads each requested attribute through the generated
/* wrapper's typed getter; a malformed value makes that getter throw the binding layer's
/* `SbmlValueError`, which becomes the `malformed` state — one broken value breaks exactly one
/* cell or field, never the rest of the row or object (the "read a broken document" showcase).   */
/* -------------------------------------------------------------------------------------------- */

export const attributeValueSchema = z.discriminatedUnion('state', [
  /** The typed getter answered: `value` is the parsed number/boolean/string, or `null` when the
   *  attribute is present but empty. */
  z.object({
    state: z.literal('ok'),
    value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
  }),
  /** The typed getter threw `SbmlValueError`: the raw text and the parse error. */
  z.object({
    state: z.literal('malformed'),
    error: z.string(),
    raw: z.string().optional(),
  }),
  /** No typed getter exists for this attribute (an untyped element, or a manifest attribute the
   *  class does not expose): `raw` is the unparsed attribute text, `null` when absent. */
  z.object({ state: z.literal('untyped'), raw: z.string().nullable() }),
  /** The attribute is absent and there is no typed value to report. */
  z.object({ state: z.literal('absent') }),
]);
export type AttributeValueRead = z.infer<typeof attributeValueSchema>;

/** One `speciesReference` of a reaction (the equation data of spec section 8 F-TABLES). */
export const speciesRefSchema = z.object({
  species: z.string().nullable(),
  stoichiometry: z.number().nullable(),
});
export type SpeciesRefData = z.infer<typeof speciesRefSchema>;

/** The equation data of one reaction row (`reversible` carries SBML's default: absent → true). */
export const reactionEquationSchema = z.object({
  reactants: z.array(speciesRefSchema),
  products: z.array(speciesRefSchema),
  modifiers: z.array(speciesRefSchema),
  reversible: z.boolean(),
});
export type ReactionEquationData = z.infer<typeof reactionEquationSchema>;

/** The A3 bridge's verdict on a formula's lossless editability as text (task A3,
 *  `MathNode.toInfix`): `text` is the libSBML Level 3 formula syntax rendering;
 *  `losslesslyEditable` says whether parsing `text` back rebuilds a tree structurally equal to
 *  the stored one; `marker` is the opaque marker the printer substitutes for a construct with no
 *  text form; `offenders` are the minimal subtrees the loss lives in, each the subtree's raw XML
 *  (`xml` — ready for the raw-XML view) and whether the printer replaced it with the marker
 *  (`opaque`). The workbench's infix editor opens exactly when `losslesslyEditable` is true;
 *  otherwise it offers the raw-XML view with the explanation (spec section 8 F-MATH). */
export const infixVerdictSchema = z.object({
  text: z.string(),
  losslesslyEditable: z.boolean(),
  marker: z.string(),
  offenders: z.array(
    z.object({
      xml: z.string(),
      opaque: z.boolean(),
    }),
  ),
});
export type InfixVerdict = z.infer<typeof infixVerdictSchema>;

/** One row of a component group: an item element with its identity and a handle (spec section
 *  4.4). `tables` (task C1B) pages through these; the navigator's search returns the same shape. */
export const listRowSchema = z.object({
  index: z.number().int().nonnegative(),
  /** The item's element name (`species`, `reaction`, ...). */
  kind: z.string(),
  id: z.string().nullable(),
  name: z.string().nullable(),
  metaid: z.string().nullable(),
  listName: z.string(),
  path: z.string(),
  handle: handleSchema,
  /** The typed read of the attribute columns the page was asked for (spec section 4.4: one
   *  request per page — the values travel with the row, never in N+1 follow-ups). Only present
   *  when the request asked for `columns`. Keys are the column names the request used: manifest
   *  attribute names, or the special `mathXml` column. */
  values: z.record(z.string(), attributeValueSchema).optional(),
  /** The equation data of a reaction row (spec section 8 F-TABLES: the equation column). Only
   *  present for rows of a reaction list; the UI renders it with `lib/reactionEquation.ts`. */
  equation: reactionEquationSchema.optional(),
  /** The `<math>` subtree of the reaction's kinetic law, as XML text: the stored source. The
   *  table's rate-law column shows the INFIX rendering (`rateLawInfix` below) by default and
   *  keeps this source reachable through the `math (stored)` column and the raw-XML views
   *  (task GHGAPS, gap GAP-1); `null` when the reaction has no kinetic law. Only present for
   *  rows of a reaction list. */
  rateLawXml: z.string().nullable().optional(),
  /** The A3 bridge's verdict on the kinetic law's formula (task GHGAPS, gap GAP-1; spec section
   *  8 F-TABLES: "a rate law column in infix"): `text` is the libSBML Level 3 formula-syntax
   *  rendering the rate-law column shows; `losslesslyEditable: false` marks a formula the column
   *  flags honestly (the text carries the printer's opaque marker, and the offenders name the
   *  lossy subtrees — the stored MathML stays reachable). `null` when the reaction has no
   *  kinetic law OR its `<math>` is outside the subset the library models (no text form exists;
   *  the cell falls back to the stored `rateLawXml`). Computed WORKER-SIDE inside the same
   *  one-request-per-page batch (spec section 4.4). Only present for rows of a reaction list. */
  rateLawInfix: infixVerdictSchema.nullable().optional(),
});
export type ListRow = z.infer<typeof listRowSchema>;

/** The result of `read.list`: one page of one component group. */
export const listResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  listName: z.string(),
  total: z.number().int().nonnegative(),
  items: z.array(listRowSchema),
});
export type ListResult = z.infer<typeof listResultSchema>;

/** One search match (spec section 7.1: fuzzy search by id, name or metaid). */
export const searchMatchSchema = z.object({
  listName: z.string().nullable(),
  kind: z.string(),
  id: z.string().nullable(),
  name: z.string().nullable(),
  metaid: z.string().nullable(),
  path: z.string(),
  handle: handleSchema,
});
export type SearchMatch = z.infer<typeof searchMatchSchema>;

/** The result of `read.search`. `truncated` says the match list stopped at `limit`. */
export const searchResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  query: z.string(),
  truncated: z.boolean(),
  matches: z.array(searchMatchSchema),
});
export type SearchResult = z.infer<typeof searchResultSchema>;

/* -------------------------------------------------------------------------------------------- */
/* The inspector reads (task C1B): `read.object`, `read.children`, `read.rawXml`                  */
/* -------------------------------------------------------------------------------------------- */

/** One raw attribute of an element, with its typed read (spec section 8 F-INSPECT: malformed
 *  values shown raw with a red marker and the parse error). `namespaceUri` is the empty string
 *  for core attributes; package attributes (`qual:id`, ...) carry their package namespace. */
export const objectAttributeSchema = z.object({
  name: z.string(),
  namespaceUri: z.string(),
  value: z.string(),
  typed: attributeValueSchema,
});
export type ObjectAttribute = z.infer<typeof objectAttributeSchema>;

/** One MathML field of an object: a `<math>` element below a named child (`kineticLaw.math`,
 *  `rateRule.math`, ...). Task C3 renders the field typeset: the inspector addresses it with the
 *  object's own path plus the field name (`read.math`), which walks to the field's `<math>`;
 *  `xml` is the stored subtree, the fallback view's source. */
export const mathFieldSchema = z.object({
  field: z.string(),
  xml: z.string(),
});
export type MathField = z.infer<typeof mathFieldSchema>;

/** One node of a formula tree, as JSON (the result of `read.math`, task C3).
 *
 *  The shape mirrors the A1 `MathNode` wrapper: `kind` is the element name the node describes —
 *  for an operator or a constant node it IS the operator/constant name as the document spells it
 *  (`plus`, `pi`, ...), which is why the node carries no separate operator field. The leaf payload
 *  fields (`ci`, `cn`, `cnType`, `cnUnits`, `csymbol`, `csymbolUrl`) are `null` on every node but
 *  the matching kind. `label` is the workbench's own addition: the `name` of the model object the
 *  `ci` refers to, when there is one (the renderer shows it in the "labels by name" mode).
 *  `cnUnits` is the unparsed `sbml:units` attribute text (the wrapper has no units accessor —
 *  API-FINDINGS C3-1), read off the raw element by the worker. */
export interface MathJsonNode {
  kind: string;
  ci: string | null;
  /** The name of the model object this `ci` denotes, or `null` (unknown or not a `ci`). */
  label: string | null;
  cn: string | null;
  cnType: string | null;
  cnUnits: string | null;
  csymbol: string | null;
  csymbolUrl: string | null;
  children: MathJsonNode[];
}

export const mathNodeJsonSchema: z.ZodType<MathJsonNode> = z.lazy(() =>
  z.object({
    kind: z.string(),
    ci: z.string().nullable(),
    label: z.string().nullable(),
    cn: z.string().nullable(),
    cnType: z.string().nullable(),
    cnUnits: z.string().nullable(),
    csymbol: z.string().nullable(),
    csymbolUrl: z.string().nullable(),
    children: z.array(mathNodeJsonSchema),
  }),
);

/** The result of `edit.checkMath` (task C5): the formula-syntax check behind the infix editor's
 *  parse-on-keystroke. `errors` are the parser's findings — `{start, end, message}` with the
 *  spans in UTF-16 code-unit offsets into the checked text (the A3 bridge's conversion, so they
 *  slice the editor's string directly) — empty when the text parses. `tree` is the parsed
 *  formula as the same JSON tree `read.math` answers (the editor's live preview), or `null` when
 *  the text does not parse OR parses to something the typeset renderer cannot show faithfully
 *  (the editor then says so instead of rendering wrong math; the Apply decision rests on
 *  `errors`, never on the preview). */
export const mathCheckResultSchema = z.object({
  errors: z.array(
    z.object({
      start: z.number().int().nonnegative(),
      end: z.number().int().nonnegative(),
      message: z.string(),
    }),
  ),
  tree: mathNodeJsonSchema.nullable(),
});
export type MathCheckResult = z.infer<typeof mathCheckResultSchema>;

/** The result of `read.mathScope` (task C5): the identifiers the infix editor's autocomplete
 *  offers — derived worker-side from the object index (never hardcoded), plus the kinetic law's
 *  own local parameters when the target addresses one (spec section 8 F-MATH: "autocomplete of
 *  identifiers in scope"). */
export const mathScopeResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  identifiers: z.array(
    z.object({
      /** The identifier as it is written in a formula (an `SId`). */
      name: z.string(),
      /** What the identifier denotes, for the completion's detail column. */
      kind: z.enum([
        'species',
        'parameter',
        'compartment',
        'reaction',
        'functionDefinition',
        'localParameter',
      ]),
      /** The object's `name`, when it has one (the editor shows it as secondary text). */
      label: z.string().nullable(),
    }),
  ),
});
export type MathScopeResult = z.infer<typeof mathScopeResultSchema>;

/** The result of `read.math` (task C3, spec section 8 F-MATH).
 *
 *  `representable` is the worker's verdict on whether the formula tree stays inside the constructs
 *  the renderer can typeset: a `<math>` outside the MathML subset the library models, or a subtree
 *  containing `semantics`/`annotation`/`annotation-xml` (no typeset form) or an element outside the
 *  subset (e.g. `gcd`), answers `false` with the honest `reason` and a `null` tree — the UI then
 *  shows the raw XML with the explanation instead of rendering wrong math. `xml` always carries
 *  the stored subtree, so the fallback view needs no second request. */
export const mathResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  field: z.string(),
  representable: z.boolean(),
  reason: z.string().nullable(),
  xml: z.string(),
  tree: mathNodeJsonSchema.nullable(),
  // Task C5: the A3 bridge's verdict on the same formula (or null when the `<math>` element is
  // outside the subset the library models). Independent of `representable`: a `rational` number
  // literal is losslessly editable as text while the C3 renderer cannot typeset it.
  infix: infixVerdictSchema.nullable(),
});
export type MathResult = z.infer<typeof mathResultSchema>;

/** One `listOf*` child of an object, with its item count (the inspector's structural summary). */
export const objectChildListSchema = z.object({
  listName: z.string(),
  js: z.string(),
  itemKind: z.string(),
  count: z.number().int().nonnegative(),
});
export type ObjectChildList = z.infer<typeof objectChildListSchema>;

/** The annotation of one element (spec section 8 F-INSPECT): the RDF statements of the
 *  `bqbiol:*`/`bqmodel:*` qualifiers as qualifier → resource pairs, the text-valued terms
 *  (`dc:creator`, ...), and the raw `<annotation>` XML for everything else. */
export const objectAnnotationSchema = z.object({
  rdfStatements: z.array(rdfStatementSchema),
  annotationTexts: z.array(z.object({ term: z.string(), text: z.string() })),
  rawXml: z.string().nullable(),
});
export type ObjectAnnotation = z.infer<typeof objectAnnotationSchema>;

/** The result of `read.object`: the inspector's single-request source (spec section 8
 *  F-INSPECT). */
/** One reference row of a reaction's reactant/product/modifier side (task GHGAPS, gap GAP-3;
 *  workbench spec section 8 F-EDIT: "Reaction editor (P1): add and remove reactants, products and
 *  modifiers with species pickers and stoichiometry"). Every value is the STORED document text:
 *  `species` and `stoichiometry` as written (a missing `stoichiometry` is SBML's default of 1,
 *  `constant` is required by L3V2 rule 21116 and the create path writes `false`), and `path`
 *  addresses the reference element for the edit surface (`edit.setAttribute` / `edit.remove` by
 *  path — a `speciesReference` carries no id and appears in no component table). */
export const reactionRefSchema = z.object({
  listName: z.string(),
  path: z.string(),
  species: z.string().nullable(),
  stoichiometry: z.string().nullable(),
  constant: z.string().nullable(),
});
export type ReactionRefInfo = z.infer<typeof reactionRefSchema>;

/** The three reference sides of a reaction element, as `read.object` carries them for reactions
 *  (task GHGAPS, gap GAP-3). A side's items are in document order. */
export const reactionSidesSchema = z.object({
  reactants: z.array(reactionRefSchema),
  products: z.array(reactionRefSchema),
  modifiers: z.array(reactionRefSchema),
});
export type ReactionSidesData = z.infer<typeof reactionSidesSchema>;

export const objectResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  /** The element's local name (`species`, `rateRule`, ...). */
  kind: z.string(),
  /** The `listOf*` container the element sits in, or `null` (the model itself, or an element the
   *  path addressed outside a list). */
  listName: z.string().nullable(),
  /** The element's position among its parent's element children, and how many element children
   *  the parent has (task C10.3.1, spec section 8 F-EDIT P2 "Reorder within a list"): the
   *  inspector's up/down controls address the parent list through them — one transaction per
   *  move, undoable. Declared here (zod strips unknown keys — the C6 lesson) because the
   *  inspector cannot derive the sibling count from the path alone. */
  indexInParent: z.number().int().nonnegative(),
  siblingCount: z.number().int().nonnegative(),
  path: z.string(),
  id: z.string().nullable(),
  name: z.string().nullable(),
  metaid: z.string().nullable(),
  /** The `sboTerm` attribute (spec section 8 F-INSPECT: the id, with a bundled label the UI
   *  looks up in its static table). */
  sboTerm: z.string().nullable(),
  attributes: z.array(objectAttributeSchema),
  mathFields: z.array(mathFieldSchema),
  notesXml: z.string().nullable(),
  annotation: objectAnnotationSchema,
  childLists: z.array(objectChildListSchema),
  /** The reaction's reactant/product/modifier reference sides (task GHGAPS, gap GAP-3; spec
   *  section 8 F-EDIT "Reaction editor"). Present ONLY for elements of kind `reaction`: the
   *  inspector's reaction-reference section renders it (the typed form, the pickers and the
   *  stoichiometry editing go through the generic edit surface addressed by each reference's
   *  `path`). Absent for every other kind. */
  reactionSides: reactionSidesSchema.optional(),
});
export type ObjectResult = z.infer<typeof objectResultSchema>;

/** One direct child element of an object (the result of `read.children`). */
export const childElementSchema = z.object({
  kind: z.string(),
  id: z.string().nullable(),
  name: z.string().nullable(),
  path: z.string(),
  handle: handleSchema,
});
export type ChildElement = z.infer<typeof childElementSchema>;

/** The result of `read.children`: the direct children of an element and its `listOf*` containers
 *  (spec section 4.3). */
export const childrenResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  children: z.array(childElementSchema),
  lists: z.array(objectChildListSchema),
});
export type ChildrenResult = z.infer<typeof childrenResultSchema>;

/** The result of `read.rawXml`: the element's subtree as XML text (the inspector's collapsible
 *  raw view; unknown packages and broken documents live here). */
export const rawXmlResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  xml: z.string(),
});
export type RawXmlResult = z.infer<typeof rawXmlResultSchema>;

/* -------------------------------------------------------------------------------------------- */
/* The layout package read (task C7; spec section 8 F-PKG layout + F-NET "Use model layout")    */
/* -------------------------------------------------------------------------------------------- */

/** A point of the layout coordinate system (`<position>`, `<start>`, `<end>`, `<basePoint1>`,
 *  `<basePoint2>`). The coordinate convention is recorded in decision D37: the values cross as
 *  stored — the workbench renders them in an SVG-native (y-down) space, which is how the stored
 *  layout is consumed. `null` when the attribute is absent or unreadable (a malformed value never
 *  fails the whole read; the drawing skips what it cannot place). */
export const layoutPointSchema = z.object({
  x: z.number().nullable(),
  y: z.number().nullable(),
});
export type LayoutPoint = z.infer<typeof layoutPointSchema>;

/** A bounding box: the position point plus the width/height of the `<dimensions>` child. */
export const layoutBoxSchema = z.object({
  x: z.number().nullable(),
  y: z.number().nullable(),
  width: z.number().nullable(),
  height: z.number().nullable(),
});
export type LayoutBox = z.infer<typeof layoutBoxSchema>;

/** One `<curveSegment>` of a `<curve>`: the `xsi:type` subtype name when the document states one
 *  (`LineSegment`, `CubicBezier`, ...), the start/end points and the two Bezier base points when
 *  the subtype carries them. An unknown subtype name crosses verbatim — the drawing degrades it
 *  to a line between start and end (recorded in the module docs, never silently dropped). */
export const layoutCurveSegmentSchema = z.object({
  type: z.string().nullable(),
  start: layoutPointSchema,
  end: layoutPointSchema,
  basePoint1: layoutPointSchema.nullable(),
  basePoint2: layoutPointSchema.nullable(),
});
export type LayoutCurveSegment = z.infer<typeof layoutCurveSegmentSchema>;

/** One `<curve>`: its ordered segments. */
export const layoutCurveSchema = z.object({
  segments: z.array(layoutCurveSegmentSchema),
});
export type LayoutCurve = z.infer<typeof layoutCurveSchema>;

/** A `<speciesReferenceGlyph>` / `<referenceGlyph>`: the link between a glyph and the model
 *  element or glyph it depicts (`speciesGlyph`, `speciesReference`, `graphicalObject`, `glyph`),
 *  with its `role` (`substrate`, `product`, `modifier`, `inducer`, ... — verbatim, the spec's
 *  enum is open). All references cross as nullable strings; the drawing resolves what it can. */
export const layoutReferenceGlyphSchema = z.object({
  id: z.string().nullable(),
  speciesGlyph: z.string().nullable(),
  speciesReference: z.string().nullable(),
  graphicalObject: z.string().nullable(),
  glyph: z.string().nullable(),
  role: z.string().nullable(),
});
export type LayoutReferenceGlyph = z.infer<typeof layoutReferenceGlyphSchema>;

/** One glyph of the layout package, in the shape the network view and the layout drawing read.
 *  Every `id`-shaped field is the element's OWN `layout:id` (namespaced — the unqualified
 *  attribute read cannot see it; the worker's layout walk reads it like `identifierOf` does). */
export const layoutGlyphSchema = z.object({
  kind: z.enum(['compartmentGlyph', 'speciesGlyph', 'reactionGlyph', 'textGlyph', 'generalGlyph']),
  id: z.string().nullable(),
  /** The element the glyph depicts: `compartment`, `species`, `reaction` (the glyph's own
   *  reference attribute), or `graphicalObject`/`reference` for the text and general glyphs. */
  refersTo: z.string().nullable(),
  /** The `text` attribute of a text glyph. */
  text: z.string().nullable(),
  box: layoutBoxSchema,
  /** The species-reference glyphs of a reaction glyph (and the reference glyphs of a general
   *  glyph), in document order. */
  referenceGlyphs: z.array(layoutReferenceGlyphSchema),
  /** The curve of a reaction glyph (its `<curve>` child), when it carries one. */
  curve: layoutCurveSchema.nullable(),
});
export type LayoutGlyph = z.infer<typeof layoutGlyphSchema>;

/** One `<layout>` element: its `layout:id`, its `<dimensions>` and its glyphs in document order
 *  (compartment, species, reaction, text, then the additional graphical objects). */
export const storedLayoutSchema = z.object({
  id: z.string().nullable(),
  width: z.number().nullable(),
  height: z.number().nullable(),
  glyphs: z.array(layoutGlyphSchema),
});
export type StoredLayout = z.infer<typeof storedLayoutSchema>;

/** The result of `read.layout` (task C7): every `<layout>` of the document's
 *  `<listOfLayouts>`. `present` is `false` when the document declares no layout content at all
 *  (the network view then offers only the automatic layout, and the layout-drawing view says so
 *  honestly). The read is a structural walk (decision D36): it answers for every document, the
 *  glyph references crossing as stored strings. */
export const layoutResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  present: z.boolean(),
  layouts: z.array(storedLayoutSchema),
});
export type LayoutResult = z.infer<typeof layoutResultSchema>;

/* -------------------------------------------------------------------------------------------- */
/* The package reads (task C8; spec section 8 F-PKG's dedicated views: qual, fbc, groups).      */
/* Each is a structural walk (decision D39, extending D36 — `lib/qualWalk.ts`,                 */
/* `lib/fbcWalk.ts`, `lib/groupsWalk.ts`), answered as plain JSON. EVERY value crosses as the   */
/* STORED TEXT (`null` when absent): the views parse what they can display and show what they   */
/* cannot raw with a marker (the C1B malformed-value pattern), so a malformed document renders  */
/* the view with the broken value visible instead of breaking it (spec §1).                     */
/* -------------------------------------------------------------------------------------------- */

/** One `<qual:qualitativeSpecies>` — `maxLevel`/`initialLevel`/`constant` cross as stored text. */
export const qualSpeciesSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  compartment: z.string().nullable(),
  maxLevel: z.string().nullable(),
  initialLevel: z.string().nullable(),
  constant: z.string().nullable(),
  path: z.string(),
});
export type QualSpeciesData = z.infer<typeof qualSpeciesSchema>;

/** One `<qual:input>` of a transition; `sign` is the package's enum verbatim. */
export const qualInputSchema = z.object({
  id: z.string().nullable(),
  qualitativeSpecies: z.string().nullable(),
  sign: z.string().nullable(),
  thresholdLevel: z.string().nullable(),
  transitionEffect: z.string().nullable(),
  path: z.string(),
});
export type QualInputData = z.infer<typeof qualInputSchema>;

/** One `<qual:output>` of a transition. */
export const qualOutputSchema = z.object({
  id: z.string().nullable(),
  qualitativeSpecies: z.string().nullable(),
  outputLevel: z.string().nullable(),
  transitionEffect: z.string().nullable(),
  path: z.string(),
});
export type QualOutputData = z.infer<typeof qualOutputSchema>;

/** One term of a transition's `listOfFunctionTerms`; the view fetches a `functionTerm`'s formula
 *  with `read.math` at this term's `path` and the field `math`. An unknown term element crosses
 *  verbatim as its local name. */
export const qualTermSchema = z.object({
  kind: z.string(),
  resultLevel: z.string().nullable(),
  path: z.string(),
});
export type QualTermData = z.infer<typeof qualTermSchema>;

/** One `<qual:transition>` with its inputs, outputs and terms. */
export const qualTransitionSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  path: z.string(),
  inputs: z.array(qualInputSchema),
  outputs: z.array(qualOutputSchema),
  terms: z.array(qualTermSchema),
});
export type QualTransitionData = z.infer<typeof qualTransitionSchema>;

/** The result of `read.qual` (task C8): the qual content of the document's model. `present` is
 *  `false` when the model carries no qual lists at all (an honest fact, never an error). */
export const qualResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  present: z.boolean(),
  species: z.array(qualSpeciesSchema),
  transitions: z.array(qualTransitionSchema),
});
export type QualResult = z.infer<typeof qualResultSchema>;

/** One flux bound: the referenced parameter sid, its resolved VALUE (stored text, malformed or
 *  not) and whether the sid resolved to a parameter. */
export const fluxBoundSchema = z.object({
  sid: z.string().nullable(),
  value: z.string().nullable(),
  resolved: z.boolean(),
});
export type FluxBoundData = z.infer<typeof fluxBoundSchema>;

/** The gene-product association AST (recursive): a boolean combination or a single gene ref. The
 *  parser is `lib/geneAssociations.ts` (worker-side, pure); `null` is the raw fallback — an
 *  association the grammar does not allow shows its stored XML, never a wrong expression. */
export type GeneAssociationJson =
  { kind: 'and' | 'or'; children: GeneAssociationJson[] } | { kind: 'ref'; geneProduct: string };

export const geneAssociationSchema: z.ZodType<GeneAssociationJson> = z.lazy(() =>
  z.union([
    z.object({ kind: z.literal('and'), children: z.array(geneAssociationSchema) }),
    z.object({ kind: z.literal('or'), children: z.array(geneAssociationSchema) }),
    z.object({ kind: z.literal('ref'), geneProduct: z.string() }),
  ]),
);

/** One reaction's fbc face: flux bounds + the parsed gene-product association. */
export const fbcReactionSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  path: z.string(),
  lower: fluxBoundSchema,
  upper: fluxBoundSchema,
  association: geneAssociationSchema.nullable(),
  associationXml: z.string().nullable(),
  associationId: z.string().nullable(),
});
export type FbcReactionData = z.infer<typeof fbcReactionSchema>;

/** One `<fbc:objective>` with its flux objectives; `active` is the `fbc:activeObjective` match. */
export const fbcObjectiveSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  boundType: z.string().nullable(),
  active: z.boolean(),
  path: z.string(),
  fluxObjectives: z.array(
    z.object({
      reaction: z.string().nullable(),
      coefficient: z.string().nullable(),
      path: z.string(),
    }),
  ),
});
export type FbcObjectiveData = z.infer<typeof fbcObjectiveSchema>;

/** One `<fbc:geneProduct>`. */
export const geneProductSchema = z.object({
  id: z.string().nullable(),
  label: z.string().nullable(),
  name: z.string().nullable(),
  associatedSpecies: z.string().nullable(),
  path: z.string(),
});
export type GeneProductData = z.infer<typeof geneProductSchema>;

/** One species' fbc extension (the charge/formula columns the species table shows when fbc is
 *  declared). */
export const fbcSpeciesSchema = z.object({
  id: z.string().nullable(),
  charge: z.string().nullable(),
  formula: z.string().nullable(),
});
export type FbcSpeciesData = z.infer<typeof fbcSpeciesSchema>;

/** The result of `read.fbc` (task C8): the fbc content of the document's model. `present` is
 *  `false` when the model carries no fbc content at all. */
export const fbcResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  present: z.boolean(),
  strict: z.string().nullable(),
  parameters: z.array(z.object({ id: z.string().nullable(), value: z.string().nullable() })),
  species: z.array(fbcSpeciesSchema),
  reactions: z.array(fbcReactionSchema),
  objectives: z.array(fbcObjectiveSchema),
  geneProducts: z.array(geneProductSchema),
});
export type FbcResult = z.infer<typeof fbcResultSchema>;

/** What a member reference resolved to: `clickable` is `false` for a resolved-but-not-an-object
 *  target (a `groups:id`-carrying `listOfMembers` has no object route). */
export const groupsResolvedRefSchema = z.object({
  /** The target's `id`; `null` for an id-less object (the rules — the D15 `@path` form). */
  id: z.string().nullable(),
  kind: z.string().nullable(),
  path: z.string().nullable(),
  clickable: z.boolean(),
});
export type GroupsResolvedRef = z.infer<typeof groupsResolvedRefSchema>;

/** One `<groups:member>`, with its reference resolved against the object index. */
export const groupsMemberSchema = z.object({
  id: z.string().nullable(),
  idRef: z.string().nullable(),
  metaIdRef: z.string().nullable(),
  name: z.string().nullable(),
  path: z.string(),
  resolved: groupsResolvedRefSchema.nullable(),
});
export type GroupsMemberData = z.infer<typeof groupsMemberSchema>;

/** One `<groups:group>` with its members. */
export const groupsGroupSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  kind: z.string().nullable(),
  path: z.string(),
  members: z.array(groupsMemberSchema),
});
export type GroupsGroupData = z.infer<typeof groupsGroupSchema>;

/** The result of `read.groups` (task C8): every `<groups:group>` of the model. `present` is
 *  `false` when the model carries no `listOfGroups` at all. */
export const groupsResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  present: z.boolean(),
  groups: z.array(groupsGroupSchema),
});
export type GroupsResult = z.infer<typeof groupsResultSchema>;

/* --- The comp package (task C8 part 2; spec section 8 F-PKG comp item) ------------------------ */

/** One `<comp:port>` of a model definition, with the object it exposes resolved inside the
 *  definition (the D15 `@path` route form's payload). Mirrors `lib/compWalk.ts`. */
export const compPortSchema = z.object({
  id: z.string().nullable(),
  idRef: z.string().nullable(),
  path: z.string(),
  exposedKind: z.string().nullable(),
  exposedPath: z.string().nullable(),
});
export type CompPortData = z.infer<typeof compPortSchema>;
export const compModelDefinitionSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  path: z.string(),
  ports: z.array(compPortSchema),
  objectCount: z.number().int().nonnegative(),
});
export type CompModelDefinitionData = z.infer<typeof compModelDefinitionSchema>;
export const compExternalModelDefinitionSchema = z.object({
  id: z.string().nullable(),
  source: z.string().nullable(),
  modelRef: z.string().nullable(),
  path: z.string(),
});
export type CompExternalModelDefinitionData = z.infer<typeof compExternalModelDefinitionSchema>;
export const compDeletionSchema = z.object({
  id: z.string().nullable(),
  portRef: z.string().nullable(),
  metaIdRef: z.string().nullable(),
  path: z.string(),
});
export type CompDeletionData = z.infer<typeof compDeletionSchema>;
export const compSubmodelSchema = z.object({
  id: z.string().nullable(),
  modelRef: z.string().nullable(),
  timeConversionFactor: z.string().nullable(),
  path: z.string(),
  deletions: z.array(compDeletionSchema),
  resolvedKind: z.enum(['modelDefinition', 'externalModelDefinition']).nullable(),
  resolvedPath: z.string().nullable(),
});
export type CompSubmodelData = z.infer<typeof compSubmodelSchema>;
export const compReplacementSchema = z.object({
  kind: z.enum(['replacedElement', 'replacedBy']),
  idRef: z.string().nullable(),
  portRef: z.string().nullable(),
  deletion: z.string().nullable(),
  submodelRef: z.string().nullable(),
  path: z.string(),
  carrierId: z.string().nullable(),
  carrierKind: z.string().nullable(),
  carrierPath: z.string(),
  submodelPath: z.string().nullable(),
  submodelId: z.string().nullable(),
  targetKind: z.enum(['id', 'port', 'deletion']).nullable(),
  targetPath: z.string().nullable(),
  targetValue: z.string().nullable(),
  targetName: z.string().nullable(),
});
export type CompReplacementData = z.infer<typeof compReplacementSchema>;
/** The result of `read.comp` (task C8 part 2). `present` is `false` when the document carries no
 *  comp content at all — an honest fact, never an error. */
export const compResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  present: z.boolean(),
  modelDefinitions: z.array(compModelDefinitionSchema),
  externalModelDefinitions: z.array(compExternalModelDefinitionSchema),
  submodels: z.array(compSubmodelSchema),
  replacements: z.array(compReplacementSchema),
});
export type CompResult = z.infer<typeof compResultSchema>;

/* --- The multi package (task C10.2.2; spec section 8 F-PKG multi item) ------------------------ */

/** One `<multi:possibleSpeciesFeatureValue>` of a feature type. Mirrors `lib/multiWalk.ts`. */
export const multiPossibleValueSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  numericValue: z.string().nullable(),
  path: z.string(),
});
export type MultiPossibleValueData = z.infer<typeof multiPossibleValueSchema>;

/** One `<multi:speciesFeatureType>` with its possible values. */
export const multiFeatureTypeSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  occur: z.string().nullable(),
  path: z.string(),
  possibleValues: z.array(multiPossibleValueSchema),
});
export type MultiFeatureTypeData = z.infer<typeof multiFeatureTypeSchema>;

/** One `<multi:speciesTypeInstance>` (a component of a species type). */
export const multiInstanceSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  speciesType: z.string().nullable(),
  /** `null` when the attribute is absent, else whether it names a species type declared in this
   *  document. */
  speciesTypeResolved: z.boolean().nullable(),
  compartmentReference: z.string().nullable(),
  path: z.string(),
});
export type MultiInstanceData = z.infer<typeof multiInstanceSchema>;

/** One `<multi:speciesTypeComponentIndex>`. */
export const multiComponentIndexSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  component: z.string().nullable(),
  identifyingParent: z.string().nullable(),
  path: z.string(),
});
export type MultiComponentIndexData = z.infer<typeof multiComponentIndexSchema>;

/** One `<multi:inSpeciesTypeBond>`. */
export const multiBondSchema = z.object({
  id: z.string().nullable(),
  bindingSite1: z.string().nullable(),
  bindingSite2: z.string().nullable(),
  path: z.string(),
});
export type MultiBondData = z.infer<typeof multiBondSchema>;

/** One item of `multi:listOfSpeciesTypes` (either spelling — `kind` is the local name verbatim). */
export const multiSpeciesTypeSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  compartment: z.string().nullable(),
  compartmentResolved: z.boolean().nullable(),
  kind: z.string(),
  path: z.string(),
  instances: z.array(multiInstanceSchema),
  componentIndexes: z.array(multiComponentIndexSchema),
  bonds: z.array(multiBondSchema),
  featureTypes: z.array(multiFeatureTypeSchema),
});
export type MultiSpeciesTypeData = z.infer<typeof multiSpeciesTypeSchema>;

/** One `<multi:speciesFeatureValue>`. */
export const multiFeatureValueSchema = z.object({
  value: z.string().nullable(),
  path: z.string(),
});
export type MultiFeatureValueData = z.infer<typeof multiFeatureValueSchema>;

/** One node of a species' feature tree (recursive: a subList nests features). Mirrors
 *  `lib/multiWalk.ts::MultiFeatureNodeData` — every field declared (the C6 lesson: zod strips
 *  unknown keys, so an undeclared field would silently vanish at the boundary). The recursive
 *  annotation follows the `geneAssociationSchema` pattern (a locally declared type + `z.lazy`). */
export interface MultiFeatureNodeJson {
  kind: string;
  id: string | null;
  name: string | null;
  speciesFeatureType: string | null;
  occur: string | null;
  component: string | null;
  relation: string | null;
  values: MultiFeatureValueData[];
  children: MultiFeatureNodeJson[];
  path: string;
}
export const multiFeatureNodeSchema: z.ZodType<MultiFeatureNodeJson> = z.lazy(() =>
  z.object({
    kind: z.string(),
    id: z.string().nullable(),
    name: z.string().nullable(),
    speciesFeatureType: z.string().nullable(),
    occur: z.string().nullable(),
    component: z.string().nullable(),
    relation: z.string().nullable(),
    values: z.array(multiFeatureValueSchema),
    children: z.array(multiFeatureNodeSchema),
    path: z.string(),
  }),
);
export type MultiFeatureNodeData = z.infer<typeof multiFeatureNodeSchema>;

/** One `<multi:outwardBindingSite>`. */
export const multiOutwardSiteSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  component: z.string().nullable(),
  bindingStatus: z.string().nullable(),
  path: z.string(),
});
export type MultiOutwardSiteData = z.infer<typeof multiOutwardSiteSchema>;

/** One core species carrying multi content. */
export const multiSpeciesMultiSchema = z.object({
  speciesId: z.string().nullable(),
  speciesName: z.string().nullable(),
  path: z.string(),
  speciesType: z.string().nullable(),
  speciesTypeResolved: z.boolean().nullable(),
  features: z.array(multiFeatureNodeSchema),
  outwardSites: z.array(multiOutwardSiteSchema),
});
export type MultiSpeciesMultiData = z.infer<typeof multiSpeciesMultiSchema>;

/** One `<multi:compartmentReference>`. */
export const multiCompartmentRefSchema = z.object({
  id: z.string().nullable(),
  compartment: z.string().nullable(),
  path: z.string(),
});
export type MultiCompartmentRefData = z.infer<typeof multiCompartmentRefSchema>;

/** One compartment carrying multi content (type annotations and/or references). */
export const multiCompartmentAnnotationSchema = z.object({
  compartmentId: z.string().nullable(),
  compartmentName: z.string().nullable(),
  isType: z.string().nullable(),
  compartmentType: z.string().nullable(),
  references: z.array(multiCompartmentRefSchema),
  path: z.string(),
});
export type MultiCompartmentAnnotationData = z.infer<typeof multiCompartmentAnnotationSchema>;

/** One `ci` element carrying the package's MathML extension attributes, read off the raw element. */
export const multiCiAnnotationSchema = z.object({
  reactionId: z.string().nullable(),
  symbol: z.string().nullable(),
  speciesReference: z.string().nullable(),
  representationType: z.string().nullable(),
  path: z.string(),
});
export type MultiCiAnnotationData = z.infer<typeof multiCiAnnotationSchema>;

/** The result of `read.multi` (task C10.2.2). `present` is `false` when the model carries no
 *  multi content at all — an honest fact, never an error. */
export const multiResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  present: z.boolean(),
  speciesTypes: z.array(multiSpeciesTypeSchema),
  species: z.array(multiSpeciesMultiSchema),
  compartmentAnnotations: z.array(multiCompartmentAnnotationSchema),
  ciAnnotations: z.array(multiCiAnnotationSchema),
});
export type MultiResult = z.infer<typeof multiResultSchema>;

/* --- The untyped packages (task C8 part 2; spec section 8 F-PKG render/spatial, section 1.2) -- */

/** One element of an untyped package, with its raw XML (the raw-XML section's content). */
export const unmodelledElementSchema = z.object({
  path: z.string(),
  name: z.string(),
  xml: z.string(),
});
/** The result of `read.unmodelledPackage` (task C8 part 2). `declared` is the declaration fact
 *  (the outline's classification agrees); `elements` is empty for a document that declares the
 *  package but carries no content in it — the honest empty state. */
export const unmodelledResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  package: z.enum(['render', 'spatial']),
  declared: z.boolean(),
  url: z.string().nullable(),
  rootAttributes: z.array(z.object({ name: z.string(), value: z.string() })),
  elements: z.array(unmodelledElementSchema),
});
export type UnmodelledResult = z.infer<typeof unmodelledResultSchema>;

/** The result of `history.state`: the history's state plus the revision it belongs to (task C4
 *  part 1; the C0 stub carried no revision). */
export const historyStateResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  canUndo: z.boolean(),
  canRedo: z.boolean(),
  depth: z.number().int().nonnegative(),
});

/* -------------------------------------------------------------------------------------------- */
/* The document comparison (task C10.1.1; spec section 8 F-DIFF, P2). The comparison is a        */
/* STATELESS request: the worker parses the comparison text into a temporary document, extracts  */
/* a structured object index (decision D56), diffs it against a read-only index of the live     */
/* document and frees the temporary one. The live document's revision, selection and history    */
/* never move (the invariant test pins serialisation + revision + history depth).               */
/* -------------------------------------------------------------------------------------------- */

/** One side of a compared object's identity, as the diff table shows it. `ordinal`/`groupSize`
 *  disambiguate duplicate ids: the occurrence index (0-based) of this entry among the entries of
 *  its component group that share its match key, and how many share it on this side (1 = unique;
 *  decision D57). */
export const diffEntrySchema = z.object({
  listName: z.string().nullable(),
  kind: z.string(),
  id: z.string().nullable(),
  name: z.string().nullable(),
  metaid: z.string().nullable(),
  /** The structural path (spec section 4.4) — the match key of an id-less object (D57). */
  path: z.string(),
  ordinal: z.number().int().nonnegative(),
  groupSize: z.number().int().positive(),
  /** The `comp` model definition the entry comes from, or `null` for a top-level model object. */
  definitionPath: z.string().nullable(),
});
export type DiffEntry = z.infer<typeof diffEntrySchema>;

/** One side of an attribute-level difference: the stored text and its typed read (the
 *  ok/malformed/untyped states of `attributeValueSchema` — a malformed value shows its raw text
 *  and the parse error, honestly), or `null` when the attribute is absent on that side. */
export const diffAttributeValueSchema = z.object({
  raw: z.string(),
  typed: attributeValueSchema,
});
export type DiffAttributeValue = z.infer<typeof diffAttributeValueSchema>;

/** One attribute-level difference of a matched pair: the attribute keyed by (namespaceUri,
 *  name); `left`/`right` as above. A present-but-malformed value participates with its raw text;
 *  an absent attribute is `null`. */
export const diffAttributeChangeSchema = z.object({
  name: z.string(),
  namespaceUri: z.string(),
  left: diffAttributeValueSchema.nullable(),
  right: diffAttributeValueSchema.nullable(),
});
export type DiffAttributeChange = z.infer<typeof diffAttributeChangeSchema>;

/** One matched pair with its attribute-level differences (an object that exists on both sides
 *  and differs). `entry` is the LEFT side's identity (the id may have changed — the change list
 *  then carries the `id` attribute itself). */
export const diffObjectChangeSchema = z.object({
  entry: diffEntrySchema,
  changes: z.array(diffAttributeChangeSchema),
});
export type DiffObjectChange = z.infer<typeof diffObjectChangeSchema>;

/** One side's document facts, as the diff view's header shows them (the honest framing: level
 *  and version differences are facts to see, never an error). */
export const diffDocFactsSchema = z.object({
  modelId: z.string().nullable(),
  modelName: z.string().nullable(),
  level: z.number().nullable(),
  version: z.number().nullable(),
  hasModel: z.boolean(),
  objectCount: z.number().int().nonnegative(),
});
export type DiffDocFacts = z.infer<typeof diffDocFactsSchema>;

/** One duplicate-id report (decision D57): an `id` that occurs more than once within one
 *  component group on at least one side. The diff paired the occurrences POSITIONALLY (in
 *  document order); the view says so instead of pretending the pairing is meaningful. */
export const diffDuplicateIdSchema = z.object({
  kind: z.string(),
  id: z.string(),
  listName: z.string().nullable(),
  leftCount: z.number().int().nonnegative(),
  rightCount: z.number().int().nonnegative(),
});
export type DiffDuplicateId = z.infer<typeof diffDuplicateIdSchema>;

/** The result of `diff.compare` (spec section 8 F-DIFF): the added/removed/changed tables of
 *  matched objects with attribute-level differences, plus the duplicate-id reports. */
export const diffResultSchema = z.object({
  left: diffDocFactsSchema,
  right: diffDocFactsSchema,
  added: z.array(diffEntrySchema),
  removed: z.array(diffEntrySchema),
  changed: z.array(diffObjectChangeSchema),
  duplicateIds: z.array(diffDuplicateIdSchema),
});
export type DiffResult = z.infer<typeof diffResultSchema>;

/** The result of `session.close`. */
export const closeResultSchema = z.object({});

/* -------------------------------------------------------------------------------------------- */
/* Requests (spec section 4.3, the full set)                                                     */
/* -------------------------------------------------------------------------------------------- */

const requestId = z.string().min(1);

/** Session family. */
export const sessionOpenSchema = z.object({
  requestId,
  type: z.literal('session.open'),
  text: z.string(),
  fileName: z.string().nullable(),
});
export const sessionNewDocumentSchema = z.object({
  requestId,
  type: z.literal('session.newDocument'),
});
export const sessionSerializeSchema = z.object({
  requestId,
  type: z.literal('session.serialize'),
});
export const sessionCloseSchema = z.object({
  requestId,
  type: z.literal('session.close'),
});

/** Read family. */
export const readSummarySchema = z.object({ requestId, type: z.literal('read.summary') });
/**
 * `read.list`: one page of one component group (spec section 4.3). The table (spec section 8
 * F-TABLES) fetches each page in exactly ONE such request — the filter and the sort run
 * worker-side (the advisor's condition: the UI never pulls a whole list into memory to sort or
 * filter), and the requested `columns` travel with the rows as typed values (spec section 4.4:
 * no N+1 follow-ups). `sort.by` is `index` (document order), `id`, `name`, `metaid`, or the XML
 * name of an attribute of the group's class (the worker reads it typed, worker-side).
 */
export const readListSchema = z.object({
  requestId,
  type: z.literal('read.list'),
  kind: z.string(),
  options: z
    .object({
      offset: z.number().int().nonnegative().optional(),
      limit: z.number().int().positive().optional(),
      sort: z
        .object({
          by: z.string().min(1),
          direction: z.enum(['asc', 'desc']),
        })
        .optional(),
      filter: z.string().optional(),
      columns: z.array(z.string().min(1)).optional(),
    })
    .optional(),
});
/**
 * `read.object`: everything the inspector's typed form needs for one element (spec section 8
 * F-INSPECT), in one request. The element is addressed by handle, by structural path (the
 * selection routes of decision D8 carry a path for objects with no `id` — the rules,
 * API-FINDINGS C1-4), or by `id`/`metaid` (a cold load of an object URL). The worker requires at
 * least one address (the schema stays a plain object so the discriminated union keeps working).
 */
/** The options of a `read.list` request: the page window, the worker-side sort and filter, and
 *  the attribute columns whose typed values the rows carry (spec sections 4.3 and 4.4). */
export type ReadListOptions = NonNullable<z.infer<typeof readListSchema>['options']>;

export const readObjectSchema = z.object({
  requestId,
  type: z.literal('read.object'),
  handle: handleSchema.optional(),
  path: z.string().optional(),
  sid: z.string().optional(),
});
export const readChildrenSchema = z.object({
  requestId,
  type: z.literal('read.children'),
  handle: handleSchema,
});
/** `read.rawXml`: the element's subtree as XML text. Addressed by handle or by structural path
 *  (the inspector's raw view fetches it lazily for the object the hash names). */
export const readRawXmlSchema = z.object({
  requestId,
  type: z.literal('read.rawXml'),
  handle: handleSchema.optional(),
  path: z.string().optional(),
});
export const readMathSchema = z.object({
  requestId,
  type: z.literal('read.math'),
  // Addressed like `read.rawXml` (task C3): a handle or a structural path of the OBJECT that
  // carries the formula; `field` names the `<math>` below it (`math`, `kineticLaw.math`, ...).
  handle: handleSchema.optional(),
  path: z.string().optional(),
  field: z.string(),
});
/** `read.references` (spec section 4.3 `references(sid)`; task C6): every site of the open
 *  document that refers to the identifier `sid` — the A4 bridge's `referencesTo` answer, each
 *  site validated against {@link referenceSiteSchema} at the worker's boundary and carrying the
 *  workbench's `owner` (the nearest indexed object at or above the site). Sid-only by design:
 *  spec section 4.3 defines the read as `references(sid)`, and the inspector's "Used by", the
 *  rename preview and the safe delete all address an object by its `id`. (The bridge's metaid
 *  pair stays unbound until a task needs it — recorded in the GC6 TASK-LOG block.) A cost note
 *  from task A4: the scan walks the model once per call — under a millisecond on the 320 KB
 *  fixture, but a USER-ACTION read, never per keystroke. */
export const readReferencesSchema = z.object({
  requestId,
  type: z.literal('read.references'),
  sid: z.string(),
  /** The structural path of the object the identifier belongs to. An object inside a `comp`
   *  model definition is looked up in that definition's own identifier namespace; without a
   *  scope, or for any other object, the scan covers the main model. */
  scope: z.string().optional(),
});
export const readManifestSchema = z.object({ requestId, type: z.literal('read.manifest') });
export const readRulesSchema = z.object({ requestId, type: z.literal('read.rules') });
/** The compiled-in library identity (task C9 part 2, spec section 8 F-SHOWCASE: the About page
 *  states "the version compiled into the app … from the build, not hardcoded"). The worker reads
 *  it from the wasm module, whose `build.rs` baked the version out of `Cargo.lock` — cargo's own
 *  resolved metadata for this build. */
export const readLibraryInfoSchema = z.object({
  requestId,
  type: z.literal('read.libraryInfo'),
});
/** The result of `read.libraryInfo`: the version of `biodivine-lib-sbml` compiled into the wasm
 *  module (the About page's test compares it against `wasm/Cargo.lock`, never a hardcoded
 *  string). */
export const libraryInfoResultSchema = z.object({
  libraryVersion: z.string(),
});
export type LibraryInfoResult = z.infer<typeof libraryInfoResultSchema>;
/** The autocomplete scope of the infix editor (task C5): the identifiers in scope for a formula
 *  at `handle`/`path` — the model's species, parameters, compartments, reactions and function
 *  definitions (from the object index, never hardcoded), plus the kinetic law's own local
 *  parameters when the target is a reaction (or a kinetic law) with them. */
export const readMathScopeSchema = z.object({
  requestId,
  type: z.literal('read.mathScope'),
  handle: handleSchema.optional(),
  path: z.string().optional(),
});

/** `read.layout` (task C7; spec section 8 F-PKG layout + F-NET "Use model layout"): the stored
 *  layout of the document — every `<layout>` of its `<listOfLayouts>`, glyphs with their bounding
 *  boxes, reference glyphs and curves, as plain JSON. The network view reads it to place nodes at
 *  the stored glyph positions; the layout-drawing view renders it faithfully. */
export const readLayoutSchema = z.object({ requestId, type: z.literal('read.layout') });

/** The package reads of task C8 (spec section 8 F-PKG's dedicated views). Each is a structural
 *  walk answered as plain JSON (decision D39); `read.groups`' member resolution runs worker-side
 *  against the object index, so the UI never re-derives it. */
export const readQualSchema = z.object({ requestId, type: z.literal('read.qual') });
export const readFbcSchema = z.object({ requestId, type: z.literal('read.fbc') });
export const readGroupsSchema = z.object({ requestId, type: z.literal('read.groups') });
/** `read.comp` (task C8 part 2; spec section 8 F-PKG comp item): the comp content of the document
 *  as a structural walk (decision D39) — model definitions with their ports, external model
 *  definitions, submodels with their deletions, and every replacement site with its references
 *  resolved structurally (`lib/compWalk.ts`). */
export const readCompSchema = z.object({ requestId, type: z.literal('read.comp') });
/** `read.multi` (task C10.2.2; spec section 8 F-PKG multi item): the multi content of the document
 *  as a structural walk (decision D39 extended by D63) — species types with their instances,
 *  component indexes, in-type bonds and feature types (with possible values), the species feature
 *  trees and outward binding sites, the compartment type annotations and the ci annotations of the
 *  package's MathML extension (`lib/multiWalk.ts`). Message 41. */
export const readMultiSchema = z.object({ requestId, type: z.literal('read.multi') });
/** `read.unmodelledPackage` (task C8 part 2; spec section 8 F-PKG render/spatial items and
 *  section 1.2): the raw-XML content of one of the two untyped packages — its declaration, the
 *  root's package attributes and every element in its namespace (`lib/unmodelledWalk.ts`). */
export const readUnmodelledPackageSchema = z.object({
  requestId,
  type: z.literal('read.unmodelledPackage'),
  pkg: z.enum(['render', 'spatial']),
});

/** The navigator reads (task C1): the document outline, and the identifier search. */
export const readOutlineSchema = z.object({ requestId, type: z.literal('read.outline') });
export const readSearchSchema = z.object({
  requestId,
  type: z.literal('read.search'),
  query: z.string(),
  limit: z.number().int().positive().optional(),
});

/** `diff.compare` (task C10.1.1; spec section 8 F-DIFF, P2): the STATELESS document comparison.
 *  The worker parses `text` into a TEMPORARY document, extracts a structured object index, diffs
 *  it against a read-only index of the live document and frees the temporary one (decision D56).
 *  It is not a transaction: the live document's revision, selection, history and autosave never
 *  move, and the comparison document never reaches the IndexedDB stores or the console handle.
 *  A comparison text that is not well-formed XML or not readable SBML answers the binding
 *  layer's parse error as a typed `parseError` — the message as reported, never a crash. */
export const diffCompareSchema = z.object({
  requestId,
  type: z.literal('diff.compare'),
  text: z.string(),
});

/** Validate family. */
export const validateSchema = z.object({ requestId, type: z.literal('validate') });

/** Edit family (task C4 part 1 implements these; C0 answered `notImplemented`).
 *
 *  The address of an edit target is a handle OR a structural path (the inspector holds the
 *  object's `path` from `read.object`; the tables hold handles). The worker requires at least one
 *  (the dispatch checks it, like `read.object` — the schema stays a plain object so the
 *  discriminated union keeps working).
 *
 *  **One request is one transaction** (spec section 4.6): the worker applies it to the document
 *  through a single `editApply` call, pushes the new serialisation onto the snapshot history and
 *  answers with the new revision plus the history state. A `create` that carries a reaction with
 *  its reactants (`items`) is ONE transaction and ONE history entry. */
export const editCreateItemSchema: z.ZodType<EditCreateItem> = z.lazy(() =>
  z.object({
    /** The `listOf*` container under the context element the item goes into, created when the
     *  parent does not have it yet; absent = a direct child of the context element. */
    listName: z.string().min(1).nullable().optional(),
    /** The element's name, optionally prefixed (`qual:transition`). */
    kind: z.string().min(1),
    /** The namespace URI of the element; the worker resolves it against the document's scope
     *  (absent = unqualified, inheriting the default namespace — the core elements). */
    namespaceUri: z.string().nullable().optional(),
    /** The initial attributes, as document text (every value is a string). */
    initial: z.record(z.string(), z.string()).optional(),
    /** The element's text content (a `<ci>1</ci>`, say). */
    text: z.string().optional(),
    /** The item's own children, in document order. */
    items: z.array(editCreateItemSchema).optional(),
  }),
);
export interface EditCreateItem {
  listName?: string | null;
  kind: string;
  namespaceUri?: string | null;
  initial?: Record<string, string>;
  text?: string;
  items?: EditCreateItem[];
}

export const editSetAttributeSchema = z.object({
  requestId,
  type: z.literal('edit.setAttribute'),
  handle: handleSchema.optional(),
  path: z.string().optional(),
  name: z.string(),
  value: z.string(),
  /** The attribute's namespace URI (task C8 part 2): the `namespaceUri` the raw attribute read
   *  reported. Absent or empty = an unqualified attribute (the core spelling). A namespaced
   *  attribute (`fbc:charge`, `qual:compartment`, ...) is written in the binding the document
   *  gives that URI; a URI the document does not bind in scope is an honest refusal. */
  ns: z.string().optional(),
});
export const editClearAttributeSchema = z.object({
  requestId,
  type: z.literal('edit.clearAttribute'),
  handle: handleSchema.optional(),
  path: z.string().optional(),
  name: z.string(),
  /** The attribute's namespace URI (task C8 part 2), as on `edit.setAttribute`. */
  ns: z.string().optional(),
});
export const editCreateSchema = z.object({
  requestId,
  type: z.literal('edit.create'),
  handle: handleSchema.optional(),
  path: z.string().optional(),
  parentHandle: handleSchema.optional(),
  parentPath: z.string().optional(),
  /** The `listOf*` container the new element goes into; absent = a direct child of the parent
   *  (the default parent of an unaddressed create is the `<model>`). */
  listName: z.string().nullable().optional(),
  kind: z.string(),
  namespaceUri: z.string().nullable().optional(),
  initial: z.record(z.string(), z.string()).optional(),
  /** The structured children of the new element (a reaction's reactants, its kinetic law): they
   *  are created in the SAME transaction (spec section 4.6: one history entry). */
  items: z.array(editCreateItemSchema).optional(),
});
export const editRemoveSchema = z.object({
  requestId,
  type: z.literal('edit.remove'),
  handle: handleSchema.optional(),
  path: z.string().optional(),
});
export const editDuplicateSchema = z.object({
  requestId,
  type: z.literal('edit.duplicate'),
  handle: handleSchema.optional(),
  path: z.string().optional(),
});
export const editMoveSchema = z.object({
  requestId,
  type: z.literal('edit.move'),
  handle: handleSchema.optional(),
  path: z.string().optional(),
  newIndex: z.number().int().nonnegative(),
});
/** Replaces (or creates) a formula site's `<math>` with the tree the infix text denotes (task
 *  C5, spec section 8 F-MATH: the editor's "Apply" commits EXACTLY ONE transaction). Addressed
 *  like the other edits — handle OR structural path of the OBJECT — plus the field name the
 *  object's `mathFields` carry: `math` (a rule, an initial assignment, a constraint, a trigger or
 *  a kinetic law addressed directly), `kineticLaw.math` (a reaction; the `<kineticLaw>` is
 *  created when the reaction does not have one yet) or `trigger.math` (an event). One request =
 *  one transaction = one history entry. */
export const editSetMathSchema = z.object({
  requestId,
  type: z.literal('edit.setMath'),
  handle: handleSchema.optional(),
  path: z.string().optional(),
  field: z.string(),
  infixText: z.string(),
});
/** Parses formula text for the infix editor's diagnostics (task C5). NOT a transaction: the
 *  worker answers the parser's findings (spans in UTF-16 offsets) and the parsed tree for the
 *  live preview; the document does not move and no history entry is made. The editor calls it
 *  debounced on each keystroke; "Apply" is the separate {@link editSetMathSchema} transaction. */
export const editCheckMathSchema = z.object({
  requestId,
  type: z.literal('edit.checkMath'),
  infixText: z.string(),
});
/** Replaces (or creates) an element's `<notes>` content with the XHTML source (task C9, spec
 *  section 8 F-EDIT "Edit notes (P1)"): ONE transaction, one history entry. Addressed like the
 *  other edits — handle OR structural path of the OBJECT. The source is the XHTML the textarea
 *  holds (the `<notes>` CONTENT, the wrapper excluded — the worker's helper parses it as a
 *  fragment and puts unqualified elements in the XHTML namespace the content model requires);
 *  an empty source clears the notes. The UI renders the result with DOMPurify (section 10.3) —
 *  sanitising happens at RENDER time, never on the stored bytes. */
export const editSetNotesSchema = z.object({
  requestId,
  type: z.literal('edit.setNotes'),
  handle: handleSchema.optional(),
  path: z.string().optional(),
  xhtml: z.string(),
});
/** Swaps the object's whole `<annotation>` element for the source element the request carries
 *  (task C10.3.1, spec section 8 F-EDIT "Edit annotations (P2): edit raw annotation XML as an
 *  advanced option"): ONE transaction, one history entry. Addressed like the other edits —
 *  handle OR structural path of the OBJECT (the helper finds or creates its `<annotation>`). The
 *  source is the FULL `<annotation>` element as the raw view shows it (the textarea starts from
 *  it); the worker parses it BEFORE anything is touched, so a source that is not well-formed XML
 *  is a clean `valueError` with the parser's message and NOTHING moves (no history entry, no
 *  revision move, no half-applied swap — the advisor's condition, pinned by
 *  `tests/annotationEdits.test.ts`). An empty source REMOVES the annotation (the notes'
 *  semantics); with no annotation and an empty source nothing moves (no-transaction). The swap
 *  preserves position and the namespace declarations the subtree uses (the C9 lesson: the writer
 *  stores declarations per node, so the helper re-binds every URI the source uses that is not in
 *  scope at the insertion point). */
export const editSetAnnotationSchema = z.object({
  requestId,
  type: z.literal('edit.setAnnotation'),
  handle: handleSchema.optional(),
  path: z.string().optional(),
  /** The full `<annotation>` element as XML text, or `''` to remove the annotation. */
  xml: z.string(),
});
/** Adds or removes ONE qualifier statement (`bqbiol:*`/`bqmodel:*` by URI) on the object's
 *  annotation (task C10.3.1, spec section 8 F-EDIT "Edit annotations (P2): add or remove
 *  qualifier URIs"): ONE transaction, one history entry. `add` writes the `qualifier → resource`
 *  statement, reusing the existing RDF structure (the qualifier property, its `rdf:Bag`) and
 *  creating what is missing (`rdf:RDF`, `rdf:Description`, the property, the `rdf:li`); adding a
 *  statement that is already present is a clean no-transaction. `remove` detaches the `rdf:li`
 *  carrying `resource` (or the whole qualifier property when `resource` is absent) and prunes the
 *  RDF containers the removal emptied; removing what is not there is a clean no-transaction.
 *  Namespaced writes use the prefix the document already binds for the URI when it has one (the
 *  C8B lesson). The UI offers the two qualifier namespaces (`lib/annotations.ts` labels). */
export const editAnnotationQualifierSchema = z.object({
  requestId,
  type: z.literal('edit.annotationQualifier'),
  handle: handleSchema.optional(),
  path: z.string().optional(),
  /** `"add"` or `"remove"`. */
  action: z.enum(['add', 'remove']),
  /** The qualifier element's namespace URI (the `bqbiol:`/`bqmodel:` family the document spells —
   *  the editor passes the variant the document already uses when it has one). */
  namespaceUri: z.string(),
  /** The qualifier's local name (`is`, `isDescribedBy`, ...). */
  qualifier: z.string(),
  /** The resource URI; required by `add`, and by `remove` when only ONE of several resources of
   *  the qualifier should go (absent = the whole property). */
  resource: z.string().optional(),
});
/** Renames one identifier everywhere (task C6, spec section 8 F-EDIT "Rename identifier with
 *  refactoring"): ONE transaction — the A4 bridge's `renameSid` changes the declaration and
 *  every reference (including the MathML `<ci>` texts) in a single walk, and the result carries
 *  the sites it acted on (`renameSites`; `rewritten: false` marks the comp chain references the
 *  v1 scope lists but does not write). A refusal is a typed `valueError` whose `detail` carries
 *  the A4 bridge's marker `{ rename: { kind, value, message } }` — `kind` one of
 *  `invalidNewId` / `alreadyTaken` / `unknown`; the dialog branches on the marker ALONE, never on
 *  the message. A refusal wrote nothing (the bridge checks before it writes): the document stays
 *  byte-identical and no history entry is made. */
export const editRenameSidSchema = z.object({
  requestId,
  type: z.literal('edit.renameSid'),
  old: z.string(),
  new: z.string(),
  /** The structural path of the object being renamed: the rename covers the identifier
   *  namespace of the `comp` model definition that contains it, or the main model. */
  scope: z.string().optional(),
});
/** Declares one of the ten typed packages on the document (task C8 part 2; spec section 8
 *  F-EDIT "Enable package"): ONE transaction — the helper calls the library's `activate_package`
 *  (which declares the conventional prefix and sets `<prefix>:required`, keeping an existing
 *  `"true"`), then corrects `required` per the package's rule (task B3's finding B3-1): the five
 *  packages whose rule REQUIRES `"true"` — arrays-10203, comp-20212, distrib-20103, dyn-10203,
 *  multi-20103 — always get `"true"` whatever is requested; fbc, qual, groups, layout and req
 *  honour the request and default to `"false"`. Enabling a package an already-declared one with
 *  the same values is a clean no-op (no history entry). The untyped packages (render, spatial)
 *  carry no typed content to enable; the refusal names that. */
export const editEnablePackageSchema = z.object({
  requestId,
  type: z.literal('edit.enablePackage'),
  pkg: z.string(),
  /** The `required` value to write for the packages that allow either (task C8 part 2). Ignored
   *  for the five whose rule requires `"true"` — the helper writes `"true"` for them. */
  required: z.boolean().optional(),
});
/** Saves the network view's ON-SCREEN node positions into the layout package (task C10.2.1;
 *  workbench spec section 8 F-NET P2 "Saving positions back into the layout package"): ONE
 *  transaction, one history entry — the helper (`wasm/src/edit.rs`'s `saveLayoutPositions` op)
 *  enables the layout package when the document does not declare it, finds or creates
 *  `<listOfLayouts>` → `<layout>` → `<dimensions>` + the glyph lists, then updates the glyph of
 *  every node that has one and creates the glyphs of the nodes that do not.
 *
 *  The positions are the graph's node centres EXACTLY AS SHOWN (decision D61: the save never
 *  re-runs a layout — fcose's seed-42 determinism is not pixel stability). The helper stores each
 *  centre as `centre − extent/2` of the glyph's stored (or default) bounding box — the exact
 *  inverse of the read side's `boxCenter` mapping (`lib/modelLayout.ts`, decision D37's
 *  convention, y down in both spaces) — so re-reading the document places every saved node where
 *  it is on screen. Dragging a compartment compound moves its children in the graph, and their
 *  new positions ride the same payload: the compartment glyph AND the child glyphs are updated
 *  together (D61 records the choice — no silent divergence). */
export const editSaveLayoutSchema = z.object({
  requestId,
  type: z.literal('edit.saveLayoutPositions'),
  /** One entry per graph node whose position is stored: the node's kind (the three graph kinds),
   *  the model identifier it references (an SId), and the centre position in the graph's
   *  coordinate space. */
  nodes: z
    .array(
      z.object({
        kind: z.enum(['species', 'reaction', 'compartment']),
        refId: z.string(),
        x: z.number(),
        y: z.number(),
      }),
    )
    .min(1),
});

/** One entry of the `edit.saveLayoutPositions` payload (task C10.2.1). */
export type SaveLayoutNodePosition = z.infer<typeof editSaveLayoutSchema>['nodes'][number];

/* -------------------------------------------------------------------------------------------- */
/* The references bridge (task A4; the workbench's window on the library's `references` module,   */
/* task C6: the inspector's "Used by", the rename refactoring and the safe delete's              */
/* dangling-reference listing — workbench spec sections 6.2 and 8 F-EDIT / F-INSPECT).            */
/*                                                                                               */
/* The bridge answers PLAIN JS objects (a class instance cannot ride inside one — the binding    */
/* layer's exported classes implement no `JsCast`; workbench spec section 4.4). The worker       */
/* validates every site against these schemas at its own boundary too (spec section 10.3: no     */
/* unchecked casts anywhere).                                                                    */
/* -------------------------------------------------------------------------------------------- */

/** One REFERENCE site (`referencesTo`): an element whose reference attribute spells the
 *  identifier, or the text of a MathML `<ci>` that does. `attribute`/`attributeNamespace`/
 *  `refKind` are `null` for a `<ci>` text site. `owner` is the workbench's addition: the nearest
 *  indexed object at or above the site (the referring element the UI links to — a `<ci>` site
 *  belongs to the reaction or rule whose formula spells it). */
export const referenceSiteSchema = z.object({
  kind: z.enum(['attribute', 'mathIdentifier']),
  /** The carrying element's QUALIFIED tag name (`speciesReference`, `comp:replacedElement`,
   *  `ci`, ...). */
  class: z.string(),
  /** The carrying element's namespace URL (the empty string when it carries none). */
  classNamespace: z.string(),
  attribute: z.string().nullable(),
  attributeNamespace: z.string().nullable(),
  refKind: z.enum(['SId', 'UnitSId', 'MetaId']).nullable(),
  /** The structural path of the CARRYING element (spec section 4.4; package elements are
   *  qualified — `qual:transition[3]` — and the TS path parser accepts them since task C6). */
  path: z.string(),
  nodeId: z.string(),
  /** The value as the document writes it (the referenced identifier). */
  value: z.string(),
  /** The nearest indexed object at or above the site: what a "Used by" row links to. `null` when
   *  no indexed ancestor exists (the UI shows the path as text instead). */
  owner: z
    .object({
      path: z.string(),
      id: z.string().nullable(),
      kind: z.string(),
    })
    .nullable(),
});
export type ReferenceSite = z.infer<typeof referenceSiteSchema>;

/** The result of `read.references` (spec section 4.3 `references(sid)`). */
export const referencesResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  sites: z.array(referenceSiteSchema),
});

/** One RENAME site (`renameSid`): what the rename acted on. `rewritten: false` marks the comp
 *  chain reference the v1 rename LISTS but does not write (its value resolves in a submodel's
 *  namespace) — its `new` equals its `old` (the library's contract, fixed in A4): the UI shows
 *  it as "not rewritten (v1 scope)", never as a change. */
export const renameSiteSchema = z.object({
  kind: z.enum(['declaration', 'attribute', 'mathIdentifier']),
  class: z.string(),
  classNamespace: z.string(),
  attribute: z.string().nullable(),
  path: z.string(),
  nodeId: z.string(),
  old: z.string(),
  new: z.string(),
  rewritten: z.boolean(),
});
export type RenameSite = z.infer<typeof renameSiteSchema>;

/** The A4 bridge's refusal marker on a thrown `SbmlValueError` (task A4): the rename dialog
 *  branches on `kind` ALONE — it never parses the message (the `message` is the identifier type's
 *  syntax explanation, present for `invalidNewId` only). */
export const RENAME_REFUSAL_KINDS = ['invalidNewId', 'alreadyTaken', 'unknown'] as const;
export const renameRefusalSchema = z.object({
  kind: z.enum(RENAME_REFUSAL_KINDS),
  value: z.string(),
  message: z.string().nullable(),
});
export type RenameRefusal = z.infer<typeof renameRefusalSchema>;

/** The result of every implemented edit request and of undo/redo (spec section 4.6): the new
 *  revision, the history state after the transaction, and — for `create`/`duplicate` — the
 *  structural path of the new element plus the identifiers `duplicate` freshly assigned.
 *  `renameSites` rides along for `edit.renameSid` (task C6): the sites the rename acted on, in
 *  document order, declarations first — the rename dialog's outcome view and the preview-vs-
 *  outcome equality test read it. */
export const editResultSchema = z.object({
  revision: z.number().int().nonnegative(),
  canUndo: z.boolean(),
  canRedo: z.boolean(),
  /** The number of snapshots the bounded history keeps, the current state included. */
  historyDepth: z.number().int().nonnegative(),
  /** The structural path of the created/duplicated/moved element; `null` for the other
   *  operations. `move` answers the NEW path of the moved element (task C10.3.1 — reordering
   *  changes the index the path carries, and the UI re-routes the selection through it). */
  path: z.string().nullable(),
  /** The identifier sites `duplicate` renamed (`{old, new}`), when the operation was one. */
  renamed: z.array(z.object({ old: z.string(), new: z.string() })).optional(),
  /** The sites the rename refactoring acted on (task C6; `edit.renameSid` only). */
  renameSites: z.array(renameSiteSchema).optional(),
});
export type EditResult = z.infer<typeof editResultSchema>;

/** History family (spec section 4.6; task C4 implements these). */
export const historyUndoSchema = z.object({ requestId, type: z.literal('history.undo') });
export const historyRedoSchema = z.object({ requestId, type: z.literal('history.redo') });
export const historyStateSchema = z.object({ requestId, type: z.literal('history.state') });

/** Every request of the protocol, discriminated on `type`. */
export const workerRequestSchema = z.discriminatedUnion('type', [
  sessionOpenSchema,
  sessionNewDocumentSchema,
  sessionSerializeSchema,
  sessionCloseSchema,
  readSummarySchema,
  readListSchema,
  readObjectSchema,
  readChildrenSchema,
  readRawXmlSchema,
  readMathSchema,
  readReferencesSchema,
  readManifestSchema,
  readRulesSchema,
  readLibraryInfoSchema,
  readMathScopeSchema,
  readLayoutSchema,
  readQualSchema,
  readFbcSchema,
  readGroupsSchema,
  readCompSchema,
  readMultiSchema,
  readUnmodelledPackageSchema,
  readOutlineSchema,
  readSearchSchema,
  diffCompareSchema,
  validateSchema,
  editSetAttributeSchema,
  editClearAttributeSchema,
  editCreateSchema,
  editRemoveSchema,
  editDuplicateSchema,
  editMoveSchema,
  editSetMathSchema,
  editCheckMathSchema,
  editSetNotesSchema,
  editSetAnnotationSchema,
  editAnnotationQualifierSchema,
  editRenameSidSchema,
  editEnablePackageSchema,
  editSaveLayoutSchema,
  historyUndoSchema,
  historyRedoSchema,
  historyStateSchema,
]);
export type WorkerRequest = z.infer<typeof workerRequestSchema>;

/* -------------------------------------------------------------------------------------------- */
/* Responses                                                                                     */
/* -------------------------------------------------------------------------------------------- */

/** The error kinds of the protocol. `timeout` is raised by the worker supervisor, never by the
 *  worker itself (spec section 4.5). */
export const workerErrorKindSchema = z.enum([
  'invalidRequest',
  'notFound',
  'parseError',
  'valueError',
  'freed',
  'notImplemented',
  'timeout',
  'internal',
]);
export type WorkerErrorKind = z.infer<typeof workerErrorKindSchema>;

export const workerErrorSchema = z.object({
  kind: workerErrorKindSchema,
  message: z.string(),
  /** Optional structured detail (the attribute name and raw text of a value error, ...). */
  detail: z.unknown().optional(),
});
export type WorkerError = z.infer<typeof workerErrorSchema>;

/** The response envelope. The `result` payload is validated per request type by
 *  {@link parseWorkerResponse}. */
export const workerResponseSchema = z.union([
  z.object({ requestId: z.string(), ok: z.literal(true), result: z.unknown() }),
  z.object({ requestId: z.string(), ok: z.literal(false), error: workerErrorSchema }),
]);

/** The worker's lifecycle notifications (not responses; they carry no `requestId`).
 *  `ready` announces the worker; `snapshot` carries the new serialisation after every successful
 *  edit transaction, so the supervisor's last good state includes the edits (spec section 4.5:
 *  "restarts the worker and reloads the last good snapshot"; task C4 part 1). */
export const workerNotificationSchema = z.discriminatedUnion('notify', [
  z.object({ notify: z.literal('ready') }),
  z.object({
    notify: z.literal('snapshot'),
    revision: z.number().int().nonnegative(),
    xml: z.string(),
  }),
]);
export type WorkerNotification = z.infer<typeof workerNotificationSchema>;

/** The result schema of every request type. Every protocol message has an implementation since
 *  task C9 (the last stub, `edit.setNotes`, landed there); the map stays total over the request
 *  union so a future message cannot be added without its result schema. */
export const resultSchemaByType: Partial<Record<WorkerRequest['type'], z.ZodTypeAny>> = {
  'session.open': openResultSchema,
  'session.newDocument': openResultSchema,
  'session.serialize': serializeResultSchema,
  'session.close': closeResultSchema,
  'read.summary': summaryResultSchema,
  'read.manifest': manifestResultSchema,
  'read.rules': rulesResultSchema,
  'read.libraryInfo': libraryInfoResultSchema,
  'read.mathScope': mathScopeResultSchema,
  'read.layout': layoutResultSchema,
  'read.qual': qualResultSchema,
  'read.fbc': fbcResultSchema,
  'read.groups': groupsResultSchema,
  'read.comp': compResultSchema,
  'read.multi': multiResultSchema,
  'read.unmodelledPackage': unmodelledResultSchema,
  'read.outline': outlineResultSchema,
  'read.list': listResultSchema,
  'read.search': searchResultSchema,
  'diff.compare': diffResultSchema,
  'read.object': objectResultSchema,
  'read.children': childrenResultSchema,
  'read.rawXml': rawXmlResultSchema,
  'read.math': mathResultSchema,
  'read.references': referencesResultSchema,
  validate: validateResultSchema,
  'history.state': historyStateResultSchema,
  'edit.setAttribute': editResultSchema,
  'edit.clearAttribute': editResultSchema,
  'edit.create': editResultSchema,
  'edit.remove': editResultSchema,
  'edit.duplicate': editResultSchema,
  'edit.move': editResultSchema,
  'edit.setMath': editResultSchema,
  'edit.setNotes': editResultSchema,
  'edit.setAnnotation': editResultSchema,
  'edit.annotationQualifier': editResultSchema,
  'edit.checkMath': mathCheckResultSchema,
  'edit.renameSid': editResultSchema,
  'edit.enablePackage': editResultSchema,
  'edit.saveLayoutPositions': editResultSchema,
  'history.undo': editResultSchema,
  'history.redo': editResultSchema,
};

/** The result type of every implemented request type. */
export interface ResultTypeMap {
  'session.open': OpenResult;
  'session.newDocument': OpenResult;
  'session.serialize': z.infer<typeof serializeResultSchema>;
  'session.close': z.infer<typeof closeResultSchema>;
  'read.summary': z.infer<typeof summaryResultSchema>;
  'read.manifest': z.infer<typeof manifestResultSchema>;
  'read.rules': z.infer<typeof rulesResultSchema>;
  'read.libraryInfo': LibraryInfoResult;
  'read.mathScope': MathScopeResult;
  'read.layout': LayoutResult;
  'read.qual': QualResult;
  'read.fbc': FbcResult;
  'read.groups': GroupsResult;
  'read.comp': CompResult;
  'read.multi': MultiResult;
  'read.unmodelledPackage': UnmodelledResult;
  'read.outline': OutlineResult;
  'read.list': ListResult;
  'read.search': SearchResult;
  'diff.compare': DiffResult;
  'read.object': ObjectResult;
  'read.children': ChildrenResult;
  'read.rawXml': RawXmlResult;
  'read.math': MathResult;
  'read.references': z.infer<typeof referencesResultSchema>;
  validate: z.infer<typeof validateResultSchema>;
  'history.state': z.infer<typeof historyStateResultSchema>;
  'edit.setAttribute': EditResult;
  'edit.clearAttribute': EditResult;
  'edit.create': EditResult;
  'edit.remove': EditResult;
  'edit.duplicate': EditResult;
  'edit.move': EditResult;
  'edit.setMath': EditResult;
  'edit.setNotes': EditResult;
  'edit.setAnnotation': EditResult;
  'edit.annotationQualifier': EditResult;
  'edit.checkMath': MathCheckResult;
  'edit.renameSid': EditResult;
  'edit.enablePackage': EditResult;
  'edit.saveLayoutPositions': EditResult;
  'history.undo': EditResult;
  'history.redo': EditResult;
}

/** What {@link parseWorkerResponse} answers: the validated result for the request type, or the
 *  typed error. (The union is total: every request type has an implemented result since task C9.) */
export type ParseResult<T extends WorkerRequest['type']> = [T] extends [keyof ResultTypeMap]
  ? { ok: true; result: ResultTypeMap[T] } | { ok: false; error: WorkerError }
  : { ok: false; error: WorkerError };

/** A protocol violation: a message that does not match its schema. Thrown at the boundary, never
 *  cast through. */
export class ProtocolError extends Error {
  constructor(
    message: string,
    readonly issues?: unknown,
  ) {
    super(message);
    this.name = 'ProtocolError';
  }
}

/** Parses and validates a raw worker message as a response, then validates its `result` payload
 *  against the schema of the request type that produced it. */
export function parseWorkerResponse<T extends WorkerRequest['type']>(
  requestType: T,
  raw: unknown,
): ParseResult<T> {
  const envelope = workerResponseSchema.safeParse(raw);
  if (!envelope.success) {
    throw new ProtocolError(
      'the worker sent a message that is not a valid response',
      envelope.error.issues,
    );
  }
  if (!envelope.data.ok) {
    return { ok: false, error: envelope.data.error } as ParseResult<T>;
  }
  const schema = resultSchemaByType[requestType];
  if (schema === undefined) {
    throw new ProtocolError(
      `the worker answered request type "${requestType}" with a result, but no result schema is defined for it`,
    );
  }
  const result = schema.safeParse(envelope.data.result);
  if (!result.success) {
    throw new ProtocolError(
      `the result of "${requestType}" does not match its schema`,
      result.error.issues,
    );
  }
  // `schema` is a `ZodTypeAny` in the map, so the parsed value is `unknown` to the compiler; the
  // map is written next to `ResultTypeMap` and the tests pin the pairing, which is what makes
  // this narrowing safe.
  return {
    ok: true,
    result: result.data as ResultTypeMap[Extract<T, keyof ResultTypeMap>],
  } as ParseResult<T>;
}
