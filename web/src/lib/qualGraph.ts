/**
 * The qual regulatory-graph builder (task C8; workbench spec section 8 F-PKG, qual item: "a
 * regulatory graph, with qualitative species as nodes and transition inputs to outputs as edges,
 * the `sign` shown as arrow or bar heads").
 *
 * PURE and deterministic (the `lib/networkGraph.ts` discipline): it turns the `read.qual` walk
 * into node positions and edge geometry — no DOM, no Cytoscape (decision D39: the qual graph is
 * small and needs no graph computation or canvas interaction, so it renders as plain SVG in the
 * view, the D37 layout-drawing precedent, and Cytoscape stays out of the initial budget).
 *
 * Counting convention (ARCHITECTURE §4h extension, task C8): one NODE per qualitative species;
 * one EDGE per RESOLVED (transition input × transition output) pair — an input that names no
 * qualitative species of the document, or an output that names one, is COUNTED as unresolved and
 * never drawn (the network graph's honesty rule). A self-referencing pair (an input and an output
 * of the same transition naming one species) is a self-loop, drawn as a loop.
 *
 * The layout is a deterministic circle: species in document order around a centre, edges as
 * quadratic Béziers bowed toward the centre (parallel edges between the same pair fan out by
 * index). The `sign` decides the head the VIEW draws: `positive` → arrowhead, `negative` → bar
 * (T-head), `dual`/`unknown`/absent → a dashed line with a `?` label (the package's own enum is
 * open, so an unknown sign degrades honestly instead of guessing).
 */

import type { QualResult, QualSpeciesData } from '../protocol/messages';

/** One node of the graph: a qualitative species at its circle position. */
export interface QualGraphNode {
  id: string;
  label: string;
  x: number;
  y: number;
}

/** One edge of the graph: an input → output pair of one transition. `sign` is the package's enum
 *  verbatim (`null` when the input carries none); `path` is the trimmed quadratic/cubic SVG `d`. */
export interface QualGraphEdge {
  key: string;
  from: string;
  to: string;
  transitionId: string | null;
  sign: string | null;
  /** `true` when `from === to` (a self-loop). */
  selfLoop: boolean;
  path: string;
}

export interface QualGraphBuildResult {
  nodes: QualGraphNode[];
  edges: QualGraphEdge[];
  /** (input × output) pairs the walk could not resolve to two qualitative species — counted,
   *  never drawn (the view reports the number). */
  unresolved: number;
}

/** The drawing area of the graph (SVG viewBox units). */
export const QUAL_GRAPH_WIDTH = 680;
export const QUAL_GRAPH_HEIGHT = 460;
/** The node radius the view draws (the geometry trims edges to it). */
export const QUAL_NODE_RADIUS = 24;

/** Builds the graph. Species in walk (document) order on a circle; edges in walk order. */
export function buildQualGraph(qual: QualResult): QualGraphBuildResult {
  const speciesWithId = qual.species.filter((s): s is QualSpeciesData => s.id !== null);
  const seen = new Set<string>();
  const nodes: QualGraphNode[] = [];
  const cx = QUAL_GRAPH_WIDTH / 2;
  const cy = QUAL_GRAPH_HEIGHT / 2;
  const n = speciesWithId.length;
  const radius = n <= 1 ? 0 : Math.min(QUAL_GRAPH_WIDTH, QUAL_GRAPH_HEIGHT) * 0.36;
  speciesWithId.forEach((species, index) => {
    if (seen.has(species.id as string)) {
      return; // a duplicate id (invalid document): one node, counted once
    }
    seen.add(species.id as string);
    // Deterministic circle: first species at the top, clockwise.
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / Math.max(n, 1);
    nodes.push({
      id: species.id as string,
      label: species.name ?? (species.id as string),
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
    });
  });

  const position = new Map(nodes.map((node) => [node.id, node]));
  const edges: QualGraphEdge[] = [];
  let unresolved = 0;
  // Parallel-edge fan-out: edges between the same ordered pair bow by index.
  const parallel = new Map<string, number>();
  for (const transition of qual.transitions) {
    for (const input of transition.inputs) {
      for (const output of transition.outputs) {
        const from = input.qualitativeSpecies;
        const to = output.qualitativeSpecies;
        if (from === null || to === null || !position.has(from) || !position.has(to)) {
          unresolved += 1;
          continue;
        }
        const pairKey = `${from}→${to}`;
        const index = parallel.get(pairKey) ?? 0;
        parallel.set(pairKey, index + 1);
        edges.push({
          key: `${transition.path ?? transition.id ?? 'transition'}:${from}→${to}#${index}`,
          from,
          to,
          transitionId: transition.id,
          sign: input.sign,
          selfLoop: from === to,
          path: edgePath(
            position.get(from) as QualGraphNode,
            position.get(to) as QualGraphNode,
            index,
            cx,
            cy,
          ),
        });
      }
    }
  }
  return { nodes, edges, unresolved };
}

/** The SVG path of one edge, trimmed to the node boundaries so the head markers stay visible. */
function edgePath(
  from: QualGraphNode,
  to: QualGraphNode,
  parallelIndex: number,
  cx: number,
  cy: number,
): string {
  const r = QUAL_NODE_RADIUS;
  if (from.id === to.id) {
    // A self-loop: a cubic that leaves and returns to the node, bulging AWAY from the graph
    // centre (a loop through the centre would be unreadable).
    const outwardX = from.x === cx && from.y === cy ? 0 : from.x - cx;
    const outwardY = from.y === cy ? -1 : from.y - cy;
    const norm = Math.hypot(outwardX, outwardY) || 1;
    const ux = outwardX / norm;
    const uy = outwardY / norm;
    // Perpendicular offsets for the two attachment points.
    const px = -uy;
    const py = ux;
    const start = {
      x: from.x + px * r * 0.7 + ux * r * 0.7,
      y: from.y + py * r * 0.7 + uy * r * 0.7,
    };
    const end = {
      x: from.x - px * r * 0.7 + ux * r * 0.7,
      y: from.y - py * r * 0.7 + uy * r * 0.7,
    };
    const reach = r + 26 + parallelIndex * 10;
    const c1 = { x: start.x + ux * reach + px * 18, y: start.y + uy * reach + py * 18 };
    const c2 = { x: end.x + ux * reach - px * 18, y: end.y + uy * reach - py * 18 };
    return `M ${round(start.x)} ${round(start.y)} C ${round(c1.x)} ${round(c1.y)}, ${round(c2.x)} ${round(c2.y)}, ${round(end.x)} ${round(end.y)}`;
  }
  // The control point: the midpoint bowed toward the centre; parallel edges fan out.
  const midX = (from.x + to.x) / 2;
  const midY = (from.y + to.y) / 2;
  const bow = 0.25 + parallelIndex * 0.18;
  const ctrlX = midX + (cx - midX) * bow;
  const ctrlY = midY + (cy - midY) * bow;
  const start = trimTowards(from, ctrlX, ctrlY, r);
  // Extra room at the target for the head marker (arrow or bar).
  const end = trimTowards(to, ctrlX, ctrlY, r + 6);
  return `M ${round(start.x)} ${round(start.y)} Q ${round(ctrlX)} ${round(ctrlY)}, ${round(end.x)} ${round(end.y)}`;
}

/** The point on `node`'s boundary towards `(tx, ty)`. */
function trimTowards(
  node: QualGraphNode,
  tx: number,
  ty: number,
  distance: number,
): { x: number; y: number } {
  const dx = tx - node.x;
  const dy = ty - node.y;
  const norm = Math.hypot(dx, dy) || 1;
  return { x: node.x + (dx / norm) * distance, y: node.y + (dy / norm) * distance };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

/** The marker id an edge's `sign` selects (the view draws the defs): arrow, bar, or the dashed
 *  unknown head. */
export function signMarker(sign: string | null): 'positive' | 'negative' | 'unknown' {
  if (sign === 'positive') {
    return 'positive';
  }
  if (sign === 'negative') {
    return 'negative';
  }
  return 'unknown';
}
