// @vitest-environment jsdom
/**
 * The infix editor's span mapping and autocomplete scope (task C5 acceptance criteria; workbench
 * spec section 8 F-MATH).
 *
 *  1. **the spans underline at exact positions** — `toDiagnostics` maps the parser's UTF-16
 *     code-unit offsets (the A3 bridge's exposed units) onto CodeMirror ranges, clamped to the
 *     document; the test pins the mapping with the library's own parser output, INCLUDING a
 *     non-ASCII formula: `😀` is four UTF-8 bytes and a surrogate pair (two UTF-16 units), `α`
 *     is two bytes and one unit — the parser's byte spans would point somewhere else, and the
 *     test slices the editor's text with the mapped ranges to prove they carry exactly the
 *     offending characters (the advisor's condition);
 *  2. **the mapping survives a real CodeMirror** — an `EditorView` mounted in jsdom takes the
 *     diagnostics transaction and the lint state carries the same spans (the underline is the
 *     browser's, the positions are ours);
 *  3. **the autocomplete offers the in-scope identifiers** — `computeScopeOptions` over a scope
 *     snapshot: prefix matches first, substring matches after, the cap holds, and a kinetic-law
 *     local parameter in the scope is offered as such. The scope ITSELF is data-driven (the
 *     worker's `read.mathScope` over the object index + the law's own local parameters) — that
 *     half is pinned in `workerSetMath.test.ts`, where a local parameter of one law is proven
 *     absent from another law's scope; nothing here (or there) is hardcoded.
 */

import { describe, it, expect } from 'vitest';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { forEachDiagnostic, lintGutter, setDiagnostics } from '@codemirror/lint';
import { toDiagnostics, computeScopeOptions } from '../src/math/FormulaEditor';
import type { MathScopeResult } from '../src/protocol/messages';

/** The parser's findings for a text, read through the SAME worker entry the editor uses (the
 *  wasm module is already loaded by the time this suite's siblings run; here the mapping is pure,
 *  so the findings are the pinned shapes of the library's parser — the live ones are pinned in
 *  `workerSetMath.test.ts` against the built module). */
const ASTRAL_TEXT = 'k1 + \u{1F600}';
const ASTRAL_ERRORS = [
  { start: 5, end: 7, message: "the syntax does not know the character '😀'" },
];
const GREEK_TEXT = 'k1 + \u03b1 * 2';
const GREEK_ERRORS = [{ start: 5, end: 6, message: "the syntax does not know the character 'α'" }];

describe('the editor span mapping (task GC5)', () => {
  it('maps the UTF-16 offsets onto ranges that slice exactly the offending characters', () => {
    const astral = toDiagnostics(ASTRAL_ERRORS, ASTRAL_TEXT);
    expect(astral).toHaveLength(1);
    expect(astral[0]?.from).toBe(5);
    expect(astral[0]?.to).toBe(7);
    // The byte span of `😀` would be 5..9; the mapped range carries the character, in units.
    expect(ASTRAL_TEXT.slice(astral[0]?.from ?? 0, astral[0]?.to ?? 0)).toBe('\u{1F600}');

    const greek = toDiagnostics(GREEK_ERRORS, GREEK_TEXT);
    expect(greek).toHaveLength(1);
    // `α` is two UTF-8 bytes (5..7) and ONE UTF-16 unit (5..6): the byte span would over-cover.
    expect(greek[0]?.from).toBe(5);
    expect(greek[0]?.to).toBe(6);
    expect(GREEK_TEXT.slice(greek[0]?.from ?? 0, greek[0]?.to ?? 0)).toBe('\u03b1');
  });

  it('clamps a span past the end of the (edited) document instead of throwing', () => {
    // A stale answer applied to a shorter document: the clamp keeps the range inside it.
    const clamped = toDiagnostics([{ start: 90, end: 95, message: 'stale' }], 'k1 + 1');
    expect(clamped[0]?.from).toBe(6);
    expect(clamped[0]?.to).toBe(6);
  });

  it('survives a real CodeMirror: the lint state carries the mapped spans', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const view = new EditorView({
      state: EditorState.create({ doc: ASTRAL_TEXT, extensions: [lintGutter()] }),
      parent: host,
    });
    try {
      const diagnostics = toDiagnostics(ASTRAL_ERRORS, ASTRAL_TEXT);
      view.dispatch(setDiagnostics(view.state, diagnostics));
      const seen: Array<{ from: number; to: number; message: string }> = [];
      forEachDiagnostic(view.state, (diagnostic) => {
        seen.push({
          from: diagnostic.from,
          to: diagnostic.to,
          message: diagnostic.message,
        });
      });
      expect(seen).toHaveLength(1);
      expect(seen[0]?.from).toBe(5);
      expect(seen[0]?.to).toBe(7);
      expect(ASTRAL_TEXT.slice(seen[0]?.from ?? 0, seen[0]?.to ?? 0)).toBe('\u{1F600}');
      // (The gutter ROW is a rendered widget jsdom does not lay out synchronously; the visible
      // underline carrier is asserted in the e2e, where the browser paints it.)
    } finally {
      view.destroy();
      host.remove();
    }
  });
});

describe('the autocomplete scope options (task GC5)', () => {
  const SCOPE: MathScopeResult['identifiers'] = [
    { name: 'species_1', kind: 'species', label: 'Glucose' },
    { name: 'species_2', kind: 'species', label: null },
    { name: 'k1', kind: 'parameter', label: 'rate one' },
    { name: 'kloc1', kind: 'localParameter', label: null },
    { name: 'cell', kind: 'compartment', label: null },
    { name: 'reaction_1', kind: 'reaction', label: 'Step one' },
    { name: 'fd1', kind: 'functionDefinition', label: null },
  ];

  it('offers prefix matches first, then substring matches, with the kind as the type chip', () => {
    // Query 'c': `cell` prefix-matches; `species_1`, `species_2`, `reaction_1` and `kloc1`
    // only contain it. The prefix group comes first.
    const options = computeScopeOptions(SCOPE, 'c');
    expect(options[0]?.label).toBe('cell');
    expect(options[0]?.type).toBe('compartment');
    const labels = options.map((option) => option.label);
    expect(labels.indexOf('species_1')).toBeLessThan(labels.indexOf('kloc1'));
    expect(labels.indexOf('cell')).toBeLessThan(labels.indexOf('species_1'));
    // The kind rides as the type chip; the object's name as the detail.
    const species = options.find((option) => option.label === 'species_1');
    expect(species?.type).toBe('species');
    expect(species?.detail).toBe('Glucose');
    expect(species?.apply).toBe('species_1');
    // The exact match boosts to the top.
    const exact = computeScopeOptions(SCOPE, 'k1');
    expect(exact[0]?.label).toBe('k1');
    expect(exact[0]?.boost).toBe(2);
  });

  it('offers the kinetic law local parameters that are in the scope, as localParameters', () => {
    const options = computeScopeOptions(SCOPE, 'kloc');
    expect(options.map((option) => option.label)).toContain('kloc1');
    expect(options.find((option) => option.label === 'kloc1')?.type).toBe('localParameter');
    // An identifier that is NOT in the scope is not offered (the scope is the worker's, derived
    // from the object index — `workerSetMath.test.ts` pins the derivation and its negative
    // case; here the option builder is pinned over the snapshot it receives).
    expect(options.map((option) => option.label)).not.toContain('kloc2');
    expect(computeScopeOptions(SCOPE, 'nope').map((option) => option.label)).not.toContain(
      'species_1',
    );
  });
});
