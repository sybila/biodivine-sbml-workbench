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
 * messages whose implementing task has not landed yet (the edit and history families, and the
 * `read.object`/`read.children`/`read.rawXml`/`read.math`/`read.references` reads) are accepted by
 * the schema and answered by the worker with a typed `notImplemented` error, so the protocol
 * surface is complete from C0 on. `read.summary`/`read.manifest`/`read.rules` landed at C0,
 * `read.list`/`read.outline`/`read.search` at C1 (task GC1A).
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

/** The result of `history.state`. */
export const historyStateResultSchema = z.object({
  canUndo: z.boolean(),
  canRedo: z.boolean(),
  depth: z.number().int().nonnegative(),
});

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
export const readListSchema = z.object({
  requestId,
  type: z.literal('read.list'),
  kind: z.string(),
  options: z
    .object({
      offset: z.number().int().nonnegative().optional(),
      limit: z.number().int().positive().optional(),
      sort: z.unknown().optional(),
      filter: z.unknown().optional(),
    })
    .optional(),
});
export const readObjectSchema = z.object({
  requestId,
  type: z.literal('read.object'),
  handle: handleSchema,
});
export const readChildrenSchema = z.object({
  requestId,
  type: z.literal('read.children'),
  handle: handleSchema,
});
export const readRawXmlSchema = z.object({
  requestId,
  type: z.literal('read.rawXml'),
  handle: handleSchema,
});
export const readMathSchema = z.object({
  requestId,
  type: z.literal('read.math'),
  handle: handleSchema,
  field: z.string(),
});
export const readReferencesSchema = z.object({
  requestId,
  type: z.literal('read.references'),
  sid: z.string(),
});
export const readManifestSchema = z.object({ requestId, type: z.literal('read.manifest') });
export const readRulesSchema = z.object({ requestId, type: z.literal('read.rules') });

/** The navigator reads (task C1): the document outline, and the identifier search. */
export const readOutlineSchema = z.object({ requestId, type: z.literal('read.outline') });
export const readSearchSchema = z.object({
  requestId,
  type: z.literal('read.search'),
  query: z.string(),
  limit: z.number().int().positive().optional(),
});

/** Validate family. */
export const validateSchema = z.object({ requestId, type: z.literal('validate') });

/** Edit family (task C4 implements these; C0 answers `notImplemented`). */
export const editSetAttributeSchema = z.object({
  requestId,
  type: z.literal('edit.setAttribute'),
  handle: handleSchema,
  name: z.string(),
  value: z.string(),
});
export const editClearAttributeSchema = z.object({
  requestId,
  type: z.literal('edit.clearAttribute'),
  handle: handleSchema,
  name: z.string(),
});
export const editCreateSchema = z.object({
  requestId,
  type: z.literal('edit.create'),
  parentHandle: handleSchema,
  listName: z.string(),
  kind: z.string(),
  initial: z.record(z.string(), z.unknown()).optional(),
});
export const editRemoveSchema = z.object({
  requestId,
  type: z.literal('edit.remove'),
  handle: handleSchema,
});
export const editDuplicateSchema = z.object({
  requestId,
  type: z.literal('edit.duplicate'),
  handle: handleSchema,
});
export const editMoveSchema = z.object({
  requestId,
  type: z.literal('edit.move'),
  handle: handleSchema,
  newIndex: z.number().int().nonnegative(),
});
export const editSetMathSchema = z.object({
  requestId,
  type: z.literal('edit.setMath'),
  handle: handleSchema,
  field: z.string(),
  infixText: z.string(),
});
export const editSetNotesSchema = z.object({
  requestId,
  type: z.literal('edit.setNotes'),
  handle: handleSchema,
  xhtml: z.string(),
});
export const editRenameSidSchema = z.object({
  requestId,
  type: z.literal('edit.renameSid'),
  old: z.string(),
  new: z.string(),
});
export const editEnablePackageSchema = z.object({
  requestId,
  type: z.literal('edit.enablePackage'),
  pkg: z.string(),
});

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
  readOutlineSchema,
  readSearchSchema,
  validateSchema,
  editSetAttributeSchema,
  editClearAttributeSchema,
  editCreateSchema,
  editRemoveSchema,
  editDuplicateSchema,
  editMoveSchema,
  editSetMathSchema,
  editSetNotesSchema,
  editRenameSidSchema,
  editEnablePackageSchema,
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

/** The worker's lifecycle notification (not a response; it carries no `requestId`). */
export const workerNotificationSchema = z.object({ notify: z.literal('ready') });
export type WorkerNotification = z.infer<typeof workerNotificationSchema>;

/** The result schema of every request type that has an implemented result payload. Request types
 *  absent from this map are answered (and expected) to fail with `notImplemented` in C0. */
export const resultSchemaByType: Partial<Record<WorkerRequest['type'], z.ZodTypeAny>> = {
  'session.open': openResultSchema,
  'session.newDocument': openResultSchema,
  'session.serialize': serializeResultSchema,
  'session.close': closeResultSchema,
  'read.summary': summaryResultSchema,
  'read.manifest': manifestResultSchema,
  'read.rules': rulesResultSchema,
  'read.outline': outlineResultSchema,
  'read.list': listResultSchema,
  'read.search': searchResultSchema,
  validate: validateResultSchema,
  'history.state': historyStateResultSchema,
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
  'read.outline': OutlineResult;
  'read.list': ListResult;
  'read.search': SearchResult;
  validate: z.infer<typeof validateResultSchema>;
  'history.state': z.infer<typeof historyStateResultSchema>;
}

/** What {@link parseWorkerResponse} answers: for an implemented request type, the validated
 *  result or the typed error; for a type whose implementation has not landed, only the error (the
 *  worker answers those with `notImplemented`, and an `ok` envelope for them is a protocol
 *  violation the parser refuses). */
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
