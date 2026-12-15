/**
 * The list-reordering machinery at the worker level (task C10.3.1; workbench spec section 8
 * F-EDIT P2 "Reorder within a list", sections 4.4 and 4.6).
 *
 * `edit.move` landed with C4 part 1 (protocol + op + the byte-identity cycle in
 * `workerEdits.test.ts`); task C10.3.1 wires it into the UI. What this suite pins is the
 * index-sensitive machinery the advisor's conditions name, AFTER a move:
 *
 *  1. the move result carries the moved element's NEW structural path, and the OLD path now
 *     resolves to whatever slid into that slot (the D15 @path routing is index-sensitive by
 *     design — the UI re-routes the selection through the result's path, and the store's
 *     stale-selection guard is the backstop for a route that stops resolving);
 *  2. handle path-fallback resolution survives the move AND the undo re-parse: a handle stamped
 *     at the old revision resolves through its recorded path after the document re-parsed
 *     (spec section 4.4), landing on the element the PATH names — which mid-move is NOT the
 *     element the handle was made for (the honest consequence of index paths; pinned so nobody
 *     "fixes" it by making handles identity-based: they are not);
 *  3. issue-badge mapping: the validation issue's element path carries the NEW index after a
 *     move + revalidate (the navigator/table badges key off `issue.element.path`);
 *  4. the C4 AC cycle for a move: move -> validate -> undo -> redo restores byte-identical
 *     serialisations, with the issue paths following the element back;
 *  5. the no-op guard: a move that would leave the element at its current position changes
 *     NOTHING — not even the whitespace around it (task C10.3.1 added the guard; without it the
 *     detach+re-insert churns the text nodes).
 *
 * The fixture is SELF-AUTHORED for this repository (the D4/D11 labelling): a minimal L3V2
 * document with three species — `beta` omits the required `constant` attribute, so the library
 * reports rule 20623 on it (the core validator does NOT check a species' compartment reference —
 * that check does not exist in the library's rule table; the missing-required-attribute rule is
 * the issue the badges key off).
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { editResultSchema, handleSchema } from '../src/protocol/messages';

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

/** listOfCompartments is the model's FIRST element child, so listOfSpecies is `[1]` (the
 *  structural path indexes among ALL element children — API-FINDINGS C0-1). */
const SPECIES = 'sbml/model[0]/listOfSpecies[1]';
const ALPHA = `${SPECIES}/species[0]`;
const BETA = `${SPECIES}/species[1]`;
const GAMMA = `${SPECIES}/species[2]`;

const FIXTURE = `<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core" level="3" version="2">
  <model id="reorderDemo">
    <listOfCompartments>
      <compartment id="c" size="1.0" constant="true"/>
    </listOfCompartments>
    <listOfSpecies>
      <species id="alpha" compartment="c" initialConcentration="1.0" boundaryCondition="false"
               constant="false" hasOnlySubstanceUnits="false"/>
      <species id="beta" compartment="c" initialConcentration="1.0" boundaryCondition="false"
               hasOnlySubstanceUnits="false"/>
      <species id="gamma" compartment="c" initialConcentration="1.0" boundaryCondition="false"
               constant="false" hasOnlySubstanceUnits="false"/>
    </listOfSpecies>
  </model>
</sbml>`;

async function openFixture(): Promise<DocumentSession> {
  const session = new DocumentSession();
  await session.open(FIXTURE);
  return session;
}

/** The species ids in document order, read off the serialisation (the independent derivation). */
function speciesOrder(xml: string): string[] {
  return [...xml.matchAll(/<species[^>]*id="([^"]+)"/g)].map((match) => match[1] as string);
}

describe('the list reordering machinery (task C10.3.1)', () => {
  beforeAll(ensureModule);

  it('the fixture opens with the 20623 issue on `beta` (plus its not-validated companion)', async () => {
    const session = await openFixture();
    const issues = session.validate();
    // The library pairs a spec-rule issue with its not-validated note (the README example's
    // shape): 20623 on `beta` + the companion. The BADGE keys off the spec-rule issue.
    const spec = issues.filter((issue) => issue.rule === '20623' && !issue.notValidated);
    expect(spec).toHaveLength(1);
    expect(spec[0]?.element.path).toBe(BETA);
  });

  it('the move answers the NEW path; the old path now resolves to whatever slid into the slot', async () => {
    const session = await openFixture();
    expect(speciesOrder(session.serialize())).toEqual(['alpha', 'beta', 'gamma']);

    // Move `gamma` (index 2) to the front: newIndex is the position among the parent's element
    // children AFTER the move (the op's documented semantics).
    const result = await session.move({ path: GAMMA }, 0);
    expect(editResultSchema.safeParse(result).success).toBe(true);
    expect(speciesOrder(session.serialize())).toEqual(['gamma', 'alpha', 'beta']);

    // The result carries the moved element's NEW structural path...
    expect(result.path).toBe(`${SPECIES}/species[0]`);
    // ...and the OLD path now resolves to a DIFFERENT element (beta slid into slot 2): the
    // D15 @path routing is index-sensitive by design, so a stale route names the wrong object —
    // the reason the UI re-routes through the result's path after a move.
    const atOldPath = await session.object({ path: GAMMA });
    expect(atOldPath.id).toBe('beta');
    const atNewPath = await session.object({ path: result.path as string });
    expect(atNewPath.id).toBe('gamma');
    expect(atNewPath.indexInParent).toBe(0);
    expect(atNewPath.siblingCount).toBe(3);
  });

  it('a no-op move (the element is already at the index) changes nothing', async () => {
    const session = await openFixture();
    const baseline = session.serialize();
    const revision = session.currentRevision;
    // `beta` is at index 1; "move to 1" after the detach puts it back where it was — the guard
    // answers it as a clean no-transaction (not even the whitespace churns).
    const result = await session.move({ path: BETA }, 1);
    expect(session.serialize()).toBe(baseline);
    expect(session.currentRevision).toBe(revision);
    expect(result.revision).toBe(revision);
    expect(session.historyState().canUndo).toBe(false);
    // And so does "append" when the element is already last.
    await session.move({ path: GAMMA }, 99);
    expect(session.serialize()).toBe(baseline);
    expect(session.historyState().canUndo).toBe(false);
  });

  it('handle path-fallback survives the move and the undo re-parse (spec section 4.4)', async () => {
    const session = await openFixture();
    // A handle for `gamma`, stamped at the current revision (the rows carry these).
    const rows = await session.list('species');
    const gammaRow = rows.items.find((row) => row.id === 'gamma');
    expect(gammaRow).toBeDefined();
    const handle = handleSchema.parse(gammaRow?.handle);
    expect(handle.revision).toBe(session.currentRevision);

    await session.move({ path: GAMMA }, 0);
    // MID-MOVE: the handle's revision is stale, so resolution falls back to the recorded path —
    // which names slot 2, and slot 2 now holds `beta`. The honest consequence of index paths.
    const midMove = await session.object({ handle });
    expect(midMove.id).toBe('beta');
    // Undo re-parses the document: every node id changes, and the fallback still works — the
    // undo restores the ORIGINAL order, so slot 2 is gamma again and the handle lands on it.
    await session.undo();
    const resolved = await session.object({ handle });
    expect(resolved.id).toBe('gamma');
    expect(resolved.path).toBe(GAMMA);
  });

  it('the issue badge mapping follows the element: the issue path carries the NEW index', async () => {
    const session = await openFixture();
    const issuesBefore = session.validate();
    const betaIssue = issuesBefore.find((issue) => issue.rule === '20623' && !issue.notValidated);
    expect(betaIssue).toBeDefined();
    expect(betaIssue?.element.path).toBe(BETA);

    // Move `beta` (index 1) to the back: it lands at index 2, gamma slides to 1.
    await session.move({ path: BETA }, 2);
    expect(speciesOrder(session.serialize())).toEqual(['alpha', 'gamma', 'beta']);

    // The revalidation the UI runs after every transaction: the issue is still reported, now
    // against the element's NEW path — the badges in the navigator and the tables key off
    // exactly this field (the inspector filters `issue.element.path === data.path`).
    const issuesAfter = session.validate();
    const moved = issuesAfter.find((issue) => issue.rule === '20623' && !issue.notValidated);
    expect(moved).toBeDefined();
    expect(moved?.element.path).toBe(`${SPECIES}/species[2]`);
    // Slot 1 (gamma) carries no issue: the badge did not stay behind on the old path.
    expect(issuesAfter.some((issue) => issue.element.path === `${SPECIES}/species[1]`)).toBe(false);

    // The C4 AC cycle: undo restores the serialisation byte-for-byte AND the issue path back.
    const afterMove = session.serialize();
    await session.undo();
    expect(
      session
        .validate()
        .some((issue) => issue.element.path === BETA && issue.rule === betaIssue?.rule),
    ).toBe(true);
    await session.redo();
    expect(session.serialize()).toBe(afterMove);
    expect(session.validate().some((issue) => issue.element.path === `${SPECIES}/species[2]`)).toBe(
      true,
    );
  });

  it('the undo of a move restores the baseline byte-for-byte (the C4 AC cycle)', async () => {
    const session = await openFixture();
    const baseline = session.serialize();
    await session.move({ path: ALPHA }, 2);
    expect(session.serialize()).not.toBe(baseline);
    expect(speciesOrder(session.serialize())).toEqual(['beta', 'gamma', 'alpha']);
    await session.undo();
    expect(session.serialize()).toBe(baseline);
    await session.redo();
    expect(session.serialize()).not.toBe(baseline);
    expect(speciesOrder(session.serialize())).toEqual(['beta', 'gamma', 'alpha']);
  });
});
