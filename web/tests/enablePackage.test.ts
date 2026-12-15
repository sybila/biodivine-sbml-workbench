// @vitest-environment node
/**
 * The enable-package transactions (task C8 part 2 acceptance criterion 3; workbench spec section
 * 8 F-EDIT "Enable package", the library helper of task B3's finding B3-1).
 *
 * The advisor's condition, made explicit — a PARAMETERISED test over ALL TEN typed packages:
 *
 *  1. the serialised root's `required` value: the five packages whose rule REQUIRES `"true"`
 *     (arrays-10203, comp-20212, distrib-20103, dyn-10203, multi-20103) get `"true"` whatever
 *     the request says — `activate_package`'s default `"false"` would fail exactly those five
 *     rules; the two packages whose rule REQUIRES `"false"` (groups-20103, req-10103 — task C8
 *     part 2's correction of B3-1, API-FINDINGS C8B-1) get `"false"` whatever is requested;
 *     qual, fbc and layout carry no value rule and honour the request, defaulting to `"false"`;
 *  2. validating blank+enabled introduces NO new declaration or reference issues. The eight
 *     packages that add no content rule to the blank document report the blank document's own
 *     clean report (0 issues); `fbc` and `multi` report exactly their package CONTENT rules on
 *     the blank document's existing objects (fbc-20209: the model lacks `fbc:strict`;
 *     multi-20303: the compartment lacks `multi:isType`) plus their not-validated notes — the
 *     honest consequence of declaring a package, pinned here so it can never change silently
 *     (the dialog warns about exactly this);
 *  3. the transaction discipline: history +1, undo restores the pre-enable serialisation
 *     BYTE-IDENTICALLY, a second enable with the same values is a clean no-op (no history entry),
 *     and an untyped package (render) is refused with the honest reason.
 *
 * The e2e (`e2e/packageViewsC8b.spec.ts`) drives the full flow on the UI: blank document →
 * enable → the package's types become visible → undo → they disappear again.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');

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

/** The conventional prefix and the `required` policy of each of the ten typed packages (the
 *  helper's own table, `wasm/src/edit.rs::package_policy` — mirrored here so the test pins the
 *  contract, not the implementation; the policy is derived from the library's value rules in
 *  `src/constants/package_value_rules.rs`). */
const PACKAGES: Array<{
  name: string;
  prefix: string;
  requiredPolicy: 'true' | 'false' | 'either';
  requiredRule: string | null;
}> = [
  { name: 'qual', prefix: 'qual', requiredPolicy: 'either', requiredRule: null },
  { name: 'fbc', prefix: 'fbc', requiredPolicy: 'either', requiredRule: null },
  { name: 'comp', prefix: 'comp', requiredPolicy: 'true', requiredRule: 'comp-20212' },
  { name: 'layout', prefix: 'layout', requiredPolicy: 'either', requiredRule: null },
  { name: 'groups', prefix: 'groups', requiredPolicy: 'false', requiredRule: 'groups-20103' },
  { name: 'multi', prefix: 'multi', requiredPolicy: 'true', requiredRule: 'multi-20103' },
  { name: 'distrib', prefix: 'distrib', requiredPolicy: 'true', requiredRule: 'distrib-20103' },
  { name: 'arrays', prefix: 'arrays', requiredPolicy: 'true', requiredRule: 'arrays-10203' },
  { name: 'dyn', prefix: 'dyn', requiredPolicy: 'true', requiredRule: 'dyn-10203' },
  { name: 'req', prefix: 'req', requiredPolicy: 'false', requiredRule: 'req-10103' },
];

/** The package CONTENT rules a blank+enabled document reports (the honest consequence of
 *  declaring: the package's rules now apply to the existing objects). `fbc` needs `fbc:strict`
 *  on the model; `multi` needs `multi:isType` on every compartment. Their not-validated notes
 *  ride along. Every other package adds no content rule to a blank document. */
const CONTENT_RULES: Record<string, string[]> = {
  fbc: ['fbc-20209', 'not-validated'],
  multi: ['multi-20303', 'not-validated'],
};

async function blankSession(): Promise<{ session: DocumentSession; baseline: string }> {
  await ensureModule();
  const wasm = await import('../src/wasm-pkg/biodivine_sbml_workbench_wasm.js');
  const baseline = wasm.createBlankModelXml();
  const session = new DocumentSession();
  await session.open(baseline);
  return { session, baseline };
}

function rootRequired(xml: string, prefix: string): string | null {
  const match = new RegExp(`${prefix}:required="([^"]*)"`).exec(xml);
  return match === null ? null : (match[1] ?? null);
}

function declaresNamespace(xml: string, prefix: string): string | null {
  const match = new RegExp(`xmlns:${prefix}="([^"]*)"`).exec(xml);
  return match === null ? null : (match[1] ?? null);
}

describe('enable-package over all ten typed packages (task GC8B)', () => {
  beforeAll(ensureModule);

  for (const entry of PACKAGES) {
    it(`${entry.name}: declares the prefix, writes the policy's required value, adds no declaration/reference issue`, async () => {
      const { session } = await blankSession();
      // The blank document's own report is clean (the workerEdits pin).
      const before = session.validate();
      expect(before).toHaveLength(0);

      const result = await session.enablePackage(entry.name);
      expect(result.path).toBe(null);
      const xml = session.serialize();

      // 1. The declaration and the required value.
      const url = declaresNamespace(xml, entry.prefix);
      expect(url, `${entry.name} is not declared`).not.toBeNull();
      expect(url).toContain('sbml.org');
      const expected =
        entry.requiredPolicy === 'true'
          ? 'true'
          : entry.requiredPolicy === 'false'
            ? 'false'
            : 'false';
      expect(rootRequired(xml, entry.prefix), `${entry.name}:required`).toBe(expected);

      // 2. The validation report: no declaration or reference issues. The eight packages that
      //    add no content rule stay clean; fbc and multi report exactly their content rules
      //    (pinned, never silent).
      const after = session.validate();
      const expectedRules = CONTENT_RULES[entry.name] ?? [];
      const actualRules = [...new Set(after.map((issue) => issue.rule))].sort();
      expect(actualRules, `${entry.name} issue rules`).toEqual([...expectedRules].sort());
      // The not-validated notes accompany a content-rule report and nothing else.
      for (const issue of after) {
        expect(expectedRules).toContain(issue.rule);
      }
    });
  }

  it('the three no-value-rule packages honour required=true (a valid either-value result)', async () => {
    for (const entry of PACKAGES.filter((candidate) => candidate.requiredPolicy === 'either')) {
      const { session } = await blankSession();
      await session.enablePackage(entry.name, true);
      const xml = session.serialize();
      expect(rootRequired(xml, entry.prefix), `${entry.name}:required=true honoured`).toBe('true');
      // required="true" is valid for these packages: the report stays at the content rules.
      const after = session.validate();
      const expectedRules = CONTENT_RULES[entry.name] ?? [];
      const actualRules = [...new Set(after.map((issue) => issue.rule))].sort();
      expect(actualRules).toEqual([...expectedRules].sort());
    }
  });

  it('the rule-locked packages enforce their rule whatever is requested', async () => {
    for (const entry of PACKAGES.filter((candidate) => candidate.requiredPolicy !== 'either')) {
      const expected = entry.requiredPolicy === 'true' ? 'true' : 'false';
      // Ask for the OPPOSITE of the rule's value: the helper enforces the rule, not the request.
      const asked = entry.requiredPolicy === 'true' ? false : true;
      const { session } = await blankSession();
      await session.enablePackage(entry.name, asked);
      const xml = session.serialize();
      expect(
        rootRequired(xml, entry.prefix),
        `${entry.name} stays "${expected}" whatever is asked`,
      ).toBe(expected);
      const after = session.validate();
      const expectedRules = CONTENT_RULES[entry.name] ?? [];
      const actualRules = [...new Set(after.map((issue) => issue.rule))].sort();
      expect(actualRules).toEqual([...expectedRules].sort());
    }
  });

  it('ONE undoable transaction: history +1, undo restores the pre-enable serialisation byte-identically', async () => {
    const { session, baseline } = await blankSession();
    const depthBefore = (await session.historyState()).depth;

    const result = await session.enablePackage('qual');
    expect(result.canUndo).toBe(true);
    expect(result.historyDepth).toBe(depthBefore + 1);

    const undo = await session.undo();
    expect(session.serialize()).toBe(baseline);
    expect(undo.canUndo).toBe(false);
    // The declaration scan's source is gone with the undo: the root no longer declares qual.
    expect(declaresNamespace(session.serialize(), 'qual')).toBeNull();
  });

  it('enabling an already-declared package with the same values is a clean no-op', async () => {
    const { session } = await blankSession();
    const first = await session.enablePackage('qual');
    const revisionAfterFirst = first.revision;
    const depthAfterFirst = first.historyDepth;

    const second = await session.enablePackage('qual');
    expect(second.revision).toBe(revisionAfterFirst);
    expect(second.historyDepth).toBe(depthAfterFirst);
  });

  it('an untyped package (render) is refused with the honest reason; an unknown name likewise', async () => {
    const { session } = await blankSession();
    // The helper refuses an untyped package with an `invalidRequest` (the worker maps the
    // helper's SbmlEditError onto the protocol's InvalidRequest).
    await expect(session.enablePackage('render')).rejects.toThrow(/not one of the ten packages/);
    await expect(session.enablePackage('spatial')).rejects.toThrow(/not one of the ten packages/);
    await expect(session.enablePackage('nonexistent')).rejects.toThrow(
      /not one of the ten packages/,
    );
    // The refusal wrote nothing: the document is untouched.
    const state = await session.historyState();
    expect(state.canUndo).toBe(false);
  });
});
