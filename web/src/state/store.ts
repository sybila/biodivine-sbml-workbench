/**
 * The UI state store (workbench spec, sections 4.1 and 9.3; the state model documented in
 * `docs/ARCHITECTURE.md`).
 *
 * Zustand (spec section 4.2). The store holds what the UI shows — worker status, the open
 * document's summary, the validation results tagged with the revision they belong to, and the
 * supervisor's incidents — and drives the supervisor with intent-level requests. It never touches
 * wasm and never sees a wasm object: everything crossed the worker boundary as validated JSON.
 *
 * Validation runs automatically after open (spec section 8, F-VALIDATE: the debounce is C2's;
 * the revision tagging is already here — results for a revision the UI has moved past are
 * discarded).
 */

import { create } from 'zustand';
import { WorkerSupervisor, type Incident, type WorkerStatus } from '../lib/supervisor';
import { fetchExample } from '../lib/examples';
import type { Issue, Summary } from '../protocol/messages';

/** The open document as the UI sees it: the summary plus the revision and file name. */
export interface OpenDocumentState {
  fileName: string | null;
  revision: number;
  summary: Summary;
}

/** A typed failure of a UI-initiated action that was *not* a worker crash (a parse error, a
 *  not-found, ...). Crashes surface as `Incident`s instead. */
export interface ActionError {
  kind: string;
  message: string;
}

interface WorkbenchState {
  /** The worker lifecycle (spec section 4.5). */
  status: WorkerStatus;
  /** The most recent incident, for the banner (the "report a problem" dialog is task C9). */
  incident: Incident | null;
  /** The failure of the last open/new attempt, when it was a typed protocol error. */
  actionError: ActionError | null;
  /** The failure of the last automatic validation, when there was one. */
  validationError: string | null;
  document: OpenDocumentState | null;
  /** The issues of the document's current revision, or `null` when validation has not produced
   *  results for it yet. */
  issues: Issue[] | null;
  /** The revision `issues` belongs to (spec section 8, F-VALIDATE: stale results are discarded). */
  issuesRevision: number | null;
  /** `true` while an open/new request is in flight (the UI shows progress over 300 ms, section
   *  7.2). */
  busy: boolean;

  openExample(file: string): Promise<void>;
  openText(fileName: string | null, text: string): Promise<void>;
  newDocument(): Promise<void>;
  dismissIncident(): void;
  dismissActionError(): void;
}

/** The store's `set`, reachable from the supervisor hooks created before the store exists. */
let setStore: ((partial: Partial<WorkbenchState>) => void) | null = null;

/** The single supervisor instance of the app (one worker per tab, spec section 4.1). */
export const supervisor = new WorkerSupervisor({
  onStatus: (status) => setStore?.({ status }),
  onIncident: (incident) => setStore?.({ incident }),
});

export const useWorkbench = create<WorkbenchState>((set, get) => {
  setStore = set;

  /** Validates the current document and stores the results only if the revision did not move. */
  async function validateCurrent(): Promise<void> {
    const before = get().document;
    if (before === null) {
      return;
    }
    const requestedRevision = before.revision;
    try {
      const result = await supervisor.request({ requestId: '', type: 'validate' });
      if (!result.ok) {
        set({ issues: null, issuesRevision: null, validationError: result.error.message });
        return;
      }
      // Stale-result discipline (spec section 8, F-VALIDATE): the document may have moved on.
      if (get().document?.revision !== requestedRevision) {
        return;
      }
      set({
        issues: result.result.issues,
        issuesRevision: result.result.revision,
        validationError: null,
      });
    } catch {
      // A crash or timeout: the supervisor recorded the incident and rolled back; nothing to do.
    }
  }

  async function openDocument(fileName: string | null, text: string): Promise<void> {
    set({ busy: true, actionError: null, validationError: null });
    try {
      const result = await supervisor.request({
        requestId: '',
        type: 'session.open',
        text,
        fileName,
      });
      if (!result.ok) {
        set({
          actionError: { kind: result.error.kind, message: result.error.message },
          busy: false,
        });
        return;
      }
      set({
        document: {
          fileName,
          revision: result.result.revision,
          summary: result.result.summary,
        },
        issues: null,
        issuesRevision: null,
        busy: false,
      });
      void validateCurrent();
    } catch {
      // Crash or timeout: incident recorded, rollback done; the banner shows it.
      set({ busy: false });
    }
  }

  return {
    status: supervisor.status,
    incident: null,
    actionError: null,
    validationError: null,
    document: null,
    issues: null,
    issuesRevision: null,
    busy: false,

    async openExample(file) {
      set({ busy: true, actionError: null });
      let text: string;
      try {
        text = await fetchExample(file);
      } catch (error) {
        set({
          busy: false,
          actionError: {
            kind: 'internal',
            message: error instanceof Error ? error.message : String(error),
          },
        });
        return;
      }
      await openDocument(file, text);
    },

    async openText(fileName, text) {
      await openDocument(fileName, text);
    },

    async newDocument() {
      set({ busy: true, actionError: null, validationError: null });
      try {
        const result = await supervisor.request({ requestId: '', type: 'session.newDocument' });
        if (!result.ok) {
          set({
            actionError: { kind: result.error.kind, message: result.error.message },
            busy: false,
          });
          return;
        }
        set({
          document: {
            fileName: null,
            revision: result.result.revision,
            summary: result.result.summary,
          },
          issues: null,
          issuesRevision: null,
          busy: false,
        });
        void validateCurrent();
      } catch {
        set({ busy: false });
      }
    },

    dismissIncident() {
      set({ incident: null });
    },

    dismissActionError() {
      set({ actionError: null });
    },
  };
});
