/**
 * The Web Worker entry point (workbench spec, sections 4.1 and 4.3).
 *
 * This is the only code that runs inside the worker: it owns the {@link DocumentSession} (and
 * with it the only live wasm document), validates every incoming message with the protocol's zod
 * schemas, dispatches it, and answers with the typed response envelope. The UI thread never
 * loads the wasm module; this file is the only importer of `../wasm-pkg` in the app.
 *
 * Messages whose implementing task had not landed yet were answered with a typed
 * `notImplemented` error, so the protocol surface was complete from task C0 on (spec section
 * 4.3); the last stub (`edit.setNotes`) landed with task C9 (GC9A) and every message now has an
 * implementation. The navigator reads
 * (`read.list`, `read.outline`, `read.search`) landed with task C1 (GC1A); the inspector reads
 * (`read.object`, `read.children`, `read.rawXml`) and the `read.list` filter/sort/columns
 * options landed with task C1 (GC1B); `read.math` — the formula tree behind F-MATH — landed with
 * task C3 (GC3); the attribute-edit family and the snapshot history (`history.undo`/`redo`/
 * `state`) landed with task C4 part 1 (GC4A, spec sections 4.6 and 8 F-EDIT); the formula
 * editing (`edit.setMath` — one transaction — plus the stateless `edit.checkMath` diagnostics
 * and the `read.mathScope` autocomplete source) landed with task C5 (GC5, spec section 8
 * F-MATH); and the references family (`read.references` — the A4 bridge's sites with the
 * workbench's `owner` — plus `edit.renameSid`, the rename refactoring as one transaction)
 * landed with task C6 (GC6, spec sections 6.2 and 8 F-EDIT/F-INSPECT); and the stored-layout read
 * (`read.layout` — the F-PKG layout drawing and the F-NET "Use model layout" position source)
 * landed with task C7 (GC7, spec section 8 F-PKG/F-NET).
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
    // After every successful edit transaction, announce the new serialisation so the supervisor's
    // last good state includes the edits (spec section 4.5; task C4 part 1).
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

/** The request types that are one edit transaction each (spec section 4.6): their success moves
 *  the document, so the supervisor must hear about the new snapshot. */
const TRANSACTIONAL_EDITS = new Set<WorkerRequest['type']>([
  'edit.setAttribute',
  'edit.clearAttribute',
  'edit.create',
  'edit.remove',
  'edit.duplicate',
  'edit.move',
  'edit.setMath',
  // `edit.setNotes` was MISSING from this list since C9 (it landed with the task but the list
  // was not extended — task C10.3.1 found and fixed it): a notes edit was never announced to the
  // supervisor, so a worker restart after one would roll the notes back to the last announced
  // snapshot. Every transactional edit belongs here.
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
      // The stored layout (task C7): a structural walk of the listOfLayouts content, answered as
      // plain JSON (lib/layoutWalk.ts, decision D36). A document without layout content answers
      // `present: false` — the absence is a fact, never an error.
      return session.layout();
    case 'read.qual':
    case 'read.fbc':
    case 'read.groups':
    case 'read.comp':
    case 'read.multi':
      // The dedicated package views of task C8 (spec section 8 F-PKG): structural walks answered
      // as plain JSON (lib/qualWalk.ts / fbcWalk.ts / groupsWalk.ts / compWalk.ts, decision D39;
      // lib/multiWalk.ts at C10.2.2, D63). Every value crosses as the stored text; a document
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
      // The raw-XML section of the two untyped packages (task C8 part 2; spec section 8 F-PKG
      // render/spatial, section 1.2): the declaration, the root's package attributes and every
      // element in the package's namespace (lib/unmodelledWalk.ts).
      return session.unmodelledPackage(request.pkg);
    case 'read.search':
      return await session.search(request.query, request.limit ?? 100);
    case 'diff.compare':
      // The document comparison (task C10.1.1, spec section 8 F-DIFF): STATELESS — a temporary
      // parse of the comparison text, diffed against a read-only index of the live document
      // (decision D56). Not a transaction: no history entry, no snapshot notification.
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
      // The references bridge (task A4 → C6): every site that refers to `sid`, each with the
      // workbench's `owner`. A USER-ACTION read (spec section 6.2's cost note): the scan walks
      // the model once per call.
      return session.references(request.sid, request.scope);
    case 'validate':
      return { revision: session.currentRevision, issues: session.validate() };

    // --- The edit family (task C4 part 1; spec sections 4.3, 4.6, 8 F-EDIT) ---------------------
    // Every branch is ONE transaction: the session applies it through a single `editApply` call,
    // pushes the new serialisation onto the bounded snapshot history and answers the new revision
    // plus the history state. The `afterEditTransaction` hook (spec section 8 F-VALIDATE) is the
    // store's job, driven by these answers.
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
      // The formula-syntax check: stateless diagnostics, never a transaction (task C5).
      return session.checkMath(request.infixText);
    case 'edit.renameSid':
      // The rename refactoring (task C6, spec section 8 F-EDIT): the A4 bridge's one-call
      // rename — the declaration and every reference, the MathML `<ci>` texts included — as
      // ONE transaction on a probe document (decision D31). A refusal propagates the bridge's
      // `SbmlValueError` with its `rename` marker; `toWorkerError` maps it to a typed
      // `valueError` whose `detail` carries the marker verbatim.
      return await session.renameSid(request.old, request.new, request.scope);
    case 'edit.enablePackage':
      // Declaring one of the ten typed packages (task C8 part 2; spec section 8 F-EDIT "Enable
      // package"): ONE transaction — the helper's `enablePackage` op (the library's
      // `activate_package` + the per-package `required` policy of task B3's finding B3-1).
      return await session.enablePackage(request.pkg, request.required);
    case 'edit.saveLayoutPositions':
      // Saving the network view's on-screen positions into the layout package (task C10.2.1;
      // spec section 8 F-NET P2): ONE transaction — the helper's `saveLayoutPositions` op (the
      // package enable and the glyph writes happen in the SAME call, so an undeclared document's
      // enable-and-create is ONE undo — decision D61).
      return await session.saveLayoutPositions(request.nodes);
    case 'edit.setNotes':
      // Replacing an element's `<notes>` content (task C9, spec section 8 F-EDIT "Edit notes
      // (P1)"): ONE transaction — the helper parses the XHTML source as a fragment (unqualified
      // elements land in the XHTML namespace the content model requires) and swaps the children.
      if (request.handle === undefined && request.path === undefined) {
        throw new InvalidRequest('edit.setNotes needs at least one of handle or path');
      }
      return await session.setNotes({ handle: request.handle, path: request.path }, request.xhtml);
    case 'edit.setAnnotation':
      // Swapping the object's `<annotation>` element (task C10.3.1, spec section 8 F-EDIT
      // "Edit annotations (P2)"): ONE transaction — the helper parses the source BEFORE it
      // touches anything, so a malformed source is a clean refusal with nothing moved.
      if (request.handle === undefined && request.path === undefined) {
        throw new InvalidRequest('edit.setAnnotation needs at least one of handle or path');
      }
      return await session.setAnnotation(
        { handle: request.handle, path: request.path },
        request.xml,
      );
    case 'edit.annotationQualifier': {
      // Adding/removing one qualifier statement (task C10.3.1): ONE transaction — the helper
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

    // --- The snapshot history (task C4 part 1; spec section 4.6) --------------------------------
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
