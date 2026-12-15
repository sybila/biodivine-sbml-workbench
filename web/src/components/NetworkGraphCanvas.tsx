/**
 * The network graph canvas (task C7; workbench spec section 8 F-NET, rendered with Cytoscape.js +
 * the fcose layout — the DECIDED stack of section 4.2). This component is the ONLY importer of
 * `cytoscape` in the app, and the whole file sits behind a `React.lazy` boundary (the network
 * view lazy-loads this component, decision D30's pattern): Cytoscape and fcose stay out of the
 * initial bundle (the section 10.3 budget, decision D34).
 *
 * Responsibilities:
 *  - render the bipartite graph (species ellipses, reaction rectangles, compartment compounds)
 *    with the issue overlay (red ring + `⚠` label suffix — colour is never the only carrier,
 *    section 10.3) and the search highlight;
 *  - place the nodes: the fcose automatic layout, or the stored model layout ("Use model layout"
 *    — positions from `lib/modelLayout.ts`, y convention per D37);
 *  - report node activations (the view navigates → the inspector follows) and apply the store's
 *    selection (the component-list rows highlight without navigating — D38);
 *  - register the graph exporter (`lib/graphExport.ts`) so the Export menu and the toolbar can
 *    serialise the CURRENT view (same positions the canvas shows).
 *
 * Accessibility (decision D35): a canvas graph is not keyboard-reachable by nature, and this
 * component does NOT claim otherwise. The graph is supplementary: every selection is fully
 * possible through the navigator, the component list beside the graph and the inspector; the
 * canvas is `aria-hidden` and the view carries an `aria-live` summary of what it shows.
 */

import { useEffect, useRef } from 'react';
import cytoscape from 'cytoscape';
import type { Core } from 'cytoscape';
import fcoseLayout from 'cytoscape-fcose';
import type { NetworkEdge, NetworkNode } from '../lib/networkGraph';
import type { NodePosition } from '../lib/modelLayout';
import { registerGraphExporter, clearGraphExporter, type GraphExporter } from '../lib/graphExport';
import { networkGraphToSvg } from '../lib/networkSvg';
import { rasterizeSvgToPngBlob, svgIntrinsicSize } from '../lib/svgRasterize';

cytoscape.use(fcoseLayout);

/** The read-only debug handle the e2e drives the canvas with (the `window.sbmlWorkbench`
 *  precedent, decision D26): the screen position of a node (so a test can click it like a user)
 *  and the currently selected node id. Documented in ARCHITECTURE.md; never a write path. */
declare global {
  interface Window {
    sbmlNetworkGraph?: {
      nodeScreenPosition(nodeId: string): { x: number; y: number } | null;
      /** Pans the viewport so the node is visible (the e2e clicks it like a user; without the
       *  pan a node below the fold has no clickable screen position). */
      panToNode(nodeId: string): void;
      /** The node's ABSOLUTE model position (the graph's coordinate space, compound-aware — a
       *  child of a compartment compound reports the position that includes the parent's offset;
       *  the same space the stored layout glyphs live in). The e2e's drag assertion and the
       *  "Save positions…" read-back use it (task C10.2.1, decision D61). */
      nodePosition(nodeId: string): { x: number; y: number } | null;
      selectedNodeId(): string | null;
      nodeCount(): number;
    };
  }
}

/** The props of the canvas (all plain data — the component owns no document state). */
export interface NetworkGraphCanvasProps {
  nodes: readonly NetworkNode[];
  edges: readonly NetworkEdge[];
  /** `fcose` = the automatic layout; `model` = the stored glyph positions (nodes without a glyph
   *  keep the fcose positions underneath — decision D37). */
  layoutMode: 'fcose' | 'model';
  /** The model-layout positions (only read in `model` mode). */
  modelPositions: ReadonlyMap<string, NodePosition>;
  labels: ReadonlyMap<string, string>;
  issueNodeIds: ReadonlySet<string>;
  searchHitIds: ReadonlySet<string>;
  /** The store's selection (node id or null). */
  selection: string | null;
  /** A node was activated (clicked / Enter): the view navigates to the object route. */
  onNodeActivate: (node: NetworkNode) => void;
  /** The export metadata (the file's title and label mode). */
  exportTitle: string;
  labelMode: 'name' | 'id';
}

const STYLE: cytoscape.StylesheetStyle[] = [
  {
    selector: 'node',
    style: {
      label: 'data(label)',
      'font-family': 'monospace',
      'font-size': 10,
      color: '#20242c',
      'text-valign': 'center',
      'text-halign': 'center',
      'text-wrap': 'ellipsis',
      'text-max-width': '90px',
      width: 66,
      height: 36,
    },
  },
  {
    selector: 'node[kind = "species"]',
    style: {
      shape: 'ellipse',
      'background-color': '#dce9f7',
      'border-width': 1.6,
      'border-color': '#2f6fb2',
    },
  },
  {
    selector: 'node[kind = "reaction"]',
    style: {
      shape: 'round-rectangle',
      width: 84,
      height: 30,
      'background-color': '#e2f0e3',
      'border-width': 1.6,
      'border-color': '#2e7d32',
    },
  },
  {
    selector: 'node[kind = "compartment"]',
    style: {
      shape: 'round-rectangle',
      'background-color': '#000000',
      'background-opacity': 0,
      'border-width': 1.5,
      'border-color': '#8a8f98',
      'border-style': 'dashed',
      padding: '26px',
      'text-valign': 'top',
      'font-size': 11,
      color: '#6b7280',
    },
  },
  {
    selector: 'edge',
    style: {
      width: 1.4,
      'line-color': '#20242c',
      'curve-style': 'straight',
      'target-arrow-shape': 'triangle',
      'arrow-scale': 0.9,
    },
  },
  {
    selector: 'edge[role = "modifier"]',
    style: {
      'line-style': 'dashed',
      'target-arrow-shape': 'none',
    },
  },
  {
    selector: '.issue',
    style: {
      'border-width': 3.5,
      'border-color': '#c62828',
    },
  },
  {
    selector: '.search-hit',
    style: {
      'border-width': 3.5,
      'border-color': '#f9a825',
    },
  },
  {
    // Cytoscape's selection is a STATE (`:selected`), not a class: `ele.select()` does not add a
    // 'selected' class, so the style and the queries key on the pseudo-class.
    selector: ':selected',
    style: {
      'border-width': 4,
      'border-color': '#111111',
      'background-color': '#fff3c4',
    },
  },
  {
    selector: 'node:selected[kind = "compartment"]',
    style: {
      'background-color': '#000000',
      'background-opacity': 0,
    },
  },
];

/** Builds the Cytoscape element list from the graph (compartments first — a Cytoscape compound
 *  parent must exist before its children). */
function elementsOf(
  nodes: readonly NetworkNode[],
  edges: readonly NetworkEdge[],
  labels: ReadonlyMap<string, string>,
  issueNodeIds: ReadonlySet<string>,
  searchHitIds: ReadonlySet<string>,
): cytoscape.ElementDefinition[] {
  const elements: cytoscape.ElementDefinition[] = [];
  const push = (node: NetworkNode): void => {
    const classes: string[] = [];
    if (issueNodeIds.has(node.id)) {
      classes.push('issue');
    }
    if (searchHitIds.has(node.id)) {
      classes.push('search-hit');
    }
    const label = labels.get(node.id) ?? node.refId;
    elements.push({
      group: 'nodes',
      data: {
        id: node.id,
        kind: node.kind,
        refId: node.refId,
        label: issueNodeIds.has(node.id) ? `${label} ⚠` : label,
        parent: node.parent ?? undefined,
      },
      classes: classes.join(' '),
    });
  };
  for (const node of nodes) {
    if (node.kind === 'compartment') {
      push(node);
    }
  }
  for (const node of nodes) {
    if (node.kind !== 'compartment') {
      push(node);
    }
  }
  for (const edge of edges) {
    elements.push({
      group: 'edges',
      data: { id: edge.id, source: edge.source, target: edge.target, role: edge.role },
    });
  }
  return elements;
}

/** The node's position in the graph's model coordinate space — the space the stored glyph boxes
 *  live in. Cytoscape 3.x stores a compound child's position ABSOLUTE (the parent's offset is
 *  already included — the library's own `relativePosition()` derives the relative form by
 *  SUBTRACTING the parent from `position()`, verified in the shipped source; D61 records the
 *  trail), so `position()` is exactly the on-screen position the save must store, and dragging a
 *  compartment compound moves its descendants with it (the drag handler moves them). */
function positionOf(element: cytoscape.NodeSingular): { x: number; y: number } {
  const position = element.position();
  return { x: position.x, y: position.y };
}

export function NetworkGraphCanvas(props: NetworkGraphCanvasProps): React.ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  const coreRef = useRef<Core | null>(null);
  // The latest props, readable from the Cytoscape event handlers without re-binding them.
  const propsRef = useRef(props);
  propsRef.current = props;

  // --- The one-time initialisation and teardown. ---------------------------------------------
  useEffect(() => {
    const container = containerRef.current;
    if (container === null) {
      return;
    }
    const core = cytoscape({
      container,
      style: STYLE,
      wheelSensitivity: 0.25,
      // The canvas is not the accessible surface (decision D35): the component list and the
      // navigator carry selection; the view's aria-live summary carries the counts.
      boxSelectionEnabled: false,
      // Node dragging (task C10.2.1, spec section 8 F-NET P2): cytoscape's nodes are free-draggable
      // by default (`autolock: false`), and nothing here locks them — the drag is a UI-only
      // concern until "Save positions…" stores the on-screen positions into the layout package
      // (D61). A drag ends with the `free` event, never the `tap` one, so dragging does not
      // navigate.
    });
    coreRef.current = core;

    core.on('tap', 'node', (event) => {
      const node = event.target;
      const id = String(node.id());
      const latest = propsRef.current;
      const found = latest.nodes.find((candidate) => candidate.id === id);
      if (found !== undefined) {
        latest.onNodeActivate(found);
      }
    });

    // The e2e debug handle (decision D26's precedent; ARCHITECTURE.md documents it).
    window.sbmlNetworkGraph = {
      nodeScreenPosition(nodeId: string) {
        const element = core.getElementById(nodeId);
        if (element.empty() || element.isNode() === false) {
          return null;
        }
        const rendered = element.renderedPosition();
        const box = container.getBoundingClientRect();
        return { x: box.left + rendered.x, y: box.top + rendered.y };
      },
      panToNode(nodeId: string) {
        const element = core.getElementById(nodeId);
        if (element.empty()) {
          return;
        }
        // Centre the node in the viewport: cytoscape's rendering transform is
        // rendered = model * zoom + pan, so the pan that centres the node at the canvas centre
        // follows directly. (`panIntoView` is not an API of cytoscape 3.x.)
        const position = positionOf(element);
        const zoom = core.zoom();
        const target = { x: core.width() / 2, y: core.height() / 2 };
        core.pan({ x: target.x - position.x * zoom, y: target.y - position.y * zoom });
      },
      nodePosition(nodeId: string) {
        const element = core.getElementById(nodeId);
        if (element.empty() || element.isNode() === false) {
          return null;
        }
        const position = positionOf(element);
        return { x: position.x, y: position.y };
      },
      selectedNodeId() {
        const selected = core.nodes(':selected');
        return selected.empty() ? null : String(selected[0].id());
      },
      nodeCount() {
        return core.nodes().length;
      },
    };

    return () => {
      delete window.sbmlNetworkGraph;
      core.destroy();
      coreRef.current = null;
    };
  }, []);

  // --- The element set (a graph change rebuilds it; the lists are small — the graph is a view,
  // not a data store). --------------------------------------------------------------------------
  const { nodes, edges, labels, issueNodeIds, searchHitIds } = props;
  useEffect(() => {
    const core = coreRef.current;
    if (core === null) {
      return;
    }
    // The positions SURVIVE a rebuild: the search highlight and the issue overlay change these
    // inputs without re-running the layout, and a rebuilt element would otherwise land at (0,0)
    // — wiping a user's drag (task C10.2.1, D61). The stored positions are relative for compound
    // children and stay correct as stored.
    const preserved: Array<[string, { x: number; y: number }]> = [];
    for (const node of core.nodes()) {
      const position = node.position();
      preserved.push([String(node.id()), { x: position.x, y: position.y }]);
    }
    core.batch(() => {
      core.elements().remove();
      core.add(elementsOf(nodes, edges, labels, issueNodeIds, searchHitIds));
      for (const [id, position] of preserved) {
        const element = core.getElementById(id);
        if (!element.empty()) {
          element.position(position);
        }
      }
    });
    // The layout is applied by the effect below (it depends on the same inputs).
  }, [nodes, edges, labels, issueNodeIds, searchHitIds]);

  // --- The placement: fcose, or the stored model layout over an fcose base. -------------------
  const { layoutMode, modelPositions } = props;
  useEffect(() => {
    const core = coreRef.current;
    if (core === null || core.nodes().length === 0) {
      return;
    }
    const runFcose = (): void => {
      // `core.layout()` CREATES the layout; `.run()` starts it (the cytoscape API's own code
      // calls run() explicitly — found by the C7 e2e, which caught a silently un-laid graph).
      core
        .layout({
          name: 'fcose',
          quality: 'proof',
          randomize: true,
          // Roomy spacing: the nodes must not overlap at their centres — the e2e clicks a node's
          // centre like a user, and an overlapping neighbour would swallow the click (and a human
          // would struggle to click it too).
          nodeRepulsion: 60000,
          idealEdgeLength: 180,
          edgeElasticity: 20,
          gravity: 60,
          animate: false,
          fit: true,
          padding: 60,
          // Deterministic runs: the same graph lays out the same way (the screenshots and the e2e
          // position assertions depend on it).
          seed: 42,
        } as cytoscape.LayoutOptions)
        .run();
    };
    if (layoutMode === 'fcose') {
      runFcose();
      return;
    }
    // "Use model layout": place the glyph-covered nodes at their stored centres; the nodes
    // WITHOUT a glyph keep an fcose position underneath (the honest fallback, D37) — so run fcose
    // first, then overwrite the covered ones. The stored centre IS the model position: cytoscape
    // stores a compound child's position absolute (D61's source trail), so a child lands at its
    // glyph centre inside the compound, not offset by the parent.
    runFcose();
    core.batch(() => {
      for (const node of core.nodes()) {
        const position = modelPositions.get(String(node.id()));
        if (position !== undefined) {
          node.position(position);
        }
      }
    });
    core.fit(undefined, 40);
  }, [layoutMode, modelPositions, nodes, edges]);

  // --- The selection (the store's graphSelection: row clicks highlight without navigating). ---
  const selection = props.selection;
  useEffect(() => {
    const core = coreRef.current;
    if (core === null) {
      return;
    }
    core.batch(() => {
      // The selection is a STATE: clear it with unselect() (removeClass('selected') would be a
      // no-op — cytoscape never puts a 'selected' class on the elements).
      core.elements().unselect();
      if (selection !== null) {
        const element = core.getElementById(selection);
        if (!element.empty()) {
          // Cytoscape's select() applies the :selected state (the style's :selected rule keys
          // on it) — no manual class bookkeeping.
          element.select();
        }
      }
    });
  }, [selection, nodes, edges]);

  // --- The exporter registration (the Export menu and the toolbar read the CURRENT view). ----
  const exportTitle = props.exportTitle;
  const labelMode = props.labelMode;
  useEffect(() => {
    const exporter: GraphExporter = {
      exportSvg() {
        const core = coreRef.current;
        const latest = propsRef.current;
        if (core === null) {
          throw new Error('the network graph is not mounted');
        }
        const placed: Array<{ node: NetworkNode; position: NodePosition }> = [];
        for (const node of latest.nodes) {
          const element = core.getElementById(node.id);
          if (element.empty()) {
            continue;
          }
          const position = positionOf(element);
          placed.push({ node, position: { x: position.x, y: position.y } });
        }
        return networkGraphToSvg({
          title: exportTitle,
          nodes: placed,
          edges: latest.edges,
          issueNodeIds: latest.issueNodeIds,
          searchHitIds: latest.searchHitIds,
          labelMode,
          labels: latest.labels,
        });
      },
      async exportPng() {
        const svg = this.exportSvg();
        const size = svgIntrinsicSize(svg);
        if (size === null) {
          throw new Error('the exported SVG carries no intrinsic size');
        }
        return rasterizeSvgToPngBlob(svg, size.width, size.height);
      },
      summary() {
        const core = coreRef.current;
        return {
          nodes: core === null ? 0 : core.nodes().length,
          edges: core === null ? 0 : core.edges().length,
        };
      },
      nodePositions() {
        const core = coreRef.current;
        if (core === null) {
          return [];
        }
        const latest = propsRef.current;
        // EXACTLY what the canvas shows: the current model positions (D61). The "Save
        // positions…" flow stores these, never a re-run layout.
        const positions: Array<{ id: string; x: number; y: number }> = [];
        for (const node of latest.nodes) {
          const element = core.getElementById(node.id);
          if (element.empty()) {
            continue;
          }
          const position = positionOf(element);
          positions.push({ id: node.id, x: position.x, y: position.y });
        }
        return positions;
      },
    };
    registerGraphExporter(exporter);
    return () => {
      clearGraphExporter(exporter);
    };
  }, [exportTitle, labelMode]);

  return (
    <div
      ref={containerRef}
      className="network-graph-canvas"
      data-testid="network-graph-canvas"
      aria-hidden="true"
    />
  );
}
