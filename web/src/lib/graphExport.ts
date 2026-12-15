/**
 * The network graph's export registry (task C7; workbench spec section 8 F-NET's exports, wired
 * into the C4 part 2 Export menu and the network view's own toolbar).
 *
 * The exporter is registered by the mounted graph component (it owns the Cytoscape instance and
 * the current positions) and cleared on unmount; the Export menu and the store's export actions
 * read it through this module. When no graph is mounted the entries stay DISABLED with an honest
 * tooltip ("open the network view first") — the menu never promises what the app cannot do (the
 * C4 part 2 rule, kept).
 */

/** What a mounted network graph can export. */
export interface GraphExporter {
  /** The current view as a standalone SVG document (the same graph, the same positions). */
  exportSvg(): string;
  /** The current view as a PNG blob (the same SVG, rasterised — decision D38). */
  exportPng(): Promise<Blob>;
  /** The honest summary the export file names and the menu tooltip shows. */
  summary(): { nodes: number; edges: number };
  /** The CURRENT on-screen position of every mounted graph node, in the graph's model coordinate
   *  space (compound-aware: a child of a compartment compound reports the ABSOLUTE position, the
   *  same space the stored glyph boxes live in — task C10.2.1, decision D61). The "Save
   *  positions…" flow reads this: it stores EXACTLY what the canvas shows, never a re-run layout
   *  (D61's rationale). */
  nodePositions(): Array<{ id: string; x: number; y: number }>;
}

let current: GraphExporter | null = null;
const subscribers = new Set<() => void>();

function notify(): void {
  for (const subscriber of subscribers) {
    subscriber();
  }
}

/** Registers the mounted graph's exporter (replacing any previous one — one graph is mounted at
 *  a time). */
export function registerGraphExporter(exporter: GraphExporter): void {
  current = exporter;
  notify();
}

/** Clears the registry (the graph component's cleanup). */
export function clearGraphExporter(exporter: GraphExporter): void {
  if (current === exporter) {
    current = null;
    notify();
  }
}

/** The current exporter, or `null` when no network graph is mounted. */
export function getGraphExporter(): GraphExporter | null {
  return current;
}

/** Subscribes to registry changes (the Export menu re-renders its entries' enabled state); the
 *  returned function unsubscribes. */
export function subscribeGraphExporter(subscriber: () => void): () => void {
  subscribers.add(subscriber);
  return () => {
    subscribers.delete(subscriber);
  };
}
