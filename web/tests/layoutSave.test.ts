/**
 * The layout position saving (task C10.2.1; workbench spec section 8 F-NET P2 "Saving positions
 * back into the layout package": create or update `Layout` glyphs).
 *
 * These run the REAL worker code — `DocumentSession` — against the built wasm module (the
 * `workerEdits.test.ts` pattern), so what is pinned here is the code path the UI's worker runs:
 *
 *  1. the THREE document states, each through the one-op transaction:
 *     (a) the library's layout fixture — existing glyphs UPDATED to the new centres;
 *     (b) the bundled Mukandavire2020 example — the layout package declared (under an
 *         unpublished URL) with NO content: a layout is CREATED (D61's rebind finding);
 *     (c) a document with no layout package at all — the package is ENABLED and the glyphs
 *         created in the SAME transaction (ONE undo removes both);
 *  2. the mapping round trip: the stored glyph boxes re-read through the C7 walk
 *     (`session.layout()` → `boxCenter`) place every saved node EXACTLY where it was saved
 *     (decision D37's convention, D61's inverse);
 *  3. the transaction contract: one history entry, undo restores the previous layout
 *     byte-identically, redo restores the save, and saving the stored positions again is a clean
 *     no-transaction;
 *  4. the library's STRICT content model is honoured: the saved documents validate with no new
 *     issues (the reactionGlyph's required species-reference glyph included), and the honest
 *     refusals (unknown kind, empty payload, malformed coordinates, a reaction glyph with no
 *     species to reference) write nothing;
 *  5. the compartment-drag contract (D61): the payload carries the compartment AND its children's
 *     on-screen positions, and every glyph is updated.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import type { SaveLayoutNodePosition } from '../src/protocol/messages';
import { boxCenter } from '../src/lib/modelLayout';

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

async function openFixture(name: string): Promise<DocumentSession> {
  const text = readFileSync(resolve(webRoot, 'e2e/fixtures', name), 'utf8');
  const session = new DocumentSession();
  await session.open(text);
  return session;
}

const CANONICAL_LAYOUT_NS = 'http://www.sbml.org/sbml/level3/version1/layout/version1';
/** The Level 3 Version 2 alias of the layout URL, which the Mukandavire2020 example binds. */
const ALIAS_LAYOUT_NS = 'http://www.sbml.org/sbml/level3/version2/layout/version1';

/** The centre of the glyph a walk answer places a node at (the read-back of the save). */
function glyphCentre(
  session: DocumentSession,
  kind: 'species' | 'reaction' | 'compartment',
  refId: string,
): { x: number; y: number } | null {
  const result = session.layout();
  for (const layout of result.layouts) {
    for (const glyph of layout.glyphs) {
      const expected =
        kind === 'species'
          ? 'speciesGlyph'
          : kind === 'reaction'
            ? 'reactionGlyph'
            : 'compartmentGlyph';
      if (glyph.kind === expected && glyph.refersTo === refId) {
        return boxCenter(glyph.box);
      }
    }
  }
  return null;
}

/** The positions a save carries: every node of the layout fixture at new, distinct centres. */
function fixtureSavePayload(): SaveLayoutNodePosition[] {
  const nodes: SaveLayoutNodePosition[] = [];
  for (let i = 0; i < 8; i += 1) {
    nodes.push({ kind: 'species', refId: `__s${i}`, x: 120 + i * 53, y: 260 - i * 17 });
  }
  nodes.push({ kind: 'reaction', refId: 'r0', x: 141.25, y: 305.5 });
  nodes.push({ kind: 'reaction', refId: 'r1', x: 420, y: 88 });
  nodes.push({ kind: 'reaction', refId: 'r2', x: 610.75, y: 240.25 });
  nodes.push({ kind: 'compartment', refId: 'default', x: 400, y: 200 });
  return nodes;
}

describe('the layout position saving (task GC10.2.1)', () => {
  beforeAll(ensureModule);

  it('(a) updates the existing glyphs of the library fixture, one undoable transaction', async () => {
    const session = await openFixture('layout_example_library.xml');
    const baseline = session.serialize();
    const baselineIssues = session.validate().length;
    expect(baselineIssues).toBe(0); // the fixture is the library's clean document
    const depthBefore = session.historyState().depth;

    const payload = fixtureSavePayload();
    const result = await session.saveLayoutPositions(payload);
    expect(result.historyDepth).toBe(depthBefore + 1); // ONE transaction
    expect(result.canUndo).toBe(true);

    const saved = session.serialize();
    expect(saved).not.toBe(baseline);
    // The read-back through the C7 walk: every saved node sits at its saved centre (the mapping
    // round trip — the stored box is centre − extent/2, `boxCenter` is +extent/2).
    for (const node of payload) {
      const centre = glyphCentre(session, node.kind, node.refId);
      expect(centre, `no glyph for ${node.kind} ${node.refId}`).not.toBeNull();
      expect(centre!.x).toBeCloseTo(node.x, 1);
      expect(centre!.y).toBeCloseTo(node.y, 1);
    }
    // The strict content model: no new issues (the updated glyphs keep their extents; the
    // reaction glyphs keep their species-reference glyph lists).
    expect(session.validate().length).toBe(baselineIssues);

    // Undo restores the previous layout byte-identically; redo restores the save. (The history
    // depth counts the KEPT snapshots — undo moves the cursor, it does not drop the entry
    // (decision D24): the depth stays at depthBefore + 1 across the undo.)
    const undone = await session.undo();
    expect(session.serialize()).toBe(baseline);
    expect(undone.canUndo).toBe(false);
    expect(undone.canRedo).toBe(true);
    const redone = await session.redo();
    expect(session.serialize()).toBe(saved);
    expect(redone.historyDepth).toBe(depthBefore + 1);
  });

  it('(a) saving the stored positions again is a clean no-transaction', async () => {
    const session = await openFixture('layout_example_library.xml');
    const payload = fixtureSavePayload();
    await session.saveLayoutPositions(payload);
    const depthAfterSave = session.historyState().depth;
    const saved = session.serialize();
    const second = await session.saveLayoutPositions(payload);
    // The helper's output is byte-identical → the worker's no-change rule: no history entry, no
    // revision move.
    expect(second.historyDepth).toBe(depthAfterSave);
    expect(session.serialize()).toBe(saved);
  });

  it('(b) creates the layout of a document that declares the package without content (Mukandavire2020)', async () => {
    const text = readFileSync(resolve(webRoot, 'public/examples/Mukandavire2020.xml'), 'utf8');
    const session = new DocumentSession();
    await session.open(text);
    const baseline = session.serialize();
    const baselineIssues = session.validate().length;
    // The example declares the layout package under the Level 3 Version 2 alias URL that
    // libSBML-based tools write, and stores no layout content.
    expect(session.layout().present).toBe(false);
    const depthBefore = session.historyState().depth;

    const payload: SaveLayoutNodePosition[] = [
      { kind: 'species', refId: 'Susceptible', x: 500, y: -120.5 },
      { kind: 'reaction', refId: 'Susceptible_to_Exposed', x: 720.25, y: 88 },
    ];
    const result = await session.saveLayoutPositions(payload);
    expect(result.historyDepth).toBe(depthBefore + 1);

    // The layout now exists, the centres round-trip, and the content is written under the URL
    // the document already declares: the declaration is kept, and no second one is added.
    const layout = session.layout();
    expect(layout.present).toBe(true);
    for (const node of payload) {
      const centre = glyphCentre(session, node.kind, node.refId);
      expect(centre, `no glyph for ${node.kind} ${node.refId}`).not.toBeNull();
      expect(centre!.x).toBeCloseTo(node.x, 1);
      expect(centre!.y).toBeCloseTo(node.y, 1);
    }
    const saved = session.serialize();
    expect(saved).toContain(`xmlns:layout="${ALIAS_LAYOUT_NS}"`);
    expect(saved).not.toContain(CANONICAL_LAYOUT_NS);
    expect(saved).toContain('<layout:listOfLayouts');
    // No new issues: the four the example already carries (the `fast` attributes + the render
    // lint) stay exactly four — the created content validates clean.
    const after = session.validate();
    expect(after.length).toBe(baselineIssues);
    expect(after.filter((issue) => String(issue.rule).startsWith('layout'))).toHaveLength(0);

    // One undo removes the whole creation.
    await session.undo();
    expect(session.serialize()).toBe(baseline);
  });

  it('(c) enables the package and creates the glyphs in ONE transaction (one undo removes both)', async () => {
    const session = await openFixture('network_metabolites_selfauthored.xml');
    const baseline = session.serialize();
    expect(baseline).not.toContain('xmlns:layout'); // the document declares no layout package
    const baselineIssues = session.validate().length;
    expect(baselineIssues).toBe(0);
    const depthBefore = session.historyState().depth;

    const payload: SaveLayoutNodePosition[] = [
      { kind: 'species', refId: 'A', x: 10, y: 20 },
      { kind: 'reaction', refId: 'r1', x: 200.5, y: 300 },
      { kind: 'compartment', refId: 'cyto', x: 100, y: 100 },
    ];
    const result = await session.saveLayoutPositions(payload);
    expect(result.historyDepth).toBe(depthBefore + 1); // ONE transaction, not two

    const saved = session.serialize();
    expect(saved).toContain(`xmlns:layout="${CANONICAL_LAYOUT_NS}"`);
    expect(saved).toContain('layout:required="false"');
    for (const node of payload) {
      expect(glyphCentre(session, node.kind, node.refId)).not.toBeNull();
    }
    // The created content validates with no new issues (the reaction glyph carries the required
    // species-reference glyph naming the created species glyph).
    expect(session.validate().length).toBe(baselineIssues);

    // ONE undo removes BOTH the declaration and the created glyphs (the advisor's condition).
    await session.undo();
    const undone = session.serialize();
    expect(undone).toBe(baseline);
    expect(undone).not.toContain('xmlns:layout');
  });

  it('a dragged compartment moves its children: every glyph in the payload is updated', async () => {
    // The compartment-drag contract (D61): cytoscape moves a compound's children with it, so the
    // on-screen payload carries the compartment AND its children's new absolute positions; the
    // save updates the compartment glyph AND the child glyphs together — no silent divergence.
    const session = await openFixture('layout_example_library.xml');
    const shift = 75;
    const payload: SaveLayoutNodePosition[] = [
      // The compartment glyph at a new centre…
      { kind: 'compartment', refId: 'default', x: 300 + shift, y: 300 + shift },
      // …and every species (all children of the `default` compartment in the fixture) at its
      // moved centre.
      ...Array.from({ length: 8 }, (_, i) => ({
        kind: 'species' as const,
        refId: `__s${i}`,
        x: 100 + i * 40 + shift,
        y: 150 + (i % 4) * 50 + shift,
      })),
    ];
    await session.saveLayoutPositions(payload);
    for (const node of payload) {
      const centre = glyphCentre(session, node.kind, node.refId);
      expect(centre, `no glyph for ${node.kind} ${node.refId}`).not.toBeNull();
      expect(centre!.x).toBeCloseTo(node.x, 1);
      expect(centre!.y).toBeCloseTo(node.y, 1);
    }
  });

  it('refuses honestly and writes nothing: unknown kind, empty payload, malformed coordinates', async () => {
    const session = await openFixture('network_metabolites_selfauthored.xml');
    const baseline = session.serialize();
    const depth = session.historyState().depth;

    await expect(
      session.saveLayoutPositions([
        { kind: 'gene' as unknown as SaveLayoutNodePosition['kind'], refId: 'A', x: 1, y: 2 },
      ]),
    ).rejects.toThrow();
    await expect(session.saveLayoutPositions([])).rejects.toThrow();
    await expect(
      session.saveLayoutPositions([
        {
          kind: 'species',
          refId: 'A',
          x: Number.NaN,
          y: 2,
        },
      ]),
    ).rejects.toThrow();
    expect(session.serialize()).toBe(baseline);
    expect(session.historyState().depth).toBe(depth);
  });

  it('refuses a reaction glyph with no species to reference (the content model needs one)', async () => {
    // A self-authored document: a reaction but NO species — the library's content model requires
    // every reactionGlyph to carry a species-reference glyph naming an existing species glyph, so
    // the honest refusal is the only option (the transaction writes nothing).
    const noSpecies = `<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core" level="3" version="2">
  <model id="lonely">
    <listOfReactions>
      <reaction id="r1" reversible="false"/>
    </listOfReactions>
  </model>
</sbml>`;
    const session = new DocumentSession();
    await session.open(noSpecies);
    const baseline = session.serialize();
    await expect(
      session.saveLayoutPositions([{ kind: 'reaction', refId: 'r1', x: 10, y: 10 }]),
    ).rejects.toThrow(/species/);
    expect(session.serialize()).toBe(baseline);
  });
});
