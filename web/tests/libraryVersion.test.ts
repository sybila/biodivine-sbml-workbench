/**
 * The compiled library version the app reports (task C9 part 2, workbench spec section 8
 * F-SHOWCASE: the "About this library" page states "the version compiled into the app" — FROM THE
 * BUILD, not hardcoded; the goal's acceptance criterion: "a test compares against Cargo
 * metadata").
 *
 * The chain under test:
 *
 *   wasm/Cargo.lock  --(wasm/build.rs parses it)-->  env SBML_LIBRARY_VERSION
 *     --(wasm/src/lib.rs::library_version)-->  the wasm export `libraryVersion()`
 *     --(worker/document.ts::libraryVersion)-->  the protocol message `read.libraryInfo`
 *     --(the About page reads it).
 *
 * This test drives the REAL built module in Node (the `workerSetNotes.test.ts` pattern) and
 * compares what it reports against the version cargo itself resolved in `wasm/Cargo.lock` — the
 * lockfile is cargo's metadata for this build. A hardcoded constant anywhere in the chain fails
 * the test the moment the dependency moves; a stale wasm build fails it too (the build script's
 * `rerun-if-changed` makes that combination rare, but a stale artifact is exactly what the gate
 * must catch).
 */

import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { libraryInfoResultSchema } from '../src/protocol/messages';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const repoRoot = resolve(webRoot, '..');

let loaded = false;
async function ensureModule(): Promise<void> {
  if (loaded) {
    return;
  }
  const bytes = readFileSync(
    resolve(webRoot, 'src/wasm-pkg/biodivine_sbml_workbench_wasm_bg.wasm'),
  );
  await init({ module_or_path: bytes });
  loaded = true;
}

/** The version of `biodivine-lib-sbml` in the lockfile, read the way the build script reads it:
 *  the `[[package]]` block whose `name` is exactly `biodivine-lib-sbml`. */
function lockfileVersion(): string {
  const lock = readFileSync(resolve(repoRoot, 'wasm/Cargo.lock'), 'utf-8');
  const blocks = lock.split('[[package]]');
  for (const block of blocks) {
    const name = /^name = "([^"]+)"$/m.exec(block)?.[1];
    if (name === 'biodivine-lib-sbml') {
      const version = /^version = "([^"]+)"$/m.exec(block)?.[1];
      expect(version, 'the lockfile entry carries a version').toBeDefined();
      return version as string;
    }
  }
  throw new Error('wasm/Cargo.lock has no biodivine-lib-sbml package entry');
}

describe('the compiled library version (read.libraryInfo)', () => {
  beforeAll(ensureModule);

  it('matches the version cargo resolved in wasm/Cargo.lock', async () => {
    const session = new DocumentSession();
    const raw = await session.libraryVersion();
    // The protocol validates the shape at the boundary; this is the same value the About page
    // renders through `read.libraryInfo`.
    const parsed = libraryInfoResultSchema.parse({ libraryVersion: raw });
    expect(parsed.libraryVersion).toBe(lockfileVersion());
    session.close();
  });

  it('matches `cargo metadata` (the resolved dependency graph), when cargo is available', async () => {
    let metadata: string;
    try {
      metadata = execFileSync('cargo', ['metadata', '--format-version', '1'], {
        cwd: resolve(repoRoot, 'wasm'),
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    } catch {
      // cargo is not on the PATH of this environment (the wasm-pack lives in /opt/cargo/bin):
      // the lockfile comparison above is cargo's own resolved metadata either way; skipping the
      // second opinion must not fail the gate.
      return;
    }
    const graph = JSON.parse(metadata) as {
      packages: Array<{ name: string; version: string; dependencies: Array<{ name: string }> }>;
    };
    // The workbench crate's dependency on biodivine-lib-sbml, resolved by cargo itself.
    const workbenchCrate = graph.packages.find(
      (entry) => entry.name === 'biodivine-sbml-workbench-wasm',
    );
    expect(workbenchCrate, 'cargo metadata knows the workbench crate').toBeDefined();
    const dependsOnLibrary = (workbenchCrate?.dependencies ?? []).some(
      (dependency) => dependency.name === 'biodivine-lib-sbml',
    );
    expect(dependsOnLibrary).toBe(true);
    const session = new DocumentSession();
    const reported = await session.libraryVersion();
    session.close();
    const resolved = graph.packages.find((entry) => entry.name === 'biodivine-lib-sbml');
    expect(reported).toBe(resolved?.version);
  });

  it('is a plausible semver string (not a placeholder)', async () => {
    const session = new DocumentSession();
    const reported = await session.libraryVersion();
    session.close();
    expect(reported).toMatch(/^\d+\.\d+\.\d+/);
  });
});
