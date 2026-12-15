// @vitest-environment jsdom

/**
 * The store's save and table-export actions (task C4 part 2 acceptance; workbench spec section 8
 * F-SAVE). The supervisor is MOCKED (vi.mock) so the test drives the request/response order, and
 * `lib/saveFile`'s `saveDocumentXml` and `lib/download`'s `downloadTextFile` are mocked so no
 * real file I/O happens — the e2e suite proves those paths in a browser.
 *
 * The load-bearing assertions (the advisor's conditions for C4 part 2):
 *
 *  - the formatting notice gates the FIRST save of a session and only the first (confirm saves,
 *    cancel saves nothing and leaves the flag unset so the notice shows again);
 *  - SAVING IS NOT A TRANSACTION: a save issues ONLY `session.serialize` — it pushes no history
 *    entry, bumps no revision, and triggers no re-validation — and on success it clears the dirty
 *    marker; a cancelled picker or a failed write leaves the document dirty;
 *  - the File System Access outcome's name updates the remembered filename (save-back continuity);
 *  - `exportTableCsv` sends the table's OWN filter/sort/columns to `read.list`, downloads a
 *    correctly-named CSV, honours the revision guard (a document that moved under the export is
 *    reported, never shipped), and reports a truncated export honestly via `exportNotice`.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

interface FakeCall {
  type: string;
  request: unknown;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
  settled: boolean;
}

const controls = vi.hoisted(() => ({
  calls: [] as FakeCall[],
}));

vi.mock('../src/lib/supervisor', () => {
  class FakeWorkerSupervisor {
    readonly status = 'ready' as const;
    request(request: { type: string }): Promise<unknown> {
      return new Promise((resolve, reject) => {
        controls.calls.push({
          type: request.type,
          request,
          resolve,
          reject,
          settled: false,
        });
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

vi.mock('../src/lib/saveFile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/saveFile')>();
  return { ...actual, saveDocumentXml: vi.fn() };
});

vi.mock('../src/lib/download', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/download')>();
  return { ...actual, downloadTextFile: vi.fn() };
});

import { useWorkbench } from '../src/state/store';
import { saveDocumentXml, SAVE_NOTICE_SESSION_KEY } from '../src/lib/saveFile';
import { downloadTextFile } from '../src/lib/download';
import type { ListRow, Summary } from '../src/protocol/messages';

const mockedSave = vi.mocked(saveDocumentXml);
const mockedDownload = vi.mocked(downloadTextFile);

const SUMMARY: Summary = {
  level: 3,
  version: 2,
  modelId: 'm1',
  modelName: null,
  hasModel: true,
  packages: [],
};

function respondOk(type: string, result: unknown): FakeCall {
  const call = controls.calls.find((entry) => entry.type === type && !entry.settled);
  if (call === undefined) {
    throw new Error(`no pending "${type}" call to respond to`);
  }
  call.settled = true;
  call.resolve({ ok: true, result });
  return call;
}

function callsOfType(type: string): FakeCall[] {
  return controls.calls.filter((entry) => entry.type === type);
}

/** Puts a document in the store WITHOUT going through `session.open`, so no debounced validation
 *  is scheduled and the test controls every request. */
function seedDocument(overrides: Partial<ReturnType<typeof baseDocument>> = {}): void {
  useWorkbench.setState({
    document: { ...baseDocument(), ...overrides },
    dirty: false,
    historyDepth: 1,
    canUndo: false,
    canRedo: false,
    saveError: null,
    saveNoticeOpen: false,
    saving: false,
    exportNotice: null,
    activeTable: null,
    issues: null,
  });
}

function baseDocument(): {
  fileName: string | null;
  revision: number;
  summary: Summary;
  saveFileName: string | null;
} {
  return { fileName: 'a.xml', revision: 1, summary: SUMMARY, saveFileName: 'a.xml' };
}

let nextRowId = 0;
function makeRows(count: number): ListRow[] {
  const rows: ListRow[] = [];
  for (let i = 0; i < count; i += 1) {
    nextRowId += 1;
    const path = `sbml/model[0]/listOfSpecies[${i}]/species[${nextRowId}]`;
    rows.push({
      index: i,
      kind: 'species',
      id: `s${nextRowId}`,
      name: null,
      metaid: null,
      listName: 'listOfSpecies',
      path,
      handle: { revision: 1, nodeId: String(nextRowId), path, id: `s${nextRowId}` },
    });
  }
  return rows;
}

beforeEach(() => {
  controls.calls.length = 0;
  mockedSave.mockReset();
  mockedDownload.mockReset();
  window.sessionStorage.clear();
  vi.useFakeTimers();
  useWorkbench.setState({
    document: null,
    activeTable: null,
    issues: null,
    exportNotice: null,
    saveError: null,
    saveNoticeOpen: false,
    saving: false,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllTimers();
});

describe('requestSave / the formatting notice (spec section 8 F-SAVE, decision D27)', () => {
  it('does nothing with no document open', () => {
    useWorkbench.setState({ document: null });
    useWorkbench.getState().requestSave();
    expect(useWorkbench.getState().saveNoticeOpen).toBe(false);
    expect(callsOfType('session.serialize')).toHaveLength(0);
  });

  it('shows the notice before the FIRST save of a session and does not save yet', () => {
    seedDocument();
    useWorkbench.setState({ dirty: true });
    useWorkbench.getState().requestSave();
    expect(useWorkbench.getState().saveNoticeOpen).toBe(true);
    expect(callsOfType('session.serialize')).toHaveLength(0);
    expect(mockedSave).not.toHaveBeenCalled();
  });

  it('confirming the notice serialises, saves, and clears the dirty marker', async () => {
    seedDocument();
    useWorkbench.setState({ dirty: true });
    mockedSave.mockResolvedValue({ kind: 'download' });
    useWorkbench.getState().requestSave();
    useWorkbench.getState().confirmSaveNotice();
    // performSave issued exactly the serialize request (recorded synchronously by the fake).
    expect(callsOfType('session.serialize')).toHaveLength(1);
    respondOk('session.serialize', { revision: 1, xml: '<sbml>bytes</sbml>' });
    await vi.advanceTimersByTimeAsync(0);
    expect(mockedSave).toHaveBeenCalledWith('<sbml>bytes</sbml>', 'a.xml');
    expect(useWorkbench.getState().dirty).toBe(false);
    expect(useWorkbench.getState().saving).toBe(false);
    expect(window.sessionStorage.getItem(SAVE_NOTICE_SESSION_KEY)).toBe('1');
  });

  it('saves WITHOUT the notice on the second save of the same session', async () => {
    seedDocument();
    useWorkbench.setState({ dirty: true });
    mockedSave.mockResolvedValue({ kind: 'download' });
    // First save: notice + confirm.
    useWorkbench.getState().requestSave();
    useWorkbench.getState().confirmSaveNotice();
    respondOk('session.serialize', { revision: 1, xml: '<sbml/>' });
    await vi.advanceTimersByTimeAsync(0);
    // Second save: no notice, straight to the serialize request.
    useWorkbench.setState({ dirty: true });
    useWorkbench.getState().requestSave();
    expect(useWorkbench.getState().saveNoticeOpen).toBe(false);
    expect(callsOfType('session.serialize')).toHaveLength(2);
    respondOk('session.serialize', { revision: 1, xml: '<sbml/>' });
    await vi.advanceTimersByTimeAsync(0);
    expect(mockedSave).toHaveBeenCalledTimes(2);
  });

  it('cancelling the notice saves nothing and leaves the flag unset', () => {
    seedDocument();
    useWorkbench.setState({ dirty: true });
    useWorkbench.getState().requestSave();
    useWorkbench.getState().cancelSaveNotice();
    expect(useWorkbench.getState().saveNoticeOpen).toBe(false);
    expect(callsOfType('session.serialize')).toHaveLength(0);
    expect(mockedSave).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(SAVE_NOTICE_SESSION_KEY)).toBeNull();
    // The next request shows the notice again.
    useWorkbench.getState().requestSave();
    expect(useWorkbench.getState().saveNoticeOpen).toBe(true);
  });
});

describe('saving is not a transaction (the advisor’s condition)', () => {
  it('issues ONLY session.serialize — no history, no revision bump, no re-validation', async () => {
    seedDocument({ revision: 5 });
    useWorkbench.setState({ dirty: true });
    useWorkbench.setState({ historyDepth: 3, canUndo: true });
    mockedSave.mockResolvedValue({ kind: 'download' });
    const before = callsOfType('session.serialize').length;
    useWorkbench.getState().requestSave();
    useWorkbench.getState().confirmSaveNotice();
    respondOk('session.serialize', { revision: 5, xml: '<sbml>bytes</sbml>' });
    await vi.advanceTimersByTimeAsync(0);

    expect(callsOfType('session.serialize')).toHaveLength(before + 1);
    // No history mutation, no edit, no validation was requested around the save.
    expect(callsOfType('history.undo')).toHaveLength(0);
    expect(callsOfType('history.redo')).toHaveLength(0);
    expect(callsOfType('history.state')).toHaveLength(0);
    expect(callsOfType('validate')).toHaveLength(0);
    expect(callsOfType('edit.setAttribute')).toHaveLength(0);
    // The document's revision and the history depth are untouched; the dirty marker cleared.
    expect(useWorkbench.getState().document?.revision).toBe(5);
    expect(useWorkbench.getState().historyDepth).toBe(3);
    expect(useWorkbench.getState().dirty).toBe(false);
  });

  it('a cancelled picker leaves the document dirty and writes nothing', async () => {
    seedDocument();
    useWorkbench.setState({ dirty: true });
    mockedSave.mockResolvedValue({ kind: 'cancelled' });
    useWorkbench.getState().requestSave();
    useWorkbench.getState().confirmSaveNotice();
    respondOk('session.serialize', { revision: 1, xml: '<sbml/>' });
    await vi.advanceTimersByTimeAsync(0);
    expect(useWorkbench.getState().dirty).toBe(true);
    expect(useWorkbench.getState().saving).toBe(false);
    expect(useWorkbench.getState().saveError).toBeNull();
  });

  it('a failed write surfaces saveError and leaves the document dirty', async () => {
    seedDocument();
    useWorkbench.setState({ dirty: true });
    mockedSave.mockResolvedValue({ kind: 'error', message: 'disk full' });
    useWorkbench.getState().requestSave();
    useWorkbench.getState().confirmSaveNotice();
    respondOk('session.serialize', { revision: 1, xml: '<sbml/>' });
    await vi.advanceTimersByTimeAsync(0);
    expect(useWorkbench.getState().dirty).toBe(true);
    expect(useWorkbench.getState().saveError).toBe('disk full');
  });

  it('the File System Access outcome name updates the remembered filename (save-back continuity)', async () => {
    seedDocument({ saveFileName: null });
    useWorkbench.setState({ dirty: true });
    mockedSave.mockResolvedValue({ kind: 'fs-access', name: 'renamed-by-picker.xml' });
    useWorkbench.getState().requestSave();
    useWorkbench.getState().confirmSaveNotice();
    respondOk('session.serialize', { revision: 1, xml: '<sbml/>' });
    await vi.advanceTimersByTimeAsync(0);
    expect(useWorkbench.getState().document?.saveFileName).toBe('renamed-by-picker.xml');
    // The next save suggests the picker's name.
    mockedSave.mockResolvedValue({ kind: 'download' });
    useWorkbench.getState().requestSave();
    expect(callsOfType('session.serialize')).toHaveLength(2);
    respondOk('session.serialize', { revision: 1, xml: '<sbml/>' });
    await vi.advanceTimersByTimeAsync(0);
    expect(mockedSave).toHaveBeenLastCalledWith('<sbml/>', 'renamed-by-picker.xml');
  });
});

describe('exportTableCsv (the current table, current filter)', () => {
  function seedTable(): void {
    seedDocument();
    useWorkbench.setState({
      activeTable: {
        listName: 'listOfSpecies',
        itemKind: 'species',
        filter: 'acet',
        sort: { by: 'index', direction: 'asc' },
        columns: ['id', 'name', 'compartment', 'issues'],
      },
    });
  }

  it('sends the table’s own filter/sort/columns and downloads a correctly-named CSV', async () => {
    seedTable();
    const rows = [
      {
        ...makeRows(1)[0],
        id: 's_acetate',
        name: 'Acetate',
        path: 'sbml/model[0]/listOfSpecies[0]/species[1]',
      },
      {
        ...makeRows(1)[0],
        id: 's_citrate',
        name: 'Citrate',
        path: 'sbml/model[0]/listOfSpecies[1]/species[2]',
      },
    ];
    // Fix the handles/paths to the supplied identities.
    rows[0]!.handle = { revision: 1, nodeId: '1', path: rows[0]!.path, id: 's_acetate' };
    rows[1]!.handle = { revision: 1, nodeId: '2', path: rows[1]!.path, id: 's_citrate' };

    const exporting = useWorkbench.getState().exportTableCsv();
    const call = controls.calls.find((entry) => entry.type === 'read.list');
    expect(call).toBeDefined();
    const options = (call?.request as { options: Record<string, unknown> }).options;
    expect(options['filter']).toBe('acet');
    expect(options['sort']).toEqual({ by: 'index', direction: 'asc' });
    // Only the attribute column is requested typed; identity/issues ride on the row.
    expect(options['columns']).toEqual(['compartment']);
    respondOk('read.list', { revision: 1, listName: 'listOfSpecies', total: 2, items: rows });
    await exporting;

    expect(mockedDownload).toHaveBeenCalledOnce();
    const [name, csv] = mockedDownload.mock.calls[0] as unknown as [string, string];
    expect(name).toBe('a-species-rev1.csv');
    expect(csv.split('\r\n')[0]).toBe('id,name,compartment,issues');
    expect(csv).toContain('s_acetate,Acetate,,0');
    expect(useWorkbench.getState().exportNotice).toBeNull();
  });

  it('reports a document that changed under the export instead of shipping a mixed file', async () => {
    seedTable();
    const exporting = useWorkbench.getState().exportTableCsv();
    // Answer with a revision that does NOT match the document's revision.
    respondOk('read.list', {
      revision: 99,
      listName: 'listOfSpecies',
      total: 0,
      items: [],
    });
    await exporting;
    expect(mockedDownload).not.toHaveBeenCalled();
    expect(useWorkbench.getState().exportNotice).toContain('changed');
  });

  it('reports a truncated export honestly (never a silently partial file)', async () => {
    seedTable();
    const total = 10_001; // just over the 10 000-row cap
    const exporting = useWorkbench.getState().exportTableCsv();
    for (let i = 0; i < 12; i += 1) {
      await vi.advanceTimersByTimeAsync(0);
      const pending = controls.calls.filter(
        (entry) => entry.type === 'read.list' && !entry.settled,
      );
      if (pending.length === 0) {
        break;
      }
      const limit = (pending[0]!.request as { options: { limit: number } }).options.limit;
      respondOk('read.list', {
        revision: 1,
        listName: 'listOfSpecies',
        total,
        items: makeRows(limit),
      });
    }
    await exporting;
    expect(mockedDownload).toHaveBeenCalledOnce();
    const [, csv] = mockedDownload.mock.calls[0] as unknown as [string, string];
    // Header + 10 000 data rows.
    expect(csv.split('\r\n').filter((line) => line.length > 0)).toHaveLength(10_001);
    const notice = useWorkbench.getState().exportNotice;
    expect(notice).toContain('TRUNCATED');
    expect(notice).toContain('10001');
    expect(notice).toContain('10000');
  });
});
