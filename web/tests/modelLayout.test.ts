/**
 * The "Use model layout" position mapping's tests (task C7 acceptance criterion 2; workbench
 * spec section 8 F-NET: "If the model has a layout ... offer 'Use model layout', which places
 * nodes from the glyph bounding boxes").
 *
 * The mapping (`lib/modelLayout.ts`) is a PURE function; this test asserts it EXACTLY on the
 * library's own `test-inputs/test-layout/layout_example.xml`, through the worker's own
 * `read.layout` code path (`DocumentSession.layout()` — the same answer the UI gets):
 *
 *  - the walk's output is pinned against the fixture's known glyph coordinates (the fixture is a
 *    fixed file in the sibling checkout; its coordinates are facts, not inventions);
 *  - the mapping places every species glyph at its bounding-box CENTRE and every reaction glyph
 *    at its bounding-box centre — exact coordinates, no tolerance;
 *  - the `__s0` case: the fixture's species `__s0` (referenced from reaction r0, whose
 *    speciesReferenceGlyph `srg0` links it to species glyph `sg0`) is placed at sg0's centre;
 *  - a document WITHOUT layout content answers `present: false` (the network view then offers
 *    only the automatic layout — the honest absence).
 *
 * The coordinate convention (no flip; the values cross exactly as stored) is decision D37.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import { boxCenter, modelLayoutPositions } from '../src/lib/modelLayout';
import { buildNetworkGraph } from '../src/lib/networkGraph';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');
const repoRoot = resolve(webRoot, '..');
const LAYOUT_FIXTURE = resolve(
  repoRoot,
  '../biodivine-lib-sbml/test-inputs/test-layout/layout_example.xml',
);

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

describe('the model-layout position mapping (the library\u2019s layout fixture)', () => {
  beforeAll(ensureModule);

  it('reads the stored layout through read.layout, pinned to the fixture\u2019s coordinates', async () => {
    const session = new DocumentSession();
    await session.open(readFileSync(LAYOUT_FIXTURE, 'utf8'));
    try {
      const layout = session.layout();
      expect(layout.present).toBe(true);
      expect(layout.layouts).toHaveLength(1);
      const [stored] = layout.layouts;
      expect(stored?.id).toBe('layout1');
      expect(stored?.width).toBe(800);
      expect(stored?.height).toBe(600);

      const speciesGlyphs = stored?.glyphs.filter((g) => g.kind === 'speciesGlyph') ?? [];
      const reactionGlyphs = stored?.glyphs.filter((g) => g.kind === 'reactionGlyph') ?? [];
      expect(speciesGlyphs).toHaveLength(8);
      expect(reactionGlyphs).toHaveLength(3);
      expect(stored?.glyphs.filter((g) => g.kind === 'compartmentGlyph')).toHaveLength(1);
      expect(stored?.glyphs.filter((g) => g.kind === 'textGlyph')).toHaveLength(8);
      expect(stored?.glyphs.filter((g) => g.kind === 'generalGlyph')).toHaveLength(1);

      // The fixture's known coordinates (facts about the fixed file — pinned so a fixture change
      // is a deliberate act, the same discipline as the library's census pins).
      const sg0 = speciesGlyphs.find((g) => g.id === 'sg0');
      expect(sg0?.refersTo).toBe('__s0');
      expect(sg0?.box).toEqual({ x: 50, y: 50, width: 40, height: 20 });
      const rg0 = reactionGlyphs.find((g) => g.id === 'rg0');
      expect(rg0?.refersTo).toBe('r0');
      expect(rg0?.box).toEqual({ x: 100, y: 80, width: 60, height: 20 });
      // The curve faithfulness data crosses: rg0's LineSegment, rg1's CubicBezier.
      expect(rg0?.curve?.segments).toHaveLength(1);
      expect(rg0?.curve?.segments[0]?.type).toBe('LineSegment');
      const rg1 = reactionGlyphs.find((g) => g.id === 'rg1');
      expect(rg1?.curve?.segments[0]?.type).toBe('CubicBezier');
      expect(rg1?.curve?.segments[0]?.basePoint1).toEqual({ x: 0, y: 200 });
      // The reaction glyph's species-reference glyphs cross with their roles.
      expect(rg0?.referenceGlyphs.map((r) => r.role)).toEqual([
        'substrate',
        'substrate',
        'product',
      ]);
    } finally {
      session.close();
    }
  });

  it('places every node at its glyph\u2019s bounding-box centre — exact match', async () => {
    const session = new DocumentSession();
    await session.open(readFileSync(LAYOUT_FIXTURE, 'utf8'));
    try {
      const layout = session.layout();
      const compartments = await session.list('compartments', { offset: 0, limit: 1000 });
      const species = await session.list('species', {
        offset: 0,
        limit: 1000,
        columns: ['compartment'],
      });
      const reactions = await session.list('reactions', { offset: 0, limit: 1000 });
      const graph = buildNetworkGraph({
        compartments: compartments.items.map((row) => ({ id: row.id ?? '', name: row.name })),
        species: species.items.map((row) => {
          const read = row.values?.['compartment'];
          const compartment =
            read !== undefined && read.state === 'ok' && typeof read.value === 'string'
              ? read.value
              : null;
          return { id: row.id ?? '', name: row.name, compartment };
        }),
        reactions: reactions.items.map((row) => ({
          id: row.id ?? '',
          name: row.name,
          equation: row.equation,
        })),
      });

      const positions = modelLayoutPositions(graph, layout.layouts);
      expect(positions.placedSpecies).toBe(8);
      expect(positions.placedReactions).toBe(3);
      expect(positions.unplacedSpecies).toBe(0);
      expect(positions.unplacedReactions).toBe(0);

      // The exact-match assertions: the bounding-box centres (the fixture's coordinates, decision
      // D37's convention — no flip).
      expect(positions.positions.get('species:__s0')).toEqual({ x: 70, y: 60 }); // sg0 (50,50,40,20)
      expect(positions.positions.get('species:__s1')).toEqual({ x: 140, y: 60 }); // sg1 (120,50)
      expect(positions.positions.get('species:__s5')).toEqual({ x: 220, y: 130 }); // sg5 (200,120)
      expect(positions.positions.get('species:__s7')).toEqual({ x: 200, y: 100 }); // sg7 (180,90)
      expect(positions.positions.get('reaction:r0')).toEqual({ x: 130, y: 90 }); // rg0 (100,80,60,20)
      expect(positions.positions.get('reaction:r1')).toEqual({ x: 190, y: 80 }); // rg1 (160,70)
      expect(positions.positions.get('reaction:r2')).toEqual({ x: 250, y: 110 }); // rg2 (220,100)

      // The `__s0` case the brief names: the species referenced from reaction r0 (its reference
      // glyph srg0 links sg0 to __sr0) is placed at sg0's centre — the glyph reference and the
      // reaction reference agree through the species id.
      const r0 = graph.nodes.find((n) => n.id === 'reaction:r0');
      expect(r0).toBeDefined();
      const reactantEdges = graph.edges.filter((e) => e.target === 'reaction:r0');
      expect(reactantEdges.map((e) => e.source).sort()).toEqual(['species:__s0', 'species:__s1']);
      expect(positions.positions.get('species:__s0')).toEqual(
        boxCenter({ x: 50, y: 50, width: 40, height: 20 }),
      );
    } finally {
      session.close();
    }
  });

  it('places nothing for a document without layout content (the honest absence)', async () => {
    const session = new DocumentSession();
    await session.open(
      readFileSync(
        resolve(webRoot, 'public/examples/cholesterol_metabolism_and_atherosclerosis.xml'),
        'utf8',
      ),
    );
    try {
      const layout = session.layout();
      expect(layout.present).toBe(false);
      expect(layout.layouts).toHaveLength(0);
    } finally {
      session.close();
    }
  });

  it('boxCenter is the pure centre function (and refuses a position-less box)', () => {
    expect(boxCenter({ x: 10, y: 20, width: 40, height: 20 })).toEqual({ x: 30, y: 30 });
    expect(boxCenter({ x: 0, y: 0, width: null, height: null })).toEqual({ x: 0, y: 0 });
    expect(boxCenter({ x: null, y: 5, width: 1, height: 1 })).toBeNull();
  });
});
