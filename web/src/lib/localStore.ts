/**
 * The local persistence layer (workbench spec, section 4.6 and section 8 F-PERSIST; task C9).
 *
 * Everything the workbench keeps between page loads stays on the user's machine (spec section
 * 1.1: "A model never leaves the user's machine"; section 10.3: no network requests beyond the
 * app's own assets and the explicit open actions):
 *
 *   - the AUTOSAVE record: the current document's last good serialisation, written debounced
 *     (2 s, spec section 4.6) after every successful edit transaction, so a reload can offer to
 *     restore unsaved work;
 *   - the RECENT FILES list: up to 10 entries (name, size, date, snapshot — the spec's list;
 *     a snapshot too large for comfortable storage is recorded WITHOUT it and the entry says
 *     so honestly, decision D45);
 *   - the settings live in `localStorage` under the `sbml-workbench:` key prefix (the
 *     label-mode and currency-metabolite keys predate this module; decisions D19 and D38) —
 *     "clear all local data" (spec section 8 F-SETTINGS) wipes BOTH the IndexedDB stores and
 *     every `sbml-workbench:` localStorage key.
 *
 * The IndexedDB wrapper is deliberately tiny and hand-written (one database, two single-record
 * stores — no dependency). The backend is an interface so the unit tests drive the logic with an
 * in-memory fake and the e2e tests drive the real IndexedDB in the browser.
 *
 * A browser that refuses IndexedDB (private mode, disabled storage) degrades honestly: every
 * read answers "nothing stored" and every write is a no-op — the app keeps working, the
 * persistence features just are not available in that session.
 */

/** The autosaved document: the last good serialisation plus the identity it belonged to. */
export interface AutosaveRecord {
  /** The full XML text of the last good serialisation (the same string the snapshot history
   *  stores, spec section 4.6). */
  snapshot: string;
  /** The file name the document was opened under, or `null` (a pasted or new document). */
  fileName: string | null;
  /** Epoch milliseconds of the moment the snapshot was taken (the restore prompt shows it). */
  savedAt: number;
}

/** One entry of the recent-files list (spec section 8 F-PERSIST: "keeps up to 10 entries
 *  (name, size, date, snapshot)"). */
export interface RecentFileRecord {
  /** The file name as opened (stable identity: reopening the same name replaces the entry). */
  name: string;
  /** The snapshot's size in bytes (UTF-8), recorded at open time. */
  size: number;
  /** Epoch milliseconds of the open (the list shows it and orders by it). */
  openedAt: number;
  /** The document text, or `null` when it was too large to store (decision D45) — the entry
   *  then cannot be reopened from the list, and the UI says so. */
  snapshot: string | null;
  /** The honest reason when `snapshot` is `null`. */
  snapshotNote: string | null;
}

/** A recent-files entry whose snapshot is over this many UTF-16 code units (~2 MB of text) is
 *  recorded without its snapshot: the list stays a usable UI state, and the disk does not fill
 *  with copies of multi-megabyte models the user may only glance at. */
export const RECENT_SNAPSHOT_MAX_CHARS = 2_000_000;

/** The recent-files list cap (spec section 8 F-PERSIST: "up to 10 entries"). */
export const RECENT_FILES_CAP = 10;

/** The storage backend. One implementation per page (IndexedDB); the tests use an in-memory
 *  fake with the same contract. */
export interface LocalDataBackend {
  getAutosave(): Promise<AutosaveRecord | null>;
  putAutosave(record: AutosaveRecord): Promise<void>;
  deleteAutosave(): Promise<void>;
  getRecent(): Promise<RecentFileRecord[]>;
  putRecent(records: RecentFileRecord[]): Promise<void>;
  deleteRecent(): Promise<void>;
}

/* -------------------------------------------------------------------------------------------- */
/* The IndexedDB backend                                                                          */
/* -------------------------------------------------------------------------------------------- */

const DB_NAME = 'sbml-workbench';
const DB_VERSION = 1;
const AUTOSAVE_STORE = 'autosave';
const RECENT_STORE = 'recentFiles';
const AUTOSAVE_KEY = 'current';
const RECENT_KEY = 'entries';

interface StoredRecord {
  id: string;
  value: unknown;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolvePromise, rejectPromise) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(AUTOSAVE_STORE)) {
        database.createObjectStore(AUTOSAVE_STORE, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(RECENT_STORE)) {
        database.createObjectStore(RECENT_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolvePromise(request.result);
    request.onerror = () => rejectPromise(request.error ?? new Error('IndexedDB open failed'));
  });
}

async function withStore<T>(
  name: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolvePromise, rejectPromise) => {
      const transaction = database.transaction(name, mode);
      const request = run(transaction.objectStore(name));
      request.onsuccess = () => resolvePromise(request.result);
      request.onerror = () => rejectPromise(request.error ?? new Error('IndexedDB request failed'));
    });
  } finally {
    database.close();
  }
}

/** The real backend. Every method rejects or resolves; the facade above turns failures into the
 *  honest "nothing stored / not stored" degradation. */
export function createIndexedDbBackend(): LocalDataBackend {
  return {
    async getAutosave() {
      const record = await withStore<StoredRecord | undefined>(
        AUTOSAVE_STORE,
        'readonly',
        (store) => store.get(AUTOSAVE_KEY) as IDBRequest<StoredRecord | undefined>,
      );
      return record === undefined ? null : (record.value as AutosaveRecord);
    },
    async putAutosave(rec) {
      await withStore(AUTOSAVE_STORE, 'readwrite', (store) =>
        store.put({ id: AUTOSAVE_KEY, value: rec } satisfies StoredRecord),
      );
    },
    async deleteAutosave() {
      await withStore(AUTOSAVE_STORE, 'readwrite', (store) => store.delete(AUTOSAVE_KEY));
    },
    async getRecent() {
      const record = await withStore<StoredRecord | undefined>(
        RECENT_STORE,
        'readonly',
        (store) => store.get(RECENT_KEY) as IDBRequest<StoredRecord | undefined>,
      );
      return record === undefined ? [] : (record.value as RecentFileRecord[]);
    },
    async putRecent(records) {
      await withStore(RECENT_STORE, 'readwrite', (store) =>
        store.put({ id: RECENT_KEY, value: records } satisfies StoredRecord),
      );
    },
    async deleteRecent() {
      await withStore(RECENT_STORE, 'readwrite', (store) => store.delete(RECENT_KEY));
    },
  };
}

/** The backend used when IndexedDB is unavailable (or off the main thread): everything reads
 *  empty, everything writes nowhere. */
export function createUnavailableBackend(): LocalDataBackend {
  const emptyRecent: Promise<RecentFileRecord[]> = Promise.resolve([]);
  const noAutosave: Promise<AutosaveRecord | null> = Promise.resolve(null);
  const nothing: Promise<void> = Promise.resolve();
  return {
    getAutosave: () => noAutosave,
    putAutosave: () => nothing,
    deleteAutosave: () => nothing,
    getRecent: () => emptyRecent,
    putRecent: () => nothing,
    deleteRecent: () => nothing,
  };
}

/* -------------------------------------------------------------------------------------------- */
/* The facade                                                                                    */
/* -------------------------------------------------------------------------------------------- */

/** The localStorage key prefix every workbench setting carries (spec section 8 F-SETTINGS:
 *  "clearing local data" removes all of them). */
export const LOCAL_STORAGE_PREFIX = 'sbml-workbench:';

export interface LocalData {
  /** The autosave record, or `null` when nothing is stored (or storage is unavailable). */
  readAutosave(): Promise<AutosaveRecord | null>;
  /** Writes the autosave record (the last good serialisation). */
  writeAutosave(snapshot: string, fileName: string | null): Promise<void>;
  /** Removes the autosave record (a successful save clears it: the work is saved). */
  clearAutosave(): Promise<void>;
  /** The recent-files list, newest first, at most {@link RECENT_FILES_CAP} entries. */
  listRecentFiles(): Promise<RecentFileRecord[]>;
  /** Records an open: the entry moves to the front (reopening a name replaces its entry) and the
   *  list trims to the cap. A snapshot over {@link RECENT_SNAPSHOT_MAX_CHARS} is recorded
   *  WITHOUT its snapshot and with the honest reason (decision D45). */
  recordOpenedFile(name: string, snapshot: string): Promise<void>;
  /** Empties the recent-files list (the File menu's "Clear recent files"). */
  clearRecentFiles(): Promise<void>;
  /** Wipes BOTH IndexedDB stores and every `sbml-workbench:` localStorage key (spec section 8
   *  F-SETTINGS "clearing local data"). */
  clearAllLocalData(): Promise<void>;
}

/** The display name a recent-files entry gets when the open path had no file name (a pasted
 *  document). */
export const UNTITLED_FILE_NAME = 'untitled document';

/** Builds the facade over a backend. Pure logic lives here (trim, dedupe, size recording), so
 *  the unit tests exercise exactly what the browser runs. */
export function createLocalData(backend: LocalDataBackend): LocalData {
  return {
    async readAutosave() {
      try {
        return await backend.getAutosave();
      } catch {
        return null;
      }
    },
    async writeAutosave(snapshot, fileName) {
      try {
        await backend.putAutosave({ snapshot, fileName, savedAt: Date.now() });
      } catch {
        // Storage refused the write (quota, private mode): the autosave silently does not
        // happen — the app's own save path is unaffected.
      }
    },
    async clearAutosave() {
      try {
        await backend.deleteAutosave();
      } catch {
        // As above.
      }
    },
    async listRecentFiles() {
      try {
        return await backend.getRecent();
      } catch {
        return [];
      }
    },
    async recordOpenedFile(name, snapshot) {
      const size = utf8ByteLength(snapshot);
      const tooLarge = snapshot.length > RECENT_SNAPSHOT_MAX_CHARS;
      const entry: RecentFileRecord = {
        name,
        size,
        openedAt: Date.now(),
        snapshot: tooLarge ? null : snapshot,
        snapshotNote: tooLarge
          ? 'The document is larger than the recent-files snapshot cap, so reopening it from ' +
            'this list is not possible; open the file itself instead.'
          : null,
      };
      try {
        const existing = await backend.getRecent();
        // The newest entry goes to the front; reopening a name replaces its old entry.
        const trimmed = existing.filter((record) => record.name !== name);
        await backend.putRecent([entry, ...trimmed].slice(0, RECENT_FILES_CAP));
      } catch {
        // Storage refused: the list just does not grow.
      }
    },
    async clearRecentFiles() {
      try {
        await backend.deleteRecent();
      } catch {
        // As above.
      }
    },
    async clearAllLocalData() {
      try {
        await backend.deleteAutosave();
      } catch {
        // Continue: the localStorage half must still run.
      }
      try {
        await backend.deleteRecent();
      } catch {
        // Continue.
      }
      try {
        const doomed: string[] = [];
        for (let index = 0; index < window.localStorage.length; index += 1) {
          const key = window.localStorage.key(index);
          if (key !== null && key.startsWith(LOCAL_STORAGE_PREFIX)) {
            doomed.push(key);
          }
        }
        for (const key of doomed) {
          window.localStorage.removeItem(key);
        }
      } catch {
        // No localStorage (or it refuses): the IndexedDB half already ran.
      }
    },
  };
}

/** The UTF-8 byte length of a string (the recorded size is the size the file would have). */
export function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  // The fallback counts UTF-16 code units — an approximation only used where TextEncoder is
  // missing (never in the browsers this app targets).
  return text.length;
}
