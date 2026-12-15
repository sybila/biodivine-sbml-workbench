/**
 * The layout-drawing view (task C7; workbench spec section 8 F-PKG, layout item): "a read-only
 * drawing of the layout (compartment, species, reaction and text glyphs, curves) in SVG,
 * independent of F-NET. This is a faithful rendering of the stored layout."
 *
 * The rendering is plain SVG built by `lib/layoutDrawing.ts` (decision D37 records why NOT
 * Cytoscape: there is no graph computation or interaction here, only the stored geometry). Every
 * glyph's bounding box is drawn at its stored coordinates, the stored curves segment by segment,
 * and the text glyphs at the glyphs they reference — the faithfulness rules and their provenance
 * are in the builder's module doc.
 *
 * A document without layout content gets the honest empty state (the `read.layout` walk answers
 * `present: false` — a fact about the document, never an error).
 */

import { useEffect, useRef, useState } from 'react';
import styles from './views.module.css';
import { useWorkbench } from '../state/store';
import { buildLayoutDrawing, type LayoutDrawingResult } from '../lib/layoutDrawing';
import type { LayoutResult, StoredLayout } from '../protocol/messages';

export function LayoutDrawingView(): React.ReactElement {
  const document = useWorkbench((state) => state.document);
  const fetchLayout = useWorkbench((state) => state.fetchLayout);
  const revision = document?.revision ?? null;

  const [layoutResult, setLayoutResult] = useState<LayoutResult | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (revision === null) {
      setLayoutResult(null);
      setLoadError(null);
      return;
    }
    let cancelled = false;
    setLayoutResult(null);
    setLoadError(null);
    void (async () => {
      try {
        const result = await fetchLayout();
        if (cancelled) {
          return;
        }
        if (!result.ok) {
          setLoadError(result.error.message);
          return;
        }
        setLayoutResult(result.result);
      } catch {
        if (!cancelled) {
          setLoadError('the layout could not be read (worker incident)');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [revision, fetchLayout]);

  if (revision === null) {
    return (
      <div className={styles.views} data-testid="layout-view-empty">
        <p>Open a document to see its stored layout.</p>
      </div>
    );
  }
  if (loadError !== null) {
    return (
      <div className={styles.views} data-testid="layout-view-error">
        <p>The layout could not be read: {loadError}</p>
      </div>
    );
  }
  if (layoutResult === null) {
    return (
      <div className={styles.views} data-testid="layout-view-loading">
        <p>Reading the stored layout…</p>
      </div>
    );
  }
  if (!layoutResult.present || layoutResult.layouts.length === 0) {
    return (
      <div className={styles.views} data-testid="layout-view-none">
        <p>
          This document stores no layout. The layout package&rsquo;s <code>listOfLayouts</code>{' '}
          content is absent, so there is no diagram to draw — the reaction network&rsquo;s automatic
          layout is the only placement available.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.views} data-testid="layout-view">
      {layoutResult.layouts.map((layout, index) => (
        <LayoutDrawingCard key={layout.id ?? index} layout={layout} index={index} />
      ))}
    </div>
  );
}

/** One stored `<layout>`: its faithful SVG, its honest counts, and the dimensions the document
 *  declares. */
function LayoutDrawingCard({
  layout,
  index,
}: {
  layout: StoredLayout;
  index: number;
}): React.ReactElement {
  const hostRef = useRef<HTMLDivElement>(null);
  const [drawing, setDrawing] = useState<LayoutDrawingResult | null>(null);

  useEffect(() => {
    setDrawing(buildLayoutDrawing(layout));
  }, [layout]);

  useEffect(() => {
    const host = hostRef.current;
    if (host === null || drawing === null) {
      return;
    }
    // The builder is DOM-built (createElementNS — no innerHTML with document-sourced strings);
    // mounting the element it built is the injection-free hand-off (the C3 renderer's pattern).
    host.replaceChildren(drawing.svg);
    return () => {
      drawing.svg.remove();
    };
  }, [drawing]);

  return (
    <div className={styles.card} data-testid={`layout-card-${index}`}>
      <h2 className={styles.cardTitle}>
        Layout{layout.id !== null ? ` — ${layout.id}` : ''}
        {layout.width !== null && layout.height !== null
          ? ` (${layout.width} × ${layout.height})`
          : ''}
      </h2>
      {drawing !== null ? (
        <p className={styles.layoutSummary} data-testid="layout-summary" role="status">
          {drawing.counts.compartmentGlyphs} compartment glyphs · {drawing.counts.speciesGlyphs}{' '}
          species glyphs · {drawing.counts.reactionGlyphs} reaction glyphs ·{' '}
          {drawing.counts.textGlyphs} text glyphs · {drawing.counts.generalGlyphs} general glyphs ·{' '}
          {drawing.counts.curves} curve{drawing.counts.curves === 1 ? '' : 's'}
          {drawing.unplacedGlyphs > 0
            ? ` — ${drawing.unplacedGlyphs} glyph(s) could not be placed (no usable position)`
            : ''}
          {drawing.degradedSegments > 0
            ? ` — ${drawing.degradedSegments} curve segment(s) drawn as plain lines (their subtype has no faithful textual form)`
            : ''}
        </p>
      ) : null}
      <div
        className={styles.layoutHost}
        ref={hostRef}
        data-testid="layout-svg-host"
        role="img"
        aria-label={`The stored layout drawing of ${layout.id ?? `layout ${index + 1}`}: ${drawing?.counts.speciesGlyphs ?? 0} species glyphs, ${drawing?.counts.reactionGlyphs ?? 0} reaction glyphs, ${drawing?.counts.compartmentGlyphs ?? 0} compartment glyphs`}
      />
    </div>
  );
}
