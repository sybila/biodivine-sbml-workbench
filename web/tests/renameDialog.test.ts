/**
 * The rename dialog's refusal presentation and outcome summary (task C6; the advisor's condition:
 * "a test per state proves the dialog branches on the marker, never on message text").
 *
 * `refusalStateOf` is the dialog's single decision point: it reads the A4 bridge's marker
 * (`detail.rename`) through the protocol schema and maps its `kind` to the dialog's three states.
 * The tests below prove the branching is marker-driven by holding the message CONSTANT and
 * varying the marker (different states), and by varying the message under a constant marker (the
 * same state) — the failure mode "parse the message" would pass neither.
 *
 * jsdom: the dialog module pulls in the store, which touches `window` at module scope (the
 * pattern the store's own tests record).
 */

// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { refusalStateOf, siteLabel, summarizeRenameSites } from '../src/components/RenameDialog';
import type { RenameSite, WorkerError } from '../src/protocol/messages';

/** A protocol error carrying the bridge's marker (the shape `toWorkerError` produces). */
function errorWithMarker(
  rename: unknown,
  message = 'the rename of `a` to `b` was refused; the `rename` field says why',
): WorkerError {
  return { kind: 'valueError', message, detail: { rename } };
}

describe('refusalStateOf branches on the marker, never on the message', () => {
  it('invalidNewId: the state carries the marker\u2019s value and syntax message', () => {
    const state = refusalStateOf(
      errorWithMarker({
        kind: 'invalidNewId',
        value: '9bad',
        message: "ID '9bad' is not a valid SId.",
      }),
      'fallback',
    );
    expect(state).toEqual({
      kind: 'invalidNewId',
      value: '9bad',
      detail: "ID '9bad' is not a valid SId.",
    });
  });

  it('alreadyTaken: the state is the taken-value state', () => {
    const state = refusalStateOf(
      errorWithMarker({ kind: 'alreadyTaken', value: 'species_8', message: null }),
      'fallback',
    );
    expect(state).toEqual({ kind: 'alreadyTaken', value: 'species_8' });
  });

  it('unknown: the state is the unknown-identifier state', () => {
    const state = refusalStateOf(
      errorWithMarker({ kind: 'unknown', value: 'no_such', message: null }),
      'fallback',
    );
    expect(state).toEqual({ kind: 'unknown', value: 'no_such' });
  });

  it('the SAME message under three markers gives three states (the marker decides)', () => {
    const message = 'the rename was refused';
    const kinds = ['invalidNewId', 'alreadyTaken', 'unknown'] as const;
    const states = kinds.map((kind) =>
      refusalStateOf(errorWithMarker({ kind, value: 'x', message: null }, message), 'fallback'),
    );
    expect(states.map((state) => state.kind)).toEqual([...kinds]);
  });

  it('a DIFFERENT message under one marker gives the SAME state (the message never decides)', () => {
    const marker = { kind: 'alreadyTaken' as const, value: 'x', message: null };
    const first = refusalStateOf(errorWithMarker(marker, 'refused because the id is taken'), 'fb');
    const second = refusalStateOf(errorWithMarker(marker, 'totally different wording'), 'fb');
    expect(first).toEqual(second);
    expect(first).toEqual({ kind: 'alreadyTaken', value: 'x' });
  });

  it('an invalidNewId marker WITHOUT a message falls back to the protocol error\u2019s message', () => {
    const state = refusalStateOf(
      errorWithMarker({ kind: 'invalidNewId', value: 'x', message: null }, 'the protocol message'),
      'fallback',
    );
    expect(state.kind).toBe('invalidNewId');
    if (state.kind === 'invalidNewId') {
      expect(state.detail).toBe('the protocol message');
    }
  });

  it('no marker, a malformed marker, or a non-value error: the `other` state with the message', () => {
    // No detail at all.
    expect(refusalStateOf({ kind: 'valueError', message: 'plain' }, 'fallback')).toEqual({
      kind: 'other',
      detail: 'plain',
    });
    // A marker the protocol schema refuses (unknown kind): the state falls to `other`.
    expect(
      refusalStateOf(
        { kind: 'valueError', message: 'm', detail: { rename: { kind: 'nonsense', value: 'x' } } },
        'fallback',
      ),
    ).toEqual({ kind: 'other', detail: 'm' });
    // A non-value error (a notFound): `other`.
    expect(refusalStateOf({ kind: 'notFound', message: 'gone' }, 'fallback')).toEqual({
      kind: 'other',
      detail: 'gone',
    });
    // No error at all (a crash): the caller's fallback text.
    expect(refusalStateOf(undefined, 'fallback')).toEqual({ kind: 'other', detail: 'fallback' });
  });
});

describe('summarizeRenameSites and siteLabel (the outcome view, on crafted sites)', () => {
  const site = (over: Partial<RenameSite>): RenameSite => ({
    kind: 'attribute',
    class: 'speciesReference',
    classNamespace: 'http://www.sbml.org/sbml/level3/version2/core',
    attribute: 'species',
    path: 'sbml/model/listOfReactions/reaction/listOfReactants/speciesReference',
    nodeId: '1',
    old: 'p80',
    new: 'p80x',
    rewritten: true,
    ...over,
  });

  it('splits the sites into the changed ones and the comp chain references (v1 scope)', () => {
    const summary = summarizeRenameSites([
      site({ kind: 'declaration', class: 'parameter', attribute: 'id' }),
      // The comp chain reference the v1 rename lists but does not write: `new === old`.
      site({
        class: 'replacedElement',
        attribute: 'idRef',
        new: 'p80',
        rewritten: false,
      }),
      site({ kind: 'mathIdentifier', class: 'ci', attribute: null }),
    ]);
    expect(summary.changed.length).toBe(2);
    expect(summary.notRewritten.length).toBe(1);
    expect(summary.notRewritten[0]?.old).toBe(summary.notRewritten[0]?.new);
  });

  it('siteLabel names the carrier and flags the MathML <ci> form', () => {
    expect(siteLabel(site({}))).toBe('speciesReference.species');
    expect(siteLabel(site({ kind: 'mathIdentifier', class: 'ci', attribute: null }))).toContain(
      'formula identifier (MathML <ci>)',
    );
    expect(siteLabel(site({ kind: 'declaration', class: 'species', attribute: 'id' }))).toBe(
      'species.id',
    );
  });
});
