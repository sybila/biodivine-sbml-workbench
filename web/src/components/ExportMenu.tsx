/**
 * The Export menu (workbench spec, section 8 F-SAVE; task C4 part 2): "Export: the validation
 * report (CSV, JSON); tables (CSV); the graph (SVG, PNG)" — gathered into ONE menu, as the C4
 * part 2 brief requires.
 *
 *  - the validation report entries wire the C2 export (the SAME visible, filtered issue list the
 *    issues panel shows, through the shared `lib/issueExport.ts` — the panel's buttons and this
 *    menu cannot drift apart);
 *  - "Current table… CSV" exports the table on screen with its CURRENT FILTER and sort (the
 *    store's `activeTable`, published by GroupTableView), paged through `read.list` up to the row
 *    cap; a truncated export is reported honestly (decision D28);
 *  - the graph entries (task C7, F-NET) export the network graph on screen: SVG (the same graph
 *    model, the same positions, serialised by `lib/networkSvg.ts`) and PNG (the same SVG,
 *    rasterised — decision D38). They are enabled while a network graph is mounted (the
 *    `lib/graphExport.ts` registry) and DISABLED with an honest tooltip otherwise — the menu must
 *    not promise what the app cannot do.
 *
 * The menu semantics (role=menu / menuitem, Escape and outside-click dismissal) mirror the File
 * menu in TopBar.
 */

import { useEffect, useRef, useState } from 'react';
import styles from './components.module.css';
import { useWorkbench } from '../state/store';
import { exportIssueList } from '../lib/issueExport';
import { visibleIndexedIssues } from '../lib/issues';
import { getGraphExporter, subscribeGraphExporter } from '../lib/graphExport';

/** The tooltip while no network graph is mounted: the entry stays honest (the C4 part 2 rule —
 *  the menu never promises what the app cannot do); task C7 wired the entries themselves. */
const GRAPH_TOOLTIP =
  'Open the Reaction network view (navigator → Views) first — the export serialises the graph on screen';

export function ExportMenu(): React.ReactElement {
  const issues = useWorkbench((state) => state.issues);
  const issueFilters = useWorkbench((state) => state.issueFilters);
  const issueGrouping = useWorkbench((state) => state.issueGrouping);
  const issuesRevision = useWorkbench((state) => state.issuesRevision);
  const fileName = useWorkbench((state) => state.document?.fileName ?? null);
  const activeTable = useWorkbench((state) => state.activeTable);
  const exportTableCsv = useWorkbench((state) => state.exportTableCsv);
  const hasDocument = useWorkbench((state) => state.document !== null);
  const exportHtmlReport = useWorkbench((state) => state.exportHtmlReport);
  const exportGraphSvg = useWorkbench((state) => state.exportGraphSvg);
  const exportGraphPng = useWorkbench((state) => state.exportGraphPng);

  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // The graph exporter registry (task C7): the entries are enabled while a network graph is
  // mounted, and the menu re-renders when the registry changes (subscribe — the menu may be open
  // when the graph mounts or unmounts).
  const [graphMounted, setGraphMounted] = useState(getGraphExporter() !== null);
  const [graphSummary, setGraphSummary] = useState({ nodes: 0, edges: 0 });
  useEffect(
    () =>
      subscribeGraphExporter(() => {
        const exporter = getGraphExporter();
        setGraphMounted(exporter !== null);
        setGraphSummary(exporter === null ? { nodes: 0, edges: 0 } : exporter.summary());
      }),
    [],
  );

  // The menu closes on Escape and on a click outside (the File menu's pattern, TopBar).
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    const onClick = (event: MouseEvent) => {
      if (menuRef.current !== null && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  /** The visible issue list the panel shows right now — the menu exports exactly that (C2's
   *  semantics: "the export is exactly what the panel shows, filters and grouping included"). */
  const visibleIssues =
    issues === null ? [] : visibleIndexedIssues(issues, issueFilters, issueGrouping);
  const canExportIssues = issues !== null && visibleIssues.length > 0;

  const exportIssues = (format: 'csv' | 'json'): void => {
    if (issues === null) {
      return;
    }
    exportIssueList(format, {
      issues,
      filters: issueFilters,
      grouping: issueGrouping,
      fileName,
      revision: issuesRevision ?? 0,
    });
    setOpen(false);
  };

  return (
    <div ref={menuRef} className={styles.menuWrap}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="export-menu"
        onClick={() => setOpen((value) => !value)}
      >
        Export
      </button>
      {open ? (
        <div className={styles.fileMenu} role="menu" aria-label="Export menu">
          <button
            type="button"
            role="menuitem"
            disabled={!canExportIssues}
            data-testid="export-issues-csv"
            title={
              canExportIssues
                ? 'Download the validation report — the issues the panel shows, filters included — as CSV'
                : 'Validation has not produced results for this document yet'
            }
            onClick={() => exportIssues('csv')}
          >
            Validation report… <span className={styles.menuHint}>CSV</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!canExportIssues}
            data-testid="export-issues-json"
            title={
              canExportIssues
                ? 'Download the validation report — the issues the panel shows, filters included — as JSON'
                : 'Validation has not produced results for this document yet'
            }
            onClick={() => exportIssues('json')}
          >
            Validation report… <span className={styles.menuHint}>JSON</span>
          </button>
          <hr className={styles.menuSeparator} />
          <button
            type="button"
            role="menuitem"
            disabled={activeTable === null}
            data-testid="export-table-csv"
            title={
              activeTable === null
                ? 'Open a component table to export its rows with the current filter as CSV'
                : `Export the ${activeTable.itemKind} table on screen — its columns, its current filter and sort — as CSV`
            }
            onClick={() => {
              setOpen(false);
              void exportTableCsv();
            }}
          >
            Current table…{' '}
            <span className={styles.menuHint}>
              {activeTable === null ? 'open a table first' : `CSV · ${activeTable.itemKind}`}
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!hasDocument}
            data-testid="export-html-report"
            title={
              hasDocument
                ? 'Download a single-file HTML summary of the model — overview, component tables, validation issues — that loads nothing external (spec section 8 F-SAVE P2)'
                : 'Open a document first'
            }
            onClick={() => {
              setOpen(false);
              void exportHtmlReport();
            }}
          >
            Model report… <span className={styles.menuHint}>HTML</span>
          </button>
          <hr className={styles.menuSeparator} />
          <button
            type="button"
            role="menuitem"
            disabled={!graphMounted}
            data-testid="export-graph-svg"
            title={
              graphMounted
                ? 'Download the reaction network on screen as SVG (the same graph, the same positions)'
                : GRAPH_TOOLTIP
            }
            onClick={() => {
              setOpen(false);
              exportGraphSvg();
            }}
          >
            Network graph…{' '}
            <span className={styles.menuHint}>
              {graphMounted ? `SVG · ${graphSummary.nodes} nodes` : 'open the network view'}
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!graphMounted}
            data-testid="export-graph-png"
            title={
              graphMounted
                ? 'Download the reaction network on screen as PNG (the SVG export, rasterised)'
                : GRAPH_TOOLTIP
            }
            onClick={() => {
              setOpen(false);
              void exportGraphPng();
            }}
          >
            Network graph…{' '}
            <span className={styles.menuHint}>
              {graphMounted ? `PNG · ${graphSummary.nodes} nodes` : 'open the network view'}
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
