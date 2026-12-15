/**
 * The pure navigator helpers (task C1A): the URL-hash scheme (decision D8) and the identifier
 * search's subsequence match (decision D10). No wasm, no DOM — these are the pieces that decide
 * what "back" does and what the search box finds.
 */

import { describe, it, expect } from 'vitest';
import { parseHash, formatHash, sameRoute, type HashRoute } from '../src/lib/hashRoute';
import {
  isSubsequence,
  listJsName,
  searchEntries,
  type ObjectIndexEntry,
} from '../src/lib/outline';

describe('the URL-hash scheme (spec section 7.2)', () => {
  it('round-trips every route kind', () => {
    const routes: HashRoute[] = [
      { view: 'welcome' },
      { view: 'overview' },
      { view: 'group', js: 'species' },
      { view: 'object', kind: 'species', id: 'glucose' },
      { view: 'object', kind: 'species', id: 'a b/c?d' }, // ids with hash-unsafe characters
      // The `@path` form of decision D15: the id-less objects (the rules, API-FINDINGS C1-4) are
      // addressed by their structural path, URI-encoded into one segment.
      {
        view: 'objectByPath',
        kind: 'assignmentRule',
        path: 'sbml/model[0]/listOfRules[0]/assignmentRule[0]',
      },
      // The two view routes of task C7 (F-NET and the F-PKG layout drawing).
      { view: 'network' },
      { view: 'layout' },
    ];
    for (const route of routes) {
      expect(parseHash(formatHash(route))).toEqual(route);
    }
  });

  it('the @path form is the object route with an @-marked segment (decision D15)', () => {
    expect(parseHash('#/object/assignmentRule/@sbml%2Fmodel%5B0%5D%2FlistOfRules%5B0%5D')).toEqual({
      view: 'objectByPath',
      kind: 'assignmentRule',
      path: 'sbml/model[0]/listOfRules[0]',
    });
    // An id can never start with `@` (SId syntax), so the two forms cannot collide.
    expect(formatHash({ view: 'objectByPath', kind: 'rateRule', path: 'sbml/model[0]/x' })).toBe(
      '#/object/rateRule/@sbml%2Fmodel%5B0%5D%2Fx',
    );
    expect(
      sameRoute(
        { view: 'object', kind: 'r', id: '@x' },
        { view: 'objectByPath', kind: 'r', path: 'x' },
      ),
    ).toBe(false);
  });

  it('parses the spec\u2019s own example', () => {
    expect(parseHash('#/species/glucose')).toEqual({ view: 'welcome' }); // the §7.1 example is the
    // *selection* example of the inspector era; the C1 scheme namespaces it under /object so a
    // group and an object can never collide (decision D8). Pinned here so the deviation is
    // visible, not silent.
    expect(parseHash('#/object/species/glucose')).toEqual({
      view: 'object',
      kind: 'species',
      id: 'glucose',
    });
  });

  it('falls back to the welcome route for anything malformed', () => {
    for (const hash of [
      '',
      '#',
      '#/',
      '#/nonsense',
      '#/group',
      '#/object/only-one',
      '#/group/a/b',
    ]) {
      expect(parseHash(hash)).toEqual({ view: 'welcome' });
    }
  });

  it('sameRoute compares by the formatted hash', () => {
    expect(sameRoute({ view: 'overview' }, { view: 'overview' })).toBe(true);
    expect(sameRoute({ view: 'group', js: 'a' }, { view: 'group', js: 'b' })).toBe(false);
  });
});

describe('the identifier search (subsequence match, decision D10)', () => {
  const element = {
    localName: () => 'species',
    attribute: () => undefined,
    attributes: () => [],
    childElements: () => [],
    path: () => 'sbml/model[0]/listOfSpecies/species[0]',
    textContent: () => '',
    toXmlString: () => '',
    namespaceUri: () => '',
    nodeId: () => 'n1',
  };
  const entry = (
    id: string | null,
    name: string | null,
    metaid: string | null,
  ): ObjectIndexEntry => ({
    listName: 'listOfSpecies',
    kind: 'species',
    id,
    name,
    metaid,
    path: 'x',
    element,
  });

  it('isSubsequence accepts scattered characters in order, case-insensitively', () => {
    expect(isSubsequence('glc', 'glucose')).toBe(true);
    expect(isSubsequence('GCS', 'Glucose')).toBe(true);
    expect(isSubsequence('cg', 'glucose')).toBe(false);
    expect(isSubsequence('', 'anything')).toBe(true);
  });

  it('ranks substring hits before subsequence hits, and respects the limit', () => {
    const entries = [
      entry('axbxc', null, null), // subsequence-only match for 'abc'
      entry('abc1', null, null), // substring match
      entry(null, 'My ABC enzyme', null), // substring in the name
    ];
    const { hits, truncated } = searchEntries(entries, 'abc', 10);
    expect(truncated).toBe(false);
    expect(hits.map((hit) => hit.rank)).toEqual([0, 0, 1]);
    const capped = searchEntries(entries, 'abc', 2);
    expect(capped.truncated).toBe(true);
    expect(capped.hits).toHaveLength(2);
  });

  it('an empty or blank query matches nothing', () => {
    expect(searchEntries([entry('s1', null, null)], '', 10).hits).toEqual([]);
    expect(searchEntries([entry('s1', null, null)], '   ', 10).hits).toEqual([]);
  });
});

describe('listJsName (the manifest\u2019s naming convention, A2)', () => {
  it('drops the listOf prefix and lower-cases the first letter', () => {
    expect(listJsName('listOfSpecies')).toBe('species');
    expect(listJsName('listOfCompartments')).toBe('compartments');
    expect(listJsName('listOfQualitativeSpecies')).toBe('qualitativeSpecies');
  });
});
