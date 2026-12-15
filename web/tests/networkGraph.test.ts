/**
 * The reaction-network graph builder's tests (task C7 acceptance criterion 1; workbench spec
 * section 8 F-NET).
 *
 * Two halves:
 *
 *  1. the **convention** on crafted input — what is counted (species nodes, reaction nodes,
 *     compartment compound nodes; edges reactant→reaction, reaction→product, modifier→reaction,
 *     one edge per resolved speciesReference, unresolved references counted and never drawn), and
 *     the filters/search the view applies on top;
 *  2. the **sweep over the bundled examples with reactions**: for every example, the expected
 *     node and edge counts are DERIVED from the worker's own `read.list` answers (the library's
 *     lists through `DocumentSession` — the same data the UI feeds the builder), never hardcoded.
 *     The builder and the derivation are independent readings of the same rows, exactly like
 *     `outlineCounts.test.ts`'s two readings of the library.
 *
 * The counting convention this test pins is documented in `docs/ARCHITECTURE.md` §4h, so the
 * later package views (C8) and the final sweep use the same definition.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import init from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { DocumentSession } from '../src/worker/document';
import {
  buildNetworkGraph,
  filterNetworkGraph,
  networkGraphSummary,
  networkSearchHits,
  CURRENCY_METABOLITES_DEFAULT,
  type NetworkGraphInput,
} from '../src/lib/networkGraph';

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

/* -------------------------------------------------------------------------------------------- */
/* 1. The convention on crafted input                                                            */
/* -------------------------------------------------------------------------------------------- */

const CRAFTED: NetworkGraphInput = {
  compartments: [
    { id: 'cyto', name: 'Cytoplasm' },
    { id: 'mito', name: null },
  ],
  species: [
    { id: 'A', name: 'Substrate A', compartment: 'cyto' },
    { id: 'B', name: null, compartment: 'cyto' },
    { id: 'C', name: 'C', compartment: 'mito' },
    { id: 'D', name: 'rooted', compartment: 'nowhere' }, // an undeclared compartment: root placement
    { id: 'E', name: 'no compartment', compartment: null },
  ],
  reactions: [
    {
      id: 'r1',
      name: 'A + B -> C',
      equation: {
        reactants: [
          { species: 'A', stoichiometry: 1 },
          { species: 'B', stoichiometry: null },
        ],
        products: [{ species: 'C', stoichiometry: 2 }],
        modifiers: [{ species: 'A', stoichiometry: null }], // a modifier that is also a reactant:
        reversible: false, // two edges, different roles — the graph does not merge them
      },
    },
    {
      id: 'r2',
      name: 'C -> ?',
      equation: {
        reactants: [{ species: 'C', stoichiometry: 1 }],
        products: [{ species: 'ghost', stoichiometry: 1 }], // undeclared species: unresolved
        modifiers: [{ species: null, stoichiometry: null }], // a broken reference: unresolved
        reversible: true,
      },
    },
    { id: 'r3', name: 'no sides', equation: undefined },
  ],
};

describe('the network graph convention (crafted input)', () => {
  const graph = buildNetworkGraph(CRAFTED);

  it('counts one node per species, reaction and compartment, with the compound parenting', () => {
    expect(graph.nodes.filter((n) => n.kind === 'species')).toHaveLength(5);
    expect(graph.nodes.filter((n) => n.kind === 'reaction')).toHaveLength(3);
    expect(graph.nodes.filter((n) => n.kind === 'compartment')).toHaveLength(2);
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    expect(byId.get('species:A')?.parent).toBe('compartment:cyto');
    expect(byId.get('species:C')?.parent).toBe('compartment:mito');
    // An undeclared compartment and an absent one both place the species at the root — honest,
    // never a invented compound node.
    expect(byId.get('species:D')?.parent).toBeNull();
    expect(byId.get('species:E')?.parent).toBeNull();
  });

  it('counts one edge per resolved speciesReference, by role and direction', () => {
    // r1: A->r1, B->r1, r1->C, A->r1 (modifier) = 4; r2: C->r2 = 1 (the ghost and the null are
    // unresolved); r3: none. Total 5.
    expect(graph.edges).toHaveLength(5);
    const roles = graph.edges.map((e) => `${e.source}->${e.target}:${e.role}`).sort();
    expect(roles).toEqual(
      [
        'reaction:r1->species:C:product',
        'species:A->reaction:r1:modifier',
        'species:A->reaction:r1:reactant',
        'species:B->reaction:r1:reactant',
        'species:C->reaction:r2:reactant',
      ].sort(),
    );
    // Parallel edges keep unique ids.
    expect(new Set(graph.edges.map((e) => e.id)).size).toBe(graph.edges.length);
  });

  it('counts the unresolved references and never draws them', () => {
    expect(graph.unresolvedReferences).toBe(2);
    expect(graph.duplicateIds).toBe(0);
  });

  it('summarises the graph', () => {
    expect(networkGraphSummary(graph)).toEqual({
      species: 5,
      reactions: 3,
      compartments: 2,
      edges: 5,
    });
  });

  it('filters: hide-species drops every species node and its edges', () => {
    const filtered = filterNetworkGraph(graph, { hideSpecies: true, currencyMetabolites: [] });
    expect(filtered.nodes.filter((n) => n.kind === 'species')).toHaveLength(0);
    expect(filtered.hiddenSpecies).toBe(5);
    // Only the reaction nodes and the (now childless) compartments remain; every edge touched a
    // species, so none survives.
    expect(filtered.edges).toHaveLength(0);
    expect(filtered.nodes).toHaveLength(5);
  });

  it('filters: the currency list hides exactly its identifiers', () => {
    const withCurrency: NetworkGraphInput = {
      compartments: [],
      species: [
        { id: 'H2O', name: null, compartment: null },
        { id: 'ATP', name: null, compartment: null },
        { id: 'A', name: null, compartment: null },
      ],
      reactions: [
        {
          id: 'r1',
          name: null,
          equation: {
            reactants: [
              { species: 'H2O', stoichiometry: null },
              { species: 'A', stoichiometry: null },
            ],
            products: [{ species: 'ATP', stoichiometry: null }],
            modifiers: [],
            reversible: false,
          },
        },
      ],
    };
    const g = buildNetworkGraph(withCurrency);
    const filtered = filterNetworkGraph(g, {
      hideSpecies: false,
      currencyMetabolites: CURRENCY_METABOLITES_DEFAULT,
    });
    // The reaction node survives (only species are filtered), and with it the one edge whose
    // BOTH ends survived: species:A → reaction:r1. The H2O and ATP edges go with their nodes.
    expect(filtered.nodes.map((n) => n.id)).toEqual(['species:A', 'reaction:r1']);
    expect(filtered.edges.map((e) => `${e.source}->${e.target}:${e.role}`)).toEqual([
      'species:A->reaction:r1:reactant',
    ]);
    expect(filtered.hiddenSpecies).toBe(2);
  });

  it('search: the hits are the case-insensitive id/name substring matches', () => {
    const hits = networkSearchHits(graph, 'sub');
    expect(hits.has('species:A')).toBe(true); // the name "Substrate A"
    expect(hits.has('species:C')).toBe(false);
    expect(networkSearchHits(graph, '  ').size).toBe(0);
    expect(networkSearchHits(graph, 'r1').has('reaction:r1')).toBe(true);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* 2. The sweep over the bundled examples — expected counts DERIVED from read.list               */
/* -------------------------------------------------------------------------------------------- */

describe('the graph counts equal the library\u2019s lists for every bundled example', () => {
  beforeAll(ensureModule);

  it('matches, for every example with reactions, the counts derived from read.list', async () => {
    const exampleDir = resolve(webRoot, 'public/examples');
    const files = readdirSync(exampleDir).filter((f) => f.endsWith('.xml'));
    expect(files.length).toBeGreaterThan(0);

    let withReactions = 0;
    for (const file of files) {
      const text = readFileSync(resolve(exampleDir, file), 'utf8');
      const session = new DocumentSession();
      await session.open(text);
      try {
        // A document may not HAVE a group at all (the Level 1 example resolves no typed model;
        // its structural walk still reports what it contains) — a missing group is an empty list,
        // never a failure of the sweep.
        const listOrEmpty = async (
          kind: string,
          columns?: string[],
        ): Promise<Awaited<ReturnType<DocumentSession['list']>>> => {
          try {
            return await session.list(kind, {
              offset: 0,
              limit: 100_000,
              ...(columns === undefined ? {} : { columns }),
            });
          } catch (error) {
            if (String(error).includes('no component group')) {
              return { revision: 0, listName: kind, total: 0, items: [] };
            }
            throw error;
          }
        };
        const compartments = await listOrEmpty('compartments');
        const species = await listOrEmpty('species', ['compartment']);
        const reactions = await listOrEmpty('reactions');
        for (const result of [compartments, species, reactions]) {
          expect(result.revision).toBeGreaterThanOrEqual(0);
        }
        const speciesRows = species.items;
        const reactionRows = reactions.items;
        if (reactionRows.length === 0) {
          continue; // the convention's edge cases are covered by the crafted input above
        }
        withReactions += 1;

        // The DERIVATION (independent of the builder): the species id set from the rows; the
        // expected edges = the references whose species resolves.
        const speciesIds = new Set(speciesRows.map((row) => row.id).filter((id) => id !== null));
        let expectedEdges = 0;
        let expectedUnresolved = 0;
        for (const row of reactionRows) {
          const equation = row.equation;
          if (equation === undefined) {
            continue;
          }
          for (const ref of [...equation.reactants, ...equation.products, ...equation.modifiers]) {
            if (ref.species !== null && speciesIds.has(ref.species)) {
              expectedEdges += 1;
            } else {
              expectedUnresolved += 1;
            }
          }
        }
        const expectedSpecies = speciesIds.size;
        const expectedReactions = new Set(
          reactionRows.map((row) => row.id).filter((id) => id !== null),
        ).size;
        const expectedCompartments = new Set(
          compartments.items.map((row) => row.id).filter((id) => id !== null),
        ).size;

        const compartmentValue = (row: (typeof speciesRows)[number]): string | null => {
          const read = row.values?.['compartment'];
          if (read === undefined) {
            return null;
          }
          if (read.state === 'ok') {
            return typeof read.value === 'string' ? read.value : null;
          }
          if (read.state === 'untyped') {
            return read.raw;
          }
          return null;
        };

        const graph = buildNetworkGraph({
          compartments: compartments.items.map((row) => ({ id: row.id ?? '', name: row.name })),
          species: speciesRows.map((row) => ({
            id: row.id ?? '',
            name: row.name,
            compartment: compartmentValue(row),
          })),
          reactions: reactionRows.map((row) => ({
            id: row.id ?? '',
            name: row.name,
            equation: row.equation,
          })),
        });

        expect(
          graph.nodes.filter((n) => n.kind === 'species').length,
          `${file}: species nodes`,
        ).toBe(expectedSpecies);
        expect(
          graph.nodes.filter((n) => n.kind === 'reaction').length,
          `${file}: reaction nodes`,
        ).toBe(expectedReactions);
        expect(
          graph.nodes.filter((n) => n.kind === 'compartment').length,
          `${file}: compartment nodes`,
        ).toBe(expectedCompartments);
        expect(graph.edges.length, `${file}: edges`).toBe(expectedEdges);
        expect(graph.unresolvedReferences, `${file}: unresolved`).toBe(expectedUnresolved);
      } finally {
        session.close();
      }
    }
    // The sweep is not vacuous: the bundled examples with reactions must include the largest.
    expect(withReactions).toBeGreaterThanOrEqual(2);
  });
});
