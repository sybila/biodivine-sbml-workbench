/**
 * The worker supervisor (workbench spec, sections 4.1 and 4.5).
 *
 * The UI thread never loads the wasm module; it talks to the worker through this supervisor, a
 * hand-written discriminated-union RPC client (decision D2) that owns the worker's lifecycle:
 *
 *  - **trap / error detection** — a wasm trap kills the worker and fires its `error` event;
 *  - **timeout detection** — a request that runs past its timeout (20 s by default, spec section
 *    4.5) makes the supervisor terminate the worker;
 *  - **restart from the last good snapshot** — after a failure the supervisor respawns the worker
 *    and re-opens the last document text it saw (`session.open`) or re-creates the blank document
 *    (`session.newDocument`), so the user lands back on their last good state;
 *  - **incident records** — every failure produces an `Incident` (action, rule/request, kind,
 *    message, detail) that the store shows and that the future "report a problem" dialog (spec
 *    section 4.5, task C9) will offer for copying.
 *
 * A request rejected because the worker died rejects with the protocol's typed error; the caller
 * sees one failure, and the supervisor has already rolled back.
 */

import {
  parseWorkerResponse,
  workerNotificationSchema,
  workerResponseSchema,
  type ParseResult,
  type WorkerError,
  type WorkerErrorKind,
  type WorkerRequest,
} from '../protocol/messages';

/** The worker lifecycle as the UI sees it. */
export type WorkerStatus = 'starting' | 'ready' | 'restarting' | 'failed';

/** One failure record (spec section 4.5: "records the incident (action, rule, stack) in a
 *  'report a problem' dialog that the user can copy" — the dialog is task C9; the record is
 *  made here). */
export interface Incident {
  /** Unix time in milliseconds. */
  time: number;
  /** The request type that failed, or `"worker"` for an unsolicited crash. */
  action: string;
  /** The protocol `requestId` of the failed request (empty when there is none). */
  requestId: string;
  kind: WorkerErrorKind;
  message: string;
  /** Structured detail (the value error's attribute/raw text, a protocol issue list, ...). */
  detail?: unknown;
}

export interface SupervisorHooks {
  onStatus(status: WorkerStatus): void;
  onIncident(incident: Incident): void;
}

interface Pending {
  request: WorkerRequest;
  resolve(value: unknown): void;
  reject(error: WorkerError): void;
  timer: ReturnType<typeof setTimeout>;
}

/** The last good document state the supervisor can restore after a restart: either a document
 *  text to re-open, or the marker that the user had the blank document. */
interface LastGood {
  blank: boolean;
  text: string;
  fileName: string | null;
}

/** The default per-request timeout: 20 s for validation of a document under 5 MB (spec section
 *  4.5). Opening a 20 MB document stays under it with room to spare (spec section 8, F-OPEN). */
export const DEFAULT_TIMEOUT_MS = 20_000;

export class WorkerSupervisor {
  private worker: Worker | null = null;
  private generation = 0;
  private counter = 0;
  private pending = new Map<string, Pending>();
  private lastGood: LastGood | null = null;
  private currentStatus: WorkerStatus = 'starting';
  private recovering = false;
  private disposed = false;

  constructor(private readonly hooks: SupervisorHooks) {}

  get status(): WorkerStatus {
    return this.currentStatus;
  }

  /** Sends one request and answers with the validated response. The supervisor owns the
   *  `requestId`: the value the caller put in the request object is replaced (the protocol type
   *  requires the field to be present, so callers pass an empty string). */
  request<T extends WorkerRequest['type']>(
    request: Extract<WorkerRequest, { type: T }>,
    timeoutMs: number = DEFAULT_TIMEOUT_MS,
  ): Promise<ParseResult<T>> {
    if (this.disposed) {
      return Promise.reject(new Error('the supervisor was disposed'));
    }
    this.ensureWorker();
    const worker = this.worker as Worker;
    const requestId = `${this.generation}.${++this.counter}`;
    const message = { ...request, requestId };
    return new Promise<ParseResult<T>>((resolve, reject) => {
      const timer = setTimeout(() => this.onTimeout(requestId), timeoutMs);
      this.pending.set(requestId, {
        request,
        resolve: resolve as (value: unknown) => void,
        reject: reject as (error: WorkerError) => void,
        timer,
      });
      worker.postMessage(message);
    });
  }

  /** Spawns the worker ahead of the first request. The UI calls this on mount (App), so the
   *  status chip reflects the lifecycle from page load; the wasm module itself still loads
   *  lazily, on the first document request. */
  warmUp(): void {
    this.ensureWorker();
  }

  /** Shuts the worker down for good (used by tests and by a future "close app" path). */
  dispose(): void {
    this.disposed = true;
    this.teardown();
  }

  /* ------------------------------------------------------------------------------------------ */

  private ensureWorker(): void {
    if (this.worker !== null || this.disposed) {
      return;
    }
    this.generation += 1;
    // Vite bundles this `new URL(...)` pattern into a separate module-worker chunk; the chunk and
    // everything it imports (the wasm package) run inside the worker, never on the main thread
    // (spec section 4.1, decision D5).
    const worker = new Worker(new URL('../worker/sbmlWorker.ts', import.meta.url), {
      type: 'module',
      name: 'sbml-workbench-worker',
    });
    worker.onmessage = (event: MessageEvent) => this.handleMessage(event, worker);
    worker.onerror = (event: ErrorEvent) => {
      if (this.worker !== worker) {
        return; // a message from an older generation
      }
      this.failWorker({
        action: 'worker',
        requestId: '',
        kind: 'internal',
        message:
          event.message.length > 0
            ? `the worker crashed: ${event.message}`
            : 'the worker crashed (a wasm trap prints its panic message to the console first)',
      });
    };
    this.worker = worker;
    this.setStatus('starting');
  }

  private handleMessage(event: MessageEvent, source: Worker): void {
    if (this.worker !== source) {
      return; // a message from an older generation
    }
    const data: unknown = event.data;

    const notification = workerNotificationSchema.safeParse(data);
    if (notification.success) {
      if (notification.data.notify === 'snapshot') {
        // The new serialisation after a successful edit transaction becomes the last good state,
        // so a worker restart restores the EDITS, not just the last open (spec section 4.5).
        this.lastGood = {
          blank: false,
          text: notification.data.xml,
          fileName: this.lastGood?.fileName ?? null,
        };
        return;
      }
      if (this.currentStatus !== 'failed') {
        this.setStatus('ready');
      }
      return;
    }

    const envelope = workerResponseSchema.safeParse(data);
    if (!envelope.success) {
      this.failWorker({
        action: 'worker',
        requestId: '',
        kind: 'internal',
        message:
          'the worker sent a message that matches neither the response nor the notification schema',
        detail: data,
      });
      return;
    }

    // Find the pending request by its id; a response nobody waits for is stale (the request
    // timed out or the worker was restarted) and is dropped.
    const requestId = envelope.data.requestId;
    const pending = this.pending.get(requestId);
    if (pending === undefined) {
      return;
    }
    this.pending.delete(requestId);
    clearTimeout(pending.timer);

    if (envelope.data.ok) {
      this.noteSnapshot(pending.request, envelope.data.result);
    }
    try {
      pending.resolve(parseWorkerResponse(pending.request.type, data));
    } catch (error) {
      // A protocol violation is itself an incident: the worker is untrustworthy from here on.
      const message = error instanceof Error ? error.message : String(error);
      pending.reject({ kind: 'internal', message: `protocol violation: ${message}` });
      this.failWorker({
        action: pending.request.type,
        requestId,
        kind: 'internal',
        message: `protocol violation while answering "${pending.request.type}": ${message}`,
      });
    }
  }

  private onTimeout(requestId: string): void {
    const pending = this.pending.get(requestId);
    if (pending === undefined) {
      return;
    }
    this.pending.delete(requestId);
    pending.reject({
      kind: 'timeout',
      message: `"${pending.request.type}" ran past its timeout and was rolled back`,
    });
    this.failWorker({
      action: pending.request.type,
      requestId,
      kind: 'timeout',
      message: `"${pending.request.type}" exceeded its timeout; the worker was terminated`,
    });
  }

  /** Records the incident, rejects everything still in flight, tears the worker down, and
   *  restarts from the last good snapshot (spec section 4.5). A failure *during* the restart is
   *  fatal: the status becomes `failed` and no further restart is attempted. */
  private failWorker(cause: Omit<Incident, 'time'>): void {
    const incident: Incident = { time: Date.now(), ...cause };
    this.hooks.onIncident(incident);

    const inFlight = [...this.pending.values()];
    this.pending.clear();
    for (const pending of inFlight) {
      clearTimeout(pending.timer);
      pending.reject({
        kind: 'internal',
        message: `the worker failed while "${pending.request.type}" was in flight: ${cause.message}`,
      });
    }

    this.teardown();
    if (this.recovering) {
      this.setStatus('failed');
      return;
    }
    void this.recover();
  }

  private async recover(): Promise<void> {
    this.recovering = true;
    this.setStatus('restarting');
    this.ensureWorker();
    if (this.lastGood !== null) {
      try {
        const restore: WorkerRequest = this.lastGood.blank
          ? { requestId: '', type: 'session.newDocument' }
          : {
              requestId: '',
              type: 'session.open',
              text: this.lastGood.text,
              fileName: this.lastGood.fileName,
            };
        const result = await this.request(restore, DEFAULT_TIMEOUT_MS);
        if (!result.ok) {
          throw new Error(result.error.message);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.hooks.onIncident({
          time: Date.now(),
          action: 'recover',
          requestId: '',
          kind: 'internal',
          message: `the worker could not restore the last good snapshot: ${message}`,
        });
        this.setStatus('failed');
        this.recovering = false;
        return;
      }
    }
    this.recovering = false;
    // The `ready` notification of the new worker flips the status; if it already arrived (a fast
    // restore), set it here too.
    if (this.currentStatus === 'restarting') {
      this.setStatus('ready');
    }
  }

  /** Tracks the last good document state so a restart can restore it: the text of the last
   *  successful open, the blank-document marker, or the last serialisation. */
  private noteSnapshot(request: WorkerRequest, result: unknown): void {
    switch (request.type) {
      case 'session.open':
        this.lastGood = { blank: false, text: request.text, fileName: request.fileName };
        return;
      case 'session.newDocument':
        this.lastGood = { blank: true, text: '', fileName: null };
        return;
      case 'session.close':
        this.lastGood = null;
        return;
      case 'session.serialize': {
        if (typeof result === 'object' && result !== null && 'xml' in result) {
          const xml = (result as { xml: unknown }).xml;
          if (typeof xml === 'string') {
            this.lastGood = {
              blank: false,
              text: xml,
              fileName: this.lastGood?.fileName ?? null,
            };
          }
        }
        return;
      }
      default:
        return;
    }
  }

  private teardown(): void {
    if (this.worker !== null) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  private setStatus(status: WorkerStatus): void {
    if (this.currentStatus === status) {
      return;
    }
    this.currentStatus = status;
    this.hooks.onStatus(status);
  }
}
