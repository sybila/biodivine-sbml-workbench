/**
 * The Web Worker entry point (workbench spec, sections 4.1 and 4.3).
 *
 * This is the only code that runs inside the worker: it owns the {@link DocumentSession} (and
 * with it the only live wasm document), validates every incoming message with the protocol's zod
 * schemas, dispatches it, and answers with the typed response envelope. The UI thread never
 * loads the wasm module; this file is the only importer of `../wasm-pkg` in the app.
 *
 * Messages whose implementing task has not landed yet (the edit and history families, and the
 * `read.references` read) are answered with a typed `notImplemented` error, so the
 * protocol surface is complete from task C0 on (spec section 4.3). The navigator reads
 * (`read.list`, `read.outline`, `read.search`) landed with task C1 (GC1A); the inspector reads
 * (`read.object`, `read.children`, `read.rawXml`) and the `read.list` filter/sort/columns
 * options landed with task C1 (GC1B); `read.math` — the formula tree behind F-MATH — landed with
 * task C3 (GC3).
 */

import {
  workerRequestSchema,
  workerNotificationSchema,
  type WorkerRequest,
  type WorkerError,
} from '../protocol/messages';
import { DocumentSession } from './document';
import { InvalidRequest, NotImplemented, toWorkerError } from './errors';

const session = new DocumentSession();

/** Posts a successful response envelope. */
function respondOk(requestId: string, result: unknown): void {
  self.postMessage({ requestId, ok: true, result });
}

/** Posts a failed response envelope. */
function respondError(requestId: string, error: WorkerError): void {
  self.postMessage({ requestId, ok: false, error });
}

self.onmessage = (event: MessageEvent) => {
  void onMessage(event.data);
};

async function onMessage(data: unknown): Promise<void> {
  const parsed = workerRequestSchema.safeParse(data);
  if (!parsed.success) {
    const raw = (data ?? {}) as { requestId?: unknown };
    const requestId = typeof raw.requestId === 'string' ? raw.requestId : '';
    respondError(requestId, {
      kind: 'invalidRequest',
      message: 'the worker received a message that does not match the protocol',
      detail: parsed.error.issues,
    });
    return;
  }
  const request = parsed.data;
  try {
    const result = await dispatch(request);
    respondOk(request.requestId, result);
  } catch (error) {
    respondError(request.requestId, toWorkerError(error, request.type));
  }
}

/** Dispatches one validated request. Every branch is explicit: an unlisted message is a protocol
 *  bug, and the `default` branch refuses it rather than guessing. */
async function dispatch(request: WorkerRequest): Promise<unknown> {
  switch (request.type) {
    case 'session.open':
      await session.open(request.text);
      return {
        revision: session.currentRevision,
        fileName: request.fileName,
        summary: session.summary(),
      };
    case 'session.newDocument':
      await session.newDocument();
      return {
        revision: session.currentRevision,
        fileName: null,
        summary: session.summary(),
      };
    case 'session.serialize':
      return { revision: session.currentRevision, xml: session.serialize() };
    case 'session.close':
      session.close();
      return {};
    case 'read.summary':
      return { revision: session.currentRevision, summary: session.summary() };
    case 'read.manifest':
      return { manifest: await session.manifest() };
    case 'read.rules':
      return { rules: await session.rules() };
    case 'read.outline':
      return await session.outline();
    case 'read.list':
      return await session.list(request.kind, request.options ?? {});
    case 'read.object': {
      if (request.handle === undefined && request.path === undefined && request.sid === undefined) {
        throw new InvalidRequest('read.object needs at least one of handle, path or sid');
      }
      return await session.object({
        handle: request.handle,
        path: request.path,
        sid: request.sid,
      });
    }
    case 'read.children':
      return await session.children(request.handle);
    case 'read.rawXml': {
      if (request.handle === undefined && request.path === undefined) {
        throw new InvalidRequest('read.rawXml needs at least one of handle or path');
      }
      return session.rawXml({ handle: request.handle, path: request.path });
    }
    case 'read.search':
      return await session.search(request.query, request.limit ?? 100);
    case 'read.math': {
      if (request.handle === undefined && request.path === undefined) {
        throw new InvalidRequest('read.math needs at least one of handle or path');
      }
      return session.math({
        handle: request.handle,
        path: request.path,
        field: request.field,
      });
    }
    case 'validate':
      return { revision: session.currentRevision, issues: session.validate() };

    // --- The families whose implementing task has not landed (spec section 9.1) ---------------
    case 'read.references': // C6 (needs B2/A4)
    case 'edit.setAttribute': // C4
    case 'edit.clearAttribute': // C4
    case 'edit.create': // C4
    case 'edit.remove': // C4
    case 'edit.duplicate': // C4
    case 'edit.move': // C4 (P2 reorder)
    case 'edit.setMath': // C5 (needs B1/A3)
    case 'edit.setNotes': // C4 (P1)
    case 'edit.renameSid': // C6 (needs B2)
    case 'edit.enablePackage': // C8 (needs B3)
    case 'history.undo': // C4 (spec section 4.6)
    case 'history.redo': // C4
      throw new NotImplemented(request.type);
    case 'history.state':
      // Snapshot-based history (spec section 4.6) lands with C4; until then the state is honest:
      // nothing to undo, nothing to redo, an empty window.
      return { canUndo: false, canRedo: false, depth: 0 };
    default: {
      const exhaustive: never = request;
      throw new Error(`unhandled request ${JSON.stringify(exhaustive)}`);
    }
  }
}

// The worker announces itself once, so the supervisor can flip its status to `ready` without
// sending a probe request. The notification is not a response (it carries no `requestId`).
self.postMessage(workerNotificationSchema.parse({ notify: 'ready' }));
