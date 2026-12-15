/**
 * The reaction reference sides at the worker level (task GHGAPS, gap GAP-3; workbench spec
 * section 8 F-EDIT: "Reaction editor (P1): add and remove reactants, products and modifiers
 * with species pickers and stoichiometry").
 *
 * These run the REAL worker code — `DocumentSession` — against the built wasm module in Node (the
 * pattern `workerEdits.test.ts` established), so the acceptance criteria are pinned where they
 * are produced, not in the browser:
 *
 *  1. `read.object` answers the reaction's three reference sides with the STORED text and the
 *     structural path each reference is edited by;
 *  2. **transactional integrity** — every add/remove is ONE undoable transaction: the history
 *     depth grows by exactly one per operation, and undo restores the BYTE-IDENTICAL
 *     serialisation (the advisor's condition);
 *  3. the created `speciesReference` serialises with `constant="false"` (L3V2 rule 21116) — the
 *     typed constructors do NOT set it (API-FINDINGS C4-2), so the edit op must (the advisor's
 *     condition: assert the serialised output);
 *  4. the sides re-read after each transaction (the inspector's refresh source).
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

const CHOLESTEROL = resolve(
  webRoot,
  'public/examples/cholesterol_metabolism_and_atherosclerosis.xml',
);

async function openCholesterol(): Promise<DocumentSession> {
  const session = new DocumentSession();
  await session.open(readFileSync(CHOLESTEROL, 'utf8'));
  return session;
}

describe('the reaction reference sides (task GHGAPS gap GAP-3)', () => {
  beforeAll(ensureModule);

  it('read.object answers the three sides of reaction_1 with stored text and edit paths', async () => {
    const session = await openCholesterol();
    const object = await session.object({ sid: 'reaction_1' });
    expect(object.kind).toBe('reaction');
    const sides = object.reactionSides;
    expect(sides, 'the worker answers reactionSides for a reaction').toBeDefined();
    if (sides === undefined) {
      throw new Error('unreachable: the assertion above holds');
    }
    expect(sides.reactants.length).toBeGreaterThan(0);
    expect(sides.products.length).toBeGreaterThan(0);
    // Every reference carries the list it sits in, the path the edit surface addresses it by,
    // and the stored text of the three attributes the section shows.
    for (const ref of [...sides.reactants, ...sides.products]) {
      expect(ref.listName).toMatch(/^listOf(Reactants|Products)$/);
      expect(ref.path).toContain('speciesReference');
      expect(ref.species).not.toBeNull();
    }
    // Non-reaction elements never answer the field.
    const species = await session.object({ sid: 'species_1' });
    expect(species.reactionSides).toBeUndefined();
  });

  it('add -> constant="false" in the serialisation -> one history entry -> undo restores byte-identical', async () => {
    const session = await openCholesterol();
    const baseline = session.serialize();
    const before = await session.object({ sid: 'reaction_1' });
    const reactantCount = before.reactionSides?.reactants.length ?? 0;
    const historyBefore = session.historyState().depth;

    // ONE edit.create: the reaction as parent, the side's container as listName, the reference
    // with the L3V2-required constant and a stoichiometry (the UI's Add row sends exactly this).
    const created = await session.create({
      parentPath: before.path,
      listName: 'listOfReactants',
      kind: 'speciesReference',
      initial: { species: 'species_1', constant: 'false', stoichiometry: '2' },
    });
    expect(created.path).not.toBeNull();
    expect(created.path).toContain('speciesReference');

    // The serialised output carries constant="false" (rule 21116; the typed constructors do not
    // set it — API-FINDINGS C4-2 — so the edit op must).
    const xml = session.serialize();
    expect(xml).not.toBe(baseline);
    const raw = session.rawXml({ path: created.path as string });
    expect(raw.xml).toContain('constant="false"');
    expect(raw.xml).toContain('species="species_1"');
    expect(raw.xml).toContain('stoichiometry="2"');

    // ONE transaction = ONE history entry; the sides re-read with the new reference.
    const historyAfter = session.historyState().depth;
    expect(historyAfter).toBe(historyBefore + 1);
    const after = await session.object({ sid: 'reaction_1' });
    expect(after.reactionSides?.reactants.length).toBe(reactantCount + 1);
    expect(
      after.reactionSides?.reactants.some(
        (ref) =>
          ref.species === 'species_1' && ref.stoichiometry === '2' && ref.path === created.path,
      ),
    ).toBe(true);

    // Undo: the byte-identical baseline (the advisor's condition). The history KEEPS both
    // snapshots (undo moves the cursor, it does not pop): depth stays at historyBefore + 1 and
    // the baseline is the oldest state, so nothing is left to undo.
    const undone = await session.undo();
    expect(session.serialize()).toBe(baseline);
    expect(undone.historyDepth).toBe(historyBefore + 1);
    expect(undone.canUndo).toBe(false);
    const restored = await session.object({ sid: 'reaction_1' });
    expect(restored.reactionSides?.reactants.length).toBe(reactantCount);

    // Redo: the created reference is back, byte-identical to the post-create state.
    await session.redo();
    expect(session.serialize()).toBe(xml);
  });

  it('remove is one undoable transaction and the sides re-read', async () => {
    const session = await openCholesterol();
    const object = await session.object({ sid: 'reaction_1' });
    const sides = object.reactionSides;
    expect(sides).toBeDefined();
    // Remove an existing product reference (cholesterol's reaction_1 has products).
    const victim = sides?.products[0];
    expect(victim).toBeDefined();
    if (victim === undefined) {
      throw new Error('unreachable: the assertion above holds');
    }
    const baseline = session.serialize();
    const historyBefore = session.historyState().depth;

    const removed = await session.remove({ path: victim.path });
    expect(removed.historyDepth).toBe(historyBefore + 1);
    expect(session.serialize()).not.toBe(baseline);
    const after = await session.object({ sid: 'reaction_1' });
    expect(after.reactionSides?.products.length).toBe((sides?.products.length ?? 0) - 1);
    expect(after.reactionSides?.products.some((ref) => ref.path === victim.path)).toBe(false);

    const undone = await session.undo();
    expect(session.serialize()).toBe(baseline);
    expect(undone.historyDepth).toBe(historyBefore + 1); // undo moves the cursor, not the size
    expect(undone.canUndo).toBe(false);
  });

  it('a modifier-side add uses modifierSpeciesReference and lands in listOfModifiers', async () => {
    const session = await openCholesterol();
    const object = await session.object({ sid: 'reaction_1' });
    const baseline = session.serialize();
    const created = await session.create({
      parentPath: object.path,
      listName: 'listOfModifiers',
      kind: 'modifierSpeciesReference',
      initial: { species: 'species_2', constant: 'false' },
    });
    expect(created.path).not.toBeNull();
    const raw = session.rawXml({ path: created.path as string });
    expect(raw.xml).toContain('modifierSpeciesReference');
    expect(raw.xml).toContain('constant="false"');
    const after = await session.object({ sid: 'reaction_1' });
    expect(after.reactionSides?.modifiers.some((ref) => ref.species === 'species_2')).toBe(true);
    // Removing the reference again restores the content byte-for-byte (the history keeps both
    // transactions; this is the same discipline the UI's undo relies on).
    await session.remove({ path: created.path as string });
    expect(session.serialize()).toBe(baseline);
  });
});
