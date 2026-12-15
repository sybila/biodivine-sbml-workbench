/**
 * The bundle-size budget gate (workbench spec, sections 10.3 and 11.2):
 *
 *   - initial JS under 400 KB gzipped, excluding wasm;
 *   - wasm under 900 KB gzipped.
 *
 * Run after `npm run build` (task C0's `scripts/verify.sh` does exactly that). The JS figure is
 * the gzip total of **every** `.js` file the build emitted — the initial entry chunk included, the
 * worker chunk included — so it is a strict superset of the "initial JS" budget; passing it
 * passes the budget. The budget honesty rule applies here as elsewhere (task C0's advisor
 * condition): if a figure exceeds its budget, the gate fails and reports the measurement; the
 * numbers are never massaged to force a pass.
 *
 * The time-to-interactive and fixture-timing budgets of spec section 10.3 are **not wired here**:
 * they belong to task C9 (spec section 9.1, row 17), which owns the Playwright performance
 * measurements. `scripts/verify.sh` says so explicitly when it runs this script.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const KB = 1024;
const JS_BUDGET_KB = 400;
const WASM_BUDGET_KB = 900;

const DIST = fileURLToPath(new URL('../web/dist/', import.meta.url));

function collect(dir, suffix) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...collect(full, suffix));
    } else if (entry.endsWith(suffix)) {
      out.push({ path: full, bytes: statSync(full).size });
    }
  }
  return out;
}

function gzippedBytes(files) {
  let total = 0;
  for (const file of files) {
    total += gzipSync(readFileSync(file.path), { level: 9 }).length;
  }
  return total;
}

function check(label, files, budgetKb) {
  if (files.length === 0) {
    console.log(`FAIL ${label}: no files found under ${DIST} (did the build run?)`);
    return false;
  }
  const kb = gzippedBytes(files) / KB;
  const ok = kb < budgetKb;
  console.log(
    `${ok ? 'PASS' : 'FAIL'} ${label}: ${kb.toFixed(1)} KB gzipped of ${files.length} file(s), budget ${budgetKb} KB`,
  );
  for (const file of files.sort((a, b) => b.bytes - a.bytes)) {
    const gz = gzipSync(readFileSync(file.path), { level: 9 }).length / KB;
    console.log(`      ${gz.toFixed(1)} KB gz  ${file.path.slice(DIST.length)}`);
  }
  return ok;
}

const jsFiles = collect(DIST, '.js');
const wasmFiles = collect(DIST, '.wasm');

const jsOk = check('JS budget (all emitted .js, superset of the initial JS)', jsFiles, JS_BUDGET_KB);
const wasmOk = check('wasm budget', wasmFiles, WASM_BUDGET_KB);

if (!jsOk || !wasmOk) {
  console.log('bundle-size budgets: FAILED');
  process.exit(1);
}
console.log('bundle-size budgets: passed');