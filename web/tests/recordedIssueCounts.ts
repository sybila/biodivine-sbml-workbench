/**
 * The RECORDED issue counts for the bundled cholesterol fixture (task C2 acceptance: "the
 * cholesterol fixture shows exactly the issue count the library reports natively — compared in a
 * test against a recorded count").
 *
 * PROVENANCE: recorded by running the library's `validate` DIRECTLY (Node, the built wasm module
 * of `scripts/build-wasm.sh`) on
 * `web/public/examples/cholesterol_metabolism_and_atherosclerosis.xml`, against library
 * `integration/workbench` @ `282f557` — the run-level measurements G0 and C2 (2026-12-14/15)
 * agree on these numbers, and the library's own native test suite reproduces the same total.
 *
 * SYNC MECHANISM: `tests/issueCountParity.test.ts` re-derives every number below LIVE, in the
 * same test run that asserts equality — a silent validator change (a count OR a severity/kind
 * shift) fails that test until this record is consciously re-recorded. The advisor's condition
 * for C2 required exactly this: the recorded constant must be produced by running the library in
 * the asserting run, and the severity breakdown must be pinned, not just the total.
 */

export const RECORDED_CHOLESTEROL_ISSUES = {
  total: 300,
  bySeverity: { error: 150, warning: 0, info: 150 },
  byKind: { spec: 150, lint: 150 },
  notValidated: 150,
} as const;

/** The rules that fire on the fixture, with their counts — pinned so a shift in WHICH rules fire
 *  (not only how many) is caught too. Derived from the same library run as above. */
export const RECORDED_CHOLESTEROL_RULE_COUNTS = {
  '20623': 51, // missing hasOnlySubstanceUnits on <species>
  '21116': 99, // missing constant on <speciesReference>
  'not-validated': 150, // the library's own lint: checks skipped after an earlier problem
} as const;
