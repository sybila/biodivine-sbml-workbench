/**
 * Structural-path tests (workbench spec, section 4.4): the path parser and the path resolver are
 * the handle fallback that survives undo/redo, so both are pinned here without wasm — the worker
 * feeds the same functions a live `XmlElement` root.
 */

import { describe, expect, it } from 'vitest';
import {
  formatPath,
  parsePath,
  resolveSegments,
  type PathNode,
  type PathSegment,
} from '../src/lib/structuralPath';

/** A fake element tree: the resolver only ever calls `localName()` and `childElements()`. */
function node(name: string, children: PathNode[] = []): PathNode {
  return {
    localName: () => name,
    childElements: () => children,
  };
}

function tree(): PathNode {
  // sbml / model / listOfSpecies / species[0], species[1]; the second species carries a math child.
  const math = node('math');
  const species1 = node('species', [math]);
  const species0 = node('species');
  const listOfSpecies = node('listOfSpecies', [species0, species1]);
  const model = node('model', [listOfSpecies]);
  return node('sbml', [model]);
}

describe('parsePath', () => {
  it('parses a path with indexed segments', () => {
    expect(parsePath('sbml/model/listOfSpecies/species[12]')).toEqual([
      { name: 'sbml' },
      { name: 'model' },
      { name: 'listOfSpecies' },
      { name: 'species', index: 12 },
    ]);
  });

  it('parses the root-only path', () => {
    expect(parsePath('sbml')).toEqual([{ name: 'sbml' }]);
  });

  it('refuses a malformed segment', () => {
    expect(() => parsePath('sbml/model[2]/species')).not.toThrow(); // indexed non-root: fine
    expect(() => parsePath('sbml//species')).toThrow();
    expect(() => parsePath('sbml/species[abc]')).toThrow();
    expect(() => parsePath('')).toThrow();
  });

  it('refuses an indexed root', () => {
    expect(() => parsePath('sbml[0]/model')).toThrow();
  });

  it('round-trips through formatPath', () => {
    const path = 'sbml/model/listOfSpecies/species[1]';
    expect(formatPath(parsePath(path))).toBe(path);
  });
});

describe('resolveSegments', () => {
  const root = tree();

  it('resolves a path down to the indexed species', () => {
    // The real shape of `XmlElement.path()`: every non-root segment carries its sibling index
    // (docs/API-FINDINGS.md, C0-1).
    const segments = parsePath('sbml/model[0]/listOfSpecies[0]/species[1]');
    const found = resolveSegments(root, segments);
    expect(found).not.toBeNull();
    expect(found?.localName()).toBe('species');
    expect(found?.childElements().map((child) => child.localName())).toEqual(['math']);
  });

  it('resolves the root itself', () => {
    expect(resolveSegments(root, parsePath('sbml'))).toBe(root);
  });

  it('answers null for an index past the end of the sibling list', () => {
    expect(
      resolveSegments(root, parsePath('sbml/model[0]/listOfSpecies[0]/species[9]')),
    ).toBeNull();
  });

  it('answers null for a name mismatch at any level', () => {
    expect(
      resolveSegments(root, parsePath('sbml/model[0]/listOfReactions[0]/species[0]')),
    ).toBeNull();
    expect(
      resolveSegments(root, parsePath('sbml/compartment[0]/listOfSpecies[0]/species[0]')),
    ).toBeNull();
  });

  it('answers null when the root name does not match', () => {
    expect(resolveSegments(root, parsePath('other/model'))).toBeNull();
  });

  it('answers null for a non-root segment without an index (malformed for resolution)', () => {
    const segments: PathSegment[] = [{ name: 'sbml' }, { name: 'model' }];
    expect(resolveSegments(root, segments)).toBeNull();
  });

  it('answers null for an empty segment list', () => {
    expect(resolveSegments(root, [])).toBeNull();
  });
});
