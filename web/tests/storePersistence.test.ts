// @vitest-environment jsdom

/**
 * The store's persistence and settings wiring (task C9; workbench spec sections 4.6, 8 F-PERSIST
 * and F-SETTINGS). The supervisor is MOCKED (vi.mock) as in `storeValidation.test.ts`, and the
 * localStore module's backend factories are redirected at an in-memory fake, so the store's own
 * logic is what runs: the autosave debounce, the save-clears-the-record rule, the restore
 * offer/discard, the recent-files recording and the settings' clamping and persistence.
 *
 * The load-bearing facts (the advisor's conditions for C9):
 *
 *  - the autosave record EQUALS the last good serialisation: it is written from the very
 *    `session.serialize` the save path uses, debounced by 2 s after a moved edit;
 *  - a successful save clears the autosave record (the work is saved);
 *  - the restore offer opens EXACTLY the stored snapshot (content equality);
 *  - validation OFF schedules no automatic run; the debounce setting clamps to [100, 2000] and
 *    persists;
 *  - "clear all local data" resets the in-memory settings to their defaults.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ensureLocalStorageShim } from './localStorageShim';

interface FakeCall {
  type: string;
  request: unknown;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
  settled: boolean;
}

const controls = vi.hoisted(() => ({
  calls: [] as FakeCall[],
  revision: 0,
  local: {
    autosave: null as { snapshot: string; fileName: string | null; savedAt: number } | null,
    recent: [] as unknown[],
  },
}));

vi.mock('../src/lib/supervisor', () => {
  class FakeWorkerSupervisor {
    readonly status = 'ready' as const;
    request(request: { type: string }): Promise<unknown> {
      return new Promise((resolve, reject) => {
        controls.calls.push({ type: request.type, request, resolve, reject, settled: false });
      });
    }
    warmUp(): void {
      /* no worker to spawn */
    }
    dispose(): void {
      /* nothing to dispose */
    }
  }
  return { WorkerSupervisor: FakeWorkerSupervisor, DEFAULT_TIMEOUT_MS: 20_000 };
});

vi.mock('../src/lib/localStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/localStore')>();
  const fakeBackend = {
    async getAutosave() {
      return controls.local.autosave;
    },
    async putAutosave(record: { snapshot: string; fileName: string | null; savedAt: number }) {
      controls.local.autosave = record;
    },
    async deleteAutosave() {
      controls.local.autosave = null;
    },
    async getRecent() {
      return controls.local.recent;
    },
    async putRecent(records: unknown[]) {
      controls.local.recent = records;
    },
    async deleteRecent() {
      controls.local.recent = [];
    },
  };
  return {
    ...actual,
    // jsdom has no IndexedDB, so the store picks createUnavailableBackend; BOTH factories point
    // at the fake so the store's real facade logic runs over it.
    createUnavailableBackend: () => fakeBackend,
    createIndexedDbBackend: () => fakeBackend,
  };
});

vi.mock('../src/lib/saveFile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/saveFile')>();
  return { ...actual, saveDocumentXml: vi.fn() };
});

import { useWorkbench, clampValidationDebounce, VALIDATION_DEBOUNCE_MS } from '../src/state/store';
import { saveDocumentXml } from '../src/lib/saveFile';
import type { EditResult, Summary } from '../src/protocol/messages';

const mockedSave = vi.mocked(saveDocumentXml);

const SUMMARY: Summary = {
  level: 3,
  version: 2,
  modelId: 'm1',
  modelName: null,
  hasModel: true,
  packages: [],
};

function pendingCalls(type: string): FakeCall[] {
  return controls.calls.filter((entry) => entry.type === type && !entry.settled);
}

function respondOk(type: string, result: unknown): FakeCall {
  const call = pendingCalls(type)[0];
  if (call === undefined) {
    throw new Error(`no pending "${type}" call to respond to`);
  }
  call.settled = true;
  call.resolve({ ok: true, result });
  return call;
}

/** Opens a document and settles the open path (the fake supervisor records requests
 *  SYNCHRONOUSLY — no polling; the fake timers would deadlock `vi.waitFor`). The automatic
 *  validation the open schedules (debounced 400 ms) is answered too, so a test that disables or
 *  re-times validation starts from a quiet queue. */
async function openAndSettle(fileName: string): Promise<void> {
  const opening = useWorkbench.getState().openText(fileName, `<sbml>${fileName}</sbml>`);
  respondOk('session.open', { revision: ++controls.revision, summary: SUMMARY });
  await opening;
  // The open path also fires the outline load and the recent-files recording; settle both.
  for (const call of pendingCalls('read.outline')) {
    call.settled = true;
    call.resolve({ ok: false, error: { kind: 'internal', message: 'not needed' } });
  }
  await vi.advanceTimersByTimeAsync(500);
  for (const call of pendingCalls('validate')) {
    call.settled = true;
    call.resolve({ ok: true, result: { revision: controls.revision, issues: [] } });
  }
  await vi.advanceTimersByTimeAsync(0);
}

function editResult(revision: number): EditResult {
  return { revision, canUndo: true, canRedo: false, historyDepth: revision, path: null };
}

beforeEach(() => {
  vi.useFakeTimers();
  ensureLocalStorageShim();
  controls.calls = [];
  controls.revision = 0;
  controls.local = { autosave: null, recent: [] };
  window.localStorage.clear();
  window.sessionStorage.clear();
  useWorkbench.setState({
    document: null,
    issues: null,
    issuesRevision: null,
    validating: false,
    busy: false,
    outline: null,
    searchResults: null,
    restoreCandidate: null,
    recentFiles: [],
    settingsOpen: false,
    validationEnabled: true,
    validationDebounceMs: VALIDATION_DEBOUNCE_MS,
    dirty: false,
    canUndo: false,
    canRedo: false,
    historyDepth: 0,
    saving: false,
    saveError: null,
    saveNoticeOpen: false,
    exportNotice: null,
    activeTable: null,
    theme: 'system',
    labelMode: 'name',
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('the autosave (spec section 4.6)', () => {
  it('writes the last good serialisation, debounced by 2 s, after a moved edit', async () => {
    await openAndSettle('a.xml');
    // Validation OFF keeps this test about the autosave alone (and exercises the setting).
    useWorkbench.getState().setValidationEnabled(false);

    const editing = useWorkbench.getState().setAttribute({}, 'id', 'x');
    respondOk('edit.setAttribute', editResult(++controls.revision));
    await editing;
    expect(useWorkbench.getState().dirty).toBe(true);

    // Not yet: the debounce is 2 s.
    await vi.advanceTimersByTimeAsync(1999);
    expect(pendingCalls('session.serialize')).toHaveLength(0);
    expect(controls.local.autosave).toBeNull();

    await vi.advanceTimersByTimeAsync(1);
    const serializeCall = respondOk('session.serialize', { xml: '<sbml>edited</sbml>' });
    void serializeCall;
    await vi.advanceTimersByTimeAsync(0);
    expect(controls.local.autosave?.snapshot).toBe('<sbml>edited</sbml>');
    expect(controls.local.autosave?.fileName).toBe('a.xml');
  });

  it('a successful save clears the record; a cancelled save keeps it', async () => {
    await openAndSettle('a.xml');
    useWorkbench.getState().setValidationEnabled(false);
    controls.local.autosave = { snapshot: '<sbml>work</sbml>', fileName: 'a.xml', savedAt: 1 };

    mockedSave.mockResolvedValueOnce({ kind: 'cancelled' });
    useWorkbench.getState().requestSave();
    useWorkbench.getState().confirmSaveNotice();
    respondOk('session.serialize', { xml: '<sbml>work</sbml>' });
    await vi.advanceTimersByTimeAsync(0);
    expect(controls.local.autosave).not.toBeNull(); // the picker was cancelled: work stays unsaved

    mockedSave.mockResolvedValueOnce({ kind: 'download' });
    // The session flag is already acknowledged (the first save above): requestSave goes
    // straight to the save — no second notice.
    useWorkbench.getState().requestSave();
    respondOk('session.serialize', { xml: '<sbml>work</sbml>' });
    await vi.advanceTimersByTimeAsync(0);
    expect(useWorkbench.getState().dirty).toBe(false);
    expect(controls.local.autosave).toBeNull(); // saved: nothing unsaved remains
  });

  it('the restore offer opens exactly the stored snapshot', async () => {
    controls.local.autosave = { snapshot: '<sbml>the-work</sbml>', fileName: 'w.xml', savedAt: 2 };
    await useWorkbench.getState().checkForRestore();
    expect(useWorkbench.getState().restoreCandidate?.snapshot).toBe('<sbml>the-work</sbml>');

    const restoring = useWorkbench.getState().restoreAutosave();
    const openCall = respondOk('session.open', { revision: ++controls.revision, summary: SUMMARY });
    expect(JSON.stringify(openCall.request)).toContain('the-work');
    await restoring;
    for (const call of pendingCalls('read.outline')) {
      call.settled = true;
      call.resolve({ ok: false, error: { kind: 'internal', message: 'not needed' } });
    }
    await vi.advanceTimersByTimeAsync(0);
    // The record stays: the restored work is open but STILL unsaved (the prompt is honest).
    expect(controls.local.autosave?.snapshot).toBe('<sbml>the-work</sbml>');
  });

  it('discarding deletes the record; dismissing keeps it', async () => {
    controls.local.autosave = { snapshot: '<sbml/>', fileName: null, savedAt: 3 };
    await useWorkbench.getState().checkForRestore();
    await useWorkbench.getState().discardRestore();
    expect(useWorkbench.getState().restoreCandidate).toBeNull();
    expect(controls.local.autosave).toBeNull();

    // A NEW record: dismissing the offer keeps it (the work is still unsaved).
    controls.local.autosave = { snapshot: '<sbml/>', fileName: null, savedAt: 4 };
    await useWorkbench.getState().checkForRestore();
    useWorkbench.getState().dismissRestore();
    expect(useWorkbench.getState().restoreCandidate).toBeNull();
    expect(controls.local.autosave).not.toBeNull();
  });
});

describe('the recent files (F-PERSIST)', () => {
  it('an open records the entry and the list refreshes', async () => {
    await openAndSettle('recent.xml');
    await vi.advanceTimersByTimeAsync(0);
    const list = useWorkbench.getState().recentFiles;
    expect(list).toHaveLength(1);
    expect(list[0]?.name).toBe('recent.xml');
    expect(list[0]?.size).toBe('<sbml>recent.xml</sbml>'.length);
  });

  it('clearing empties the list', async () => {
    await openAndSettle('recent.xml');
    await vi.advanceTimersByTimeAsync(0);
    await useWorkbench.getState().clearRecentFilesList();
    expect(useWorkbench.getState().recentFiles).toEqual([]);
    expect(controls.local.recent).toEqual([]);
  });
});

describe('the settings (F-SETTINGS)', () => {
  it('validation OFF schedules no automatic run; the Validate button still can', async () => {
    await openAndSettle('a.xml');
    // Turn the automatic validation off, then edit: no validate request may appear.
    useWorkbench.getState().setValidationEnabled(false);
    expect(window.localStorage.getItem('sbml-workbench:validation-enabled')).toBe('0');

    const editing = useWorkbench.getState().setAttribute({}, 'id', 'x');
    respondOk('edit.setAttribute', editResult(++controls.revision));
    await editing;
    await vi.advanceTimersByTimeAsync(5000);
    expect(pendingCalls('validate')).toHaveLength(0);

    // The manual path is untouched by the setting.
    const validating = useWorkbench.getState().validateNow();
    respondOk('validate', { revision: controls.revision, issues: [] });
    await validating;
    expect(pendingCalls('validate')).toHaveLength(0); // settled
  });

  it('the debounce setting clamps and persists, and the schedule uses it', async () => {
    useWorkbench.getState().setValidationDebounceMs(50);
    expect(useWorkbench.getState().validationDebounceMs).toBe(100);
    expect(window.localStorage.getItem('sbml-workbench:validation-debounce')).toBe('100');
    useWorkbench.getState().setValidationDebounceMs(5000);
    expect(useWorkbench.getState().validationDebounceMs).toBe(2000);
    expect(clampValidationDebounce(Number.NaN)).toBe(VALIDATION_DEBOUNCE_MS);

    await openAndSettle('a.xml');
    useWorkbench.getState().setValidationDebounceMs(1000);
    useWorkbench.getState().afterEditTransaction();
    await vi.advanceTimersByTimeAsync(999);
    expect(pendingCalls('validate')).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(pendingCalls('validate')).toHaveLength(1);
  });

  it('the theme and the label mode persist to localStorage', () => {
    useWorkbench.getState().setTheme('dark');
    expect(window.localStorage.getItem('sbml-workbench:theme')).toBe('dark');
    useWorkbench.getState().setLabelMode('id');
    expect(window.localStorage.getItem('sbml-workbench:label-mode')).toBe('id');
  });

  it('clearing all local data resets the in-memory settings to the defaults', async () => {
    useWorkbench.getState().setTheme('dark');
    useWorkbench.getState().setLabelMode('id');
    useWorkbench.getState().setValidationEnabled(false);
    useWorkbench.getState().setValidationDebounceMs(1500);
    useWorkbench.getState().setCurrencyMetabolites(['ATP']);
    window.localStorage.setItem('sbml-workbench:save-notice-shown', 'x');

    await useWorkbench.getState().clearAllLocalData();

    const state = useWorkbench.getState();
    expect(state.theme).toBe('system');
    expect(state.labelMode).toBe('name');
    expect(state.validationEnabled).toBe(true);
    expect(state.validationDebounceMs).toBe(VALIDATION_DEBOUNCE_MS);
    expect(state.currencyMetabolites).not.toEqual(['ATP']);
    expect(window.localStorage.getItem('sbml-workbench:label-mode')).toBeNull();
    expect(window.localStorage.getItem('sbml-workbench:theme')).toBeNull();
  });
});
