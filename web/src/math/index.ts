/**
 * Formula display (workbench spec, section 8 F-MATH; task C3).
 *
 * Placeholder module: C3 adds the TypeScript renderer from the `MathNode` tree (fetched from the
 * worker as JSON through the `read.math` request) to presentation MathML. The protocol message
 * and the worker's `read.math` request slot already exist (they answer `notImplemented` until
 * then); this module is where the renderer and the formula-editor glue (task C5) will live.
 *
 * Recorded in `docs/PROGRESS.md` as the C3 task's home, so the empty module is not an unexplained
 * TODO.
 */

export {};
