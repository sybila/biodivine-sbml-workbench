/**
 * The Web Worker entry point.
 *
 * This is the only code that runs inside the worker: it owns the {@link DocumentSession} (and
 * with it the only live wasm document), validates every incoming message with the protocol's zod
 * schemas, dispatches it, and answers with the typed response envelope. The UI thread never
 * loads the wasm module; this file is the only importer of `../wasm-pkg` in the app.
 */

import {
  workerRequestSchema,
  workerNotificationSchema,
  type WorkerRequest,
  type WorkerError,
} from '../protocol/messages';
import { DocumentSession } from './document';
import { InvalidRequest, toWorkerError } from './errors';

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
    // After every successful edit transaction, announce the new serialization so the supervisor's
    // last good state includes the edits.
    if (TRANSACTIONAL_EDITS.has(request.type)) {
      const xml = session.currentSnapshot;
      if (xml !== null) {
        self.postMessage({
          notify: 'snapshot',
          revision: session.currentRevision,
          xml,
        });
      }
    }
  } catch (error) {
    respondError(request.requestId, toWorkerError(error, request.type));
  }
}

/** The request types that are one edit transaction each: their success moves
 *  the document, so the supervisor must hear about the new snapshot. */
const TRANSACTIONAL_EDITS = new Set<WorkerRequest['type']>([
  'edit.setAttribute',
  'edit.clearAttribute',
  'edit.create',
  'edit.remove',
  'edit.duplicate',
  'edit.move',
  'edit.setMath',
  // Every transactional edit belongs here: an edit missing from this list is never announced to
  // the supervisor, so a worker restart after it rolls the edit back to the last announced
  // snapshot.
  'edit.setNotes',
  'edit.setAnnotation',
  'edit.annotationQualifier',
  'edit.renameSid',
  'edit.enablePackage',
  'edit.saveLayoutPositions',
  'history.undo',
  'history.redo',
]);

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
    case 'read.libraryInfo':
      return { libraryVersion: await session.libraryVersion() };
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
    case 'read.layout':
      // The stored layout: a structural walk of the listOfLayouts content, answered as plain
      // JSON (lib/layoutWalk.ts), so it works even where the typed layout classes refuse. A
      // document without layout content answers `present: false` — a fact, never an error.
      return session.layout();
    case 'read.qual':
    case 'read.fbc':
    case 'read.groups':
    case 'read.comp':
    case 'read.multi':
      // The dedicated package views: structural walks answered as plain JSON
      // (lib/qualWalk.ts / fbcWalk.ts / groupsWalk.ts / compWalk.ts / multiWalk.ts), so they
      // survive malformed documents. Every value crosses as the stored text; a document
      // without the package content answers `present: false` — a fact, never an error.
      if (request.type === 'read.qual') {
        return session.qual();
      }
      if (request.type === 'read.fbc') {
        return session.fbc();
      }
      if (request.type === 'read.comp') {
        return session.comp();
      }
      if (request.type === 'read.multi') {
        return session.multi();
      }
      return session.groups();
    case 'read.unmodelledPackage':
      // The raw-XML section of the two untyped packages (render, spatial): the declaration,
      // the root's package attributes and every element in the package's namespace
      // (lib/unmodelledWalk.ts).
      return session.unmodelledPackage(request.pkg);
    case 'read.search':
      return await session.search(request.query, request.limit ?? 100);
    case 'diff.compare':
      // The document comparison: STATELESS — a temporary parse of the comparison text, diffed
      // against a read-only index of the live document. Not a transaction: no history entry,
      // no snapshot notification.
      return await session.compare(request.text);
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
    case 'read.mathScope': {
      // The scope is usable without a target (the model-wide identifiers); a target only adds
      // the kinetic law's local parameters, so an unresolvable one is the session's problem to
      // answer as notFound — but the message-less derivation runs regardless.
      if (request.handle === undefined && request.path === undefined) {
        return session.mathScope({});
      }
      return session.mathScope({ handle: request.handle, path: request.path });
    }
    case 'read.references':
      // Every site that refers to `sid`, each with the workbench's `owner`. A USER-ACTION
      // read: the scan walks the model once per call.
      return session.references(request.sid, request.scope);
    case 'validate':
      return { revision: session.currentRevision, issues: session.validate() };

    // --- The edit family ----------------------------------------------------------------------
    // Every branch is ONE transaction: the session applies it through a single `editApply` call,
    // pushes the new serialization onto the bounded snapshot history and answers the new revision
    // plus the history state. The `afterEditTransaction` hook is the store's job, driven by these
    // answers.
    case 'edit.setAttribute': {
      if (request.handle === undefined && request.path === undefined) {
        throw new InvalidRequest('edit.setAttribute needs at least one of handle or path');
      }
      return await session.setAttribute(
        { handle: request.handle, path: request.path },
        request.name,
        request.value,
        request.ns,
      );
    }
    case 'edit.clearAttribute': {
      if (request.handle === undefined && request.path === undefined) {
        throw new InvalidRequest('edit.clearAttribute needs at least one of handle or path');
      }
      return await session.clearAttribute(
        { handle: request.handle, path: request.path },
        request.name,
        request.ns,
      );
    }
    case 'edit.create':
      return await session.create({
        parentHandle: request.parentHandle,
        parentPath: request.parentPath,
        listName: request.listName,
        kind: request.kind,
        namespaceUri: request.namespaceUri,
        initial: request.initial,
        items: request.items,
      });
    case 'edit.remove': {
      if (request.handle === undefined && request.path === undefined) {
        throw new InvalidRequest('edit.remove needs at least one of handle or path');
      }
      return await session.remove({ handle: request.handle, path: request.path });
    }
    case 'edit.duplicate': {
      if (request.handle === undefined && request.path === undefined) {
        throw new InvalidRequest('edit.duplicate needs at least one of handle or path');
      }
      return await session.duplicate({ handle: request.handle, path: request.path });
    }
    case 'edit.move': {
      if (request.handle === undefined && request.path === undefined) {
        throw new InvalidRequest('edit.move needs at least one of handle or path');
      }
      return await session.move({ handle: request.handle, path: request.path }, request.newIndex);
    }
    case 'edit.setMath': {
      if (request.handle === undefined && request.path === undefined) {
        throw new InvalidRequest('edit.setMath needs at least one of handle or path');
      }
      return await session.setMath(
        { handle: request.handle, path: request.path },
        request.field,
        request.infixText,
      );
    }
    case 'edit.checkMath':
      // The formula-syntax check: stateless diagnostics, never a transaction.
      return session.checkMath(request.infixText);
    case 'edit.renameSid':
      // The rename refactoring: the binding layer's one-call rename — the declaration and every
      // reference, the MathML `<ci>` texts included — as ONE transaction on a probe document,
      // so a refusal writes nothing to the live one. A refusal propagates the binding's
      // `SbmlValueError` with its `rename` marker; `toWorkerError` maps it to a typed
      // `valueError` whose `detail` carries the marker verbatim.
      return await session.renameSid(request.old, request.new, request.scope);
    case 'edit.enablePackage':
      // Declaring one of the ten typed packages: ONE transaction — the helper's `enablePackage`
      // op (the library's `activate_package` + the per-package `required` policy).
      return await session.enablePackage(request.pkg, request.required);
    case 'edit.saveLayoutPositions':
      // Saving the network view's on-screen positions into the layout package: ONE transaction
      // — the helper's `saveLayoutPositions` op (the package enable and the glyph writes happen
      // in the SAME call, so an undeclared document's enable-and-create is ONE undo).
      return await session.saveLayoutPositions(request.nodes);
    case 'edit.setNotes':
      // Replacing an element's `<notes>` content: ONE transaction — the helper parses the XHTML
      // source as a fragment (unqualified elements land in the XHTML namespace the content model
      // requires) and swaps the children.
      if (request.handle === undefined && request.path === undefined) {
        throw new InvalidRequest('edit.setNotes needs at least one of handle or path');
      }
      return await session.setNotes({ handle: request.handle, path: request.path }, request.xhtml);
    case 'edit.setAnnotation':
      // Swapping the object's `<annotation>` element: ONE transaction — the helper parses the
      // source BEFORE it touches anything, so a malformed source is a clean refusal with
      // nothing moved.
      if (request.handle === undefined && request.path === undefined) {
        throw new InvalidRequest('edit.setAnnotation needs at least one of handle or path');
      }
      return await session.setAnnotation(
        { handle: request.handle, path: request.path },
        request.xml,
      );
    case 'edit.annotationQualifier': {
      // Adding/removing one qualifier statement: ONE transaction — the helper
      // writes the RDF statement (or prunes it, containers included).
      if (request.handle === undefined && request.path === undefined) {
        throw new InvalidRequest('edit.annotationQualifier needs at least one of handle or path');
      }
      return await session.annotationQualifier(
        { handle: request.handle, path: request.path },
        request.action,
        request.namespaceUri,
        request.qualifier,
        request.resource,
      );
    }

    // --- The snapshot history -----------------------------------------------------------------
    case 'history.undo':
      return await session.undo();
    case 'history.redo':
      return await session.redo();
    case 'history.state':
      return session.historyState();

    default: {
      const exhaustive: never = request;
      throw new Error(`unhandled request ${JSON.stringify(exhaustive)}`);
    }
  }
}

// The worker announces itself once, so the supervisor can flip its status to `ready` without
// sending a probe request. The notification is not a response (it carries no `requestId`).
self.postMessage(workerNotificationSchema.parse({ notify: 'ready' }));
