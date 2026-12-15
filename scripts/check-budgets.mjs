/**
 * The bundle-size budget gate (workbench spec, sections 10.3 and 11.2):
 *
 *   - INITIAL JS under 400 KB gzipped, excluding wasm;
 *   - wasm under 900 KB gzipped.
 *
 * Run after `npm run build` (task C0's `scripts/verify.sh` does exactly that).
 *
 * **The accounting** (task C7, decision D34): spec section 10.3 budgets the INITIAL JavaScript —
 * what the browser loads before the app is usable. Since C7 the app lazy-loads its heavy view
 * chunks (the network view's Cytoscape + fcose behind the React.lazy boundary, decision D30's
 * pattern), so the gate reads Vite's build manifest (`build.manifest: true`) and measures:
 *
 *   - **initial** = every emitted `.js` the manifest does not classify as lazy: the entry
 *     chunks' static import closure (what `index.html` loads) PLUS the module-worker chunk — the
 *     manifest does not list `new Worker(new URL(...))` chunks, and the supervisor spawns the
 *     worker on mount, so it loads during startup (the conservative reading: nothing leaves the
 *     budget unless the manifest proves it is lazily imported);
 *   - **lazy** = the chunks reachable only through dynamic imports (the network view, its canvas,
 *     the layout-drawing view) — reported, not budgeted (they load on navigation, per section
 *     10.3's "initial JS" wording);
 *   - **all-JS** = the gzip total of EVERY emitted `.js` file — reported for continuity with the
 *     pre-C7 gate record, never gating on its own (the pre-C7 gate counted all-JS against 400 KB;
 *     that accounting is what D34 corrects, citing section 10.3).
 *
 * The budget honesty rule applies as elsewhere (task C0's advisor condition): if a figure exceeds
 * its budget, the gate fails and reports the measurement; the numbers are never massaged to force
 * a pass, and the lazy chunks are reported so a reviewer can see exactly what moved out of the
 * initial bundle.
 *
 * The time-to-interactive and fixture-timing budgets of spec section 10.3 are **not wired here**:
 * they belong to task C9 (spec section 9.1, row 17), which owns the Playwright performance
 * measurements. `scripts/verify.sh` says so explicitly when it runs this script.
 */

import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const KB = 1024;
const JS_BUDGET_KB = 400;
const WASM_BUDGET_KB = 900;

const DIST = fileURLToPath(new URL('../web/dist/', import.meta.url));
const MANIFEST = join(DIST, '.vite', 'manifest.json');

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

function list(label, files, budgetKb) {
  for (const file of files.sort((a, b) => b.bytes - a.bytes)) {
    const gz = gzipSync(readFileSync(file.path), { level: 9 }).length / KB;
    console.log(`      ${gz.toFixed(1)} KB gz  ${file.path.slice(DIST.length)}`);
  }
  void label;
}

function check(label, files, budgetKb, note) {
  if (files.length === 0) {
    console.log(`FAIL ${label}: no files found under ${DIST} (did the build run?)`);
    return false;
  }
  const kb = gzippedBytes(files) / KB;
  const ok = kb < budgetKb;
  console.log(
    `${ok ? 'PASS' : 'FAIL'} ${label}: ${kb.toFixed(1)} KB gzipped of ${files.length} file(s), budget ${budgetKb} KB${note === undefined ? '' : ` — ${note}`}`,
  );
  list(label, files);
  return ok;
}

/* -------------------------------------------------------------------------------------------- */
/* The JS accounting (decision D34): initial vs lazy vs all-JS, from the build manifest.          */
/* -------------------------------------------------------------------------------------------- */

if (!existsSync(MANIFEST)) {
  console.log(
    `FAIL JS budget: no Vite build manifest at ${MANIFEST} — rebuild (vite.config.ts carries build.manifest: true since task C7)`,
  );
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
/** Every manifest key that maps to an emitted `.js` chunk. */
const chunkKeys = Object.keys(manifest).filter((key) =>
  String(manifest[key].file ?? '').endsWith('.js'),
);
const fileOf = (key) => manifest[key].file;

/** BFS over the manifest's import edges. `edges` lists the edge kinds to follow (`imports` =
 *  static, `dynamicImports` = dynamic). Vite 7's manifest lists the edge targets as the manifest
 *  KEYS (the source paths); the object form (`{file, ...}`, older Vite) is handled defensively. */
function reachable(seeds, edges) {
  const seen = new Set();
  const stack = [...seeds];
  while (stack.length > 0) {
    const key = stack.pop();
    if (key === undefined || seen.has(key)) {
      continue;
    }
    seen.add(key);
    for (const edge of edges) {
      for (const target of manifest[key][edge] ?? []) {
        let targetKey;
        if (typeof target === 'string') {
          targetKey = manifest[target] === undefined ? undefined : target;
        } else {
          targetKey = Object.keys(manifest).find(
            (candidate) => manifest[candidate].file === target.file,
          );
        }
        if (targetKey !== undefined) {
          stack.push(targetKey);
        }
      }
    }
  }
  return seen;
}

const entryKeys = chunkKeys.filter((key) => manifest[key].isEntry === true);
const staticClosure = reachable(entryKeys, ['imports']);
// Everything reachable through ANY edge (static or dynamic) from an entry.
const anyReachable = reachable(entryKeys, ['imports', 'dynamicImports']);
// Lazy = reachable ONLY through dynamic imports. Everything else counts as INITIAL: the entry
// chunk's static closure, AND every emitted `.js` the manifest does not classify as lazy — the
// module-worker chunk is one (the manifest does not list `new Worker(new URL(...))` chunks; the
// supervisor spawns it on mount, so it loads during startup). Counting the unclassified files as
// initial is the conservative reading: nothing moves out of the budget unless the manifest proves
// it is lazily imported (decision D34).
const lazyKeys = chunkKeys.filter((key) => anyReachable.has(key) && !staticClosure.has(key));

const jsFiles = collect(DIST, '.js');
const wasmFiles = collect(DIST, '.wasm');
const filesFor = (keys) =>
  keys.map((key) => {
    const path = join(DIST, fileOf(key));
    return { path, bytes: statSync(path).size };
  });
const lazyFiles = filesFor(lazyKeys);
const lazyPaths = new Set(lazyFiles.map((file) => file.path));
const initialFiles = jsFiles.filter((file) => !lazyPaths.has(file.path));

const initialKb = gzippedBytes(initialFiles) / KB;
const lazyKb = gzippedBytes(lazyFiles) / KB;
const allKb = gzippedBytes(jsFiles) / KB;
const initialOk = initialKb < JS_BUDGET_KB;

console.log(
  `${initialOk ? 'PASS' : 'FAIL'} JS budget (INITIAL JS — spec section 10.3's wording, decision D34): ${initialKb.toFixed(1)} KB gzipped, budget ${JS_BUDGET_KB} KB`,
);
console.log(
  `      initial = every emitted .js the manifest does not classify as lazy (the entry chunk + the startup-spawned worker chunk):`,
);
list('initial', initialFiles);
console.log(
  `      lazy (loaded on navigation, reported not budgeted): ${lazyKb.toFixed(1)} KB gzipped of ${lazyKeys.length} chunk(s)`,
);
list('lazy', lazyFiles);
console.log(
  `      all-JS (every emitted .js — the pre-C7 gate's figure, reported for continuity): ${allKb.toFixed(1)} KB gzipped of ${jsFiles.length} file(s)`,
);

const wasmOk = check('wasm budget', wasmFiles, WASM_BUDGET_KB);

if (!initialOk || !wasmOk) {
  console.log('bundle-size budgets: FAILED');
  process.exit(1);
}
console.log('bundle-size budgets: passed');