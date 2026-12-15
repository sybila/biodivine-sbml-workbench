/**
 * Error translation inside the worker: a thrown binding-layer error becomes the protocol's typed
 * `WorkerError` (workbench spec, sections 4.3 and 5.1 rule 3).
 *
 * The binding layer throws plain `Error` instances marked with `name` (`SbmlValueError`,
 * `SbmlFreedError`) — see `docs/API-FINDINGS.md`, seeded finding 1. Never match on `instanceof`.
 */

import type { WorkerError, WorkerErrorKind } from '../protocol/messages';
import { isFreedError, isValueError, parseSbmlError } from '../lib/sbmlError';

/** Thrown by the worker for a protocol message whose implementing task has not landed yet. */
export class NotImplemented extends Error {
  constructor(readonly requestType: string) {
    super(
      `the "${requestType}" request is part of the protocol (workbench spec, section 4.3) but its implementing task has not landed yet`,
    );
    this.name = 'NotImplemented';
  }
}

/** Thrown when a request needs an open document and there is none. */
export class NoDocument extends Error {
  constructor(readonly requestType: string) {
    super(`the "${requestType}" request needs an open document; open one first`);
    this.name = 'NoDocument';
  }
}

/** Thrown when a request is well-formed but cannot be carried out as asked (a missing required
 *  field); maps to the `invalidRequest` error kind. */
export class InvalidRequest extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidRequest';
  }
}

/** Thrown when a handle does not resolve (spec section 4.4); maps to the `notFound` error kind. */
export class HandleNotFound extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HandleNotFound';
  }
}

/** Maps a thrown edit-helper failure (the wasm edit helpers throw a plain object
 *  `{ name: "SbmlEditError", kind, message }` — decision D22) onto the protocol's error classes,
 *  so `toWorkerError` answers the right kind: `notFound`, `invalidRequest` or `valueError`. Any
 *  other thrown value passes through untouched. */
export function rethrowEditError(error: unknown): never {
  if (typeof error === 'object' && error !== null && 'name' in error) {
    const record = error as { name?: unknown; kind?: unknown; message?: unknown };
    if (record.name === 'SbmlEditError') {
      const message = typeof record.message === 'string' ? record.message : 'the edit failed';
      switch (record.kind) {
        case 'notFound':
          throw new HandleNotFound(message);
        case 'invalidRequest':
          throw new InvalidRequest(message);
        case 'valueError': {
          const valueError = new Error(message);
          valueError.name = 'SbmlValueError';
          throw valueError;
        }
        default:
          break;
      }
    }
  }
  throw error;
}

/** Maps a thrown value to the protocol's error shape. `requestType` selects the parse-vs-value
 *  distinction for a `session.open` failure (a document that is not well-formed XML is a parse
 *  error; a broken value elsewhere is a value error). */
export function toWorkerError(error: unknown, requestType: string): WorkerError {
  if (error instanceof NotImplemented) {
    return { kind: 'notImplemented', message: error.message };
  }
  if (error instanceof NoDocument || error instanceof HandleNotFound) {
    return { kind: 'notFound', message: error.message };
  }
  if (error instanceof InvalidRequest) {
    return { kind: 'invalidRequest', message: error.message };
  }
  if (isFreedError(error)) {
    const info = parseSbmlError(error);
    return {
      kind: 'freed',
      message: info.message,
      detail: info.class === undefined ? undefined : { class: info.class },
    };
  }
  if (isValueError(error)) {
    const info = parseSbmlError(error);
    // `session.open` and `diff.compare` both parse a document from text: a failure there is a
    // parse error of THAT text (task C10.1.1 — the comparison document's parse message, as
    // reported). A broken value elsewhere is a value error.
    const kind: WorkerErrorKind =
      requestType === 'session.open' || requestType === 'diff.compare'
        ? 'parseError'
        : 'valueError';
    // The A4 bridge's rename refusal marker (task C6): `{ rename: { kind, value, message } }` on
    // the thrown value. The dialog branches on the marker ALONE — it never parses the message —
    // so the marker rides the protocol's `detail` verbatim (its shape is validated here: an
    // unknown marker kind or a missing field drops the marker rather than casting it through).
    const refusal = renameRefusalOf(error);
    const detailParts: Record<string, unknown> = {};
    if (info.attribute !== undefined) {
      detailParts.attribute = info.attribute;
    }
    if (info.raw !== undefined) {
      detailParts.raw = info.raw;
    }
    if (refusal !== null) {
      detailParts.rename = refusal;
    }
    const detail = Object.keys(detailParts).length === 0 ? undefined : detailParts;
    return { kind, message: info.message, detail };
  }
  const info = parseSbmlError(error);
  return { kind: 'internal', message: `${info.name}: ${info.message}` };
}

/** The valid marker kinds of the A4 bridge's rename refusal (`RenameError`'s variants). */
const RENAME_REFUSAL_KIND_SET = new Set<unknown>(['invalidNewId', 'alreadyTaken', 'unknown']);

/** Reads the A4 bridge's rename refusal marker off a thrown value (task C6), validated: `null`
 *  when the value carries no well-formed marker. The marker is `{ kind, value, message }` with
 *  `kind` one of `invalidNewId` / `alreadyTaken` / `unknown` and `message` the identifier type's
 *  syntax explanation (present for `invalidNewId` only, `null` otherwise — the bridge's shape). */
function renameRefusalOf(
  error: unknown,
): { kind: string; value: string; message: string | null } | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const record = (error as { rename?: unknown }).rename;
  if (typeof record !== 'object' || record === null) {
    return null;
  }
  const candidate = record as { kind?: unknown; value?: unknown; message?: unknown };
  if (
    typeof candidate.kind !== 'string' ||
    !RENAME_REFUSAL_KIND_SET.has(candidate.kind) ||
    typeof candidate.value !== 'string'
  ) {
    return null;
  }
  const message = typeof candidate.message === 'string' ? candidate.message : null;
  return { kind: candidate.kind, value: candidate.value, message };
}
