/**
 * The "open everything" sweep. It enumerates — at RUNTIME, never from a hardcoded list — every
 * `.xml`/`.sbml` fixture of the library's `test-inputs/` directory AND every bundled example of
 * `web/public/examples/`, and puts each one through the app's exact read path:
 *
 *   `DocumentSession.open()` → `summary()` → `outline()` (the browse read) → `validate()` →
 *   `serialize()` → re-read → re-validate (the count must hold) → `close()`.
 *
 * What counts as a failure (the app promises to open, browse and validate any model the library
 * reads):
 *
 *  - a **wasm trap** (an unreachable/abort/panic out of the module) is a HARD failure — no model
 *    the library reads may trap;
 *  - any other error (a parse rejection, a read failure, a round-trip count mismatch) is a
 *    finding, and the test fails, naming the fixture and the cause, until it is fixed or given a
 *    written exclusion (the `EXCLUSIONS` map below, with a one-line reason per entry).
 *
 * Validation issues are not failures: they are the library's checks reporting on the document.
 *
 * Console errors are not observable in this Node-side run; the browser-side half of the sweep is
 * the gallery sweep of `e2e/opening.spec.ts`, which fails on any console error.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeAll } from 'vitest';
import init, * as sbml from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { libraryTestInput } from '../scripts/libraryCheckout';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const TEST_INPUTS = libraryTestInput();
const EXAMPLES = resolve(webRoot, 'public/examples');

/** The fix/defer decisions for sweep failures (empty unless a fixture breaks). One entry per
 *  excluded fixture: the path relative to its sweep root and the one-line reason. An entry here
 *  keeps the fixture's finding from failing the test — the decision must be
 *  written here, not silent. */
const EXCLUSIONS: Record<string, string> = {};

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

/** Every `.xml`/`.sbml` file under `dir`, recursively, sorted by path relative to `dir`. */
function enumerate(dir: string): string[] {
  const out: string[] = [];
  const walk = (current: string): void => {
    for (const entry of readdirSync(current).sort()) {
      const full = join(current, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
      } else if (/\.(xml|sbml)$/i.test(entry)) {
        out.push(full);
      }
    }
  };
  walk(dir);
  return out.sort();
}

/** A wasm trap leaves the module instance unusable; anything else is a normal error
 *  the failure model can carry. */
function isTrap(message: string): boolean {
  return /unreachable|out of bounds linear memory|linear memory access out of bounds|panic|runtime uncaught|abort/i.test(
    message,
  );
}

interface FixtureResult {
  /** Path relative to the sweep root (`test-inputs` or `public/examples`). */
  path: string;
  origin: 'test-inputs' | 'bundled example';
  level: string;
  version: string;
  /** Total objects counted by the structural walk (the browse read). */
  objects: number;
  groups: number;
  issues: number;
  severity: string;
  roundTrip: 'same count' | 'MISMATCH' | 'not run';
  status: 'pass' | 'trap' | 'finding';
  detail: string;
}

// The sweep body is async (DocumentSession.open is async).
async function sweepOneAsync(
  file: string,
  origin: FixtureResult['origin'],
): Promise<FixtureResult> {
  const root = origin === 'test-inputs' ? TEST_INPUTS : EXAMPLES;
  const row: FixtureResult = {
    path: relative(root, file),
    origin,
    level: '—',
    version: '—',
    objects: 0,
    groups: 0,
    issues: 0,
    severity: '—',
    roundTrip: 'not run',
    status: 'pass',
    detail: '',
  };
  const session = new DocumentSession();
  try {
    const text = readFileSync(file, 'utf8');
    await session.open(text);
    const summary = session.summary();
    row.level = summary.level === null ? '—' : String(summary.level);
    row.version = summary.version === null ? '—' : String(summary.version);
    const outline = await session.outline();
    row.groups = outline.groups.length;
    row.objects = outline.groups.reduce((sum, group) => sum + group.count, 0);
    const issues = session.validate();
    row.issues = issues.length;
    const bySeverity: Record<string, number> = {};
    for (const issue of issues) {
      bySeverity[issue.severity] = (bySeverity[issue.severity] ?? 0) + 1;
    }
    row.severity =
      Object.keys(bySeverity).length === 0
        ? '0'
        : Object.entries(bySeverity)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([severity, count]) => `${count} ${severity}`)
            .join(', ');
    // The round trip: the serialization must re-read and re-validate to the same count (the
    // property the snapshot-based undo history relies on, checked read-only).
    const serialised = session.serialize();
    const reRead = sbml.SbmlDocument.read(serialised);
    try {
      const again = reRead.validate();
      row.roundTrip = again.length === issues.length ? 'same count' : 'MISMATCH';
      if (again.length !== issues.length) {
        row.status = 'finding';
        row.detail = `re-validation count ${again.length} != ${issues.length}`;
      }
      for (const issue of again) {
        issue.element().free();
        issue.free();
      }
    } finally {
      reRead.free();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (isTrap(message)) {
      row.status = 'trap';
      row.detail = `wasm trap: ${message}`;
    } else {
      row.status = 'finding';
      row.detail = message;
    }
  } finally {
    session.close();
  }
  return row;
}

describe('the open-everything sweep', () => {
  beforeAll(ensureModule);

  it('opens, browses, validates and round-trips every fixture of test-inputs and the bundled examples', async () => {
    const testInputs = enumerate(TEST_INPUTS);
    const examples = enumerate(EXAMPLES);
    // The enumeration must be real (guard against a silently empty directory walk).
    expect(testInputs.length, 'test-inputs enumeration found nothing').toBeGreaterThan(0);
    expect(examples.length, 'public/examples enumeration found nothing').toBeGreaterThan(0);
    // Sanity: the two reference models are in the enumeration.
    expect(testInputs.map((f) => relative(TEST_INPUTS, f))).toContain(
      'cholesterol_metabolism_and_atherosclerosis.xml',
    );
    expect(examples.map((f) => relative(EXAMPLES, f))).toContain('Mukandavire2020.xml');

    const rows: FixtureResult[] = [];
    for (const file of testInputs) {
      rows.push(await sweepOneAsync(file, 'test-inputs'));
    }
    for (const file of examples) {
      rows.push(await sweepOneAsync(file, 'bundled example'));
    }

    const traps = rows.filter((r) => r.status === 'trap');
    const findings = rows.filter(
      (r) =>
        r.status === 'finding' &&
        EXCLUSIONS[`${r.origin === 'test-inputs' ? 'test-inputs' : 'example'}/${r.path}`] ===
          undefined,
    );
    expect(
      traps.map((r) => `${r.path}: ${r.detail}`),
      'wasm traps (no document the library reads may trap)',
    ).toEqual([]);
    expect(
      findings.map((r) => `${r.path}: ${r.detail}`),
      'unexplained findings — fix, or record a fix/defer decision with a reason in EXCLUSIONS',
    ).toEqual([]);
    const passWithoutRoundTrip = rows.filter(
      (r) => r.status === 'pass' && r.roundTrip === 'not run',
    );
    expect(
      passWithoutRoundTrip.map((r) => r.path),
      'a passing fixture must have had its round trip run',
    ).toEqual([]);
  }, 600_000);
});
