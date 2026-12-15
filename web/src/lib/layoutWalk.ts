/**
 * The layout-package structural walk (task C7; workbench spec section 8 F-PKG layout and F-NET
 * "Use model layout").
 *
 * Like {@link ./outline | outline.ts}, this module is **pure**: it walks the minimal element-tree
 * interface and extracts the stored layout as plain JSON — every `<layout>` of the document's
 * `<listOfLayouts>`, with its glyphs, bounding boxes, reference glyphs and curves. The worker runs
 * it on the live wasm element tree (`worker/document.ts`); the unit tests run the very same code
 * against the built wasm module.
 *
 * Why a structural walk and not the typed layout classes (decision D36 in `docs/DECISIONS.md`):
 * the sys crate binds the typed layout classes, but (a) the walk answers for every document the
 * library reads — including documents whose layout content the typed layer refuses to resolve —
 * and (b) the curve segments are `xsi:type`-polymorphic (`LineSegment`, `CubicBezier`, ...), which
 * the raw attribute read handles uniformly. The glyph references cross as stored strings; the
 * drawing and the network view resolve what they can and skip what they cannot, honestly.
 *
 * The coordinate convention (decision D37): the values cross exactly as stored. The workbench
 * consumes the layout package's coordinate space as SVG-native (y increasing downward) — the
 * research trail and the one-line reversal point are recorded in D37.
 */

import type {
  LayoutCurve,
  LayoutCurveSegment,
  LayoutGlyph,
  LayoutPoint,
  LayoutReferenceGlyph,
  StoredLayout,
} from '../protocol/messages';
import type { OutlineElement } from './outline';

/** The namespace URI of the `xsi` prefix (the `xsi:type` of a curve segment). */
const XSI_NAMESPACE = 'http://www.w3.org/2001/XMLSchema-instance';

/** The result of the walk: whether the document carries layout content at all, and the layouts. */
export interface LayoutWalkResult {
  present: boolean;
  layouts: StoredLayout[];
}

/** Reads one attribute by LOCAL name, accepting it when it is in no namespace or in a namespace
 *  whose URI ends in a layout package URL (the package qualifies its own attributes; being lenient
 *  about the exact URL keeps the walk working across the published and unpublished layout URLs —
 *  the Mukandavire2020 example declares an unpublished one). */
function layoutAttribute(element: OutlineElement, localName: string): string | null {
  for (const attr of element.attributes()) {
    if (attr.name !== localName || attr.value.length === 0) {
      continue;
    }
    if (attr.namespaceUri === '' || attr.namespaceUri.includes('layout')) {
      return attr.value;
    }
  }
  return null;
}

/** Reads the `xsi:type` of an element (the curve segment's subtype name). */
function xsiTypeOf(element: OutlineElement): string | null {
  for (const attr of element.attributes()) {
    if (attr.name === 'type' && attr.namespaceUri === XSI_NAMESPACE && attr.value.length > 0) {
      return attr.value;
    }
  }
  return null;
}

/** A number as stored, or `null` when absent/unreadable (a malformed value never fails the walk;
 *  the drawing skips what it cannot place). */
function numberOf(text: string | null): number | null {
  if (text === null) {
    return null;
  }
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

/** The `<position>`-shaped child (`start`, `end`, `basePoint1`, `basePoint2`, `position`) as a
 *  point, or `null` when the element is absent. */
function pointChild(parent: OutlineElement, childName: string): LayoutPoint | null {
  for (const child of parent.childElements()) {
    if (child.localName() === childName) {
      return {
        x: numberOf(layoutAttribute(child, 'x')),
        y: numberOf(layoutAttribute(child, 'y')),
      };
    }
  }
  return null;
}

/** The `<boundingBox>` child of a glyph: position + dimensions as one box, or `null`. */
function boundingBoxOf(glyph: OutlineElement) {
  for (const child of glyph.childElements()) {
    if (child.localName() !== 'boundingBox') {
      continue;
    }
    const position = pointChild(child, 'position');
    let width: number | null = null;
    let height: number | null = null;
    for (const dims of child.childElements()) {
      if (dims.localName() === 'dimensions') {
        width = numberOf(layoutAttribute(dims, 'width'));
        height = numberOf(layoutAttribute(dims, 'height'));
      }
    }
    return {
      x: position?.x ?? null,
      y: position?.y ?? null,
      width,
      height,
    };
  }
  return { x: null, y: null, width: null, height: null };
}

/** The `<curve>` child of a reaction glyph, or `null`. */
function curveOf(reactionGlyph: OutlineElement): LayoutCurve | null {
  for (const child of reactionGlyph.childElements()) {
    if (child.localName() !== 'curve') {
      continue;
    }
    const segments: LayoutCurveSegment[] = [];
    for (const listOfSegments of child.childElements()) {
      if (listOfSegments.localName() !== 'listOfCurveSegments') {
        continue;
      }
      for (const segment of listOfSegments.childElements()) {
        if (segment.localName() !== 'curveSegment') {
          continue;
        }
        segments.push({
          type: xsiTypeOf(segment),
          start: pointChild(segment, 'start') ?? { x: null, y: null },
          end: pointChild(segment, 'end') ?? { x: null, y: null },
          basePoint1: pointChild(segment, 'basePoint1'),
          basePoint2: pointChild(segment, 'basePoint2'),
        });
      }
    }
    return { segments };
  }
  return null;
}

/** The `<listOfSpeciesReferenceGlyphs>` / `<listOfReferenceGlyphs>` items of a glyph. */
function referenceGlyphsOf(glyph: OutlineElement): LayoutReferenceGlyph[] {
  const refs: LayoutReferenceGlyph[] = [];
  for (const container of glyph.childElements()) {
    if (
      container.localName() !== 'listOfSpeciesReferenceGlyphs' &&
      container.localName() !== 'listOfReferenceGlyphs'
    ) {
      continue;
    }
    for (const ref of container.childElements()) {
      refs.push({
        id: layoutAttribute(ref, 'id'),
        speciesGlyph: layoutAttribute(ref, 'speciesGlyph'),
        speciesReference: layoutAttribute(ref, 'speciesReference'),
        graphicalObject: layoutAttribute(ref, 'graphicalObject'),
        glyph: layoutAttribute(ref, 'glyph'),
        role: layoutAttribute(ref, 'role'),
      });
    }
  }
  return refs;
}

/** One glyph element as the protocol's shape. `refersTo` is the glyph's own reference attribute
 *  (`layout:compartment`, `layout:species`, `layout:reaction`, `layout:graphicalObject`,
 *  `layout:reference`), whichever the kind uses. */
function glyphOf(
  kind: LayoutGlyph['kind'],
  element: OutlineElement,
  refersToAttribute: string,
): LayoutGlyph {
  return {
    kind,
    id: layoutAttribute(element, 'id'),
    refersTo: layoutAttribute(element, refersToAttribute),
    text: kind === 'textGlyph' ? layoutAttribute(element, 'text') : null,
    box: boundingBoxOf(element),
    referenceGlyphs: referenceGlyphsOf(element),
    curve: kind === 'reactionGlyph' ? curveOf(element) : null,
  };
}

/** The glyphs of one `<layout>`: its five glyph lists in document order (compartment, species,
 *  reaction, text, then the additional graphical objects). */
function glyphsOf(layoutElement: OutlineElement): LayoutGlyph[] {
  const glyphs: LayoutGlyph[] = [];
  const lists: Array<[string, LayoutGlyph['kind'], string]> = [
    ['listOfCompartmentGlyphs', 'compartmentGlyph', 'compartment'],
    ['listOfSpeciesGlyphs', 'speciesGlyph', 'species'],
    ['listOfReactionGlyphs', 'reactionGlyph', 'reaction'],
    ['listOfTextGlyphs', 'textGlyph', 'graphicalObject'],
    ['listOfAdditionalGraphicalObjects', 'generalGlyph', 'reference'],
  ];
  for (const [listName, kind, refersToAttribute] of lists) {
    for (const container of layoutElement.childElements()) {
      if (container.localName() !== listName) {
        continue;
      }
      for (const glyph of container.childElements()) {
        if (glyph.localName() === kind) {
          glyphs.push(glyphOf(kind, glyph, refersToAttribute));
        }
      }
    }
  }
  return glyphs;
}

/** The `<dimensions>` child of a `<layout>`: the canvas width/height, or nulls. */
function dimensionsOf(layoutElement: OutlineElement): {
  width: number | null;
  height: number | null;
} {
  for (const child of layoutElement.childElements()) {
    if (child.localName() === 'dimensions') {
      return {
        width: numberOf(layoutAttribute(child, 'width')),
        height: numberOf(layoutAttribute(child, 'height')),
      };
    }
  }
  return { width: null, height: null };
}

/** Finds the `<listOfLayouts>` of the document: a child of the ROOT or of the `<model>` (the
 *  layout fixture stores it inside the model; the specification's content extension is also read
 *  as a root child — the walk accepts where the document actually puts it, like the outline
 *  walk). `null` when the document carries no layout content. */
function findListOfLayouts(root: OutlineElement): OutlineElement | null {
  for (const child of root.childElements()) {
    if (child.localName() === 'listOfLayouts') {
      return child;
    }
  }
  for (const child of root.childElements()) {
    if (child.localName() === 'model') {
      for (const modelChild of child.childElements()) {
        if (modelChild.localName() === 'listOfLayouts') {
          return modelChild;
        }
      }
    }
  }
  return null;
}

/** Walks the document's layout content (see {@link LayoutWalkResult}). */
export function walkLayouts(root: OutlineElement): LayoutWalkResult {
  const listOfLayouts = findListOfLayouts(root);
  if (listOfLayouts === null) {
    return { present: false, layouts: [] };
  }
  const layouts: StoredLayout[] = [];
  for (const layoutElement of listOfLayouts.childElements()) {
    if (layoutElement.localName() !== 'layout') {
      continue;
    }
    const dims = dimensionsOf(layoutElement);
    layouts.push({
      id: layoutAttribute(layoutElement, 'id'),
      width: dims.width,
      height: dims.height,
      glyphs: glyphsOf(layoutElement),
    });
  }
  return { present: layouts.length > 0, layouts };
}
