// @vitest-environment jsdom

/**
 * The persistence facade's logic (task C9; workbench spec sections 4.6 and 8 F-PERSIST/F-SETTINGS).
 *
 * The facade is pure logic over a backend interface, so these tests drive it with an in-memory
 * fake and the browser tests (e2e/persistence.spec.ts) drive the real IndexedDB. The
 * load-bearing facts:
 *
 *  - the recent-files list caps at 10 entries, newest first, reopening a name REPLACES its entry
 *    (the spec's "keeps up to 10 entries");
 *  - a snapshot over the cap is recorded WITHOUT the snapshot and with the honest reason
 *    (decision D45) — the list stays usable, the disk does not fill;
 *  - "clearing local data" wipes BOTH IndexedDB stores and every `sbml-workbench:` localStorage
 *    key — and only those keys (the advisor's persistence-fidelity and privacy conditions);
 *  - the unavailable backend (private mode, no IndexedDB) degrades to "nothing stored" without
 *    throwing.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { ensureLocalStorageShim } from './localStorageShim';
import {
  createLocalData,
  createUnavailableBackend,
  RECENT_FILES_CAP,
  RECENT_SNAPSHOT_MAX_CHARS,
  LOCAL_STORAGE_PREFIX,
  UNTITLED_FILE_NAME,
  utf8ByteLength,
  type LocalDataBackend,
  type RecentFileRecord,
} from '../src/lib/localStore';

/** The in-memory fake: the same contract as the IndexedDB backend. */
function memoryBackend(): LocalDataBackend {
  const state = {
    autosave: null as { snapshot: string; fileName: string | null; savedAt: number } | null,
    recent: [] as RecentFileRecord[],
  };
  return {
    async getAutosave() {
      return state.autosave;
    },
    async putAutosave(record) {
      state.autosave = record;
    },
    async deleteAutosave() {
      state.autosave = null;
    },
    async getRecent() {
      return state.recent;
    },
    async putRecent(records) {
      state.recent = records;
    },
    async deleteRecent() {
      state.recent = [];
    },
  };
}

describe('the recent-files list (F-PERSIST)', () => {
  let backend: ReturnType<typeof memoryBackend>;
  let data: ReturnType<typeof createLocalData>;

  beforeEach(() => {
    backend = memoryBackend();
    data = createLocalData(backend);
  });

  it('caps at ten entries, newest first, and reopening a name replaces its entry', async () => {
    for (let index = 0; index < RECENT_FILES_CAP + 5; index += 1) {
      await data.recordOpenedFile(`model-${index}.xml`, `<sbml>${index}</sbml>`);
    }
    const list = await data.listRecentFiles();
    expect(list).toHaveLength(RECENT_FILES_CAP);
    // Newest first: the last opened file is at the front.
    expect(list[0]?.name).toBe(`model-${RECENT_FILES_CAP + 4}.xml`);
    // The oldest kept entry is the (cap+5)-10 = 6th opened one.
    expect(list[RECENT_FILES_CAP - 1]?.name).toBe('model-5.xml');

    // Reopening an existing name moves it to the front WITHOUT growing the list.
    await data.recordOpenedFile('model-3.xml', '<sbml>again</sbml>');
    const after = await data.listRecentFiles();
    expect(after).toHaveLength(RECENT_FILES_CAP);
    expect(after[0]?.name).toBe('model-3.xml');
    expect(after.filter((entry) => entry.name === 'model-3.xml')).toHaveLength(1);
  });

  it('records the name, the UTF-8 size and the date of every entry', async () => {
    await data.recordOpenedFile('small.xml', '<sbml>á</sbml>');
    const [entry] = await data.listRecentFiles();
    expect(entry?.name).toBe('small.xml');
    expect(entry?.size).toBe(utf8ByteLength('<sbml>á</sbml>'));
    expect(typeof entry?.openedAt).toBe('number');
    expect(entry?.snapshot).toBe('<sbml>á</sbml>');
    expect(entry?.snapshotNote).toBeNull();
  });

  it('records an over-cap document WITHOUT its snapshot, with the honest reason', async () => {
    const large = '<sbml>' + 'x'.repeat(RECENT_SNAPSHOT_MAX_CHARS) + '</sbml>';
    await data.recordOpenedFile('huge.xml', large);
    const [entry] = await data.listRecentFiles();
    expect(entry?.snapshot).toBeNull();
    expect(entry?.snapshotNote).toContain('larger than the recent-files snapshot cap');
    // The size is still recorded — the entry stays informative.
    expect(entry?.size).toBe(utf8ByteLength(large));
  });

  it('clears the list', async () => {
    await data.recordOpenedFile('a.xml', '<sbml/>');
    await data.clearRecentFiles();
    expect(await data.listRecentFiles()).toEqual([]);
  });
});

describe('the autosave record (spec section 4.6)', () => {
  it('writes, reads back and clears', async () => {
    const backend = memoryBackend();
    const data = createLocalData(backend);
    expect(await data.readAutosave()).toBeNull();
    await data.writeAutosave('<sbml id="a"/>', 'a.xml');
    const record = await data.readAutosave();
    expect(record?.snapshot).toBe('<sbml id="a"/>');
    expect(record?.fileName).toBe('a.xml');
    expect(typeof record?.savedAt).toBe('number');
    await data.clearAutosave();
    expect(await data.readAutosave()).toBeNull();
  });

  it('degrades to "nothing stored" when the backend refuses', async () => {
    const broken: LocalDataBackend = {
      getAutosave: async () => {
        throw new Error('quota');
      },
      putAutosave: async () => {
        throw new Error('quota');
      },
      deleteAutosave: async () => {
        throw new Error('quota');
      },
      getRecent: async () => {
        throw new Error('quota');
      },
      putRecent: async () => {
        throw new Error('quota');
      },
      deleteRecent: async () => {
        throw new Error('quota');
      },
    };
    const data = createLocalData(broken);
    expect(await data.readAutosave()).toBeNull();
    await expect(data.writeAutosave('x', null)).resolves.toBeUndefined();
    expect(await data.listRecentFiles()).toEqual([]);
    await expect(data.recordOpenedFile('a.xml', 'x')).resolves.toBeUndefined();
  });

  it('the unavailable backend never throws and never stores', async () => {
    const data = createLocalData(createUnavailableBackend());
    await data.writeAutosave('x', null);
    await data.recordOpenedFile('a.xml', 'x');
    expect(await data.readAutosave()).toBeNull();
    expect(await data.listRecentFiles()).toEqual([]);
  });
});

describe('clearing all local data (F-SETTINGS)', () => {
  beforeEach(() => {
    ensureLocalStorageShim();
    window.localStorage.clear();
  });

  it('wipes both stores and every workbench localStorage key — and only those', async () => {
    const backend = memoryBackend();
    const data = createLocalData(backend);
    await data.writeAutosave('<sbml/>', 'a.xml');
    await data.recordOpenedFile('a.xml', '<sbml/>');
    // The keys the workbench owns (the ones the store and the settings dialog write).
    window.localStorage.setItem(`${LOCAL_STORAGE_PREFIX}label-mode`, 'id');
    window.localStorage.setItem(`${LOCAL_STORAGE_PREFIX}currency-metabolites`, '["H2O"]');
    window.localStorage.setItem(`${LOCAL_STORAGE_PREFIX}theme`, 'dark');
    // A key that is NOT the workbench's must survive.
    window.localStorage.setItem('other-app:setting', 'keep me');

    await data.clearAllLocalData();

    expect(await data.readAutosave()).toBeNull();
    expect(await data.listRecentFiles()).toEqual([]);
    expect(window.localStorage.getItem(`${LOCAL_STORAGE_PREFIX}label-mode`)).toBeNull();
    expect(window.localStorage.getItem(`${LOCAL_STORAGE_PREFIX}currency-metabolites`)).toBeNull();
    expect(window.localStorage.getItem(`${LOCAL_STORAGE_PREFIX}theme`)).toBeNull();
    expect(window.localStorage.getItem('other-app:setting')).toBe('keep me');
  });
});

describe('helpers', () => {
  it('the untitled name is stable (the restore prompt and the recent list share it)', () => {
    expect(UNTITLED_FILE_NAME).toBe('untitled document');
  });

  it('utf8ByteLength counts bytes, not code units', () => {
    expect(utf8ByteLength('á')).toBe(2); // U+00E1 is two UTF-8 bytes, one code unit
    expect(utf8ByteLength('abc')).toBe(3);
  });
});
