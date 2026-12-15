/**
 * The pure document-comparison logic (task C10.1.1; workbench spec section 8 F-DIFF, P2).
 *
 * The pairs below are CRAFTED indexed sides (the shape the worker's `diffSideOf` extracts): the
 * acceptance criteria's "crafted pair including an attribute-level change and a malformed-value
 * case" lives here, together with the matching rules of decision D57 — id / metaid / structural
 * path, duplicate ids matched positionally and reported, scopes that never cross component
 * groups. The full worker path (real wasm, real SBML text, the single-document invariant) is
 * `tests/workerDiff.test.ts`.
 */

import { describe, expect, it } from 'vitest';
import {
  diffDocuments,
  type DiffIndexedAttribute,
  type DiffIndexedDocument,
  type DiffIndexedEntry,
} from '../src/lib/docDiff';
import type { AttributeValueRead } from '../src/protocol/messages';

/** A crafted attribute with an explicit typed state. */
function attr(
  name: string,
  raw: string,
  typed: AttributeValueRead = { state: 'ok', value: raw },
  namespaceUri = '',
): DiffIndexedAttribute {
  return { name, namespaceUri, raw, typed };
}

/** A crafted indexed entry with sensible defaults. */
function entry(overrides: Partial<DiffIndexedEntry> & { kind: string }): DiffIndexedEntry {
  return {
    listName: 'listOfSpecies',
    id: null,
    name: null,
    metaid: null,
    path: `model/listOfSpecies/${overrides.kind}[1]`,
    attributes: [],
    ...overrides,
  };
}

function doc(entries: DiffIndexedEntry[]): DiffIndexedDocument {
  return {
    facts: { modelId: 'm', modelName: null, level: 3, version: 2, hasModel: true },
    entries,
  };
}

describe('diffDocuments — the crafted pair (the acceptance criteria)', () => {
  const left = doc([
    entry({ kind: 'species', id: 's1', name: 'Sugar', attributes: [attr('initialAmount', '2')] }),
    entry({ kind: 'species', id: 's_gone', attributes: [attr('initialAmount', '1')] }),
    entry({
      kind: 'parameter',
      listName: 'listOfParameters',
      id: 'p1',
      path: 'model/listOfParameters/parameter[1]',
      attributes: [attr('value', '3')],
    }),
  ]);
  const right = doc([
    entry({
      kind: 'species',
      id: 's1',
      name: 'Sugar',
      attributes: [
        attr('initialAmount', 'oops', { state: 'malformed', error: 'not a number', raw: 'oops' }),
      ],
    }),
    entry({ kind: 'species', id: 's_new', attributes: [attr('initialAmount', '7')] }),
    entry({
      kind: 'parameter',
      listName: 'listOfParameters',
      id: 'p1',
      path: 'model/listOfParameters/parameter[1]',
      attributes: [attr('value', '4')],
    }),
  ]);

  it('reports the added, removed and changed objects', () => {
    const diff = diffDocuments(left, right);
    expect(diff.added.map((e) => e.id)).toEqual(['s_new']);
    expect(diff.removed.map((e) => e.id)).toEqual(['s_gone']);
    expect(diff.changed.map((c) => c.entry.id).sort()).toEqual(['p1', 's1']);
    expect(diff.duplicateIds).toEqual([]);
  });

  it('reports the attribute-level change of a matched object (3 → 4)', () => {
    const diff = diffDocuments(left, right);
    const parameter = diff.changed.find((c) => c.entry.id === 'p1');
    expect(parameter?.changes).toHaveLength(1);
    expect(parameter?.changes[0]).toMatchObject({
      name: 'value',
      left: { raw: '3' },
      right: { raw: '4' },
    });
  });

  it('carries the malformed state honestly (ok → malformed on s1.initialAmount)', () => {
    const diff = diffDocuments(left, right);
    const species = diff.changed.find((c) => c.entry.id === 's1');
    expect(species?.changes).toHaveLength(1);
    const change = species?.changes[0];
    expect(change?.name).toBe('initialAmount');
    expect(change?.left?.typed).toEqual({ state: 'ok', value: '2' });
    // The crafted malformed side: the raw text travels with the state, never a silent drop.
    expect(change?.right?.raw).toBe('oops');
    expect(change?.right?.typed.state).toBe('malformed');
  });

  it('an identical pair diffs to nothing', () => {
    const diff = diffDocuments(left, left);
    expect(diff.added).toHaveLength(0);
    expect(diff.removed).toHaveLength(0);
    expect(diff.changed).toHaveLength(0);
    expect(diff.duplicateIds).toHaveLength(0);
  });
});

describe('diffDocuments — the value states (decision D57, point 4)', () => {
  it('a malformed → ok transition IS a change even when the raw texts are equal', () => {
    // The honesty case: the stored text did not move, but the typed read went from broken to
    // parsed (e.g. the document was re-spelled around the same characters). Comparing texts
    // alone would call this "unchanged"; comparing STATES calls it the change it is.
    const left = doc([
      entry({
        kind: 'species',
        id: 's1',
        attributes: [
          attr('initialAmount', '3', { state: 'malformed', error: 'not a number', raw: '3' }),
        ],
      }),
    ]);
    const right = doc([
      entry({ kind: 'species', id: 's1', attributes: [attr('initialAmount', '3')] }),
    ]);
    const diff = diffDocuments(left, right);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].changes[0].left?.typed.state).toBe('malformed');
    expect(diff.changed[0].changes[0].right?.typed).toEqual({ state: 'ok', value: '3' });
  });

  it('an ok → malformed transition is a change too', () => {
    const left = doc([entry({ kind: 'species', id: 's1', attributes: [attr('value', '3')] })]);
    const right = doc([
      entry({
        kind: 'species',
        id: 's1',
        attributes: [attr('value', '3', { state: 'malformed', error: 'broke', raw: '3' })],
      }),
    ]);
    expect(diffDocuments(left, right).changed).toHaveLength(1);
  });

  it('unknown/raw attributes (the untyped state) participate like any other', () => {
    const left = doc([
      entry({
        kind: 'species',
        id: 's1',
        attributes: [attr('custom:x', 'yes', { state: 'untyped', raw: 'yes' }, 'http://x')],
      }),
    ]);
    const right = doc([
      entry({
        kind: 'species',
        id: 's1',
        attributes: [attr('custom:x', 'no', { state: 'untyped', raw: 'no' }, 'http://x')],
      }),
    ]);
    const diff = diffDocuments(left, right);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].changes[0]).toMatchObject({
      name: 'custom:x',
      namespaceUri: 'http://x',
    });
  });

  it('a namespaced attribute never collides with a same-named core one', () => {
    const left = doc([
      entry({
        kind: 'species',
        id: 's1',
        attributes: [
          attr('id', 'core', { state: 'ok', value: 'core' }),
          attr('id', 'package', { state: 'ok', value: 'package' }, 'http://qual'),
        ],
      }),
    ]);
    const right = doc([
      entry({
        kind: 'species',
        id: 's1',
        attributes: [
          attr('id', 'core', { state: 'ok', value: 'core' }),
          attr('id', 'changed', { state: 'ok', value: 'changed' }, 'http://qual'),
        ],
      }),
    ]);
    const diff = diffDocuments(left, right);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].changes).toHaveLength(1);
    expect(diff.changed[0].changes[0].namespaceUri).toBe('http://qual');
  });

  it('an attribute present on one side only is a difference with null on the other', () => {
    const left = doc([entry({ kind: 'species', id: 's1', attributes: [attr('name', 'X')] })]);
    const right = doc([entry({ kind: 'species', id: 's1', attributes: [] })]);
    const diff = diffDocuments(left, right);
    expect(diff.changed[0].changes[0]).toMatchObject({ name: 'name', right: null });
  });
});

describe('diffDocuments — the matching rules (decision D57)', () => {
  it('id-less objects match by metaid, even at different paths', () => {
    const left = doc([
      entry({
        kind: 'rateRule',
        listName: 'listOfRules',
        metaid: 'm_id_1',
        path: 'model/listOfRules/rateRule[2]',
        attributes: [attr('variable', 'p1')],
      }),
    ]);
    const right = doc([
      entry({
        kind: 'rateRule',
        listName: 'listOfRules',
        metaid: 'm_id_1',
        path: 'model/listOfRules/rateRule[1]',
        attributes: [attr('variable', 'p2')],
      }),
    ]);
    const diff = diffDocuments(left, right);
    expect(diff.added).toHaveLength(0);
    expect(diff.removed).toHaveLength(0);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].entry.metaid).toBe('m_id_1');
    expect(diff.changed[0].changes[0].name).toBe('variable');
  });

  it('id-less, metaid-less objects match by their structural path (the D15 form)', () => {
    const left = doc([
      entry({
        kind: 'rateRule',
        listName: 'listOfRules',
        path: 'model/listOfRules/rateRule[1]',
        attributes: [attr('variable', 'p1')],
      }),
    ]);
    const right = doc([
      entry({
        kind: 'rateRule',
        listName: 'listOfRules',
        path: 'model/listOfRules/rateRule[1]',
        attributes: [attr('variable', 'p1'), attr('onlyOnRight', 'x')],
      }),
    ]);
    const diff = diffDocuments(left, right);
    expect(diff.added).toHaveLength(0);
    expect(diff.removed).toHaveLength(0);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].changes[0].name).toBe('onlyOnRight');
  });

  it('the documented path-shift cost: an id-less insertion mispairs the survivor (the D57 caveat, pinned)', () => {
    // The left document carries ONE id-less rule (variable p1) at rateRule[1]. The right
    // document INSERTS a new rule at [1] (variable p2); the survivor moves to [2]. Path
    // matching pairs by the path, so the left rule pairs with the INSERTED one (a bogus
    // variable change) and the survivor shows as added. This is the honest, documented cost of
    // structural matching for id-less objects (decision D57, point 2) — pinned so a future
    // refinement of the matching is a deliberate, tested change.
    const left = doc([
      entry({
        kind: 'rateRule',
        listName: 'listOfRules',
        path: 'model/listOfRules/rateRule[1]',
        attributes: [attr('variable', 'p1')],
      }),
    ]);
    const right = doc([
      entry({
        kind: 'rateRule',
        listName: 'listOfRules',
        path: 'model/listOfRules/rateRule[1]',
        attributes: [attr('variable', 'p2')],
      }),
      entry({
        kind: 'rateRule',
        listName: 'listOfRules',
        path: 'model/listOfRules/rateRule[2]',
        attributes: [attr('variable', 'p1')],
      }),
    ]);
    const diff = diffDocuments(left, right);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].changes[0]).toMatchObject({ name: 'variable' });
    expect(diff.changed[0].changes[0].left?.raw).toBe('p1');
    expect(diff.changed[0].changes[0].right?.raw).toBe('p2');
    expect(diff.added).toHaveLength(1);
    expect(diff.added[0].path).toBe('model/listOfRules/rateRule[2]');
    expect(diff.removed).toHaveLength(0);
  });

  it('duplicate ids pair positionally and are reported', () => {
    const left = doc([
      entry({
        kind: 'species',
        id: 'dup',
        path: 'model/listOfSpecies/species[1]',
        attributes: [attr('initialAmount', '1')],
      }),
      entry({
        kind: 'species',
        id: 'dup',
        path: 'model/listOfSpecies/species[2]',
        attributes: [attr('initialAmount', '2')],
      }),
    ]);
    const right = doc([
      entry({
        kind: 'species',
        id: 'dup',
        path: 'model/listOfSpecies/species[1]',
        attributes: [attr('initialAmount', '1')],
      }),
      entry({
        kind: 'species',
        id: 'dup',
        path: 'model/listOfSpecies/species[2]',
        attributes: [attr('initialAmount', '22')],
      }),
    ]);
    const diff = diffDocuments(left, right);
    expect(diff.added).toHaveLength(0);
    expect(diff.removed).toHaveLength(0);
    // The SECOND occurrence changed (positional pairing); the first matches.
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].entry.ordinal).toBe(1);
    expect(diff.changed[0].entry.groupSize).toBe(2);
    expect(diff.duplicateIds).toEqual([
      { kind: 'species', id: 'dup', listName: 'listOfSpecies', leftCount: 2, rightCount: 2 },
    ]);
  });

  it('a duplicate id with different counts: the extra occurrence falls out as removed, and the id is still reported', () => {
    const left = doc([
      entry({ kind: 'species', id: 'dup', path: 'model/listOfSpecies/species[1]', attributes: [] }),
      entry({ kind: 'species', id: 'dup', path: 'model/listOfSpecies/species[2]', attributes: [] }),
    ]);
    const right = doc([
      entry({ kind: 'species', id: 'dup', path: 'model/listOfSpecies/species[1]', attributes: [] }),
    ]);
    const diff = diffDocuments(left, right);
    expect(diff.changed).toHaveLength(0);
    expect(diff.removed).toHaveLength(1);
    expect(diff.removed[0].path).toBe('model/listOfSpecies/species[2]');
    expect(diff.duplicateIds).toHaveLength(1);
    expect(diff.duplicateIds[0].leftCount).toBe(2);
    expect(diff.duplicateIds[0].rightCount).toBe(1);
  });

  it('scopes never cross: the same id in two component groups is two objects, not a match', () => {
    const left = doc([
      entry({ kind: 'species', id: 'x', path: 'model/listOfSpecies/species[1]', attributes: [] }),
      entry({
        kind: 'parameter',
        listName: 'listOfParameters',
        id: 'x',
        path: 'model/listOfParameters/parameter[1]',
        attributes: [],
      }),
    ]);
    const right = doc([
      entry({
        kind: 'parameter',
        listName: 'listOfParameters',
        id: 'x',
        path: 'model/listOfParameters/parameter[1]',
        attributes: [],
      }),
      entry({ kind: 'species', id: 'x', path: 'model/listOfSpecies/species[1]', attributes: [] }),
    ]);
    const diff = diffDocuments(left, right);
    expect(diff.added).toHaveLength(0);
    expect(diff.removed).toHaveLength(0);
    expect(diff.changed).toHaveLength(0);
  });

  it('an object that changed its list is removed + added, never guessed across groups', () => {
    const left = doc([
      entry({ kind: 'species', id: 's1', path: 'model/listOfSpecies/species[1]', attributes: [] }),
    ]);
    const right = doc([
      entry({
        kind: 'species',
        listName: 'listOfFunctionDefinitions',
        path: 'model/listOfFunctionDefinitions/x',
        attributes: [],
      }),
    ]);
    const diff = diffDocuments(left, right);
    expect(diff.removed.map((e) => e.id)).toEqual(['s1']);
    expect(diff.added.map((e) => e.listName)).toEqual(['listOfFunctionDefinitions']);
  });

  it('comp model-definition entries never match the top-level model objects', () => {
    const left = doc([
      entry({
        kind: 'parameter',
        listName: 'listOfParameters',
        id: 'p80',
        path: 'model/listOfParameters/parameter[1]',
        attributes: [],
      }),
    ]);
    const right = doc([
      entry({
        kind: 'parameter',
        listName: 'listOfParameters',
        id: 'p80',
        path: 'modelDefinition/md/listOfParameters/parameter[1]',
        definitionPath: 'modelDefinition/md',
        attributes: [],
      }),
    ]);
    const diff = diffDocuments(left, right);
    expect(diff.removed).toHaveLength(1);
    expect(diff.added).toHaveLength(1);
    expect(diff.added[0].definitionPath).toBe('modelDefinition/md');
  });
});
