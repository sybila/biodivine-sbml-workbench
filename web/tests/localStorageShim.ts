/**
 * The localStorage shim for the unit tests (task C9).
 *
 * Node 26 exposes an EXPERIMENTAL `localStorage` global (it warns "localStorage is not available
 * because --localstorage-file was not provided" and answers `undefined` without the flag), and
 * vitest's jsdom environment merges the Node globals into the test's `window` — so
 * `window.localStorage` can be `undefined` there even though jsdom itself implements the real
 * thing (and every real browser does). The store and the persistence facade both access
 * localStorage defensively (try/catch, "a browser that refuses localStorage"), so the app code is
 * unaffected; the tests that assert on the stored settings install this Map-based shim instead.
 *
 * Import `ensureLocalStorageShim()` at the top of a test's `beforeEach` (or at module scope) and
 * the window gains a working, per-test-clearable localStorage when it has none.
 */

/** Installs the shim when `window.localStorage` is missing; a no-op otherwise (real browsers and
 *  a fixed Node keep their own implementation). */
export function ensureLocalStorageShim(): void {
  if (typeof window === 'undefined') {
    return;
  }
  let existing: Storage | undefined;
  try {
    existing = window.localStorage;
  } catch {
    existing = undefined;
  }
  if (existing !== undefined) {
    return;
  }
  const areas = new Map<string, string>();
  const shim: Storage = {
    get length() {
      return areas.size;
    },
    key(index: number): string | null {
      return [...areas.keys()][index] ?? null;
    },
    getItem(key: string): string | null {
      return areas.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      areas.set(key, String(value));
    },
    removeItem(key: string): void {
      areas.delete(key);
    },
    clear(): void {
      areas.clear();
    },
  };
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    enumerable: true,
    value: shim,
  });
}
