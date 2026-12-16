/**
 * Formula display and editing.
 *
 * The module turns the `read.math` JSON tree — the worker's walk over the `MathNode` wrapper
 * of a formula's `<math>` element — into presentation MathML that the browser renders natively.
 * Editing goes through the binding layer's infix parser and printer:
 *
 *  - `renderMath.ts` — the tree → MathML renderer (DOM-built; injection-safe by construction);
 *  - `operatorTable.ts` — the closed operator/constant/csymbol sets as checked-in data, proven
 *    exhaustive against the library by `tests/operatorCoverage.test.ts`;
 *  - `MathFieldView.tsx` — the inspector's formula field: typeset view, raw-XML view, the
 *    not-representable fallback with the worker's explanation, and the infix view;
 *  - `FormulaEditor.tsx` — the CodeMirror 6 infix editor: parse-on-keystroke with the
 *    errors underlined at their spans (`edit.checkMath`), autocomplete of the in-scope
 *    identifiers (`read.mathScope`), a live typeset preview, and an Apply that commits exactly
 *    one transaction (`edit.setMath`). The editor opens only when the infix verdict says the
 *    formula is losslessly editable as text; otherwise the field routes to the raw-XML view with
 *    the explanation.
 */

export {
  renderFormula,
  MATHML_NAMESPACE,
  CSYMBOL_CLASS,
  type LabelMode,
  type RenderOptions,
} from './renderMath';
export {
  OPERATOR_NAMES,
  OPERATOR_SPECS,
  CONSTANT_NAMES,
  CONSTANT_SPECS,
  CSYMBOL_URLS,
  CSYMBOL_SPECS,
  PRECEDENCE,
  MAX_PRECEDENCE,
  type OperatorName,
  type OperatorSpec,
  type ConstantName,
  type CsymbolName,
} from './operatorTable';
export { MathFieldView } from './MathFieldView';
export { FormulaEditor, toDiagnostics, computeScopeOptions } from './FormulaEditor';
