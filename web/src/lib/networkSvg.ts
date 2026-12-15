/**
 * The network graph's SVG serializer (task C7; workbench spec section 8 F-NET: "Export the view
 * as SVG and PNG").
 *
 * Cytoscape.js renders the interactive view on a canvas; its core has no SVG export, so the export
 * serialises the SAME graph model — the same nodes, the same edges, the same positions the canvas
 * shows — with this pure function. The result is what the unit tests parse (XML, with the node and
 * edge markers) and what the PNG export rasterises, so the two exports cannot drift apart.
 *
 * The output is deterministic (no timestamps, no random ids): the same input serialises to the
 * same bytes, which is what makes the download test's content assertions exact.
 */

import type { NetworkEdge, NetworkNode } from './networkGraph';
import type { NodePosition } from './modelLayout';

/** One node as the export draws it: the graph node plus its canvas position. */
export interface SvgExportNode {
  node: NetworkNode;
  position: NodePosition;
}

/** The input of {@link networkGraphToSvg}. */
export interface NetworkSvgInput {
  /** The document (or model) name for the `<title>`. */
  title: string;
  nodes: readonly SvgExportNode[];
  edges: readonly NetworkEdge[];
  /** Node ids carrying at least one validation issue (the issue overlay: a red ring and a `⚠`
   *  suffix on the label — colour is never the only carrier, spec section 10.3). */
  issueNodeIds: ReadonlySet<string>;
  /** Node ids the network view's search highlights (a heavier accent ring). */
  searchHitIds?: ReadonlySet<string>;
  labelMode: 'name' | 'id';
  labels: ReadonlyMap<string, string>;
}

/** The palette (fixed, theme-independent — the exported SVG stands alone): species blue,
 *  reaction green, compartment neutral. The issue ring and the search ring are the two accents. */
const COLORS = {
  species: '#2f6fb2',
  reaction: '#2e7d32',
  compartment: '#8a8f98',
  issue: '#c62828',
  search: '#f9a825',
  text: '#20242c',
  background: '#ffffff',
} as const;

const SPECIES_RX = 34;
const SPECIES_RY = 19;
const REACTION_W = 76;
const REACTION_H = 28;
const PAD = 48;
const COMPOUND_PAD = 34;

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Serialises the graph to a standalone SVG document (the F-NET SVG export). Nodes without a
 *  position are not drawable and are skipped (the caller's accounting reports them). */
export function networkGraphToSvg(input: NetworkSvgInput): string {
  const byId = new Map<string, SvgExportNode>();
  for (const entry of input.nodes) {
    byId.set(entry.node.id, entry);
  }

  // The drawing bounds: every placed node's extent, padded.
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const entry of input.nodes) {
    minX = Math.min(minX, entry.position.x - SPECIES_RX);
    minY = Math.min(minY, entry.position.y - SPECIES_RY);
    maxX = Math.max(maxX, entry.position.x + SPECIES_RX);
    maxY = Math.max(maxY, entry.position.y + SPECIES_RY);
  }
  if (!Number.isFinite(minX)) {
    // An empty graph still serialises (an honest empty drawing, not a failure).
    minX = 0;
    minY = 0;
    maxX = 100;
    maxY = 100;
  }
  const width = round(maxX - minX + 2 * PAD);
  const height = round(maxY - minY + 2 * PAD);
  const offsetX = round(PAD - minX);
  const offsetY = round(PAD - minY);
  const px = (value: number): number => round(value + offsetX);
  const py = (value: number): number => round(value + offsetY);

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">`,
  );
  parts.push(`<title>${escapeXml(input.title)}</title>`);
  parts.push(`<rect width="${width}" height="${height}" fill="${COLORS.background}"/>`);
  parts.push(
    `<defs><marker id="network-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="${COLORS.text}"/></marker></defs>`,
  );

  // Compartments first (behind everything): the bounding box of their placed members.
  for (const node of input.nodes) {
    if (node.node.kind !== 'compartment') {
      continue;
    }
    const members = input.nodes.filter(
      (candidate) => candidate.node.kind === 'species' && candidate.node.parent === node.node.id,
    );
    if (members.length === 0) {
      continue; // an empty compound draws nothing (its membership is the tables' business)
    }
    let cMinX = Number.POSITIVE_INFINITY;
    let cMinY = Number.POSITIVE_INFINITY;
    let cMaxX = Number.NEGATIVE_INFINITY;
    let cMaxY = Number.NEGATIVE_INFINITY;
    for (const member of members) {
      cMinX = Math.min(cMinX, member.position.x - SPECIES_RX);
      cMinY = Math.min(cMinY, member.position.y - SPECIES_RY);
      cMaxX = Math.max(cMaxX, member.position.x + SPECIES_RX);
      cMaxY = Math.max(cMaxY, member.position.y + SPECIES_RY);
    }
    parts.push(
      `<g data-node-id="${escapeXml(node.node.id)}" data-node-kind="compartment">` +
        `<rect x="${px(cMinX - COMPOUND_PAD)}" y="${py(cMinY - COMPOUND_PAD)}" width="${round(cMaxX - cMinX + 2 * COMPOUND_PAD)}" height="${round(cMaxY - cMinY + 2 * COMPOUND_PAD)}" fill="none" stroke="${COLORS.compartment}" stroke-width="1.5" stroke-dasharray="6 4" rx="10"/>` +
        `<text x="${px(cMinX - COMPOUND_PAD + 8)}" y="${py(cMinY - COMPOUND_PAD + 16)}" font-family="sans-serif" font-size="12" fill="${COLORS.compartment}">${escapeXml(input.labels.get(node.node.id) ?? node.node.refId)}</text>` +
        `</g>`,
    );
  }

  // Edges: straight lines between the node centers, under the nodes. Modifiers are dashed and
  // carry no arrowhead (the F-NET convention); the others point at their target.
  for (const edge of input.edges) {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (source === undefined || target === undefined) {
      continue; // an edge to a filtered-out node is not drawable
    }
    const dashed = edge.role === 'modifier';
    const marker = dashed ? '' : ` marker-end="url(#network-arrow)"`;
    parts.push(
      `<line data-edge-id="${escapeXml(edge.id)}" data-edge-role="${edge.role}" x1="${px(source.position.x)}" y1="${py(source.position.y)}" x2="${px(target.position.x)}" y2="${py(target.position.y)}" stroke="${COLORS.text}" stroke-width="1.4"${dashed ? ` stroke-dasharray="5 4"` : ''}${marker}/>`,
    );
  }

  // Nodes, then their labels.
  for (const entry of input.nodes) {
    const { node, position } = entry;
    const x = px(position.x);
    const y = py(position.y);
    const hasIssue = input.issueNodeIds.has(node.id);
    const isHit = input.searchHitIds?.has(node.id) ?? false;
    const ring = hasIssue ? COLORS.issue : isHit ? COLORS.search : null;
    const label = input.labels.get(node.id) ?? node.refId;
    const displayLabel = hasIssue ? `${label} ⚠` : label;
    if (node.kind === 'species') {
      parts.push(
        `<g data-node-id="${escapeXml(node.id)}" data-node-kind="species">` +
          `<ellipse cx="${x}" cy="${y}" rx="${SPECIES_RX}" ry="${SPECIES_RY}" fill="${COLORS.species}" fill-opacity="0.18" stroke="${ring ?? COLORS.species}" stroke-width="${ring === null ? 1.6 : 3}"/>` +
          `<text x="${x}" y="${round(y + 4)}" text-anchor="middle" font-family="monospace" font-size="12" fill="${COLORS.text}">${escapeXml(displayLabel)}</text>` +
          `</g>`,
      );
    } else if (node.kind === 'reaction') {
      parts.push(
        `<g data-node-id="${escapeXml(node.id)}" data-node-kind="reaction">` +
          `<rect x="${round(x - REACTION_W / 2)}" y="${round(y - REACTION_H / 2)}" width="${REACTION_W}" height="${REACTION_H}" rx="7" fill="${COLORS.reaction}" fill-opacity="0.16" stroke="${ring ?? COLORS.reaction}" stroke-width="${ring === null ? 1.6 : 3}"/>` +
          `<text x="${x}" y="${round(y + 4)}" text-anchor="middle" font-family="monospace" font-size="11" fill="${COLORS.text}">${escapeXml(displayLabel)}</text>` +
          `</g>`,
      );
    }
    // Compartment nodes were drawn above (their compound rectangles).
  }

  parts.push('</svg>');
  return parts.join('\n');
}
