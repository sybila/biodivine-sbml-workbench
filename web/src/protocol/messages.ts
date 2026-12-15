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
 * `read.list`/`read.object`/... reads) are accepted by the schema and answered by the worker with
 * a typed `notImplemented` error, so the protocol surface is complete from C0 on.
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
