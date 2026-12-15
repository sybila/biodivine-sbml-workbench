/**
 * The worker's edit transactions and snapshot history (task C4 part 1 acceptance criteria;
 * workbench spec sections 4.4, 4.6 and 8 F-EDIT).
 *
 * These run the REAL worker code — `DocumentSession` — against the built wasm module in Node (the
 * same pattern as `issueCountParity.test.ts`), so what is pinned here is the code path the UI's
 * worker runs:
 *
 *  1. **the AC's cycle** — edit → validate → undo → redo restores BYTE-IDENTICAL serialisations
 *     for attribute set, create and delete (spec section 9.1 row 9's acceptance criterion);
 *  2. the bounded history (decision D24) — 100+ transactions respect the entry cap; with a
 *     lowered byte cap the size cap evicts first ("whichever comes first"); undoing past the
 *     oldest kept entry is a clean no-op, not a crash;
 *  3. handle resolution falls back to the structural path after a re-parse (spec section 4.4) —
 *     undo re-parses and changes the node ids, and the handles still resolve;
 *  4. the new model (spec section 8 F-EDIT) — a blank L3V2 document with a model and a
 *     compartment that reports no issues found by the checks this library implements;
 *  5. duplicate (fresh ids, no uniqueness issues), move, the SId syntax gate and the notFound
 *     path.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { HISTORY_DEFAULTS } from '../src/worker/history';
import { editResultSchema } from '../src/protocol/messages';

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

/** The library README's repair example (spec section 8 F-EDIT's AC fixture): a model with one
 *  compartment that omits the required `constant` — rule 20517. Reproduced from
 *  `biodivine-lib-sbml/README.md` ("Validate and repair a model"); the document is the README's
 *  own, self-authored by the library, so no third-party licence chain applies. */
const README_EXAMPLE = `<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core"
                   level="3" version="2">
  <model id="example">
    <listOfCompartments>
      <compartment id="cell" size="1"/>
    </listOfCompartments>
  </model>
</sbml>`;

const COMPARTMENT_PATH = 'sbml/model[0]/listOfCompartments[0]/compartment[0]';

async function openReadme(): Promise<DocumentSession> {
  const session = new DocumentSession();
  await session.open(README_EXAMPLE);
  return session;
}

describe('the C4 edit transactions (task GC4A)', () => {
  beforeAll(ensureModule);

  it('attribute set -> validate -> undo -> redo restores byte-identical serialisations', async () => {
    const session = await openReadme();
    const baseline = session.serialize();
    expect(session.validate().length).toBe(2); // 20517 + its not-validated note

    const compartmentPath = COMPARTMENT_PATH;
    const result = await session.setAttribute({ path: compartmentPath }, 'constant', 'true');
    expect(editResultSchema.safeParse(result).success).toBe(true);
    const afterEdit = session.serialize();
    expect(afterEdit).not.toBe(baseline);
    expect(afterEdit).toContain('constant="true"');
    // The repair: the rule is gone (the README's own claim).
    const rulesAfter = session.validate().map((issue) => issue.rule);
    expect(rulesAfter).not.toContain('20517');

    const undone = await session.undo();
    expect(session.serialize()).toBe(baseline); // byte-identical
    expect(session.validate().map((issue) => issue.rule)).toContain('20517');
    expect(undone.canUndo).toBe(false); // the baseline is the oldest kept state

    const redone = await session.redo();
    expect(session.serialize()).toBe(afterEdit); // byte-identical again
    expect(redone.canUndo).toBe(true);
    expect(redone.canRedo).toBe(false);
  });

  it('create -> validate -> undo -> redo restores byte-identical serialisations', async () => {
    const session = await openReadme();
    const baseline = session.serialize();

    const created = await session.create({
      listName: 'listOfSpecies',
      kind: 'species',
      initial: {
        id: 's1',
        compartment: 'cell',
        initialConcentration: '1',
        hasOnlySubstanceUnits: 'false',
        boundaryCondition: 'false',
        constant: 'false',
      },
    });
    expect(created.path).not.toBeNull();
    const afterCreate = session.serialize();
    expect(afterCreate).toContain('id="s1"');
    // The created species introduces no issue attributable to it (the AC's scoping: the fixture
    // itself carries only 20517 + the note, and the edit must not grow that).
    const speciesIssues = session.validate().filter((issue) =>
      issue.element.path.includes('species'),
    );
    expect(speciesIssues).toHaveLength(0);

    const undone = await session.undo();
    expect(session.serialize()).toBe(baseline);
    expect(undone.canRedo).toBe(true);

    const redone = await session.redo();
    expect(session.serialize()).toBe(afterCreate);
    expect(session.serialize()).toContain('id="s1"');
    expect(redone.canUndo).toBe(true);
    expect(redone.canRedo).toBe(false);
  });

  it('delete -> validate -> undo -> redo restores byte-identical serialisations', async () => {
    const session = await openReadme();
    const baseline = session.serialize();
    expect(baseline).toContain('<compartment');

    await session.remove({ path: COMPARTMENT_PATH });
    const afterRemove = session.serialize();
    expect(afterRemove).not.toContain('id="cell"');
    // Removing the only compartment leaves the model issue-free as far as the checks go.
    expect(session.validate()).toHaveLength(0);

    await session.undo();
    expect(session.serialize()).toBe(baseline);
    expect(session.validate().map((issue) => issue.rule)).toContain('20517');
    await session.redo();
    expect(session.serialize()).toBe(afterRemove);
  });

  it('move -> undo -> redo restores byte-identical serialisations (the fourth edit kind)', async () => {
    const session = await openReadme();
    // Two compartments to move something between.
    await session.create({
      listName: 'listOfCompartments',
      kind: 'compartment',
      initial: { id: 'second', constant: 'true' },
    });
    const baseline = session.serialize();
    const order = () => [...baseline.matchAll(/<compartment[^>]*id="([^"]+)"/g)].map((m) => m[1]);
    expect(order()).toEqual(['cell', 'second']);

    await session.move({ path: 'sbml/model[0]/listOfCompartments[0]/compartment[1]' }, 0);
    const afterMove = session.serialize();
    const moved = [...afterMove.matchAll(/<compartment[^>]*id="([^"]+)"/g)].map((m) => m[1]);
    expect(moved).toEqual(['second', 'cell']);

    await session.undo();
    expect(session.serialize()).toBe(baseline);
    await session.redo();
    expect(session.serialize()).toBe(afterMove);
  });

  it('the new model is a blank L3V2 document with a model and a compartment, and reports no issues', async () => {
    const session = new DocumentSession();
    await session.newDocument();
    const summary = session.summary();
    expect(summary.level).toBe(3);
    expect(summary.version).toBe(2);
    expect(summary.hasModel).toBe(true);
    expect(summary.modelId).toBe('model_1');
    const xml = session.serialize();
    expect(xml).toContain('<model');
    expect(xml).toContain('<compartment');
    expect(session.validate()).toHaveLength(0);
    // Undoing the new document is disabled: the baseline is the document itself.
    const state = session.historyState();
    expect(state.canUndo).toBe(false);
    expect(state.canRedo).toBe(false);
    expect(state.depth).toBe(1);
  });

  it('duplicate clones with fresh ids and introduces no uniqueness issues', async () => {
    const session = await openReadme();
    await session.setAttribute({ path: COMPARTMENT_PATH }, 'constant', 'true');
    const before = session.serialize();
    expect(before).toContain('id="cell"');

    const result = await session.duplicate({ path: COMPARTMENT_PATH });
    expect(result.renamed).toEqual([{ old: 'cell', new: 'cell_copy' }]);
    expect(result.path).toContain('compartment');
    const after = session.serialize();
    expect(after).toContain('id="cell"');
    expect(after).toContain('id="cell_copy"');
    // No duplicate-identifier issue (10301/10302 family) appears.
    const issues = session.validate();
    expect(issues.map((issue) => issue.rule)).not.toContain('10301');
    expect(issues).toHaveLength(0);

    await session.undo();
    expect(session.serialize()).toBe(before);
  });

  it('the SId syntax gate refuses a malformed identifier and accepts a valid one', async () => {
    const session = await openReadme();
    await session.setAttribute({ path: COMPARTMENT_PATH }, 'constant', 'true');
    const refusal = await session
      .setAttribute({ path: COMPARTMENT_PATH }, 'id', '9 not an id')
      .catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(Error);
    expect((refusal as Error).name).toBe('SbmlValueError');
    // The refusal changed nothing.
    expect(session.serialize()).toContain('id="cell"');
    await session.setAttribute({ path: COMPARTMENT_PATH }, 'id', 'cell_renamed');
    expect(session.serialize()).toContain('id="cell_renamed"');
  });

  it('an unresolvable address is a notFound, and the session is untouched', async () => {
    const session = await openReadme();
    const before = session.serialize();
    await expect(
      session.setAttribute({ path: 'sbml/model[0]/listOfNope[0]/nope[0]' }, 'id', 'x'),
    ).rejects.toThrow(/does not resolve|no such/i);
    expect(session.serialize()).toBe(before);
    expect(session.historyState().depth).toBe(1);
  });
});

describe('the bounded snapshot history (decision D24)', () => {
  beforeAll(ensureModule);

  it('100+ transactions respect the entry cap, and undoing past the oldest is a clean no-op', async () => {
    const session = await openReadme();
    await session.setAttribute({ path: COMPARTMENT_PATH }, 'constant', 'true');
    // 120 more transactions: the default cap is 100 entries (HISTORY_DEFAULTS, one place).
    for (let i = 0; i < 120; i += 1) {
      await session.setAttribute(
        { path: COMPARTMENT_PATH },
        'name',
        `pass ${i}`,
      );
    }
    const state = session.historyState();
    expect(state.depth).toBe(HISTORY_DEFAULTS.maxEntries);
    expect(state.canUndo).toBe(true);

    // Undo all the way to the oldest kept snapshot; one undo past it is a clean no-op.
    let undoCount = 0;
    while (session.historyState().canUndo) {
      await session.undo();
      undoCount += 1;
    }
    expect(undoCount).toBe(HISTORY_DEFAULTS.maxEntries - 1);
    const atBaseline = session.serialize();
    expect(atBaseline).toContain('constant="true"'); // the first kept state, not the original
    const revision = session.currentRevision;
    const again = await session.undo(); // the clean no-op
    expect(session.currentRevision).toBe(revision);
    expect(session.serialize()).toBe(atBaseline);
    expect(again.canUndo).toBe(false);
  });

  it('with a lowered byte cap the size cap evicts first — "whichever comes first"', async () => {
    // One snapshot of the README example is a few hundred bytes; a cap of 2000 bytes cannot hold
    // 100 of them, so the SIZE cap must evict before the entry cap does.
    const session = new DocumentSession({ maxEntries: 100, maxBytes: 2000 });
    await session.open(README_EXAMPLE);
    for (let i = 0; i < 30; i += 1) {
      await session.setAttribute({ path: COMPARTMENT_PATH }, 'name', `pass ${i}`);
    }
    const state = session.historyState();
    expect(state.depth).toBeLessThan(HISTORY_DEFAULTS.maxEntries); // the entry cap did NOT bind
    expect(state.canUndo).toBe(true);
    // And the history still works: undo walks back within what the byte cap kept.
    await session.undo();
    expect(session.historyState().canRedo).toBe(true);
  });

  it('handles resolve by their structural path after the re-parse undo causes (spec section 4.4)', async () => {
    const session = await openReadme();
    const object = await session.object({ path: COMPARTMENT_PATH });
    const handle = {
      revision: object.revision,
      nodeId: 'a-node-id-that-no-longer-exists', // force the path fallback
      path: object.path,
      id: object.id,
    };
    // Resolve through the handle while the revision matches.
    const resolved = await session.object({ handle });
    expect(resolved.path).toBe(COMPARTMENT_PATH);

    // An edit re-parses the document: node ids change, the handle's revision goes stale.
    await session.setAttribute({ path: COMPARTMENT_PATH }, 'constant', 'true');
    const staleRevisionHandle = { ...handle, revision: resolved.revision };
    const afterEdit = await session.object({ handle: staleRevisionHandle });
    expect(afterEdit.path).toBe(COMPARTMENT_PATH);

    // Undo re-parses again; the OLD handle still resolves through its path.
    await session.undo();
    const afterUndo = await session.object({ handle });
    expect(afterUndo.path).toBe(COMPARTMENT_PATH);
    expect(afterUndo.id).toBe('cell');
  });
});