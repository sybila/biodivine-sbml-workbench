/**
 * The operator, constant and csymbol tables of the formula renderer (workbench spec, section 8
 * F-MATH; task C3).
 *
 * The library's MathML subset is a *closed* set: `MathOperator` (52 names), `MathConstant` (6) and
 * the four SBML `csymbol` URLs are enumerations in `biodivine-lib-sbml/src/math/operator.rs`, and
 * the wasm layer exposes their names at runtime (`mathOperatorNames()`, `mathConstantNames()`).
 * This module checks the same sets in as data, and `tests/operatorCoverage.test.ts` proves the two
 * agree — against the built wasm module AND against the library source — so a library change that
 * adds an operator fails the test suite until a render entry is added here. The compile-time half
 * of the guarantee is `Record<OperatorName, OperatorSpec>` below: an entry missing for any name in
 * `OPERATOR_NAMES` does not typecheck, and the renderer's `never` default fails the same way.
 *
 * The precedence numbers are for *presentation only* (spec section 8 F-MATH is the display half;
 * the infix syntax is task B1/C5): an operand whose own precedence is below the context renders
 * inside parentheses, so `a + b * c` never shows as `(a + b) * c`-ambiguous text. Structural
 * constructs (fractions, superscripts, roots, function calls) are self-delimiting and sit at
 * `MAX_PRECEDENCE`.
 */

/** The precedence at or above which a node never needs parentheses (atoms, function calls,
 *  fractions, powers, roots — everything whose form states its own grouping). */
export const MAX_PRECEDENCE = 100;

/** The 52 operator names of the library's closed `MathOperator` set, as the documents spell them
 *  (declaration order of the Rust enum; `tests/operatorCoverage.test.ts` pins the set against the
 *  library's wasm layer and its source). */
export const OPERATOR_NAMES = [
  'abs',
  'and',
  'arccosh',
  'arccos',
  'arccoth',
  'arccot',
  'arccsch',
  'arccsc',
  'arcsech',
  'arcsec',
  'arcsinh',
  'arcsin',
  'arctanh',
  'arctan',
  'ceiling',
  'cosh',
  'cos',
  'coth',
  'cot',
  'csch',
  'csc',
  'divide',
  'eq',
  'exp',
  'factorial',
  'floor',
  'geq',
  'gt',
  'implies',
  'leq',
  'ln',
  'log',
  'lt',
  'max',
  'min',
  'minus',
  'neq',
  'not',
  'or',
  'plus',
  'power',
  'quotient',
  'rem',
  'root',
  'sech',
  'sec',
  'sinh',
  'sin',
  'tanh',
  'tan',
  'times',
  'xor',
] as const;

/** An operator name of the closed set. */
export type OperatorName = (typeof OPERATOR_NAMES)[number];

/** How the renderer typesets an operator.
 *
 *  - `infix` — `a <symbol> b` (n-ary operators chain);
 *  - `prefix` — `<symbol> a` (negation, logical not);
 *  - `fraction` — `mfrac` (divide);
 *  - `power` — `msup` (a power's exponent is a superscript);
 *  - `root` — `mroot`, or `msqrt` when the degree is absent;
 *  - `quotient` — `mfrac` (the subset's quotient is strictly binary — rule 10218 counts two
 *    arguments);
 *  - `function` — the upright name applied to its arguments, `name(a, b)`. `log` is special-cased
 *    in the renderer: its first argument (or a `<logbase>` child) is the base, typeset as a
 *    subscript. */
export type OperatorRole =
  'infix' | 'prefix' | 'fraction' | 'power' | 'root' | 'quotient' | 'function';

/** One operator's render specification. */
export interface OperatorSpec {
  readonly role: OperatorRole;
  /** The presentation glyph of an `infix`/`prefix` operator (the document-spelled name never
   *  appears as math text). */
  readonly symbol?: string;
  /** Binding strength for the parenthesis rule; `undefined` for roles whose form is
   *  self-delimiting (they behave as {@link MAX_PRECEDENCE}). */
  readonly precedence?: number;
  /** `minus` is the one operator that is both a prefix (negation) and an infix (subtraction) —
   *  and subtraction's right operand must be parenthesised at equal precedence (`a - (b - c)`
   *  is not `a - b - c`). */
  readonly rightAssociativeGuard?: boolean;
}

/** The precedence ladder of the subset's infix operators (higher binds tighter). The values are
 *  the workbench's own presentation choice — documented here so the unit tests can pin them —
 *  following the usual mathematical reading: implication weakest, then disjunction, conjunction,
 *  relations, addition, multiplication. */
export const PRECEDENCE = {
  implies: 1,
  or: 2,
  and: 3,
  relation: 4,
  additive: 5,
  multiplicative: 6,
  prefix: 8,
} as const;

/** The exhaustive operator table: `Record<OperatorName, OperatorSpec>` fails to compile when a
 *  name is missing, which is the compile-time half of the exhaustiveness guarantee. */
export const OPERATOR_SPECS: Record<OperatorName, OperatorSpec> = {
  abs: { role: 'function' },
  and: { role: 'infix', symbol: '∧', precedence: PRECEDENCE.and },
  arccosh: { role: 'function' },
  arccos: { role: 'function' },
  arccoth: { role: 'function' },
  arccot: { role: 'function' },
  arccsch: { role: 'function' },
  arccsc: { role: 'function' },
  arcsech: { role: 'function' },
  arcsec: { role: 'function' },
  arcsinh: { role: 'function' },
  arcsin: { role: 'function' },
  arctanh: { role: 'function' },
  arctan: { role: 'function' },
  ceiling: { role: 'function' },
  cosh: { role: 'function' },
  cos: { role: 'function' },
  coth: { role: 'function' },
  cot: { role: 'function' },
  csch: { role: 'function' },
  csc: { role: 'function' },
  divide: { role: 'fraction' },
  eq: { role: 'infix', symbol: '=', precedence: PRECEDENCE.relation },
  exp: { role: 'function' },
  factorial: { role: 'function' },
  floor: { role: 'function' },
  geq: { role: 'infix', symbol: '≥', precedence: PRECEDENCE.relation },
  gt: { role: 'infix', symbol: '>', precedence: PRECEDENCE.relation },
  implies: { role: 'infix', symbol: '→', precedence: PRECEDENCE.implies },
  leq: { role: 'infix', symbol: '≤', precedence: PRECEDENCE.relation },
  ln: { role: 'function' },
  log: { role: 'function' },
  lt: { role: 'infix', symbol: '<', precedence: PRECEDENCE.relation },
  max: { role: 'function' },
  min: { role: 'function' },
  minus: {
    role: 'infix',
    symbol: '−',
    precedence: PRECEDENCE.additive,
    rightAssociativeGuard: true,
  },
  neq: { role: 'infix', symbol: '≠', precedence: PRECEDENCE.relation },
  not: { role: 'prefix', symbol: '¬', precedence: PRECEDENCE.prefix },
  or: { role: 'infix', symbol: '∨', precedence: PRECEDENCE.or },
  plus: { role: 'infix', symbol: '+', precedence: PRECEDENCE.additive },
  power: { role: 'power' },
  quotient: { role: 'quotient' },
  rem: { role: 'function' },
  root: { role: 'root' },
  sech: { role: 'function' },
  sec: { role: 'function' },
  sinh: { role: 'function' },
  sin: { role: 'function' },
  tanh: { role: 'function' },
  tan: { role: 'function' },
  times: { role: 'infix', symbol: '×', precedence: PRECEDENCE.multiplicative },
  xor: { role: 'infix', symbol: '⊕', precedence: PRECEDENCE.or },
};

/** The 6 constant names of the library's closed `MathConstant` set, as the documents spell them. */
export const CONSTANT_NAMES = [
  'true',
  'false',
  'notanumber',
  'pi',
  'infinity',
  'exponentiale',
] as const;

/** A constant name of the closed set. */
export type ConstantName = (typeof CONSTANT_NAMES)[number];

/** How a constant typesets: the glyph text (the L3-spelled name never appears as math text —
 *  `pi` renders as π, `infinity` as ∞). All constants render upright (`mathvariant="normal"`),
 *  which is the conventional reading for named numbers and Boolean values. */
export const CONSTANT_SPECS: Record<ConstantName, { readonly text: string }> = {
  true: { text: 'true' },
  false: { text: 'false' },
  notanumber: { text: 'NaN' },
  pi: { text: 'π' },
  infinity: { text: '∞' },
  exponentiale: { text: 'e' },
};

/** The four SBML `csymbol` definitionURLs (the library's `MathSymbol` set — there is no wasm
 *  accessor for it; `tests/operatorCoverage.test.ts` pins this table against the library source). */
export const CSYMBOL_URLS = {
  time: 'http://www.sbml.org/sbml/symbols/time',
  delay: 'http://www.sbml.org/sbml/symbols/delay',
  avogadro: 'http://www.sbml.org/sbml/symbols/avogadro',
  rateOf: 'http://www.sbml.org/sbml/symbols/rateOf',
} as const;

/** A csymbol's presentation. The spec (section 8 F-MATH) names the two distinctive forms — `t`
 *  for time and `N_A` for the Avogadro constant; `delay` and `rateOf` have no standard glyph in
 *  the subset, so they render as upright names. Every csymbol carries the `sbml-csymbol` class so
 *  the app can style them distinctly (spec: "csymbols styled distinctly"). */
export type CsymbolName = keyof typeof CSYMBOL_URLS;

export const CSYMBOL_SPECS: Record<CsymbolName, { readonly text: string }> = {
  time: { text: 't' },
  delay: { text: 'delay' },
  avogadro: { text: 'N_A' },
  rateOf: { text: 'rateOf' },
};
