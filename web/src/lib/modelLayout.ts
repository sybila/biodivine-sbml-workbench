/**
 * The "Use model layout" position mapping (task C7; workbench spec section 8 F-NET: "If the model
 * has a **layout** (layout package), offer 'Use model layout', which places nodes from the glyph
 * bounding boxes").
 *
 * This module is a **pure function** with an exact-match unit test on the library's
 * `test-inputs/test-layout/layout_example.xml` (the acceptance criterion): glyph coordinates →
 * node positions, with the coordinate convention recorded — decision D37.
 *
 * **The convention**: the layout package's coordinates are consumed as they are stored, in an
 * SVG-native space (x right, y DOWN). A node's position is the CENTER of its glyph's bounding
 * box (`x + width/2`, `y + height/2`) — the same point the layout-drawing view renders the glyph
 * around, so the two views agree by construction. No flip is applied; D37 records the research
 * trail (the authoritative spec text could not be fetched in this environment) and the one-line
 * reversal point should the maintainer's knowledge contradict the choice.
 *
 * Coverage is honest: a species or reaction WITHOUT a glyph keeps its automatic (fcose) position
 * — the mapping reports what it placed (`placedSpecies`, `placedReactions`) and the view says so.
 * Compartment compounds are not placed by the mapping (Cytoscape sizes a compound around its
 * children; a stored compartment glyph would fight that — recorded in D37).
 */

import type { LayoutBox, StoredLayout } from '../protocol/messages';
import type { NetworkGraph } from './networkGraph';

/** A node position in the graph's coordinate space. */
export interface NodePosition {
  x: number;
  y: number;
}

/** The center of a glyph bounding box: the point a node is placed at. A box without width/height
 *  contributes a zero extent (its position IS its center); a box without a position cannot be
 *  placed and is reported by the caller as unplaced. */
export function boxCenter(box: LayoutBox): NodePosition | null {
  if (box.x === null || box.y === null) {
    return null;
  }
  const width = box.width ?? 0;
  const height = box.height ?? 0;
  return { x: box.x + width / 2, y: box.y + height / 2 };
}

/** What the mapping placed (and what it could not). */
export interface ModelLayoutPositions {
  /** Node id → position, for every node a glyph covers. */
  positions: Map<string, NodePosition>;
  placedSpecies: number;
  placedReactions: number;
  /** Species/reaction nodes the graph has but no glyph covers (they keep their automatic
   *  position — the view reports the number honestly). */
  unplacedSpecies: number;
  unplacedReactions: number;
}

/** Maps the stored layout's glyph positions onto the graph's nodes (the pure function of the
 *  module doc). Glyphs whose reference does not name a node of THIS graph (a glyph for a species
 *  the graph filtered out, a stale reference) are ignored — the mapping is a function of the two
 *  inputs and nothing else. */
export function modelLayoutPositions(
  graph: Pick<NetworkGraph, 'nodes'>,
  layouts: readonly StoredLayout[],
): ModelLayoutPositions {
  const nodeIds = new Set(graph.nodes.map((node) => node.id));
  const positions = new Map<string, NodePosition>();
  let placedSpecies = 0;
  let placedReactions = 0;

  for (const layout of layouts) {
    for (const glyph of layout.glyphs) {
      if (glyph.refersTo === null) {
        continue;
      }
      const kind =
        glyph.kind === 'speciesGlyph'
          ? 'species'
          : glyph.kind === 'reactionGlyph'
            ? 'reaction'
            : null;
      if (kind === null) {
        continue; // compartment/text/general glyphs carry no node placement (D37)
      }
      const nodeId = `${kind}:${glyph.refersTo}`;
      if (!nodeIds.has(nodeId) || positions.has(nodeId)) {
        continue; // not this graph's node, or an earlier layout already placed it
      }
      const center = boxCenter(glyph.box);
      if (center === null) {
        continue; // a glyph without a usable position cannot place anything
      }
      positions.set(nodeId, center);
      if (kind === 'species') {
        placedSpecies += 1;
      } else {
        placedReactions += 1;
      }
    }
  }

  let totalSpecies = 0;
  let totalReactions = 0;
  for (const node of graph.nodes) {
    if (node.kind === 'species') totalSpecies += 1;
    else if (node.kind === 'reaction') totalReactions += 1;
  }
  return {
    positions,
    placedSpecies,
    placedReactions,
    unplacedSpecies: totalSpecies - placedSpecies,
    unplacedReactions: totalReactions - placedReactions,
  };
}
