// @vitest-environment jsdom
/**
 * The layout-drawing builder's tests (task C7; workbench spec section 8 F-PKG, layout item: "a
 * faithful rendering of the stored layout"). The builder (`lib/layoutDrawing.ts`) is DOM-built;
 * these tests run it in jsdom and assert the faithfulness rules of its module doc:
 *
 *  - every glyph's box is drawn at its stored coordinates (exact attribute values);
 *  - curves are drawn segment by segment; an unknown `xsi:type` degrades to a line and is COUNTED;
 *  - text glyphs place at the glyph they reference (the fixture's degenerate-box rule, D37), else
 *    at their own box, else unplaced and counted;
 *  - the counts the view's honest summary reports are the glyph kinds' counts.
 *
 * The REAL fixture's walk (coordinates pinned) is `tests/modelLayout.test.ts` — the same
 * `read.layout` code path feeds both.
 */

import { describe, it, expect } from 'vitest';
import { buildLayoutDrawing } from '../src/lib/layoutDrawing';
import type { StoredLayout } from '../src/protocol/messages';

const box = (x: number | null, y: number | null, w: number | null, h: number | null) => ({
  x,
  y,
  width: w,
  height: h,
});

function layout(overrides: Partial<StoredLayout> = {}): StoredLayout {
  return {
    id: 'l1',
    width: 200,
    height: 150,
    glyphs: [
      {
        kind: 'compartmentGlyph',
        id: 'cg0',
        refersTo: 'cyto',
        text: null,
        box: box(10, 10, 180, 130),
        referenceGlyphs: [],
        curve: null,
      },
      {
        kind: 'speciesGlyph',
        id: 'sg0',
        refersTo: 'A',
        text: null,
        box: box(30, 30, 40, 20),
        referenceGlyphs: [],
        curve: null,
      },
      {
        kind: 'speciesGlyph',
        id: 'sg1',
        refersTo: 'B',
        text: null,
        box: box(null, null, null, null), // unplaceable
        referenceGlyphs: [],
        curve: null,
      },
      {
        kind: 'reactionGlyph',
        id: 'rg0',
        refersTo: 'r0',
        text: null,
        box: box(100, 60, 50, 20),
        referenceGlyphs: [
          {
            id: 'srg0',
            speciesGlyph: 'sg0',
            speciesReference: '__sr0',
            graphicalObject: null,
            glyph: null,
            role: 'substrate',
          },
        ],
        curve: {
          segments: [
            {
              type: 'LineSegment',
              start: { x: 50, y: 40 },
              end: { x: 100, y: 60 },
              basePoint1: null,
              basePoint2: null,
            },
          ],
        },
      },
      {
        kind: 'reactionGlyph',
        id: 'rg1',
        refersTo: 'r1',
        text: null,
        box: box(20, 100, 50, 20),
        referenceGlyphs: [],
        curve: {
          segments: [
            {
              type: 'CubicBezier',
              start: { x: 70, y: 70 },
              end: { x: 20, y: 100 },
              basePoint1: { x: 40, y: 90 },
              basePoint2: { x: 30, y: 100 },
            },
            {
              // An unknown subtype: degraded to a line, and COUNTED (the faithfulness rule).
              type: 'ArcSegment',
              start: { x: 20, y: 100 },
              end: { x: 60, y: 120 },
              basePoint1: null,
              basePoint2: null,
            },
          ],
        },
      },
      {
        kind: 'textGlyph',
        id: 'tg0',
        refersTo: 'sg0', // references the species glyph
        text: 'A-label',
        box: box(0, 0, 40, 20), // the fixture's degenerate placeholder
        referenceGlyphs: [],
        curve: null,
      },
      {
        kind: 'textGlyph',
        id: 'tg1',
        refersTo: null,
        text: 'free text',
        box: box(120, 20, 40, 20), // its own box
        referenceGlyphs: [],
        curve: null,
      },
      {
        kind: 'textGlyph',
        id: 'tg2',
        refersTo: 'nowhere', // an unresolvable reference and no usable box: unplaced
        text: 'orphan',
        box: box(null, null, null, null),
        referenceGlyphs: [],
        curve: null,
      },
      {
        kind: 'generalGlyph',
        id: 'gg0',
        refersTo: 'sg0',
        text: null,
        box: box(25, 25, 60, 40),
        referenceGlyphs: [
          {
            id: 'refG0',
            speciesGlyph: null,
            speciesReference: null,
            graphicalObject: 'sg0',
            glyph: 'sg1',
            role: 'inhibitor',
          },
        ],
        curve: null,
      },
    ],
    ...overrides,
  };
}

describe('the layout drawing (faithfulness rules)', () => {
  it('draws every glyph kind at its stored coordinates', () => {
    const drawing = buildLayoutDrawing(layout());
    const svg = drawing.svg;
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg.getAttribute('viewBox')).toBe('0 0 200 150');

    const compartment = svg.querySelector('[data-glyph-kind="compartmentGlyph"]');
    expect(compartment).not.toBeNull();
    const compartmentRect = compartment?.querySelector('rect');
    expect(compartmentRect?.getAttribute('x')).toBe('10');
    expect(compartmentRect?.getAttribute('y')).toBe('10');
    expect(compartmentRect?.getAttribute('width')).toBe('180');
    expect(compartmentRect?.getAttribute('height')).toBe('130');

    // The two species glyphs in document order: sg0 (placed, a rect) and sg1 (no usable box:
    // an unplaced group with no geometry).
    const species = [...svg.querySelectorAll('[data-glyph-kind="speciesGlyph"]')];
    expect(species).toHaveLength(2);
    expect(species[0]?.querySelector('rect')?.getAttribute('x')).toBe('30');
    expect(species[0]?.getAttribute('data-glyph-id')).toBe('sg0');
    expect(species[1]?.getAttribute('data-glyph-id')).toBe('sg1');
    expect(species[1]?.querySelector('rect')).toBeNull();
    // (sg1 is the UNPLACED species glyph: it is in the DOM with data-unplaced.)
    const unplaced = [...svg.querySelectorAll('[data-unplaced="true"]')];
    expect(unplaced.some((el) => el.getAttribute('data-glyph-id') === 'sg1')).toBe(true);

    expect(drawing.counts.compartmentGlyphs).toBe(1);
    expect(drawing.counts.speciesGlyphs).toBe(2);
    expect(drawing.counts.reactionGlyphs).toBe(2);
    expect(drawing.counts.textGlyphs).toBe(3);
    expect(drawing.counts.generalGlyphs).toBe(1);
    expect(drawing.counts.curves).toBe(2);
  });

  it('draws the curves segment by segment and counts the degraded ones', () => {
    const drawing = buildLayoutDrawing(layout());
    const paths = [...drawing.svg.querySelectorAll('path[data-curve-for]')];
    expect(paths).toHaveLength(2);
    // rg0: a single LineSegment — an M...L path, no C.
    expect(paths[0]?.getAttribute('data-curve-for')).toBe('rg0');
    expect(paths[0]?.getAttribute('d')).toBe('M 50 40 L 100 60');
    // rg1: a CubicBezier followed by an unknown subtype (degraded to a line, counted).
    expect(paths[1]?.getAttribute('data-curve-for')).toBe('rg1');
    expect(paths[1]?.getAttribute('d')).toBe('M 70 70 C 40 90 30 100 20 100 L 60 120');
    expect(drawing.degradedSegments).toBe(1);
  });

  it('places text glyphs at the glyph they reference, else their own box, else unplaced', () => {
    const drawing = buildLayoutDrawing(layout());
    const texts = [...drawing.svg.querySelectorAll('[data-glyph-kind="textGlyph"]')];
    expect(texts).toHaveLength(3);
    // tg0 references sg0 (box 30,30,40,20): placed above its centre — NOT at its own degenerate
    // (0,0) box (the fixture's rule, D37).
    const tg0 = texts.find((el) => el.getAttribute('data-glyph-id') === 'tg0');
    expect(tg0?.getAttribute('x')).toBe('50'); // 30 + 40/2
    expect(tg0?.getAttribute('y')).toBe('24'); // 30 - 6
    // tg1 has no reference: its own box's centre.
    const tg1 = texts.find((el) => el.getAttribute('data-glyph-id') === 'tg1');
    expect(tg1?.getAttribute('x')).toBe('140'); // 120 + 40/2
    // tg2 is unplaced.
    const tg2 = texts.find((el) => el.getAttribute('data-glyph-id') === 'tg2');
    expect(tg2?.getAttribute('data-unplaced')).toBe('true');
    expect(drawing.unplacedGlyphs).toBe(2); // sg1 + tg2
    expect(drawing.placedGlyphs).toBe(7); // cg0, sg0, rg0, rg1, gg0, tg0, tg1
  });

  it('falls back to the glyph bounds when the layout declares no dimensions', () => {
    const drawing = buildLayoutDrawing(layout({ width: null, height: null }));
    // The viewBox then covers the glyphs' extent: (0,0)-(190,140) — the compartment glyph spans
    // (10,10)-(190,140), and tg0's degenerate (0,0) placeholder box pulls the origin to 0 (the
    // stored boxes are the document's facts, degenerate or not — D37).
    expect(drawing.svg.getAttribute('viewBox')).toBe('0 0 190 140');
    expect(drawing.svg.getAttribute('width')).toBe('190');
    expect(drawing.svg.getAttribute('height')).toBe('140');
  });
});
