/**
 * The reaction-network view (task C7; workbench spec section 8 F-NET, P1): the bipartite graph —
 * species nodes, reaction nodes, edges reactant→reaction / reaction→product / modifier→reaction
 * (dashed), compartments as compound nodes — with the issue overlay, the "Use model layout"
 * toggle (the stored glyph positions when the layout package is present, else fcose), the
 * species and currency-metabolite filters, search with highlight, two-way selection sync, and the
 * SVG/PNG exports.
 *
 * The graph itself renders in `components/NetworkGraphCanvas.tsx` (Cytoscape.js + fcose), loaded
 * through a `React.lazy` boundary so the graph libraries stay out of the initial bundle (decision
 * D30's pattern; the section 10.3 budget is decision D34's subject).
 *
 * **Selection sync** (decision D38): a graph-node click navigates to the object route — the
 * inspector follows, and the central pane shows the object's group table (the App's existing
 * object-route behaviour, D16); the store's `graphSelection` remembers the node, so returning to
 * `#/network` re-highlights it. A component-list row click highlights the node WITHOUT navigating
 * (the list is the graph view's keyboard-accessible surface — decision D35); its "open" link
 * navigates like a graph click.
 *
 * The data (the whole species/reaction/compartment lists, one request per group — spec section
 * 4.4 allows bulk reads for exactly this; the tables stay paged, the graph is built from the full
 * lists) comes from `read.list`; the graph builder is `lib/networkGraph.ts` and its counting
 * convention is documented in `docs/ARCHITECTURE.md` §4h.
 */

import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import styles from './views.module.css';
import { useWorkbench } from '../state/store';
import {
  buildNetworkGraph,
  filterNetworkGraph,
  networkGraphSummary,
  networkNodeLabel,
  networkSearchHits,
  CURRENCY_METABOLITES_DEFAULT,
  type NetworkGraph,
  type NetworkNode,
} from '../lib/networkGraph';
import { modelLayoutPositions } from '../lib/modelLayout';
import { issueCountsByRowPath } from '../lib/issues';
import { declaredPackagesOf } from '../lib/packages';
import { getGraphExporter } from '../lib/graphExport';
import type { LayoutResult, ListRow, SaveLayoutNodePosition } from '../protocol/messages';
import type { HashRoute } from '../lib/hashRoute';

/** The graph is built from the FULL lists (spec section 4.4's bulk-read allowance): one request
 *  per group at this cap, and a document whose list exceeds it gets the honest truncation note
 *  below (the graph of a 100 000-species model is not a view anyone can read anyway — the tables
 *  are the surface there). */
const GRAPH_LIST_LIMIT = 100_000;

const NetworkGraphCanvas = lazy(() =>
  import('../components/NetworkGraphCanvas').then((module) => ({
    default: module.NetworkGraphCanvas,
  })),
);

/** The typed string of an attribute column read (`values[column]`), or `null`. */
function columnString(row: ListRow, column: string): string | null {
  const read = row.values?.[column];
  if (read === undefined) {
    return null;
  }
  if (read.state === 'ok') {
    // The typed read answers string/number/boolean/null; the graph consumes identifiers as
    // strings — a non-string typed value is not an identifier the graph can use.
    return typeof read.value === 'string' ? read.value : null;
  }
  if (read.state === 'untyped') {
    return read.raw;
  }
  return null;
}

interface GraphData {
  graph: NetworkGraph;
  /** Node id → the row's structural path (the issue overlay and the "open" link read it). */
  pathByNode: Map<string, string>;
  truncated: boolean;
}

export function NetworkView(): React.ReactElement {
  const document = useWorkbench((state) => state.document);
  const fetchList = useWorkbench((state) => state.fetchList);
  const fetchLayout = useWorkbench((state) => state.fetchLayout);
  const issues = useWorkbench((state) => state.issues);
  const labelMode = useWorkbench((state) => state.labelMode);
  const currencyMetabolites = useWorkbench((state) => state.currencyMetabolites);
  const setCurrencyMetabolites = useWorkbench((state) => state.setCurrencyMetabolites);
  const resetCurrencyMetabolites = useWorkbench((state) => state.resetCurrencyMetabolites);
  const outline = useWorkbench((state) => state.outline);
  const saveLayoutPositions = useWorkbench((state) => state.saveLayoutPositions);
  const graphSelection = useWorkbench((state) => state.graphSelection);
  const setGraphSelection = useWorkbench((state) => state.setGraphSelection);
  const navigate = useWorkbench((state) => state.navigate);
  const exportGraphSvg = useWorkbench((state) => state.exportGraphSvg);
  const exportGraphPng = useWorkbench((state) => state.exportGraphPng);
  const fileName = document?.fileName ?? null;
  const revision = document?.revision ?? null;

  const [data, setData] = useState<GraphData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [layoutResult, setLayoutResult] = useState<LayoutResult | null>(null);

  // The filter and view state (decision D38: local to the view — the currency LIST persists in
  // the store, the toggles do not).
  const [hideSpecies, setHideSpecies] = useState(false);
  const [hideCurrency, setHideCurrency] = useState(false);
  const [search, setSearch] = useState('');
  const [layoutMode, setLayoutMode] = useState<'fcose' | 'model'>('fcose');
  const [currencyDraft, setCurrencyDraft] = useState<string | null>(null);
  // The "Save positions…" flow (task C10.2.1, spec section 8 F-NET P2): the dialog, its in-flight
  // flag and the honest outcome line.
  const [savePositionsOpen, setSavePositionsOpen] = useState(false);
  const [savePositionsBusy, setSavePositionsBusy] = useState(false);
  const [savePositionsError, setSavePositionsError] = useState<string | null>(null);
  const [savePositionsStatus, setSavePositionsStatus] = useState<string | null>(null);

  // The filter and view state reset when a DIFFERENT document opens (decision D38: the toggles
  // are view-local; an edit within the same document keeps them — the graph data reloads without
  // losing the user's filters).
  const documentKey = document === null ? null : document.fileName;
  useEffect(() => {
    setHideSpecies(false);
    setHideCurrency(false);
    setSearch('');
    setLayoutMode('fcose');
    setCurrencyDraft(null);
    setSavePositionsOpen(false);
    setSavePositionsError(null);
    setSavePositionsStatus(null);
  }, [documentKey]);

  // The graph data: one request per group, built with the pure builder. Stale answers (the
  // document moved on) are dropped — the revision guard the store uses everywhere.
  useEffect(() => {
    if (revision === null) {
      setData(null);
      setLoadError(null);
      return;
    }
    let cancelled = false;
    setData(null);
    setLoadError(null);
    const requestedRevision = revision;
    void (async () => {
      try {
        const [compartments, species, reactions] = await Promise.all([
          fetchList('compartments', { offset: 0, limit: GRAPH_LIST_LIMIT }),
          fetchList('species', {
            offset: 0,
            limit: GRAPH_LIST_LIMIT,
            columns: ['compartment'],
          }),
          fetchList('reactions', { offset: 0, limit: GRAPH_LIST_LIMIT }),
        ]);
        if (cancelled || requestedRevision !== revision) {
          return;
        }
        if (!compartments.ok) {
          setLoadError(compartments.error.message);
          return;
        }
        if (!species.ok) {
          setLoadError(species.error.message);
          return;
        }
        if (!reactions.ok) {
          setLoadError(reactions.error.message);
          return;
        }
        const compartmentRows = compartments.result.items;
        const speciesRows = species.result.items;
        const reactionRows = reactions.result.items;
        const truncated =
          compartmentRows.length < compartments.result.total ||
          speciesRows.length < species.result.total ||
          reactionRows.length < reactions.result.total;
        const graph = buildNetworkGraph({
          compartments: compartmentRows.map((row) => ({
            id: row.id ?? '',
            name: row.name,
          })),
          species: speciesRows.map((row) => ({
            id: row.id ?? '',
            name: row.name,
            compartment: columnString(row, 'compartment'),
          })),
          reactions: reactionRows.map((row) => ({
            id: row.id ?? '',
            name: row.name,
            equation: row.equation,
          })),
        });
        const pathByNode = new Map<string, string>();
        for (const row of [...compartmentRows, ...speciesRows, ...reactionRows]) {
          if (row.id !== null) {
            pathByNode.set(`${row.kind}:${row.id}`, row.path);
          }
        }
        setData({ graph, pathByNode, truncated });
      } catch {
        if (!cancelled) {
          setLoadError('the graph data could not be read (worker incident)');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [revision, fetchList, document?.fileName]);

  // The stored layout (the "Use model layout" availability + the position mapping input).
  useEffect(() => {
    if (revision === null) {
      setLayoutResult(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const result = await fetchLayout();
      if (!cancelled) {
        setLayoutResult(result.ok ? result.result : null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [revision, fetchLayout]);

  // The issue overlay: a node carries an issue when its element (or anything inside it) does —
  // the table badge's counting (decision D18), keyed by the row's path.
  const issueNodeIds = useMemo(() => {
    const hits = new Set<string>();
    if (data === null || issues === null) {
      return hits;
    }
    const counts = issueCountsByRowPath(issues);
    for (const [nodeId, path] of data.pathByNode) {
      if ((counts.get(path) ?? 0) > 0) {
        hits.add(nodeId);
      }
    }
    return hits;
  }, [data, issues]);

  const labels = useMemo(() => {
    const map = new Map<string, string>();
    if (data !== null) {
      for (const node of data.graph.nodes) {
        map.set(node.id, networkNodeLabel(node, labelMode));
      }
    }
    return map;
  }, [data, labelMode]);

  const filtered = useMemo(
    () =>
      data === null
        ? null
        : filterNetworkGraph(data.graph, {
            hideSpecies,
            currencyMetabolites: hideCurrency ? currencyMetabolites : [],
          }),
    [data, hideSpecies, hideCurrency, currencyMetabolites],
  );

  const searchHits = useMemo(
    () => (data === null ? new Set<string>() : networkSearchHits(data.graph, search)),
    [data, search],
  );

  const modelPositions = useMemo(() => {
    if (data === null || layoutResult === null || !layoutResult.present) {
      return null;
    }
    return modelLayoutPositions(
      { nodes: filtered?.nodes ?? data.graph.nodes },
      layoutResult.layouts,
    );
  }, [data, layoutResult, filtered]);

  // The model-layout toggle is only offered when the document actually stores usable glyph
  // positions (spec section 8 F-NET: "If the model has a layout ... offer").
  const modelLayoutAvailable = modelPositions !== null && modelPositions.positions.size > 0;
  const effectiveLayoutMode = layoutMode === 'model' && modelLayoutAvailable ? 'model' : 'fcose';

  const summary = useMemo(
    () =>
      filtered === null
        ? null
        : networkGraphSummary({ nodes: filtered.nodes, edges: filtered.edges }),
    [filtered],
  );
  const totalSummary = useMemo(
    () => (data === null ? null : networkGraphSummary(data.graph)),
    [data],
  );

  /** The object route a node activates (the inspector follows; D16's group table shows too). */
  const routeOfNode = (node: NetworkNode): HashRoute | null => {
    if (data === null) {
      return null;
    }
    const path = data.pathByNode.get(node.id);
    const kind = node.kind;
    if (node.refId.length > 0) {
      return { view: 'object', kind, id: node.refId };
    }
    return path === undefined ? null : { view: 'objectByPath', kind, path };
  };

  const onNodeActivate = (node: NetworkNode): void => {
    setGraphSelection(node.id);
    const route = routeOfNode(node);
    if (route !== null) {
      navigate(route);
    }
  };

  // --- The "Save positions…" flow (task C10.2.1; spec section 8 F-NET P2). The positions are
  // read from the MOUNTED graph — exactly what is on screen (decision D61: no layout is re-run at
  // save time; fcose's seed-42 determinism is not pixel stability). ONE transaction: the helper
  // enables the layout package when the document does not declare it and writes/updates the glyphs
  // in the same call, so one undo restores the document exactly.
  const layoutPackageDeclared =
    outline !== null && declaredPackagesOf(outline.declarations).has('layout');
  // A document can also declare a layout-package namespace the published table does not list
  // (the bundled Mukandavire2020 example binds an unpublished URL — decision D61): the scan of
  // the root's declarations catches it, and the dialog's honest text names the canonical URL the
  // content will live under.
  const layoutNamespaceDeclared =
    layoutPackageDeclared ||
    (outline?.declarations.some((decl) => decl.url.includes('layout')) ?? false);
  const layoutState: 'has-content' | 'declared-empty' | 'absent' =
    layoutResult !== null && layoutResult.present
      ? 'has-content'
      : layoutNamespaceDeclared
        ? 'declared-empty'
        : 'absent';

  const onSavePositions = async (): Promise<void> => {
    const exporter = getGraphExporter();
    if (exporter === null) {
      setSavePositionsError(
        'The graph is not mounted right now — reopen the network view and try again.',
      );
      return;
    }
    const positions = exporter.nodePositions();
    const nodes: SaveLayoutNodePosition[] = [];
    for (const position of positions) {
      // The graph node ids are `<kind>:<refId>` (the §4h convention; an SId can never contain a
      // colon, so the FIRST colon splits).
      const colon = position.id.indexOf(':');
      if (colon <= 0) {
        continue;
      }
      const kind = position.id.slice(0, colon);
      if (kind !== 'species' && kind !== 'reaction' && kind !== 'compartment') {
        continue;
      }
      nodes.push({
        kind,
        refId: position.id.slice(colon + 1),
        x: position.x,
        y: position.y,
      });
    }
    if (nodes.length === 0) {
      setSavePositionsError('The graph shows no nodes whose positions could be saved.');
      return;
    }
    setSavePositionsBusy(true);
    setSavePositionsError(null);
    const outcome = await saveLayoutPositions(nodes);
    setSavePositionsBusy(false);
    if (outcome === null) {
      // Crash or timeout: the supervisor recorded the incident and rolled back.
      setSavePositionsError(
        'The save did not complete (the worker reported an incident and rolled back).',
      );
      return;
    }
    if (!outcome.ok) {
      setSavePositionsError(outcome.message);
      return;
    }
    setSavePositionsOpen(false);
    setSavePositionsStatus(
      `Saved the on-screen positions of ${nodes.length} node(s) into the layout package` +
        (layoutState === 'absent' ? ' (the package was enabled as part of the same step)' : '') +
        '. Undo (Ctrl/Cmd+Z) restores the document exactly.',
    );
    // Show the stored positions: after the edit the document stores what the screen showed, so
    // switching to the model layout makes the save immediately visible (the toggle only becomes
    // available once the refetched layout answers — the store's revision moved).
    setLayoutMode('model');
  };

  if (revision === null) {
    return (
      <div className={styles.views} data-testid="network-view-empty">
        <p>Open a document to see its reaction network.</p>
      </div>
    );
  }
  if (loadError !== null) {
    return (
      <div className={styles.views} data-testid="network-view-error">
        <p>The reaction network could not be built: {loadError}</p>
      </div>
    );
  }
  if (data === null || filtered === null || summary === null || totalSummary === null) {
    return (
      <div className={styles.views} data-testid="network-view-loading">
        <p>Building the reaction network…</p>
      </div>
    );
  }
  if (data.graph.nodes.length === 0) {
    return (
      <div className={styles.views} data-testid="network-view-no-graph">
        <p>
          This document has no compartments, species or reactions to draw. Open a component group in
          the navigator instead.
        </p>
      </div>
    );
  }

  const visibleSpeciesNodes = filtered.nodes.filter((node) => node.kind === 'species');
  const visibleReactionNodes = filtered.nodes.filter((node) => node.kind === 'reaction');

  return (
    <div className={styles.networkView} data-testid="network-view">
      <div className={styles.networkToolbar} role="group" aria-label="Network view controls">
        <label className={styles.networkFilter}>
          <input
            type="checkbox"
            checked={hideSpecies}
            onChange={(event) => setHideSpecies(event.target.checked)}
            data-testid="hide-species-toggle"
          />
          Hide species
        </label>
        <label className={styles.networkFilter}>
          <input
            type="checkbox"
            checked={hideCurrency}
            onChange={(event) => setHideCurrency(event.target.checked)}
            data-testid="hide-currency-toggle"
          />
          Hide currency metabolites
        </label>
        <div className={styles.networkCurrencyEditor}>
          <label htmlFor="currency-list-input">Currency list</label>
          <input
            id="currency-list-input"
            type="text"
            value={currencyDraft ?? currencyMetabolites.join(', ')}
            onChange={(event) => setCurrencyDraft(event.target.value)}
            data-testid="currency-input"
            aria-label="Currency metabolite identifiers, comma separated"
          />
          <button
            type="button"
            data-testid="currency-apply"
            onClick={() => {
              const draft = currencyDraft ?? currencyMetabolites.join(', ');
              setCurrencyMetabolites(draft.split(/[,\s]+/));
              setCurrencyDraft(null);
            }}
          >
            Apply
          </button>
          <button
            type="button"
            data-testid="currency-reset"
            onClick={() => {
              resetCurrencyMetabolites();
              setCurrencyDraft(null);
            }}
            title={`The spec's default list: ${CURRENCY_METABOLITES_DEFAULT.join(', ')}`}
          >
            Reset to default
          </button>
        </div>
        <div className={styles.networkSearch}>
          <label htmlFor="network-search">Search</label>
          <input
            id="network-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            data-testid="network-search"
            placeholder="id or name — highlights matches"
          />
        </div>
        <div className={styles.networkLayoutToggle} role="group" aria-label="Node placement">
          <button
            type="button"
            aria-pressed={effectiveLayoutMode === 'fcose'}
            data-testid="layout-fcose"
            onClick={() => setLayoutMode('fcose')}
          >
            Automatic layout
          </button>
          <button
            type="button"
            aria-pressed={effectiveLayoutMode === 'model'}
            disabled={!modelLayoutAvailable}
            data-testid="layout-model"
            onClick={() => setLayoutMode('model')}
            title={
              modelLayoutAvailable
                ? 'Place the nodes at the stored glyph positions (layout package)'
                : 'This document stores no usable glyph positions for its species and reactions'
            }
          >
            Use model layout
          </button>
          <button
            type="button"
            data-testid="layout-save-positions"
            onClick={() => {
              setSavePositionsError(null);
              setSavePositionsOpen(true);
            }}
            title="Store the on-screen node positions into the layout package (one undoable step)"
          >
            Save positions…
          </button>
        </div>
        <div className={styles.networkExport}>
          <button type="button" data-testid="network-export-svg" onClick={exportGraphSvg}>
            Export SVG
          </button>
          <button
            type="button"
            data-testid="network-export-png"
            onClick={() => void exportGraphPng()}
          >
            Export PNG
          </button>
        </div>
      </div>

      {/* The honest summary (the aria-live affordance of decision D35: the canvas is not the
          accessible surface — this line is). */}
      <p
        className={styles.networkSummary}
        role="status"
        aria-live="polite"
        data-testid="network-summary"
      >
        Showing {summary.species} of {totalSummary.species} species · {summary.reactions}{' '}
        {summary.reactions === 1 ? 'reaction' : 'reactions'} · {summary.compartments}{' '}
        {summary.compartments === 1 ? 'compartment' : 'compartments'} · {summary.edges} connection
        {summary.edges === 1 ? '' : 's'}
        {data.truncated
          ? ` — the document has more objects than the graph reads (first ${GRAPH_LIST_LIMIT} per list)`
          : ''}
        {data.graph.unresolvedReferences > 0
          ? ` — ${data.graph.unresolvedReferences} reference(s) point at species the document does not declare; they have no edge`
          : ''}
        {effectiveLayoutMode === 'model' && modelPositions !== null
          ? ` — ${modelPositions.placedSpecies} of ${totalSummary.species} species and ${modelPositions.placedReactions} of ${totalSummary.reactions} reactions placed at their stored glyph positions; the rest keep the automatic layout`
          : ''}
      </p>

      {savePositionsStatus !== null ? (
        <p className={styles.networkSummary} role="status" data-testid="layout-save-status">
          {savePositionsStatus}
        </p>
      ) : null}

      <div className={styles.networkBody}>
        <div className={styles.graphPane}>
          <Suspense fallback={<p>Loading the graph renderer…</p>}>
            <NetworkGraphCanvas
              nodes={filtered.nodes}
              edges={filtered.edges}
              layoutMode={effectiveLayoutMode}
              modelPositions={modelPositions?.positions ?? new Map()}
              labels={labels}
              issueNodeIds={issueNodeIds}
              searchHitIds={searchHits}
              selection={graphSelection}
              onNodeActivate={onNodeActivate}
              exportTitle={fileName === null ? 'SBML model' : `${fileName} — reaction network`}
              labelMode={labelMode}
            />
          </Suspense>
        </div>
        <div className={styles.listPane} aria-label="Network components">
          <ComponentList
            title="Species"
            nodes={visibleSpeciesNodes}
            labels={labels}
            issueNodeIds={issueNodeIds}
            selection={graphSelection}
            onHighlight={setGraphSelection}
            onOpen={onNodeActivate}
            testId="species"
          />
          <ComponentList
            title="Reactions"
            nodes={visibleReactionNodes}
            labels={labels}
            issueNodeIds={issueNodeIds}
            selection={graphSelection}
            onHighlight={setGraphSelection}
            onOpen={onNodeActivate}
            testId="reaction"
          />
        </div>
      </div>

      {savePositionsOpen ? (
        <SavePositionsDialog
          layoutState={layoutState}
          speciesCount={visibleSpeciesNodes.length}
          reactionCount={visibleReactionNodes.length}
          compartmentCount={summary.compartments}
          busy={savePositionsBusy}
          error={savePositionsError}
          onConfirm={() => void onSavePositions()}
          onCancel={() => setSavePositionsOpen(false)}
        />
      ) : null}
    </div>
  );
}

/** The "Save positions…" confirmation (task C10.2.1; spec section 8 F-NET P2). It states
 *  EXACTLY what the save does — the on-screen positions, no layout re-run (D61) — which document
 *  state it meets (the layout package absent / declared without content / carrying content), what
 *  it will NOT touch (text glyphs, curves) and that it is ONE undoable step. Accessibility: the
 *  ConfirmDialog pattern — a labelled dialog, focus on the safe choice, Escape cancels. */
function SavePositionsDialog({
  layoutState,
  speciesCount,
  reactionCount,
  compartmentCount,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  layoutState: 'has-content' | 'declared-empty' | 'absent';
  speciesCount: number;
  reactionCount: number;
  compartmentCount: number;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}): React.ReactElement {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        if (!busy) {
          onCancel();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onCancel, busy]);

  const stateNote =
    layoutState === 'has-content'
      ? 'The document stores a layout: the glyphs of the nodes you see will be UPDATED to the positions on screen, and glyphs will be CREATED for the nodes that have none. Text glyphs and curves are not moved.'
      : layoutState === 'declared-empty'
        ? 'The document declares a layout-package namespace but stores no layout content yet: the save will create the layout under the canonical layout namespace (the one this library validates against), with a glyph per node you see.'
        : 'The document does not declare the layout package: the save will ENABLE it (required="false") and create the layout in the SAME undoable step.';

  return (
    <div className={styles.dialogBackdrop} data-testid="save-positions-backdrop">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-positions-title"
        className={styles.dialog}
        data-testid="save-positions-dialog"
      >
        <h2 id="save-positions-title" className={styles.dialogTitle}>
          Save on-screen positions to the layout
        </h2>
        <p data-testid="save-positions-counts">
          {speciesCount} species, {reactionCount} reaction(s) and {compartmentCount} compartment(s){' '}
          would be stored at the positions the graph shows right now.
        </p>
        <p>{stateNote}</p>
        <p>
          The saved positions are EXACTLY the on-screen ones — no layout is re-run at save time.
          This is one undoable change: undo (Ctrl/Cmd+Z) restores the document exactly.
        </p>
        {error !== null ? (
          <p role="alert" data-testid="save-positions-error">
            {error}
          </p>
        ) : null}
        <div className={styles.confirmActions}>
          <button
            type="button"
            ref={cancelRef}
            data-testid="save-positions-cancel"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="save-positions-confirm"
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? 'Saving…' : 'Save positions'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** One section of the graph view's component list: the keyboard-accessible selection surface
 *  (decision D35). A row click highlights the node WITHOUT navigating (the graph is on screen);
 *  the row's "open" link navigates to the object route like a graph click. */
function ComponentList({
  title,
  nodes,
  labels,
  issueNodeIds,
  selection,
  onHighlight,
  onOpen,
  testId,
}: {
  title: string;
  nodes: readonly NetworkNode[];
  labels: ReadonlyMap<string, string>;
  issueNodeIds: ReadonlySet<string>;
  selection: string | null;
  onHighlight: (nodeId: string) => void;
  onOpen: (node: NetworkNode) => void;
  testId: string;
}): React.ReactElement {
  const listRef = useRef<HTMLUListElement>(null);
  // Highlighting from a row click scrolls the row into view when the selection arrives from
  // elsewhere (a graph click navigates away and back).
  useEffect(() => {
    if (selection !== null && listRef.current !== null) {
      const row = listRef.current.querySelector(`[data-node-id="${CSS.escape(selection)}"]`);
      row?.scrollIntoView({ block: 'nearest' });
    }
  }, [selection]);

  return (
    <section className={styles.listSection} aria-label={title}>
      <h3 className={styles.listSectionTitle}>
        {title} <span className={styles.listCount}>{nodes.length}</span>
      </h3>
      <ul role="list" className={styles.listRows} ref={listRef}>
        {nodes.map((node) => (
          <li key={node.id}>
            <div
              className={styles.listRow}
              data-node-id={node.id}
              data-testid={`${testId}-row`}
              aria-current={selection === node.id ? 'true' : undefined}
            >
              <button
                type="button"
                className={styles.listRowButton}
                onClick={() => onHighlight(node.id)}
                title="Highlight in the graph"
              >
                <span className={styles.mono}>{labels.get(node.id) ?? node.refId}</span>
                {node.name !== null && node.name !== node.refId ? (
                  <span className={styles.listRowSecondary}>{node.name}</span>
                ) : null}
                {issueNodeIds.has(node.id) ? (
                  <span className={styles.listRowIssue} title="This element carries issues">
                    ⚠
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                className={styles.listRowOpen}
                onClick={() => onOpen(node)}
                title="Open in the inspector"
                data-testid={`${testId}-row-open`}
              >
                ↗
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
