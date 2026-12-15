// @vitest-environment jsdom

/**
 * The save-to-disk helpers (task C4 part 2 acceptance; workbench spec section 8 F-SAVE).
 *
 * The load-bearing assertions:
 *
 *  - the filename rules: the remembered name wins (with its extension), anything unnamed saves as
 *    `model.xml`, a name without an XML extension gets `.xml` appended, path separators and
 *    control characters are stripped (the advisor's "filename logic" condition);
 *  - the once-per-session notice flag lives in sessionStorage and survives within the tab session
 *    (a fresh context — fresh sessionStorage — sees it again; decision D27);
 *  - the feature detection runs at CALL time, so a test can stub `showSaveFilePicker` away;
 *  - the File System Access path writes the bytes through the picker's writable stream and
 *    reports the handle's name; a dismissed picker (AbortError) is a clean `cancelled`; any other
 *    picker failure falls back to the download; with no picker the download branch runs (the
 *    advisor's "fallback path tested in substance" condition — the download is asserted to have
 *    been handed the exact serialisation and name, not merely that the stub was installed).
 *
 * The download helper itself is mocked: jsdom has no `URL.createObjectURL`, and the e2e suite
 * proves the real anchor-click path in a browser.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../src/lib/download', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/download')>();
  return { ...actual, downloadTextFile: vi.fn() };
});

import {
  SAVE_NOTICE_SESSION_KEY,
  fileSystemAccessAvailable,
  hasSeenSaveNotice,
  markSaveNoticeSeen,
  saveDocumentXml,
  saveFileNameFor,
} from '../src/lib/saveFile';
import { downloadTextFile } from '../src/lib/download';

const mockedDownload = vi.mocked(downloadTextFile);

/** Installs a fake `showSaveFilePicker` and returns the calls it recorded. */
function stubPicker(
  behaviour: (options: { suggestedName?: string }) => Promise<unknown>,
): Array<{ suggestedName?: string }> {
  const calls: Array<{ suggestedName?: string }> = [];
  const picker = vi.fn(async (options?: { suggestedName?: string }) => {
    calls.push(options ?? {});
    return await behaviour(options ?? {});
  });
  Object.defineProperty(window, 'showSaveFilePicker', {
    value: picker,
    configurable: true,
    writable: true,
  });
  return calls;
}

/** A fake picker handle whose writable stream records what was written. */
function fakeHandle(
  name: string,
  written: string[],
): {
  name: string;
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
} {
  return {
    name,
    createWritable: async () => ({
      write: async (data: string) => {
        written.push(data);
      },
      close: async () => {},
    }),
  };
}

beforeEach(() => {
  mockedDownload.mockReset();
  window.sessionStorage.clear();
  delete (window as unknown as { showSaveFilePicker?: unknown }).showSaveFilePicker;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('saveFileNameFor (the filename rules, decision D27)', () => {
  it('saves as model.xml when the open path did not remember a name', () => {
    expect(saveFileNameFor(null)).toBe('model.xml');
    expect(saveFileNameFor('')).toBe('model.xml');
    expect(saveFileNameFor('   ')).toBe('model.xml');
  });

  it('keeps the remembered name with its XML extension', () => {
    expect(saveFileNameFor('cholesterol_metabolism_and_atherosclerosis.xml')).toBe(
      'cholesterol_metabolism_and_atherosclerosis.xml',
    );
    expect(saveFileNameFor('model.sbml')).toBe('model.sbml');
    expect(saveFileNameFor('Model.XML')).toBe('Model.XML');
  });

  it('appends .xml to a name without an XML extension (the spec: "download as .xml")', () => {
    expect(saveFileNameFor('my model')).toBe('my model.xml');
    expect(saveFileNameFor('draft')).toBe('draft.xml');
  });

  it('strips path separators and control characters, and falls back when nothing is left', () => {
    expect(saveFileNameFor('/some/dir/model.xml')).toBe('model.xml');
    expect(saveFileNameFor('C:\\dir\\model.xml')).toBe('model.xml');
    expect(saveFileNameFor('bad\u0000name.xml')).toBe('badname.xml');
    expect(saveFileNameFor('\u0000\u0000')).toBe('model.xml');
  });
});

describe('the once-per-session notice flag (sessionStorage, decision D27)', () => {
  it('is unseen at the start of a session and set once acknowledged', () => {
    expect(hasSeenSaveNotice()).toBe(false);
    markSaveNoticeSeen();
    expect(hasSeenSaveNotice()).toBe(true);
    expect(window.sessionStorage.getItem(SAVE_NOTICE_SESSION_KEY)).toBe('1');
  });

  it('is per tab session — a cleared sessionStorage (a fresh context) sees it again', () => {
    markSaveNoticeSeen();
    window.sessionStorage.clear();
    expect(hasSeenSaveNotice()).toBe(false);
  });
});

describe('fileSystemAccessAvailable (feature detection at call time)', () => {
  it('is false when the browser offers no picker', () => {
    expect(fileSystemAccessAvailable()).toBe(false);
  });

  it('is true when window.showSaveFilePicker is a function — and false for a non-function', () => {
    stubPicker(async () => fakeHandle('x.xml', []));
    expect(fileSystemAccessAvailable()).toBe(true);
    Object.defineProperty(window, 'showSaveFilePicker', {
      value: 'not-a-function',
      configurable: true,
      writable: true,
    });
    expect(fileSystemAccessAvailable()).toBe(false);
  });
});

describe('saveDocumentXml (the two write paths)', () => {
  it('writes through the File System Access picker and reports the handle name', async () => {
    const written: string[] = [];
    const calls = stubPicker(async () => fakeHandle('picked.xml', written));
    const outcome = await saveDocumentXml('<sbml>content</sbml>', 'model.xml');
    expect(outcome).toEqual({ kind: 'fs-access', name: 'picked.xml' });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.suggestedName).toBe('model.xml');
    expect(written).toEqual(['<sbml>content</sbml>']);
    expect(mockedDownload).not.toHaveBeenCalled();
  });

  it('reports a dismissed picker as cancelled and writes nothing', async () => {
    stubPicker(async () => {
      throw new DOMException('The user aborted a request.', 'AbortError');
    });
    const outcome = await saveDocumentXml('<sbml/>', 'model.xml');
    expect(outcome).toEqual({ kind: 'cancelled' });
    expect(mockedDownload).not.toHaveBeenCalled();
  });

  it('falls back to the download when the picker fails for any other reason', async () => {
    stubPicker(async () => {
      throw new Error('SecurityError: no user activation');
    });
    const outcome = await saveDocumentXml('<sbml>bytes</sbml>', 'keep.xml');
    expect(outcome).toEqual({ kind: 'download' });
    // The advisor's condition: the DOWNLOAD branch actually ran — it was handed the exact
    // serialisation and name, not merely that the stub was installed.
    expect(mockedDownload).toHaveBeenCalledExactlyOnceWith(
      'keep.xml',
      '<sbml>bytes</sbml>',
      'application/xml',
    );
  });

  it('runs the download branch when the browser offers no picker', async () => {
    const outcome = await saveDocumentXml('<sbml>bytes</sbml>', 'model.xml');
    expect(outcome).toEqual({ kind: 'download' });
    expect(mockedDownload).toHaveBeenCalledExactlyOnceWith(
      'model.xml',
      '<sbml>bytes</sbml>',
      'application/xml',
    );
  });

  it('reports a failing write as an error instead of throwing', async () => {
    mockedDownload.mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    const outcome = await saveDocumentXml('<sbml/>', 'model.xml');
    expect(outcome).toEqual({ kind: 'error', message: 'quota exceeded' });
  });
});
