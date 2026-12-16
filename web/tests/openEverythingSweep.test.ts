/**
 * The M1 "open everything" sweep (milestone report, SPEC §9.4; early-warning for the M3
 * definition-of-done sweep). It enumerates — at RUNTIME, never from a hardcoded list — every
 * `.xml`/`.sbml` fixture of the library's `test-inputs/` directory AND every bundled example of
 * `web/public/examples/`, and puts each one through the app's exact read path:
 *
 *   `DocumentSession.open()` → `summary()` → `outline()` (the browse read) → `validate()` →
 *   `serialize()` → re-read → re-validate (the count must hold) → `close()`.
 *
 * What counts as a failure (SPEC §8 F-OPEN + what M1 promises: open, browse, validate,
 * read-only):
 *
 *  - a **wasm trap** (an unreachable/abort/panic out of the module) is a HARD failure — M1
 *    promises no trap on any model the library reads;
 *  - any other error (a parse rejection, a read failure, a round-trip count mismatch) is
 *    recorded in the artifact as a finding with its cause, and the test FAILS until a fix or a
 *    written exclusion (the `EXCLUSIONS` map below, with a one-line reason per entry) is
 *    recorded — the advisor's condition: every sweep failure gets an explicit fix/defer
 *    decision with a reason in the sweep artifact.
 *
 * Validation ISSUES are not failures: they are the library's checks reporting on the document
 * (SPEC §8 F-VALIDATE's honesty rails). Issues found ≠ app breakage.
 *
 * The sweep writes the committed per-fixture artifact `docs/m1-sweep-results.md` (deterministic
 * content — no timestamps, no timings — so `scripts/verify.sh` never dirties the tree and the
 * M3 DoD sweep can diff against it). Console-error status is NOT observable in this Node-side
 * run (no DOM); the UI-side half of the sweep is the e2e gallery sweep
 * (`e2e/opening.spec.ts`, strict console-error assertion, gate 6 of `scripts/verify.sh`) over
 * the bundled examples — the artifact states the mechanism, and the latest result is recorded
 * in `docs/PROGRESS.md`.
 */

import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeAll } from 'vitest';
import init, * as sbml from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { libraryTestInput } from '../scripts/libraryCheckout';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const repoRoot = resolve(webRoot, '..');
const TEST_INPUTS = libraryTestInput();
const EXAMPLES = resolve(webRoot, 'public/examples');
const ARTIFACT = resolve(repoRoot, 'docs/m1-sweep-results.md');

/** The fix/defer decisions for sweep failures (empty unless a fixture breaks). One entry per
 *  excluded fixture: the path relative to its sweep root and the one-line reason. An entry here
 *  marks the row `deferred` in the artifact instead of failing the gate — the decision must be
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

/** A wasm trap leaves the module instance unusable (SPEC §4.5); anything else is a normal error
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
    // The round trip: the serialisation must re-read and re-validate to the same count (the
    // history/snapshot property of SPEC §4.6, checked read-only).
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

function renderArtifact(rows: readonly FixtureResult[]): string {
  const lines: string[] = [];
  lines.push('# M1 open-everything sweep results');
  lines.push('');
  lines.push(
    'Generated by `web/tests/openEverythingSweep.test.ts` (deterministic content — re-running the',
  );
  lines.push(
    'test rewrites this file byte-identically while the fixtures and the module are unchanged).',
  );
  lines.push('');
  lines.push('## Method');
  lines.push('');
  lines.push(
    "- **Enumeration** — every `.xml`/`.sbml` file under the library's `test-inputs/` directory",
  );
  lines.push(
    '  and under `web/public/examples/`, discovered at runtime (never a hardcoded list); sorted by',
  );
  lines.push('  path. Fixtures added to the library join the sweep automatically.');
  lines.push(
    "- **Per fixture** — the app's exact read path through `DocumentSession` (the worker's",
  );
  lines.push(
    '  document owner): `open()` → `summary()` → `outline()` (the browse read) → `validate()` →',
  );
  lines.push(
    '  `serialize()` → re-read → re-validate (count must hold) → `close()`. A **wasm trap** is a',
  );
  lines.push(
    '  hard failure; any other error is a finding with its cause; a fix/defer decision is',
  );
  lines.push(
    "  recorded in the test's `EXCLUSIONS` map (empty unless a fixture breaks). Validation",
  );
  lines.push(
    "  ISSUES are the library's checks reporting on the document, not app breakage (SPEC §8",
  );
  lines.push("  F-VALIDATE's honesty rails).");
  lines.push(
    '- **Console errors** — not observable in a Node-side run (no DOM). The UI-side half of the',
  );
  lines.push(
    '  sweep is the e2e gallery sweep (`e2e/opening.spec.ts`: every bundled example opened in the',
  );
  lines.push(
    '  real app with a strict console-error assertion), part of gate 6 of `scripts/verify.sh`;',
  );
  lines.push('  the latest result is recorded in `docs/PROGRESS.md` (GM1 section).');
  lines.push('');
  const counts = {
    total: rows.length,
    pass: rows.filter((r) => r.status === 'pass').length,
    trap: rows.filter((r) => r.status === 'trap').length,
    finding: rows.filter((r) => r.status === 'finding').length,
  };
  lines.push('## Summary');
  lines.push('');
  lines.push(
    `- fixtures enumerated: **${counts.total}** (test-inputs: ${rows.filter((r) => r.origin === 'test-inputs').length}, bundled examples: ${rows.filter((r) => r.origin === 'bundled example').length})`,
  );
  lines.push(
    `- pass: **${counts.pass}**, traps: **${counts.trap}**, findings: **${counts.finding}**`,
  );
  lines.push('');
  lines.push('## Per-fixture results');
  lines.push('');
  lines.push(
    '| Fixture | Origin | Level/version | Objects (groups) | Issues (by severity) | Round trip | Verdict | Detail / decision |',
  );
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const row of rows) {
    const exclusion =
      EXCLUSIONS[`${row.origin === 'test-inputs' ? 'test-inputs' : 'example'}/${row.path}`];
    const verdict =
      row.status === 'pass'
        ? 'pass'
        : exclusion !== undefined
          ? `deferred — ${exclusion}`
          : row.status === 'trap'
            ? 'TRAP — hard failure'
            : 'finding';
    const detail =
      row.status === 'pass' ? row.detail || '—' : exclusion !== undefined ? exclusion : row.detail;
    lines.push(
      `| \`${row.path}\` | ${row.origin} | L${row.level}V${row.version} | ${row.objects} (${row.groups}) | ${row.issues}${row.severity === '—' ? '' : ` (${row.severity})`} | ${row.roundTrip} | ${verdict} | ${detail === '' ? '—' : detail.replace(/\|/g, '\\|')} |`,
    );
  }
  lines.push('');
  lines.push(
    'The M3 definition-of-done sweep (SPEC §12) re-runs this test and diffs this artifact; a',
  );
  lines.push(
    'new fixture that changes a row is a change to review, a trap or an unexplained finding is a',
  );
  lines.push('regression.');
  lines.push('');
  return lines.join('\n');
}

describe('the M1 open-everything sweep (SPEC §9.4 milestone evidence)', () => {
  beforeAll(ensureModule);

  it('opens, browses, validates and round-trips every fixture of test-inputs and the bundled examples, and writes docs/m1-sweep-results.md', async () => {
    const testInputs = enumerate(TEST_INPUTS);
    const examples = enumerate(EXAMPLES);
    // The enumeration must be real (guard against a silently empty directory walk).
    expect(testInputs.length, 'test-inputs enumeration found nothing').toBeGreaterThan(0);
    expect(examples.length, 'public/examples enumeration found nothing').toBeGreaterThan(0);
    // Sanity: the two models the whole M1 record is built on are in the enumeration.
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

    writeFileSync(ARTIFACT, renderArtifact(rows));

    const traps = rows.filter((r) => r.status === 'trap');
    const findings = rows.filter(
      (r) =>
        r.status === 'finding' &&
        EXCLUSIONS[`${r.origin === 'test-inputs' ? 'test-inputs' : 'example'}/${r.path}`] ===
          undefined,
    );
    expect(
      traps.map((r) => `${r.path}: ${r.detail}`),
      'wasm traps — M1 promises none (SPEC §4.5, §12)',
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
