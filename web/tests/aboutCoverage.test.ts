/**
 * The rule-table coverage derivation the About page shows (task C9 part 2, workbench spec
 * section 8 F-SHOWCASE: "package coverage numbers taken from the rule table" — RUNTIME-derived,
 * the advisor's condition: the numbers come from `rules()` at runtime with the GB3 package
 * buckets, never from a hardcoded list).
 *
 * The About page renders `groupRulesByPackage(fetchRules())` — the same function and the same
 * rule table the overview's coverage box uses. This test drives the REAL built module in Node
 * (the `libraryVersion.test.ts` pattern) through that very function, and pins the facts the page
 * asserts:
 *
 *  - the per-package counts SUM to the total rule count (the page prints both; they must agree);
 *  - the GB3 buckets are present (`core` and `lint` — the lint bucket is not a package, the page
 *    says "grouped by the package they belong to" and the lint entry is honest about it);
 *  - the grouping is deterministic (sorted by count, then name — the render order is stable).
 */

// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { groupRulesByPackage } from '../src/lib/rules';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');

let session: DocumentSession;

beforeAll(async () => {
  const bytes = readFileSync(
    resolve(webRoot, 'src/wasm-pkg/biodivine_sbml_workbench_wasm_bg.wasm'),
  );
  await init({ module_or_path: bytes });
  session = new DocumentSession();
});

describe('the About page coverage numbers (runtime rule table)', () => {
  it('the per-package counts sum to the total rule count', async () => {
    // `DocumentSession.rules()` already answers the protocol's plain records (it converts the
    // wasm class instances and frees them — read-convert-drop, spec section 5.1 rule 6).
    const rules = await session.rules();
    expect(rules.length).toBeGreaterThan(0);
    const grouped = groupRulesByPackage(rules);
    const sum = grouped.reduce((total, entry) => total + entry.count, 0);
    expect(sum).toBe(rules.length);
  });

  it('carries the GB3 buckets: core and lint (a lint states no package)', async () => {
    const rules = await session.rules();
    const grouped = groupRulesByPackage(rules);
    const names = grouped.map((entry) => entry.packageName);
    expect(names).toContain('core');
    expect(names).toContain('lint');
    // Every typed package the library models contributes its bucket (the GC3 list).
    for (const pkg of ['qual', 'fbc', 'layout', 'groups', 'comp']) {
      expect(names, `the ${pkg} package has a bucket`).toContain(pkg);
    }
  });

  it('groups deterministically: by count, then name', async () => {
    const rules = await session.rules();
    const grouped = groupRulesByPackage(rules);
    for (let i = 1; i < grouped.length; i += 1) {
      const previous = grouped[i - 1]!;
      const current = grouped[i]!;
      const ordered =
        previous.count > current.count ||
        (previous.count === current.count &&
          previous.packageName.localeCompare(current.packageName) <= 0);
      expect(ordered, `${previous.packageName} before ${current.packageName}`).toBe(true);
    }
  });
});
