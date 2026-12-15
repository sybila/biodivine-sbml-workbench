/**
 * Structural paths (workbench spec, sections 4.4 and 5.4).
 *
 * A structural path addresses an element from the document root, for example
 * `sbml/model/listOfSpecies/species[12]`. Every segment is a local name; every segment except the
 * root carries the element's index among **all** of its siblings (the binding's `path()` counts
 * the position in the parent's `childElements()`, not the position among same-name siblings —
 * see `docs/API-FINDINGS.md`, C0-1). The path survives undo and redo, which re-parse the document
 * and change node ids, so the worker falls back to it when the live node id no longer resolves.
 */

/** One parsed segment: a local name and, when the segment carries an index, that index. */
export interface PathSegment {
  name: string;
  /** The sibling index (among all siblings), or `undefined` for the root segment. */
  index?: number;
}

const SEGMENT_PATTERN = /^([A-Za-z_][\w.-]*)(?:\[(\d+)\])?$/;

/** Parses a structural path into its segments. Throws on a malformed path (a bad segment or an
 *  indexed root). */
export function parsePath(path: string): PathSegment[] {
  if (path.length === 0) {
    throw new Error('a structural path must not be empty');
  }
  const parts = path.split('/');
  const segments: PathSegment[] = [];
  for (const [position, part] of parts.entries()) {
    const match = SEGMENT_PATTERN.exec(part);
    if (match === null) {
      throw new Error(`malformed structural path segment "${part}" at position ${position}`);
    }
    const index = match[2];
    if (position === 0 && index !== undefined) {
      throw new Error(`the root segment of a structural path must not carry an index ("${part}")`);
    }
    segments.push(
      index === undefined
        ? { name: match[1] as string }
        : { name: match[1] as string, index: Number(index) },
    );
  }
  return segments;
}

/** Formats segments back into a path string (the inverse of {@link parsePath}; used by tests and
 *  by the handle maker when it rebuilds a path it already parsed). */
export function formatPath(segments: PathSegment[]): string {
  return segments
    .map((segment) =>
      segment.index === undefined ? segment.name : `${segment.name}[${segment.index}]`,
    )
    .join('/');
}

/** The minimal element view {@link resolveSegments} needs, so the resolution logic is pure and
 *  testable without wasm. `XmlElement` of the binding layer satisfies it. */
export interface PathNode {
  localName(): string;
  childElements(): PathNode[];
}

/**
 * Walks `segments` down from `root`, answering the element the path addresses, or `null` when the
 * path does not resolve (a name mismatch at any level, or an index past the end of the sibling
 * list). The first segment must match the root's local name; every later segment selects the
 * sibling at its index and checks that sibling's local name.
 */
export function resolveSegments<T extends PathNode>(root: T, segments: PathSegment[]): T | null {
  if (segments.length === 0) {
    return null;
  }
  const [head, ...rest] = segments as [PathSegment, ...PathSegment[]];
  if (root.localName() !== head.name) {
    return null;
  }
  // The walk stays on the `PathNode` interface; every node it hands back was reached through
  // `childElements()`, so for a `T` root the answer is a `T` (the cast below is safe by
  // construction — `XmlElement.childElements()` answers `XmlElement[]`).
  let current: PathNode = root;
  for (const segment of rest) {
    if (segment.index === undefined) {
      // A non-root segment without an index is malformed for resolution: `path()` always indexes
      // non-root segments. Answer null rather than guessing.
      return null;
    }
    const children = current.childElements();
    const child = children[segment.index];
    if (child === undefined || child.localName() !== segment.name) {
      return null;
    }
    current = child;
  }
  return current as T;
}
