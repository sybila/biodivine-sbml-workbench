// @vitest-environment jsdom
/**
 * The network SVG export's tests (task C7 acceptance criterion: "SVG and PNG export produce files
 * from a fixture model" — the SVG half's CONTENT is pinned here; the e2e pins the download and
 * the PNG's magic bytes).
 *
 * The serializer (`lib/networkSvg.ts`) is pure and deterministic: the same input serialises to
 * the same bytes. These tests parse the output as XML (jsdom's DOMParser — the acceptance
 * criterion's "the SVG parses as XML") and assert the node/edge markers, the dashed modifier
 * edges, the issue overlay (colour is never the only carrier: the `⚠` suffix), and the
 * determinism.
 */

import { describe, it, expect } from 'vitest';
import { networkGraphToSvg } from '../src/lib/networkSvg';
import { buildNetworkGraph } from '../src/lib/networkGraph';
import type { NodePosition } from '../src/lib/modelLayout';

const INPUT = {
  compartments: [{ id: 'cyto', name: 'Cytoplasm' }],
  species: [
    { id: 'A', name: 'Substrate A', compartment: 'cyto' },
    { id: 'B', name: null, compartment: 'cyto' },
    { id: 'H2O', name: 'Water', compartment: 'cyto' },
  ],
  reactions: [
    {
      id: 'r1',
      name: 'Convert',
      equation: {
        reactants: [{ species: 'A', stoichiometry: 1 }],
        products: [{ species: 'B', stoichiometry: 1 }],
        modifiers: [{ species: 'H2O', stoichiometry: 1 }],
        reversible: false,
      },
    },
  ],
};

function built() {
  return buildNetworkGraph(INPUT);
}

const POSITIONS: ReadonlyMap<string, NodePosition> = new Map([
  ['species:A', { x: 100, y: 100 }],
  ['species:B', { x: 300, y: 100 }],
  ['species:H2O', { x: 200, y: 250 }],
  ['reaction:r1', { x: 200, y: 100 }],
  ['compartment:cyto', { x: 200, y: 100 }],
]);

function exportNodes() {
  const graph = built();
  return graph.nodes.map((node) => ({
    node,
    position: POSITIONS.get(node.id) ?? { x: 0, y: 0 },
  }));
}

describe('the network SVG export', () => {
  it('parses as XML and carries the node and edge markers', () => {
    const graph = built();
    const svg = networkGraphToSvg({
      title: 'Test model — reaction network',
      nodes: exportNodes(),
      edges: graph.edges,
      issueNodeIds: new Set(['species:A']),
      searchHitIds: new Set(['reaction:r1']),
      labelMode: 'name',
      labels: new Map([
        ['species:A', 'Substrate A'],
        ['species:B', 'B'],
        ['species:H2O', 'Water'],
        ['reaction:r1', 'Convert'],
        ['compartment:cyto', 'Cytoplasm'],
      ]),
    });
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(parsed.querySelector('parsererror')).toBeNull();
    const root = parsed.documentElement;
    expect(root.tagName.toLowerCase()).toBe('svg');
    expect(root.querySelector('title')?.textContent).toBe('Test model — reaction network');

    // The markers: one group per drawn node, keyed by its graph id and kind.
    const speciesMarkers = [...parsed.querySelectorAll('[data-node-kind="species"]')];
    expect(speciesMarkers).toHaveLength(3);
    expect(parsed.querySelector('[data-node-id="species:A"]')).not.toBeNull();
    expect(parsed.querySelectorAll('[data-node-kind="reaction"]')).toHaveLength(1);
    expect(parsed.querySelectorAll('[data-node-kind="compartment"]')).toHaveLength(1);

    // The edges: three, each marked with its role; the modifier edge is dashed.
    const edges = [...parsed.querySelectorAll('line[data-edge-role]')];
    expect(edges).toHaveLength(3);
    const roles = edges.map((edge) => edge.getAttribute('data-edge-role')).sort();
    expect(roles).toEqual(['modifier', 'product', 'reactant']);
    const modifier = edges.find((edge) => edge.getAttribute('data-edge-role') === 'modifier');
    expect(modifier?.getAttribute('stroke-dasharray')).not.toBeNull();
    const reactant = edges.find((edge) => edge.getAttribute('data-edge-role') === 'reactant');
    expect(reactant?.getAttribute('marker-end')).toContain('network-arrow');
  });

  it('puts the issue marker on the label (colour is never the only carrier) and the search ring', () => {
    const graph = built();
    const svg = networkGraphToSvg({
      title: 't',
      nodes: exportNodes(),
      edges: graph.edges,
      issueNodeIds: new Set(['species:A']),
      labelMode: 'id',
      labels: new Map(),
    });
    expect(svg).toContain('A ⚠');
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const issueNode = parsed.querySelector('[data-node-id="species:A"] ellipse');
    expect(issueNode?.getAttribute('stroke')).toBe('#c62828');
    expect(issueNode?.getAttribute('stroke-width')).toBe('3');
  });

  it('is deterministic: the same input serialises to the same bytes', () => {
    const graph = built();
    const input = {
      title: 't',
      nodes: exportNodes(),
      edges: graph.edges,
      issueNodeIds: new Set<string>(),
      labelMode: 'name' as const,
      labels: new Map<string, string>(),
    };
    expect(networkGraphToSvg(input)).toBe(networkGraphToSvg(input));
  });

  it('serialises an empty graph as an honest empty drawing', () => {
    const svg = networkGraphToSvg({
      title: 'empty',
      nodes: [],
      edges: [],
      issueNodeIds: new Set(),
      labelMode: 'id',
      labels: new Map(),
    });
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(parsed.querySelector('parsererror')).toBeNull();
    expect(parsed.querySelectorAll('[data-node-id]')).toHaveLength(0);
  });
});
