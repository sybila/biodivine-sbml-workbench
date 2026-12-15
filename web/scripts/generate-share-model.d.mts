/**
 * The type declaration of the deterministic share-model generator (task C10.1.2) — the e2e
 * imports it under `tsc -p tsconfig.json` (which covers `e2e/`), so the `.mjs` module needs
 * this declaration to typecheck. The implementation documents itself in its own header.
 */

export interface ShareModelOptions {
  /** The mulberry32 PRNG seed (fixed by default: the e2e pins the byte size). */
  seed?: number;
  /** Characters per species name (fixed at 180). */
  nameLen?: number;
  /** The number of species — the size knob (1410 lands just under the 200 KB gzip threshold). */
  species?: number;
}

export function generateShareModel(options?: ShareModelOptions): string;
