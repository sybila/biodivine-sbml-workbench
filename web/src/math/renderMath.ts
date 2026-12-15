/**
 * The formula renderer: a `MathNode` JSON tree (the `read.math` result, task C3) to presentation
 * MathML, rendered natively by the browser (spec section 4.2: "Presentation MathML generated from
 * `MathNode` in TS; browsers render it natively — no MathJax unless a browser gap forces it").
 *
 * Safety (spec section 10.3): the output is built exclusively with `createElementNS` and
 * `textContent` — library-sourced strings (ci names, cn values, units, csymbol URLs) never pass
 * through `innerHTML` or any parsing surface, so a formula cannot inject markup. The strict CSP
 * (`script-src 'self' 'wasm-unsafe-eval'`) holds because nothing here evaluates or injects.
 *
 * Coverage: every operator of the library's closed `MathOperator` set has an entry in
 * {@link OPERATOR_SPECS} (checked at compile time by `Record`, at test time against the library's
 * wasm layer and source — `tests/operatorCoverage.test.ts`). Kinds the tree can carry but that
 * have no dedicated form (`bvar`, `degree`, `logbase`, `otherwise`, `piece`, `sep` outside their
 * contexts, `lambda`) render through the generic structural fallback: an `mrow` of their rendered
 * children. Formulas the *tree* cannot represent faithfully never reach the renderer — the worker
 * answers `representable: false` and the UI shows the stored XML with the explanation.
 *
 * Label modes (spec section 7.2, F-MATH "identifiers shown by name or id per the user setting"):
 * `name` shows the model object's `name` when the `ci` resolves to one (the worker's `label`
 * field), falling back to the `id`; `id` always shows the `id`.
 */

import type { MathJsonNode } from '../protocol/messages';
import {
  CONSTANT_NAMES,
  CONSTANT_SPECS,
  CSYMBOL_SPECS,
  CSYMBOL_URLS,
  MAX_PRECEDENCE,
  OPERATOR_NAMES,
  OPERATOR_SPECS,
  type ConstantName,
  type CsymbolName,
  type OperatorName,
  type OperatorSpec,
} from './operatorTable';

/** The MathML namespace every element of the output lives in. */
export const MATHML_NAMESPACE = 'http://www.w3.org/1998/Math/MathML';

/** The class the renderer puts on every csymbol element (spec section 8 F-MATH: "csymbols styled
 *  distinctly"); the app's CSS gives it its distinct look. */
export const CSYMBOL_CLASS = 'sbml-csymbol';

/** How identifiers render (the store's label-mode setting, spec section 7.2). */
export type LabelMode = 'name' | 'id';

export interface RenderOptions {
  readonly labelMode: LabelMode;
}

function mathElement(name: string): Element {
  return document.createElementNS(MATHML_NAMESPACE, name);
}

function withText(element: Element, text: string): Element {
  element.textContent = text;
  return element;
}

/** An upright identifier (`mathvariant="normal"`) — function names and named constants. */
function upright(text: string): Element {
  const element = mathElement('mi');
  element.setAttribute('mathvariant', 'normal');
  return withText(element, text);
}

function operatorGlyph(symbol: string): Element {
  return withText(mathElement('mo'), symbol);
}

function parenthesis(content: Element): Element {
  const row = mathElement('mrow');
  row.append(operatorGlyph('('), content, operatorGlyph(')'));
  return row;
}

function isOperatorName(name: string): name is OperatorName {
  return (OPERATOR_NAMES as readonly string[]).includes(name);
}

function isConstantName(name: string): name is ConstantName {
  return (CONSTANT_NAMES as readonly string[]).includes(name);
}

function csymbolNameOf(url: string | null): CsymbolName | null {
  if (url === null) {
    return null;
  }
  for (const [name, candidate] of Object.entries(CSYMBOL_URLS)) {
    if (candidate === url) {
      return name as CsymbolName;
    }
  }
  return null;
}

/** The precedence of a node as an operand: the operator spec's ladder for infix/prefix operators,
 *  {@link MAX_PRECEDENCE} for everything self-delimiting (atoms, function calls, fractions,
 *  powers, roots, structural constructs). */
function precedenceOf(node: MathJsonNode): number {
  if (node.kind === 'apply' && node.children.length > 0) {
    const operator = node.children[0] as MathJsonNode;
    if (isOperatorName(operator.kind)) {
      const spec = OPERATOR_SPECS[operator.kind];
      if (spec.precedence !== undefined) {
        return spec.precedence;
      }
    }
  }
  return MAX_PRECEDENCE;
}

/** Renders a node, parenthesising it when its own precedence is below the context (the
 *  presentation-only parenthesis rule documented on {@link OPERATOR_SPECS}). */
function renderOperand(node: MathJsonNode, context: number, options: RenderOptions): Element {
  const rendered = renderNode(node, options);
  return precedenceOf(node) < context ? parenthesis(rendered) : rendered;
}

/** The renderer's entry point: a formula tree to a `<math>` element, ready to insert into the
 *  document. Throws only on a tree the schema already refused (defensive: the protocol validated
 *  it at the boundary). */
export function renderFormula(tree: MathJsonNode, options: RenderOptions): Element {
  const root = mathElement('math');
  for (const child of tree.children) {
    root.append(renderNode(child, options));
  }
  return root;
}

/** One node to its presentation element. */
function renderNode(node: MathJsonNode, options: RenderOptions): Element {
  switch (node.kind) {
    case 'math': {
      // The formula root: its (single, per the subset) child IS the formula.
      const row = mathElement('mrow');
      for (const child of node.children) {
        row.append(renderNode(child, options));
      }
      return row;
    }
    case 'apply':
      return renderApply(node, options);
    case 'ci':
      return renderCi(node, options);
    case 'cn':
      return renderCn(node);
    case 'csymbol':
      return renderCsymbol(node);
    default:
      break;
  }
  if (isOperatorName(node.kind)) {
    // A bare operator element outside an `apply` (a malformed document): the glyph alone.
    const spec = OPERATOR_SPECS[node.kind];
    if (spec.symbol !== undefined) {
      return operatorGlyph(spec.symbol);
    }
    return upright(node.kind);
  }
  if (isConstantName(node.kind)) {
    return upright(CONSTANT_SPECS[node.kind].text);
  }
  // The structural fallback: `bvar`, `lambda`, `degree`, `logbase`, `otherwise`, `piece`, `sep`
  // and anything else the tree can carry renders as an mrow of its rendered children (the kinds
  // with a dedicated form are handled above or inside `renderApply`).
  const row = mathElement('mrow');
  for (const child of node.children) {
    row.append(renderOperand(child, MAX_PRECEDENCE, options));
  }
  return row;
}

function renderCi(node: MathJsonNode, options: RenderOptions): Element {
  const text =
    options.labelMode === 'name' && node.label !== null && node.label.length > 0
      ? node.label
      : (node.ci ?? '');
  return withText(mathElement('mi'), text);
}

function renderCn(node: MathJsonNode): Element {
  const number = withText(mathElement('mn'), node.cn ?? '');
  if (node.cnUnits === null || node.cnUnits.length === 0) {
    return number;
  }
  // The L3 style (spec section 8 F-MATH): the number followed by its unit, `3 mole`.
  const row = mathElement('mrow');
  row.append(number, mathElement('mspace'), upright(node.cnUnits));
  return row;
}

function renderCsymbol(node: MathJsonNode): Element {
  const name = csymbolNameOf(node.csymbolUrl);
  const element =
    name !== null
      ? CSYMBOL_SPECS[name].text === 'N_A'
        ? // The Avogadro constant renders as the subscripted symbol N_A (spec section 8 F-MATH).
          (() => {
            const sub = mathElement('msub');
            sub.append(upright('N'), upright('A'));
            return sub;
          })()
        : upright(CSYMBOL_SPECS[name].text)
      : upright(node.csymbol ?? node.csymbolUrl ?? '');
  element.setAttribute('class', CSYMBOL_CLASS);
  if (node.csymbolUrl !== null) {
    element.setAttribute('data-csymbol-url', node.csymbolUrl);
  }
  return element;
}

/** An `apply`: the first child is the operator, the rest the arguments. The application's own
 *  form delimits it (fraction bar, superscript, call parentheses), so the context precedence
 *  never wraps the whole application.
 *
 *  Beyond the closed operator set, the subset permits two more operator shapes the renderer
 *  gives a call form to: a `ci` operator (a call of a model-defined function — rule 10219's
 *  `apply` over a `ci`, e.g. the `Rate_Law_for_reaction(...)` of the Mukandavire model) and a
 *  `csymbol` operator (the SBML symbols, e.g. `rateOf(x)`). */
function renderApply(node: MathJsonNode, options: RenderOptions): Element {
  const [operator, ...arguments_] = node.children;
  if (operator !== undefined && operator.kind === 'piecewise') {
    // `piecewise` is a structural element, not an operator of the closed set: the application's
    // children are the `piece` cases and the optional `otherwise` default.
    return renderPiecewise(node, options);
  }
  if (operator !== undefined && operator.kind === 'ci') {
    return renderAsNameCall(ciLabel(operator, options), arguments_, options);
  }
  if (operator !== undefined && operator.kind === 'csymbol') {
    return renderSymbolCall(operator, arguments_, options);
  }
  if (operator === undefined || !isOperatorName(operator.kind)) {
    // A malformed application (no operator child, or one outside the subset — the worker would
    // have answered `representable: false` for the latter; the branch keeps the renderer total).
    const row = mathElement('mrow');
    for (const child of node.children) {
      row.append(renderOperand(child, MAX_PRECEDENCE, options));
    }
    return row;
  }
  const spec: OperatorSpec = OPERATOR_SPECS[operator.kind];
  const name = operator.kind;
  switch (spec.role) {
    case 'infix':
      return renderInfix(name, spec, arguments_, options);
    case 'prefix':
      return renderPrefix(spec, arguments_, options);
    case 'fraction':
    case 'quotient':
      return renderFraction(name, arguments_, options);
    case 'power':
      return renderPower(name, arguments_, options);
    case 'root':
      return renderRoot(name, arguments_, options);
    case 'function':
      return renderFunction(name, arguments_, options);
    default: {
      const exhaustive: never = spec.role;
      throw new Error(`unhandled operator role ${JSON.stringify(exhaustive)}`);
    }
  }
}

function renderInfix(
  name: OperatorName,
  spec: OperatorSpec,
  arguments_: MathJsonNode[],
  options: RenderOptions,
): Element {
  const row = mathElement('mrow');
  const symbol = spec.symbol ?? name;
  const precedence = spec.precedence ?? MAX_PRECEDENCE;
  arguments_.forEach((argument, index) => {
    if (index > 0) {
      row.append(operatorGlyph(symbol));
    }
    // The subtraction guard: `a - (b - c)` must keep its parentheses even though both sides sit
    // at the same precedence level.
    const childContext =
      spec.rightAssociativeGuard === true && index > 0 && precedenceOf(argument) === precedence
        ? precedence + 1
        : precedence;
    row.append(renderOperand(argument, childContext, options));
  });
  return row;
}

function renderPrefix(
  spec: OperatorSpec,
  arguments_: MathJsonNode[],
  options: RenderOptions,
): Element {
  const row = mathElement('mrow');
  row.append(operatorGlyph(spec.symbol ?? ''));
  if (arguments_.length > 0) {
    // A prefix operator binds tighter than every infix one: its operand is parenthesised when it
    // is an infix expression (`¬(a + b)`, `−(a + b)`).
    row.append(renderOperand(arguments_[0] as MathJsonNode, (spec.precedence ?? 0) + 1, options));
  }
  return row;
}

function renderFraction(
  name: OperatorName,
  arguments_: MathJsonNode[],
  options: RenderOptions,
): Element {
  if (arguments_.length < 2) {
    // Malformed (rule 10218 would flag it): render the arguments after the upright name rather
    // than inventing a fraction with a hole.
    return renderAsNameCall(name, arguments_, options);
  }
  const fraction = mathElement('mfrac');
  fraction.append(
    renderOperand(arguments_[0] as MathJsonNode, MAX_PRECEDENCE, options),
    renderOperand(arguments_[1] as MathJsonNode, MAX_PRECEDENCE, options),
  );
  if (arguments_.length === 2) {
    return fraction;
  }
  // More arguments than the subset allows (a rule 10218 document error): keep them visible.
  const row = mathElement('mrow');
  row.append(fraction);
  for (const extra of arguments_.slice(2)) {
    row.append(renderOperand(extra, MAX_PRECEDENCE, options));
  }
  return row;
}

function renderPower(
  name: OperatorName,
  arguments_: MathJsonNode[],
  options: RenderOptions,
): Element {
  if (arguments_.length < 2) {
    return renderAsNameCall(name, arguments_, options);
  }
  const power = mathElement('msup');
  power.append(
    renderOperand(arguments_[0] as MathJsonNode, MAX_PRECEDENCE, options),
    renderOperand(arguments_[1] as MathJsonNode, MAX_PRECEDENCE, options),
  );
  if (arguments_.length === 2) {
    return power;
  }
  const row = mathElement('mrow');
  row.append(power);
  for (const extra of arguments_.slice(2)) {
    row.append(renderOperand(extra, MAX_PRECEDENCE, options));
  }
  return row;
}

function renderRoot(
  name: OperatorName,
  arguments_: MathJsonNode[],
  options: RenderOptions,
): Element {
  // A `<root>` application carries its optional `<degree>` as a child element (rule 10218 reads
  // it as an argument of its own).
  const degree = arguments_.find((argument) => argument.kind === 'degree');
  const radicands = arguments_.filter((argument) => argument.kind !== 'degree');
  if (radicands.length === 0) {
    return renderAsNameCall(name, arguments_, options);
  }
  if (degree !== undefined) {
    const root = mathElement('mroot');
    root.append(
      renderOperand(degree, MAX_PRECEDENCE, options),
      renderOperand(radicands[0] as MathJsonNode, MAX_PRECEDENCE, options),
    );
    if (radicands.length === 1) {
      return root;
    }
    const row = mathElement('mrow');
    row.append(root);
    for (const extra of radicands.slice(1)) {
      row.append(renderOperand(extra, MAX_PRECEDENCE, options));
    }
    return row;
  }
  const squareRoot = mathElement('msqrt');
  squareRoot.append(renderOperand(radicands[0] as MathJsonNode, MAX_PRECEDENCE, options));
  if (radicands.length === 1) {
    return squareRoot;
  }
  const row = mathElement('mrow');
  row.append(squareRoot);
  for (const extra of radicands.slice(1)) {
    row.append(renderOperand(extra, MAX_PRECEDENCE, options));
  }
  return row;
}

/** The function form: the upright name applied to its arguments. `log` typesets its base (a
 *  `<logbase>` child or, per the L3 two-argument form, the first argument) as a subscript:
 *  `log_b(x)`. */
function renderFunction(
  name: OperatorName,
  arguments_: MathJsonNode[],
  options: RenderOptions,
): Element {
  if (name === 'log') {
    const base = arguments_.find((argument) => argument.kind === 'logbase');
    const rest = arguments_.filter((argument) => argument !== base);
    if (base !== undefined && rest.length > 0) {
      return logForm(upright('log'), base, rest, options);
    }
    if (rest.length === 2) {
      // The L3 `log(base, x)` form.
      const [baseArgument, value] = rest as [MathJsonNode, MathJsonNode];
      return logForm(upright('log'), baseArgument, [value], options);
    }
  }
  return renderAsNameCall(name, arguments_, options);
}

function logForm(
  nameElement: Element,
  base: MathJsonNode,
  value: MathJsonNode[],
  options: RenderOptions,
): Element {
  const subscript = mathElement('msub');
  subscript.append(nameElement, renderOperand(base, MAX_PRECEDENCE, options));
  const row = mathElement('mrow');
  row.append(subscript, operatorGlyph('('));
  for (const argument of value) {
    row.append(renderOperand(argument, MAX_PRECEDENCE, options));
  }
  row.append(operatorGlyph(')'));
  return row;
}

/** The display text of a `ci` used as a function name: the object's name in name mode, its id
 *  otherwise (the same rule as an identifier operand). */
function ciLabel(node: MathJsonNode, options: RenderOptions): string {
  if (options.labelMode === 'name' && node.label !== null && node.label.length > 0) {
    return node.label;
  }
  return node.ci ?? '';
}

/** A `csymbol`-operator application (the SBML symbols): the symbol's distinct form applied to
 *  its arguments, `rateOf(x)`, `delay(t)`, ... */
function renderSymbolCall(
  symbol: MathJsonNode,
  arguments_: MathJsonNode[],
  options: RenderOptions,
): Element {
  const row = mathElement('mrow');
  row.append(renderCsymbol(symbol));
  if (arguments_.length > 0) {
    row.append(operatorGlyph('('));
    arguments_.forEach((argument, index) => {
      if (index > 0) {
        row.append(operatorGlyph(','));
      }
      row.append(renderOperand(argument, MAX_PRECEDENCE, options));
    });
    row.append(operatorGlyph(')'));
  }
  return row;
}

/** The generic function call: `name(a, b, ...)` with the name upright (spec section 8 F-MATH:
 *  "function names upright"). */
function renderAsNameCall(
  name: string,
  arguments_: MathJsonNode[],
  options: RenderOptions,
): Element {
  const row = mathElement('mrow');
  row.append(upright(name));
  if (arguments_.length > 0) {
    row.append(operatorGlyph('('));
    arguments_.forEach((argument, index) => {
      if (index > 0) {
        row.append(operatorGlyph(','));
      }
      // Function arguments are delimited by the call's own parentheses: an infix argument keeps
      // them (`sin(a + b)`), an atom does not.
      row.append(renderOperand(argument, MAX_PRECEDENCE, options));
    });
    row.append(operatorGlyph(')'));
  }
  return row;
}

/** `piecewise` as a cases construct (spec section 8 F-MATH): a left brace beside a two-column
 *  table — the case's value and its condition — with the `otherwise` default as a final row whose
 *  condition cell is empty (the subset gives `otherwise` no condition of its own). */
function renderPiecewise(node: MathJsonNode, options: RenderOptions): Element {
  const table = mathElement('mtable');
  table.setAttribute('columnalign', 'left left');
  const pieces = node.children.filter((child) => child.kind === 'piece');
  const otherwise = node.children.find((child) => child.kind === 'otherwise');
  for (const piece of pieces) {
    const [value, condition] = piece.children;
    const row = mathElement('mtr');
    const valueCell = mathElement('mtd');
    valueCell.append(
      value !== undefined ? renderOperand(value, MAX_PRECEDENCE, options) : mathElement('mi'),
    );
    const conditionCell = mathElement('mtd');
    if (condition !== undefined) {
      conditionCell.append(renderOperand(condition, MAX_PRECEDENCE, options));
    }
    row.append(valueCell, conditionCell);
    table.append(row);
  }
  if (otherwise !== undefined) {
    const row = mathElement('mtr');
    const valueCell = mathElement('mtd');
    valueCell.append(renderOperand(otherwise, MAX_PRECEDENCE, options));
    row.append(valueCell, mathElement('mtd'));
    table.append(row);
  }
  const wrapper = mathElement('mrow');
  const brace = operatorGlyph('{');
  brace.setAttribute('class', 'piecewise-brace');
  wrapper.append(brace, table);
  return wrapper;
}
