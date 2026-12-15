/**
 * The reaction-network graph builder (task C7; workbench spec section 8 F-NET).
 *
 * This module is **pure**: it takes the plain row data the worker's `read.list` answers (species,
 * compartments, reactions with their equation data) and computes the bipartite graph the network
 * view renders — and the unit test that pins the graph's node/edge counts derives the expected
 * values from the very same `read.list` data (the advisor's condition: never hardcoded numbers).
 *
 * **The counting convention** (documented in `docs/ARCHITECTURE.md` §4h so later tasks use the
 * same definition):
 *
 *  - one **species node** per species in `listOfSpecies` (a broken document's undeclared species
 *    get no node — a reference to one counts as an unresolved reference, never as a node);
 *  - one **reaction node** per reaction in `listOfReactions`;
 *  - one **compartment compound node** per compartment in `listOfCompartments`; a species whose
 *    `compartment` names a declared compartment is a child of that compound node, otherwise it
 *    sits at the graph root (an undeclared compartment reference is honest root placement — the
 *    issue stream already reports the broken reference);
 *  - one **edge per `speciesReference`** whose species resolves: reactant→reaction,
 *    reaction→product, modifier→reaction (the modifier edges render dashed). Parallel references
 *    (the same species twice on one side) are parallel edges, never merged — the equation data is
 *    the document's, and the graph does not editorialise;
 *  - a reference whose species is absent or undeclared is counted in `unresolvedReferences` and
 *    gets no edge (a Cytoscape edge to a missing node would be dropped silently — the builder
 *    reports the fact instead).
 *
 * Node ids are namespaced (`species:<sid>`, `reaction:<sid>`, `compartment:<sid>`); an SBML `id`
 * can never contain a colon (SId syntax), so the namespace cannot collide with a real identifier.
 */

import type { ReactionEquationData, SpeciesRefData } from '../protocol/messages';

/** The default currency-metabolite list (spec section 8 F-NET: "H2O, ATP, ADP, NAD(P)(H), H+,
 *  Pi"). `NAD(P)(H)` expands to its four spellings — the list stores identifiers, not patterns.
 *  Matching is exact against the species `id` (SBML identifiers are case-sensitive; a name match
 *  would silently hide objects the user did not mean). The list is editable (the store persists
 *  the user's edit; spec section 8 F-SETTINGS surfaces it — decision D38). */
export const CURRENCY_METABOLITES_DEFAULT: readonly string[] = [
  'H2O',
  'ATP',
  'ADP',
  'NAD',
  'NADH',
  'NADP',
  'NADPH',
  'H+',
  'Pi',
];

/** One species row of the graph input (the `read.list` species rows, with the compartment column). */
export interface NetworkSpeciesInput {
  id: string;
  name: string | null;
  /** The `compartment` attribute value, or `null` when absent/unreadable. */
  compartment: string | null;
}

/** One compartment row. */
export interface NetworkCompartmentInput {
  id: string;
  name: string | null;
}

/** One reaction row (its equation data is the `read.list` reaction row's `equation` field). */
export interface NetworkReactionInput {
  id: string;
  name: string | null;
  equation: ReactionEquationData | undefined;
}

/** A graph node. `parent` is the compartment compound node's id, or `null` for a root node. */
export interface NetworkNode {
  id: string;
  kind: 'species' | 'reaction' | 'compartment';
  /** The SBML `id` the node stands for. */
  refId: string;
  /** The `name` attribute when the document carries one. */
  name: string | null;
  parent: string | null;
}

/** A graph edge: `source`→`target`, by role (F-NET: reactant→reaction, reaction→product,
 *  modifier→reaction). */
export interface NetworkEdge {
  id: string;
  source: string;
  target: string;
  role: 'reactant' | 'product' | 'modifier';
}

/** The built graph plus the honest accounting of what the builder could not place. */
export interface NetworkGraph {
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  /** References to a species the document does not declare (a broken document's fact). */
  unresolvedReferences: number;
  /** Species/reaction/compartment ids that occur more than once (a broken document's fact; the
   *  FIRST declaration wins the node — Cytoscape ids are unique). */
  duplicateIds: number;
}

export interface NetworkGraphInput {
  compartments: readonly NetworkCompartmentInput[];
  species: readonly NetworkSpeciesInput[];
  reactions: readonly NetworkReactionInput[];
}

function nodeLabel(node: NetworkNode, labelMode: 'name' | 'id'): string {
  if (labelMode === 'name' && node.name !== null && node.name.length > 0) {
    return node.name;
  }
  return node.refId;
}

/** The label of a node under the user's label mode (spec section 7.2: names preferred when
 *  present, the id as secondary text; the switch lives in the store). Exported for the views and
 *  the SVG export. */
export function networkNodeLabel(node: NetworkNode, labelMode: 'name' | 'id'): string {
  return nodeLabel(node, labelMode);
}

/** Builds the graph (the convention above is the contract; the unit test pins it against the
 *  worker's own list data for every bundled example with reactions). */
export function buildNetworkGraph(input: NetworkGraphInput): NetworkGraph {
  const nodes: NetworkNode[] = [];
  const edges: NetworkEdge[] = [];
  const speciesNodeById = new Map<string, NetworkNode>();
  const reactionNodeById = new Map<string, NetworkNode>();
  const compartmentNodeById = new Map<string, NetworkNode>();
  let duplicates = 0;
  let unresolved = 0;

  const addNode = (node: NetworkNode, registry: Map<string, NetworkNode>): NetworkNode | null => {
    if (registry.has(node.id)) {
      duplicates += 1;
      return null;
    }
    registry.set(node.id, node);
    nodes.push(node);
    return node;
  };

  for (const compartment of input.compartments) {
    addNode(
      {
        id: `compartment:${compartment.id}`,
        kind: 'compartment',
        refId: compartment.id,
        name: compartment.name,
        parent: null,
      },
      compartmentNodeById,
    );
  }
  for (const species of input.species) {
    const candidate = species.compartment !== null ? `compartment:${species.compartment}` : null;
    const resolvedParent =
      candidate !== null && compartmentNodeById.has(candidate) ? candidate : null;
    addNode(
      {
        id: `species:${species.id}`,
        kind: 'species',
        refId: species.id,
        name: species.name,
        parent: resolvedParent,
      },
      speciesNodeById,
    );
  }
  for (const reaction of input.reactions) {
    addNode(
      {
        id: `reaction:${reaction.id}`,
        kind: 'reaction',
        refId: reaction.id,
        name: reaction.name,
        parent: null,
      },
      reactionNodeById,
    );
  }

  const addSide = (
    reactionNode: NetworkNode,
    refs: readonly SpeciesRefData[] | undefined,
    role: NetworkEdge['role'],
    targetFromReaction: boolean,
  ): void => {
    if (refs === undefined) {
      return;
    }
    for (const ref of refs) {
      if (ref.species === null) {
        unresolved += 1;
        continue;
      }
      const speciesNode = speciesNodeById.get(`species:${ref.species}`);
      if (speciesNode === undefined) {
        unresolved += 1;
        continue;
      }
      edges.push({
        // Parallel references keep unique ids: the counter rides the edge list's length so the
        // id is stable for a given input (deterministic exports and tests).
        id: `edge:${edges.length}`,
        source: targetFromReaction ? reactionNode.id : speciesNode.id,
        target: targetFromReaction ? speciesNode.id : reactionNode.id,
        role,
      });
    }
  };

  for (const reaction of input.reactions) {
    const reactionNode = reactionNodeById.get(`reaction:${reaction.id}`);
    if (reactionNode === undefined) {
      // A duplicate reaction id: the FIRST declaration won the node (the convention above); the
      // duplicate element's references are not drawn — a degenerate broken document, and the
      // duplicate itself is counted in `duplicateIds`.
      continue;
    }
    addSide(reactionNode, reaction.equation?.reactants, 'reactant', false);
    addSide(reactionNode, reaction.equation?.products, 'product', true);
    addSide(reactionNode, reaction.equation?.modifiers, 'modifier', false);
  }

  return { nodes, edges, unresolvedReferences: unresolved, duplicateIds: duplicates };
}

/** What the filters hide (spec section 8 F-NET: "filters for hiding species and for hiding
 *  currency metabolites by an editable list"). */
export interface NetworkFilterOptions {
  /** Hide EVERY species node (and its edges). */
  hideSpecies: boolean;
  /** The currency-metabolite identifiers to hide (exact `id` match). */
  currencyMetabolites: readonly string[];
}

/** The filtered view of the graph: the nodes and edges that survive the filters, plus the honest
 *  accounting of what was hidden. Edges incident to a hidden species are hidden with it. */
export function filterNetworkGraph(
  graph: NetworkGraph,
  options: NetworkFilterOptions,
): { nodes: NetworkNode[]; edges: NetworkEdge[]; hiddenSpecies: number } {
  const currency = new Set(options.currencyMetabolites);
  const isHidden = (node: NetworkNode): boolean =>
    node.kind === 'species' && (options.hideSpecies || currency.has(node.refId));
  const hidden = new Set<string>();
  let hiddenSpecies = 0;
  const nodes: NetworkNode[] = [];
  for (const node of graph.nodes) {
    if (isHidden(node)) {
      hidden.add(node.id);
      if (node.kind === 'species') {
        hiddenSpecies += 1;
      }
      continue;
    }
    nodes.push(node);
  }
  const edges = graph.edges.filter((edge) => !hidden.has(edge.source) && !hidden.has(edge.target));
  return { nodes, edges, hiddenSpecies };
}

/** The node ids the search hits (spec section 8 F-NET: "search and highlight"): the query matches
 *  the node's `id` or `name` as a case-insensitive substring; an empty query hits nothing. The
 *  highlight is additive — the graph stays readable. */
export function networkSearchHits(graph: NetworkGraph, query: string): Set<string> {
  const needle = query.trim().toLowerCase();
  const hits = new Set<string>();
  if (needle.length === 0) {
    return hits;
  }
  for (const node of graph.nodes) {
    if (
      node.refId.toLowerCase().includes(needle) ||
      (node.name !== null && node.name.toLowerCase().includes(needle))
    ) {
      hits.add(node.id);
    }
  }
  return hits;
}

/** The graph's summary counts (the views' status line and the export metadata read it). */
export function networkGraphSummary(graph: Pick<NetworkGraph, 'nodes' | 'edges'>): {
  species: number;
  reactions: number;
  compartments: number;
  edges: number;
} {
  let species = 0;
  let reactions = 0;
  let compartments = 0;
  for (const node of graph.nodes) {
    if (node.kind === 'species') species += 1;
    else if (node.kind === 'reaction') reactions += 1;
    else compartments += 1;
  }
  return { species, reactions, compartments, edges: graph.edges.length };
}
