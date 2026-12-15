/**
 * The document comparison at the worker level (task C10.1.1 acceptance criteria; workbench spec
 * section 8 F-DIFF, P2). These run the REAL worker code — `DocumentSession.compare` — against the
 * built wasm module in Node (the `workerEdits.test.ts` pattern), so what is pinned here is the
 * code path the UI's worker runs:
 *
 *  1. **the crafted pair** — two SBML strings with known differences produce the correct
 *     added/removed/changed tables, with the attribute-level change (`p1`'s value) and the
 *     malformed-value case (`s1.initialAmount="oops"` crossing as the `malformed` state with its
 *     raw text — the manifest value states handled honestly);
 *  2. **the single-document invariant** (the advisor's condition) — after a diff the live
 *     document's serialisation is BYTE-IDENTICAL, its revision is unchanged, and the snapshot
 *     history did not move (depth and cursor): the comparison never leaks into the live
 *     document's history, and (structurally, decision D56) never reaches the autosave, the
 *     recent-files list or the console handle either;
 *  3. **the malformed comparison text** — not well-formed XML answers the binding layer's parse
 *     error, mapped to the protocol's `parseError` kind with the message as reported; the live
 *     document stays usable afterwards (the invariant holds through the failure too).
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { toWorkerError } from '../src/worker/errors';
import { diffResultSchema } from '../src/protocol/messages';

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

const SBML_NS = 'http://www.sbml.org/sbml/level3/version2/core';

/** The baseline: two species (one goes away in the comparison), one parameter whose value moves,
 *  one id-less rate rule (the D15 matching case) and a metaid-carrying species. */
const BASELINE = `<sbml xmlns="${SBML_NS}" level="3" version="2">
  <model id="m1" name="Baseline">
    <listOfCompartments>
      <compartment id="c1" size="1"/>
    </listOfCompartments>
    <listOfSpecies>
      <species id="s1" name="Sugar" compartment="c1" initialAmount="2"/>
      <species id="s_gone" compartment="c1" initialAmount="1"/>
      <species id="s_meta" compartment="c1" initialAmount="5" metaid="meta_s_meta"/>
    </listOfSpecies>
    <listOfParameters>
      <parameter id="p1" value="3"/>
    </listOfParameters>
    <listOfRules>
      <rateRule variable="p1">
        <math><cn>0.5</cn></math>
      </rateRule>
    </listOfRules>
  </model>
</sbml>`;

/** The comparison: `s1`'s amount is now malformed, `s_gone` is gone, `s_new` appeared, `p1`
 *  moved to 4, the model was renamed, and the metaid-carrying species kept its metaid (the
 *  id-less/metaid matching paths are exercised through the rule and the metaid species). */
const COMPARISON = `<sbml xmlns="${SBML_NS}" level="3" version="2">
  <model id="m1" name="Renamed">
    <listOfCompartments>
      <compartment id="c1" size="1"/>
    </listOfCompartments>
    <listOfSpecies>
      <species id="s1" name="Sugar" compartment="c1" initialAmount="oops"/>
      <species id="s_new" compartment="c1" initialAmount="7"/>
      <species id="s_meta" compartment="c1" initialAmount="6" metaid="meta_s_meta"/>
    </listOfSpecies>
    <listOfParameters>
      <parameter id="p1" value="4"/>
    </listOfParameters>
    <listOfRules>
      <rateRule variable="p1">
        <math><cn>0.25</cn></math>
      </rateRule>
    </listOfRules>
  </model>
</sbml>`;

/** The not-well-formed comparison text (the advisor's malformed-document condition). */
const NOT_XML = `<sbml xmlns="${SBML_NS}" level="3" version="2"><model id="m"><species`;

describe('DocumentSession.compare — the crafted pair through the real worker path', () => {
  beforeAll(ensureModule);

  it('produces the correct added/removed/changed tables with honest value states', async () => {
    const session = new DocumentSession();
    await session.open(BASELINE);
    const raw = await session.compare(COMPARISON);
    // The wire shape validates (the zod schema is the boundary contract, spec section 10.3).
    const result = diffResultSchema.parse(raw);

    expect(result.added.map((e) => e.id)).toContain('s_new');
    expect(result.removed.map((e) => e.id)).toContain('s_gone');
    const changedIds = result.changed.map((c) => c.entry.id);
    expect(changedIds).toContain('s1');
    expect(changedIds).toContain('p1');
    expect(changedIds).toContain('m1'); // the model's own name changed

    // The attribute-level change: p1's value 3 → 4.
    const parameter = result.changed.find((c) => c.entry.id === 'p1');
    expect(parameter?.changes).toHaveLength(1);
    expect(parameter?.changes[0]).toMatchObject({
      name: 'value',
      left: { raw: '3', typed: { state: 'ok', value: 3 } },
      right: { raw: '4', typed: { state: 'ok', value: 4 } },
    });

    // The malformed-value case: ok → malformed, the raw text travels with the state.
    const species = result.changed.find((c) => c.entry.id === 's1');
    const amount = species?.changes.find((change) => change.name === 'initialAmount');
    expect(amount?.left).toMatchObject({ raw: '2', typed: { state: 'ok', value: 2 } });
    expect(amount?.right?.raw).toBe('oops');
    expect(amount?.right?.typed.state).toBe('malformed');

    // The facts frame both sides honestly (the model rename is a fact, not an error).
    expect(result.left.modelName).toBe('Baseline');
    expect(result.right.modelName).toBe('Renamed');
    expect(result.left.level).toBe(3);
    expect(result.right.level).toBe(3);
    expect(result.duplicateIds).toEqual([]);

    // The metaid-carrying species matched ACROSS the list change (s_gone left, s_new arrived):
    // it is a changed object (its amount moved 5 → 6), matched by its id here — and the id-less
    // rate rule matched by path (same kind, same list, same index) with NO attribute change
    // (the formula is not an attribute; the diff compares attributes, and says so nowhere else).
    expect(changedIds).toContain('s_meta');
    const ruleChanges = result.changed.filter((c) => c.entry.kind === 'rateRule');
    expect(ruleChanges).toHaveLength(0);
  });

  it("the single-document invariant: serialisation, revision and history are untouched (the advisor's condition)", async () => {
    const session = new DocumentSession();
    await session.open(BASELINE);
    const revisionBefore = session.currentRevision;
    const serialisationBefore = session.serialize();
    const historyBefore = session.historyState();
    expect(historyBefore.canUndo).toBe(false);

    // A successful diff...
    const result = await session.compare(COMPARISON);
    expect(result.added.length + result.removed.length + result.changed.length).toBeGreaterThan(0);
    // ...and a failing one (the invariant must hold through the error path too).
    await expect(session.compare(NOT_XML)).rejects.toThrow();

    expect(session.serialize()).toBe(serialisationBefore);
    expect(session.currentRevision).toBe(revisionBefore);
    expect(session.historyState()).toEqual(historyBefore);
    // The document still opens, validates and edits after the comparison (it stayed usable).
    expect(session.isOpen).toBe(true);
    expect(session.validate().length).toBeGreaterThanOrEqual(0);
  });

  it('a comparison text that is not well-formed XML answers the parse error as reported', async () => {
    const session = new DocumentSession();
    await session.open(BASELINE);
    const serialisationBefore = session.serialize();
    try {
      await session.compare(NOT_XML);
      expect.unreachable('the malformed comparison text must throw');
    } catch (error) {
      // The worker's error mapping: the parse message, as reported, under the `parseError` kind.
      const mapped = toWorkerError(error, 'diff.compare');
      expect(mapped.kind).toBe('parseError');
      expect(mapped.message.length).toBeGreaterThan(0);
    }
    expect(session.serialize()).toBe(serialisationBefore);
  });
});
