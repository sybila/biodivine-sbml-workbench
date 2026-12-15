/**
 * Formula display (workbench spec, section 8 F-MATH; task C3).
 *
 * The module turns the `read.math` JSON tree — the worker's walk over the A1 `MathNode` wrapper
 * of a formula's `<math>` element — into presentation MathML that the browser renders natively
 * (spec section 4.2). It is the display half of F-MATH: the infix editing half is task C5 and
 * needs the A3 bridge (library task B1), which does not exist yet; `MathFieldView` keeps the
 * infix control as a documented placeholder.
 *
 *  - `renderMath.ts` — the tree → MathML renderer (DOM-built; injection-safe by construction);
 *  - `operatorTable.ts` — the closed operator/constant/csymbol sets as checked-in data, proven
 *    exhaustive against the library by `tests/operatorCoverage.test.ts`;
 *  - `MathFieldView.tsx` — the inspector's formula field: typeset view, raw-XML view, the
 *    not-representable fallback with the worker's explanation, and the C5 placeholder.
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
