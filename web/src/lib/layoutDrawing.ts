/**
 * The layout-drawing builder (task C7; workbench spec section 8 F-PKG, layout item: "a read-only
 * drawing of the layout (compartment, species, reaction and text glyphs, curves) in SVG,
 * independent of F-NET. This is a faithful rendering of the stored layout.").
 *
 * **The implementation choice** (decision D37): plain SVG built with `createElementNS` — NOT
 * Cytoscape. The drawing is a faithful rendering of the STORED geometry (glyph boxes, curves,
 * text); there is no graph computation, no layout algorithm and no interaction in it, and a
 * Cytoscape instance would add weight to the bundle for nothing. The builder is DOM-built (no
 * `innerHTML` with library-sourced strings — the C3 renderer's injection-free invariant), so the
 * unit tests run it in jsdom and the e2e screenshot test queries the real elements.
 *
 * Faithfulness rules (recorded in D37):
 *  - every glyph's bounding box is drawn at its stored coordinates, unflipped (the coordinate
 *    convention of decision D37 — the values cross exactly as stored);
 *  - a curve is drawn segment by segment: `LineSegment` (and any subtype without Bezier base
 *    points) as a line, `CubicBezier` with its two base points as a cubic — an UNKNOWN subtype
 *    degrades to a line between start and end and is COUNTED (`degradedSegments`), never silently
 *    drawn as something it is not;
 *  - a text glyph is placed at the CENTRE of the glyph it references (`graphicalObject`) when the
 *    reference resolves — the package's semantic relation — otherwise at its own box when the box
 *    carries a position, otherwise it is unplaced and counted. (The rule's provenance: the
 *    library's layout fixture stores degenerate placeholder boxes — every text glyph's box is
 *    `(0,0,40,20)` — while its `graphicalObject` references are meaningful; a tool-written file
 *    with real boxes renders the same either way, because its text boxes sit next to their
 *    glyphs. Recorded in D37.)
 *  - reference glyphs carry no geometry of their own (the layout package stores none), so the
 *    drawing does NOT invent edges between them — the curve stored on the reaction glyph is the
 *    diagram's connection, and that is what is drawn;
 *  - species glyphs take their fill from a small fixed palette by document order (a faithful
 *    drawing needs geometry fidelity, not a colour semantics the package does not define).
 */

import type { LayoutCurveSegment, LayoutGlyph, StoredLayout } from '../protocol/messages';

/** The species-glyph palette (fixed, theme-neutral; D37). */
const SPECIES_FILLS = [
  '#2f6fb2',
  '#2e7d32',
  '#8e44ad',
  '#c07617',
  '#148f95',
  '#b03a5b',
  '#5d6d7e',
  '#7a8b2f',
] as const;

const TEXT_FILL = '#20242c';
const CURVE_STROKE = '#20242c';
const COMPARTMENT_STROKE = '#8a8f98';
const GENERAL_STROKE = '#6d5b9e';

/** What the builder placed and what it could not (the view reports the unplaced count honestly). */
export interface LayoutDrawingResult {
  svg: SVGSVGElement;
  placedGlyphs: number;
  unplacedGlyphs: number;
  /** Curve segments drawn as a plain line because their `xsi:type` is unknown or carries no
   *  Bezier points (the faithfulness accounting above). */
  degradedSegments: number;
  counts: {
    compartmentGlyphs: number;
    speciesGlyphs: number;
    reactionGlyphs: number;
    textGlyphs: number;
    generalGlyphs: number;
    curves: number;
  };
}

function svgElement(name: string): SVGElement {
  return document.createElementNS('http://www.w3.org/2000/svg', name);
}

/** The typed cast the SVG DOM requires: `createElementNS` answers the base `SVGElement`, and the
 *  builder knows the tag it asked for. */
function svgElementOf<N extends keyof SVGElementTagNameMap>(name: N): SVGElementTagNameMap[N] {
  return document.createElementNS('http://www.w3.org/2000/svg', name);
}

function setAttributes(element: SVGElement, attributes: Record<string, string | number>): void {
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, String(value));
  }
}

function textElement(
  x: number,
  y: number,
  text: string,
  options: { size?: number; anchor?: string; fill?: string; mono?: boolean } = {},
): SVGTextElement {
  const element = svgElementOf('text');
  setAttributes(element, {
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100,
    'font-size': options.size ?? 12,
    'text-anchor': options.anchor ?? 'start',
    fill: options.fill ?? TEXT_FILL,
    'font-family': options.mono === true ? 'monospace' : 'sans-serif',
  });
  element.textContent = text; // textContent — never innerHTML with document-sourced strings
  return element;
}

/** The path data of one curve (the segment chain), or `null` when no segment can be placed.
 *  `degraded` counts the segments drawn as plain lines (the faithfulness accounting). */
function curvePathData(glyph: LayoutGlyph): { data: string | null; degraded: number } {
  if (glyph.curve === null || glyph.curve.segments.length === 0) {
    return { data: null, degraded: 0 };
  }
  let data = '';
  let degraded = 0;
  let started = false;
  for (const segment of glyph.curve.segments) {
    const placed = appendSegment(segment, started);
    if (placed === null) {
      continue;
    }
    if (placed.degraded) {
      degraded += 1;
    }
    data += placed.data;
    started = true;
  }
  return { data: data === '' ? null : data, degraded };
}

function appendSegment(
  segment: LayoutCurveSegment,
  started: boolean,
): { data: string; degraded: boolean } | null {
  if (segment.start.x === null || segment.start.y === null) {
    return null; // a segment without a start cannot be placed
  }
  const endX = segment.end.x;
  const endY = segment.end.y;
  if (endX === null || endY === null) {
    // A start without an end still marks the pen position; the chain continues from it.
    return {
      data: `${started ? 'L' : 'M'} ${segment.start.x} ${segment.start.y} `,
      degraded: false,
    };
  }
  if (!started) {
    // The first placed segment moves the pen to ITS start.
    const head = `M ${segment.start.x} ${segment.start.y} `;
    if (
      segment.type === 'CubicBezier' &&
      segment.basePoint1 !== null &&
      segment.basePoint2 !== null
    ) {
      return {
        data: `${head}C ${segment.basePoint1.x ?? segment.start.x} ${segment.basePoint1.y ?? segment.start.y} ${segment.basePoint2.x ?? segment.start.x} ${segment.basePoint2.y ?? segment.start.y} ${endX} ${endY} `,
        degraded: false,
      };
    }
    if (segment.type !== null && segment.type !== 'LineSegment') {
      return { data: `${head}L ${endX} ${endY} `, degraded: true };
    }
    return { data: `${head}L ${endX} ${endY} `, degraded: false };
  }
  if (
    segment.type === 'CubicBezier' &&
    segment.basePoint1 !== null &&
    segment.basePoint2 !== null
  ) {
    return {
      data: `C ${segment.basePoint1.x ?? segment.start.x} ${segment.basePoint1.y ?? segment.start.y} ${segment.basePoint2.x ?? segment.start.x} ${segment.basePoint2.y ?? segment.start.y} ${endX} ${endY} `,
      degraded: false,
    };
  }
  if (segment.type !== null && segment.type !== 'LineSegment') {
    return { data: `L ${endX} ${endY} `, degraded: true };
  }
  return { data: `L ${endX} ${endY} `, degraded: false };
}

/** Builds the faithful SVG drawing of one stored layout (the module doc's faithfulness rules). */
export function buildLayoutDrawing(layout: StoredLayout): LayoutDrawingResult {
  const counts = {
    compartmentGlyphs: 0,
    speciesGlyphs: 0,
    reactionGlyphs: 0,
    textGlyphs: 0,
    generalGlyphs: 0,
    curves: 0,
  };
  let placedGlyphs = 0;
  let unplacedGlyphs = 0;
  let degradedSegments = 0;

  // The drawing bounds: the stored dimensions when present, else the glyphs' extent.
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const consider = (
    x: number | null,
    y: number | null,
    w: number | null,
    h: number | null,
  ): void => {
    if (x === null || y === null) {
      return;
    }
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + (w ?? 0));
    maxY = Math.max(maxY, y + (h ?? 0));
  };
  for (const glyph of layout.glyphs) {
    consider(glyph.box.x, glyph.box.y, glyph.box.width, glyph.box.height);
    if (glyph.curve !== null) {
      for (const segment of glyph.curve.segments) {
        consider(segment.start.x, segment.start.y, null, null);
        consider(segment.end.x, segment.end.y, null, null);
        consider(segment.basePoint1?.x ?? null, segment.basePoint1?.y ?? null, null, null);
        consider(segment.basePoint2?.x ?? null, segment.basePoint2?.y ?? null, null, null);
      }
    }
  }
  const hasBounds = Number.isFinite(minX);
  const viewBoxWidth = layout.width ?? (hasBounds ? Math.max(1, maxX - minX) : 100);
  const viewBoxHeight = layout.height ?? (hasBounds ? Math.max(1, maxY - minY) : 100);
  const originX = hasBounds && layout.width === null ? minX : 0;
  const originY = hasBounds && layout.height === null ? minY : 0;

  const svg = svgElementOf('svg');
  setAttributes(svg, {
    viewBox: `${originX} ${originY} ${viewBoxWidth} ${viewBoxHeight}`,
    'data-layout-id': layout.id ?? '',
    preserveAspectRatio: 'xMidYMid meet',
  });
  // The intrinsic size for the rasteriser and for a sane default rendering: the stored dimensions
  // when the layout declares them, else the bounds' extent.
  svg.setAttribute('width', String(Math.max(1, Math.round(viewBoxWidth))));
  svg.setAttribute('height', String(Math.max(1, Math.round(viewBoxHeight))));

  // The arrowhead for the stored curves (a marker definition, drawn once).
  const defs = svgElement('defs');
  const marker = svgElement('marker');
  setAttributes(marker, {
    id: 'layout-drawing-arrow',
    viewBox: '0 0 10 10',
    refX: '9',
    refY: '5',
    markerWidth: '7',
    markerHeight: '7',
    orient: 'auto-start-reverse',
  });
  const arrowPath = svgElement('path');
  setAttributes(arrowPath, { d: 'M 0 0 L 10 5 L 0 10 z', fill: CURVE_STROKE });
  marker.appendChild(arrowPath);
  defs.appendChild(marker);
  svg.appendChild(defs);

  // Glyphs by kind, in document order within each kind (the drawing order: compartments behind,
  // then species/reaction/general, then curves, then text on top).
  const byId = new Map<string, LayoutGlyph>();
  for (const glyph of layout.glyphs) {
    if (glyph.id !== null) {
      byId.set(glyph.id, glyph);
    }
  }
  let speciesIndex = 0;

  const drawGlyph = (glyph: LayoutGlyph): void => {
    const box = glyph.box;
    // The per-kind counts are the DOCUMENT's facts (how many glyphs of each kind it stores),
    // placed or not — the placement accounting is separate (`placedGlyphs`/`unplacedGlyphs`).
    if (glyph.kind === 'compartmentGlyph') {
      counts.compartmentGlyphs += 1;
    } else if (glyph.kind === 'speciesGlyph') {
      counts.speciesGlyphs += 1;
    } else if (glyph.kind === 'reactionGlyph') {
      counts.reactionGlyphs += 1;
    } else if (glyph.kind === 'generalGlyph') {
      counts.generalGlyphs += 1;
    }
    const group = svgElement('g');
    setAttributes(group, {
      'data-glyph-kind': glyph.kind,
      'data-glyph-id': glyph.id ?? '',
      'data-refers-to': glyph.refersTo ?? '',
    });
    if (box.x === null || box.y === null) {
      unplacedGlyphs += 1;
      // An unplaced glyph still carries its identity for the tests and the honest count; the
      // drawing skips its geometry (there is nowhere to put it).
      group.setAttribute('data-unplaced', 'true');
      svg.appendChild(group);
      return;
    }
    placedGlyphs += 1;
    const x = box.x;
    const y = box.y;
    const width = box.width ?? 0;
    const height = box.height ?? 0;

    if (glyph.kind === 'compartmentGlyph') {
      const rect = svgElement('rect');
      setAttributes(rect, {
        x,
        y,
        width: Math.max(0, width),
        height: Math.max(0, height),
        rx: 10,
        fill: 'none',
        stroke: COMPARTMENT_STROKE,
        'stroke-width': 1.5,
        'stroke-dasharray': '6 4',
      });
      group.appendChild(rect);
      group.appendChild(
        textElement(x + 8, y + 16, glyph.refersTo ?? '', { fill: COMPARTMENT_STROKE, size: 12 }),
      );
    } else if (glyph.kind === 'speciesGlyph') {
      const fill = SPECIES_FILLS[speciesIndex % SPECIES_FILLS.length];
      speciesIndex += 1;
      const rect = svgElement('rect');
      setAttributes(rect, {
        x,
        y,
        width: Math.max(0, width),
        height: Math.max(0, height),
        rx: 4,
        fill,
        'fill-opacity': 0.25,
        stroke: fill,
        'stroke-width': 1.6,
      });
      group.appendChild(rect);
    } else if (glyph.kind === 'reactionGlyph') {
      const rect = svgElement('rect');
      setAttributes(rect, {
        x,
        y,
        width: Math.max(0, width),
        height: Math.max(0, height),
        rx: 7,
        fill: '#2e7d32',
        'fill-opacity': 0.18,
        stroke: '#2e7d32',
        'stroke-width': 1.6,
      });
      group.appendChild(rect);
      group.appendChild(
        textElement(x + width / 2, y + height + 14, glyph.refersTo ?? '', {
          anchor: 'middle',
          size: 11,
          mono: true,
        }),
      );
    } else if (glyph.kind === 'generalGlyph') {
      const rect = svgElement('rect');
      setAttributes(rect, {
        x,
        y,
        width: Math.max(0, width),
        height: Math.max(0, height),
        rx: 4,
        fill: 'none',
        stroke: GENERAL_STROKE,
        'stroke-width': 1.4,
        'stroke-dasharray': '3 3',
      });
      group.appendChild(rect);
    }

    // The stored curve (reaction glyphs): drawn segment by segment, faithfulness rules above.
    if (glyph.curve !== null && glyph.curve.segments.length > 0) {
      counts.curves += 1;
      const { data, degraded } = curvePathData(glyph);
      degradedSegments += degraded;
      if (data !== null) {
        const path = svgElement('path');
        setAttributes(path, {
          d: data.trim(),
          fill: 'none',
          stroke: CURVE_STROKE,
          'stroke-width': 1.4,
          'marker-end': 'url(#layout-drawing-arrow)',
          'data-curve-for': glyph.id ?? '',
        });
        svg.appendChild(path);
      }
    }

    svg.appendChild(group);
  };

  const order: Array<LayoutGlyph['kind']> = [
    'compartmentGlyph',
    'speciesGlyph',
    'reactionGlyph',
    'generalGlyph',
  ];
  for (const kind of order) {
    for (const glyph of layout.glyphs) {
      if (glyph.kind === kind) {
        drawGlyph(glyph);
      }
    }
  }

  // Text glyphs on top: at their own box when it carries a position, else at the centre of the
  // glyph they reference, else unplaced (counted).
  for (const glyph of layout.glyphs) {
    if (glyph.kind !== 'textGlyph') {
      continue;
    }
    counts.textGlyphs += 1;
    const element = textElement(0, 0, glyph.text ?? '', { size: 12, mono: true });
    setAttributes(element, {
      'data-glyph-kind': 'textGlyph',
      'data-glyph-id': glyph.id ?? '',
    });
    if (glyph.refersTo !== null) {
      const target = byId.get(glyph.refersTo);
      if (target !== undefined && target.box.x !== null && target.box.y !== null) {
        element.setAttribute('x', String(target.box.x + (target.box.width ?? 0) / 2));
        element.setAttribute('y', String(target.box.y - 6));
        element.setAttribute('text-anchor', 'middle');
        placedGlyphs += 1;
        svg.appendChild(element);
        continue;
      }
    }
    if (glyph.box.x !== null && glyph.box.y !== null) {
      element.setAttribute('x', String(glyph.box.x + (glyph.box.width ?? 0) / 2));
      element.setAttribute('y', String(glyph.box.y + (glyph.box.height ?? 0) / 2 + 4));
      element.setAttribute('text-anchor', 'middle');
      placedGlyphs += 1;
    } else {
      element.setAttribute('data-unplaced', 'true');
      unplacedGlyphs += 1;
    }
    svg.appendChild(element);
  }

  return { svg, placedGlyphs, unplacedGlyphs, degradedSegments, counts };
}
