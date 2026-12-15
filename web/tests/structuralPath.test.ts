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

/** A fake element carrying a namespace prefix (task C6: the resolver matches qualified segments
 *  against `prefix:localName`). */
function prefixedNode(prefix: string, name: string, children: PathNode[] = []): PathNode {
  return {
    ...node(name, children),
    prefix: () => prefix,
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

  // --- Task C6 (API-FINDINGS C4-4): the binding's `path()` qualifies package elements ---------

  it('parses a namespace-qualified segment (the package elements of task C6)', () => {
    expect(parsePath('sbml/model/listOfTransitions/qual:transition[3]')).toEqual([
      { name: 'sbml' },
      { name: 'model' },
      { name: 'listOfTransitions' },
      { name: 'qual:transition', index: 3 },
    ]);
    // The binding's own shape for the comp package (the references bridge's sites carry these:
    // every non-root segment indexed, the chain classes qualified).
    expect(
      parsePath(
        'sbml/model[0]/listOfParameters[0]/parameter[0]/listOfReplacedElements[0]/comp:replacedElement[0]',
      ),
    ).toEqual([
      { name: 'sbml' },
      { name: 'model', index: 0 },
      { name: 'listOfParameters', index: 0 },
      { name: 'parameter', index: 0 },
      { name: 'listOfReplacedElements', index: 0 },
      { name: 'comp:replacedElement', index: 0 },
    ]);
  });

  it('refuses a segment that is only a prefix, or has two colons', () => {
    expect(() => parsePath('sbml/qual:/model')).toThrow();
    expect(() => parsePath('sbml/a:b:c')).toThrow();
  });

  it('round-trips a qualified path through formatPath', () => {
    const path =
      'sbml/comp:listOfModelDefinitions/modelDefinition[0]/listOfParameters/parameter[1]';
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

  // --- Task C6 (API-FINDINGS C4-4): qualified segments resolve through the prefix -------------

  it('resolves a qualified segment against a prefixed element, and only against it', () => {
    // sbml / model / listOfTransitions / qual:transition[0]; the sibling `transition` carries no
    // prefix — the qualified segment must NOT match it (and vice versa: an unqualified segment
    // keeps the pre-C6 behaviour of matching on the local name).
    const transition = prefixedNode('qual', 'transition');
    const bare = node('transition');
    const listOfTransitions = node('listOfTransitions', [bare, transition]);
    const model = node('model', [listOfTransitions]);
    const pkgRoot = node('sbml', [model]);

    const found = resolveSegments(
      pkgRoot,
      parsePath('sbml/model[0]/listOfTransitions[0]/qual:transition[1]'),
    );
    expect(found).toBe(transition);

    // The qualified segment at the bare element's index: no match (the prefixes differ).
    expect(
      resolveSegments(pkgRoot, parsePath('sbml/model[0]/listOfTransitions[0]/qual:transition[0]')),
    ).toBeNull();
    // The unqualified segment still matches on the local name (the pre-C6 behaviour, kept).
    expect(
      resolveSegments(pkgRoot, parsePath('sbml/model[0]/listOfTransitions[0]/transition[1]')),
    ).toBe(transition);
  });

  it('resolves the comp-shaped paths the references bridge answers (task C6)', () => {
    // The exact shapes the A4 bridge's sites carry for the comp fixture: a qualified element on
    // the root (the model definitions live BESIDE the model) and qualified attribute carriers.
    const definition = node('modelDefinition', [node('listOfRules', [node('rateRule')])]);
    const definitions = prefixedNode('comp', 'listOfModelDefinitions', [definition]);
    const pkgRoot = node('sbml', [definitions]);
    const found = resolveSegments(
      pkgRoot,
      parsePath(
        'sbml/comp:listOfModelDefinitions[0]/modelDefinition[0]/listOfRules[0]/rateRule[0]',
      ),
    );
    expect(found?.localName()).toBe('rateRule');
  });
});
