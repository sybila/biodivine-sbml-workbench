/**
 * The exhaustiveness failure-mode demonstration (task C3; the advisor's condition).
 *
 * The gate (`web/tests/operatorCoverage.test.ts`) compares the renderer's checked-in operator
 * table against the library's closed `MathOperator` set, read two ways (the built wasm module's
 * `mathOperatorNames()` and `scripts/operatorSource.ts`'s parse of the library's source). This
 * script proves the mechanism actually FAILS when the operator set changes — against a SYNTHETIC
 * copy of the library source with an invented variant `Foo => "foo"`, in a temp file. The sibling
 * library checkout is NEVER modified (workbench AGENTS.md: read-only for workbench tasks).
 *
 * Run it with:  node scripts/demo-operator-exhaustiveness.mjs     (from `web/`)
 *
 * Exit code 0 means the demonstration behaved as required: the parser picked the invented variant
 * up and the table comparison rejected it. Exit code 1 means the mechanism would SILENTLY miss a
 * library change — a broken gate, not a pass.
 */

import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readOperatorSource, parseMathNameSet, describeNameSetMismatch } from './operatorSource.ts';
import { OPERATOR_NAMES, OPERATOR_SPECS } from '../src/math/operatorTable.ts';

const real = readOperatorSource();
const realNames = parseMathNameSet(real, 'MathOperator');

// 1. The baseline: the real source and the checked-in table agree.
const baseline = describeNameSetMismatch('operators (baseline)', realNames, OPERATOR_NAMES);
if (baseline !== '') {
  console.error(`FAIL: the baseline does not agree: ${baseline}`);
  process.exit(1);
}
console.log(
  `baseline: the library source declares ${realNames.length} operators; the checked-in table covers all ${realNames.length}.`,
);

// 2. The synthetic library change: an invented operator in a COPY of the source.
const blockStart = real.indexOf('MathOperator {');
const blockEnd = real.indexOf('\n    }', blockStart);
if (blockStart < 0 || blockEnd < 0) {
  console.error('FAIL: could not locate the MathOperator block in the library source.');
  process.exit(1);
}
const synthetic =
  real.slice(0, blockEnd) +
  '\n        /// `<foo/>` (invented by the demonstration script)\n        Foo => "foo",' +
  real.slice(blockEnd);
const dir = mkdtempSync(join(tmpdir(), 'c3-exhaustiveness-'));
const syntheticPath = join(dir, 'operator.rs');
writeFileSync(syntheticPath, synthetic);

const syntheticNames = parseMathNameSet(readFileSync(syntheticPath, 'utf8'), 'MathOperator');
console.log(
  `synthetic: the invented source declares ${syntheticNames.length} operators (one more).`,
);

// 3. The comparison must reject it — in BOTH directions of the demonstration: the parser sees
//    the new name, and the table comparison fails loudly.
const mismatch = describeNameSetMismatch('operators (synthetic)', syntheticNames, OPERATOR_NAMES);
if (mismatch === '') {
  console.error('FAIL: the invented operator passed silently — the gate is broken.');
  process.exit(1);
}
console.log(`the gate rejects the change: ${mismatch}`);

// 4. And the compile-time half would too: an entry missing from OPERATOR_SPECS does not typecheck
//    (Record<OperatorName, OperatorSpec>); the runtime mirror of that check:
const specKeys = Object.keys(OPERATOR_SPECS);
if (specKeys.length !== OPERATOR_NAMES.length) {
  console.error('FAIL: OPERATOR_SPECS does not mirror OPERATOR_NAMES.');
  process.exit(1);
}

console.log(
  'OK: the exhaustiveness mechanism fails loudly when the library gains an operator the table does not cover.',
);
