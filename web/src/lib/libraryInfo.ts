/**
 * The compiled-in library identity (task C9 part 2, workbench spec section 8 F-SHOWCASE: the
 * "About this library" page states the version compiled into the app, from the build).
 *
 * Same shape as `lib/rules.ts`: one cached fetch per page life (the version is static for the
 * wasm module's lifetime), a failure is NOT cached — a retry on the next render is the honest
 * behaviour.
 */

import { supervisor } from '../state/store';
import { libraryInfoResultSchema } from '../protocol/messages';

let pending: Promise<string> | null = null;

/** The version of `biodivine-lib-sbml` compiled into the wasm module (the `read.libraryInfo`
 *  message; the worker reads it from the module's build-time constant, which `wasm/build.rs`
 *  derived from `Cargo.lock` — never a hardcoded string in the UI). */
export function fetchLibraryVersion(): Promise<string> {
  if (pending === null) {
    pending = (async () => {
      const result = await supervisor.request({ requestId: '', type: 'read.libraryInfo' });
      if (!result.ok) {
        pending = null; // do not cache the failure
        throw new Error(result.error.message);
      }
      // The protocol validates the shape at the boundary; re-parse here so the cached value is
      // the typed one (spec section 10.3: no unchecked casts of worker responses).
      return libraryInfoResultSchema.parse(result.result).libraryVersion;
    })();
  }
  return pending;
}

/** Test seam: forgets the cached promise (the module-level cache outlives a vitest test). */
export function resetLibraryInfoCache(): void {
  pending = null;
}
