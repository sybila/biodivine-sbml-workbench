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
    const kind: WorkerErrorKind = requestType === 'session.open' ? 'parseError' : 'valueError';
    const detail =
      info.attribute === undefined && info.raw === undefined
        ? undefined
        : { attribute: info.attribute ?? null, raw: info.raw ?? null };
    return { kind, message: info.message, detail };
  }
  const info = parseSbmlError(error);
  return { kind: 'internal', message: `${info.name}: ${info.message}` };
}
