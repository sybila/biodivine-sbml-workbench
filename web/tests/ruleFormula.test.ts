/**
 * The rule/assignment formula formatter (task GHGAPS, gap GAP-2; workbench spec section 8
 * F-TABLES: "Rules and assignments show `x = f(...)` or `d(x)/dt = f(...)`").
 *
 * The acceptance criterion the advisor set: the formatter is unit-tested for EVERY rule kind the
 * manifest exposes, and the kinds without a left-hand side (the constraints' family) get an
 * explicit, honest treatment — stated here, never a silent gap. The manifest-completeness walk
 * derives the kind list from the REAL manifest (every class whose element carries a `<math>`
 * child), so a library class that gains math cannot slip through untested.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import init, * as sbml from '../src/wasm-pkg/biodivine_sbml_workbench_wasm.js';
import { parseManifest } from '../src/lib/manifest';
import { MATH_COLUMN_KINDS } from '../src/lib/tableColumns';
import {
  FORMULA_BEARING_KINDS,
  FORMULA_LHS_KINDS,
  formatRuleFormula,
  hasFormulaLhs,
  ruleFormulaLhs,
} from '../src/lib/ruleFormula';

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(here, '..');

let loaded = false;
async function ensureModule(): Promise<void> {
  if (loaded) {
    return;
  }
  const bytes = readFileSync(
    resolve(webRoot, 'src/wasm-pkg/biodivine_sbml_workbench_wasm_bg.wasm'),
  );
  await init({ module_or_path: bytes });
  loaded = true;
}

/** The attribute reader the formatter tests: a plain record of the element's raw text. */
function readerOf(attributes: Record<string, string>) {
  return (name: string): string | null => attributes[name] ?? null;
}

describe('formatRuleFormula (spec section 8 F-TABLES; task GHGAPS gap GAP-2)', () => {
  it('the two forms the spec names: assignmentRule `x = f(...)` and rateRule `d(x)/dt = f(...)`', () => {
    // The spec's exact bullet: "Rules and assignments show `x = f(...)` or `d(x)/dt = f(...)`".
    const assignment = ruleFormulaLhs('assignmentRule', readerOf({ variable: 'Vmax' }));
    expect(formatRuleFormula(assignment, 'k * species_1')).toBe('Vmax = k * species_1');
    const rate = ruleFormulaLhs('rateRule', readerOf({ variable: 'x' }));
    expect(formatRuleFormula(rate, 'k1 * species_1')).toBe('d(x)/dt = k1 * species_1');
  });

  it('initialAssignment reads the `symbol` attribute (an initial value, not a rate)', () => {
    const lhs = ruleFormulaLhs('initialAssignment', readerOf({ symbol: 'c1' }));
    expect(lhs).toBe('c1');
    expect(formatRuleFormula(lhs, '2')).toBe('c1 = 2');
    // The `variable` attribute does NOT leak in: an initial assignment carries `symbol`.
    expect(ruleFormulaLhs('initialAssignment', readerOf({ variable: 'wrong' }))).toBeNull();
  });

  it('the no-left-hand-side kinds answer null honestly — never an invented `x = ...`', () => {
    // The advisor's condition: the kinds without a left-hand side get an explicit treatment,
    // stated in a test. An algebraic rule's `<math>` is an expression that must equal zero; a
    // constraint's is a predicate; a delay's is the delay expression; a local parameter's is its
    // value. None has an `x = f(...)` form, and the formatter must not invent one.
    for (const kind of ['algebraicRule', 'constraint', 'delay', 'localParameter']) {
      expect(hasFormulaLhs(kind), kind).toBe(false);
      // Even with a plausible-looking attribute present, the kind decides: no lhs.
      expect(
        ruleFormulaLhs(kind, readerOf({ variable: 'x', symbol: 'x' })),
        `${kind} has no left-hand side`,
      ).toBeNull();
      expect(formatRuleFormula(null, 'k * x'), kind).toBeNull();
    }
  });

  it('an absent or empty left-hand-side attribute yields no formula (the document decides)', () => {
    expect(ruleFormulaLhs('assignmentRule', readerOf({}))).toBeNull();
    expect(ruleFormulaLhs('assignmentRule', readerOf({ variable: '   ' }))).toBeNull();
    expect(ruleFormulaLhs('rateRule', readerOf({ variable: '' }))).toBeNull();
    expect(formatRuleFormula(null, 'f(...)')).toBeNull();
  });

  it('an empty right-hand side yields no formula; the lhs is trimmed, the rhs is not re-spaced', () => {
    expect(formatRuleFormula('x', '')).toBeNull();
    expect(formatRuleFormula('x', null)).toBeNull();
    expect(formatRuleFormula('x', '  ')).toBeNull();
    const lhs = ruleFormulaLhs('assignmentRule', readerOf({ variable: '  V  ' }));
    expect(lhs).toBe('V');
    expect(formatRuleFormula(lhs, ' k * x ')).toBe('V = k * x');
  });

  it('a malformed left-hand-side attribute is shown as the document spells it (the issues panel reports it)', () => {
    // The formatter does not validate: it shows what the document says, and the validation panel
    // is what reports the malformed attribute (spec section 8 F-VALIDATE's division of labour).
    const lhs = ruleFormulaLhs('assignmentRule', readerOf({ variable: 'x y' }));
    expect(formatRuleFormula(lhs, '1')).toBe('x y = 1');
  });

  it('the coverage list matches the table column model (the two can never diverge)', () => {
    // MATH_COLUMN_KINDS is DERIVED from FORMULA_BEARING_KINDS; this pins the derivation.
    expect([...MATH_COLUMN_KINDS].sort()).toEqual([...FORMULA_BEARING_KINDS].sort());
    for (const kind of FORMULA_BEARING_KINDS) {
      expect(FORMULA_LHS_KINDS.includes(kind)).toBe(hasFormulaLhs(kind));
    }
  });

  it('MANIFEST COMPLETENESS: every manifest class carrying a <math> child is covered', async () => {
    await ensureModule();
    const manifest = parseManifest(sbml.sbmlManifest() as unknown[]);
    // The classes whose element carries a `<math>` child (the manifest's `children` members).
    const mathClasses = manifest
      .filter((clazz) => (clazz.children ?? []).some((child) => child.name === 'math'))
      .map((clazz) => clazz.element.name);
    expect(mathClasses.length).toBeGreaterThanOrEqual(5); // the walk is not vacuous
    // Every one is either a table kind the formatter knows, or a documented exception whose
    // math is NOT a rules-table column (each renders where it belongs — never a silent gap):
    //   - `kineticLaw` — the reaction's rate law: the reactions table's rate-law column (GAP-1);
    //   - `eventAssignment` — an event's assignment: not a model-level group (it sits inside an
    //     event), the inspector's math field renders it;
    //   - `trigger` — the event's trigger: the inspector's math field (`trigger.math`);
    //   - `functionDefinition` — a function's BODY: not a rule; the inspector's math field;
    //   - `functionTerm` — the qual transition's condition/result formula: the qual dedicated
    //     view's transition table renders it (spec section 8 F-PKG qual);
    //   - `index` — the arrays package's index: the arrays table/inspector (generic views);
    //   - `priority` — the event's priority (the library's typed `<priority>` child of event):
    //     the inspector's math field;
    //   - `uncertParameter`, `uncertSpan` — the distrib package's uncertainty terms: the
    //     distrib table/inspector (generic views).
    const DOCUMENTED_EXCEPTIONS = new Set([
      'kineticLaw',
      'eventAssignment',
      'trigger',
      'functionDefinition',
      'functionTerm',
      'index',
      'priority',
      'uncertParameter',
      'uncertSpan',
    ]);
    for (const elementName of mathClasses) {
      const covered =
        FORMULA_BEARING_KINDS.includes(elementName) || DOCUMENTED_EXCEPTIONS.has(elementName);
      expect(covered, `the manifest class "${elementName}" carries <math> but is not covered`).toBe(
        true,
      );
    }
    // And every LHS kind really does produce both spec forms end to end.
    expect(
      formatRuleFormula(ruleFormulaLhs('assignmentRule', readerOf({ variable: 'a' })), 'b'),
    ).toBe('a = b');
    expect(formatRuleFormula(ruleFormulaLhs('rateRule', readerOf({ variable: 'a' })), 'b')).toBe(
      'd(a)/dt = b',
    );
  });
});
