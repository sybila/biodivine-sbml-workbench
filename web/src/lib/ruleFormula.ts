/**
 * The rule/assignment formula formatter (workbench spec section 8 F-TABLES: "Rules and
 * assignments show `x = f(...)` or `d(x)/dt = f(...)`"; gap GAP-2, task GHGAPS).
 *
 * This module is PURE: it takes the item's kind, its left-hand-side attribute (read as raw
 * document text) and the right-hand side as infix text (the A3 bridge's `MathNode.toInfix`,
 * computed worker-side — see `worker/document.ts`'s `mathFormula` column) and renders the
 * equation string. No DOM, no worker, no library — the unit tests
 * `tests/ruleFormula.test.ts` pin every rule kind the manifest exposes, including the honest
 * "no left-hand side" treatment of the kinds that have none.
 *
 * The left-hand side per kind (the spec bullet names the two forms; the library's rule kinds
 * decide the rest):
 *
 *  - `assignmentRule`      → `x = f(...)`        (the `variable` attribute);
 *  - `rateRule`            → `d(x)/dt = f(...)`  (the `variable` attribute);
 *  - `initialAssignment`   → `x = f(...)`        (the `symbol` attribute — the initial value);
 *  - `algebraicRule`       → NO left-hand side: the `<math>` is an expression that must equal
 *    zero; there is no `x = …` to show. The table's formula cell says so (an em dash with the
 *    explanation) and the stored source stays reachable through the `math` column — never a
 *    silent gap, never an invented left-hand side;
 *  - `constraint`          → NO left-hand side: the same honest treatment as `algebraicRule`
 *    (the constraint's `<math>` is a predicate, not an assignment);
 *  - `delay`, `localParameter` → no left-hand side either (a delay's `<math>` is the delay
 *    expression; a local parameter's is its value) — the same honest treatment.
 *
 * A malformed or absent left-hand-side attribute yields no formula (the raw `math` column still
 * carries the source, and the issues panel reports the malformed attribute): the formatter does
 * not invent what the document does not say.
 */

/** The rule kinds whose table rows get a `mathFormula` column (the kinds that carry MathML).
 *  Kept here next to the formatter so the coverage test can walk exactly this set; the column
 *  model (`lib/tableColumns.ts`) offers the column for the same kinds. */
export const FORMULA_BEARING_KINDS: readonly string[] = [
  'assignmentRule',
  'rateRule',
  'algebraicRule',
  'constraint',
  'initialAssignment',
  'delay',
  'localParameter',
];

/** The kinds that HAVE a left-hand-side variable (the `x = f(...)` / `d(x)/dt = f(...)` forms).
 *  Everything else in {@link FORMULA_BEARING_KINDS} gets the honest no-left-hand-side treatment. */
export const FORMULA_LHS_KINDS: readonly string[] = [
  'assignmentRule',
  'rateRule',
  'initialAssignment',
];

/** `true` when the kind's formula display has a left-hand side at all. */
export function hasFormulaLhs(kind: string): boolean {
  return FORMULA_LHS_KINDS.includes(kind);
}

/** The left-hand side of one row's formula, or `null` when the kind has none OR the attribute it
 *  reads is absent. `attribute` reads the raw stored text (an absent attribute answers `null`;
 *  a malformed one is the document's own text — the formatter shows what the document says and
 *  the issues panel reports the malformation).
 *
 *  - `assignmentRule` / `rateRule` read `variable`;
 *  - `initialAssignment` reads `symbol` (an initial assignment assigns a SYMBOL, not a variable);
 *  - every other kind has no left-hand side and answers `null` without reading anything. */
export function ruleFormulaLhs(
  kind: string,
  attribute: (name: string) => string | null,
): string | null {
  switch (kind) {
    case 'assignmentRule': {
      const value = attribute('variable');
      return value === null || value.trim().length === 0 ? null : value.trim();
    }
    case 'rateRule': {
      const value = attribute('variable');
      if (value === null || value.trim().length === 0) {
        return null;
      }
      return `d(${value.trim()})/dt`;
    }
    case 'initialAssignment': {
      const value = attribute('symbol');
      return value === null || value.trim().length === 0 ? null : value.trim();
    }
    default:
      return null;
  }
}

/** The full formula string `x = f(...)` / `d(x)/dt = f(...)`, or `null` when there is no honest
 *  formula to show: the left-hand side is absent (the kind has none, or its attribute is absent),
 *  or the right-hand side is empty. `null` is the cell's "nothing to show" state — the raw `math`
 *  column keeps the source reachable. The left-hand side carries the kind's shape (a rate rule's
 *  is already `d(x)/dt`), so the formatter itself is kind-agnostic. */
export function formatRuleFormula(lhs: string | null, rhs: string | null): string | null {
  if (lhs === null) {
    return null;
  }
  const right = rhs === null ? '' : rhs.trim();
  if (right.length === 0) {
    return null;
  }
  return `${lhs} = ${right}`;
}
