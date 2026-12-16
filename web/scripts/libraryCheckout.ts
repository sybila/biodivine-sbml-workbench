/**
 * Locates the source of the `biodivine-lib-sbml` release the wasm crate is built from.
 *
 * Several tests compare the workbench with the library itself: they open every fixture of the
 * library's `test-inputs/`, or check a table of the workbench against the library's source. The
 * wasm crate takes the library from a git tag, and cargo checks that tag out in full, fixtures
 * included, so `cargo metadata` names a directory that holds exactly the pinned release. With a
 * temporary `path` dependency, the same call names the local checkout instead.
 */

import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const wasmCrate = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', 'wasm');

let cached: string | undefined;

/** The root directory of the `biodivine-lib-sbml` package the wasm crate resolves. */
export function libraryRoot(): string {
  if (cached !== undefined) {
    return cached;
  }
  const metadata = execFileSync('cargo', ['metadata', '--format-version', '1'], {
    cwd: wasmCrate,
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'inherit'],
    maxBuffer: 64 * 1024 * 1024,
  });
  const graph = JSON.parse(metadata) as {
    packages: Array<{ name: string; manifest_path: string }>;
  };
  const library = graph.packages.find((entry) => entry.name === 'biodivine-lib-sbml');
  if (library === undefined) {
    throw new Error('cargo metadata of wasm/ does not list biodivine-lib-sbml');
  }
  cached = dirname(library.manifest_path);
  return cached;
}

/** A path inside the library's `test-inputs/` directory. */
export function libraryTestInput(...segments: string[]): string {
  return resolve(libraryRoot(), 'test-inputs', ...segments);
}
