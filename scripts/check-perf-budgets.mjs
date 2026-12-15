#!/usr/bin/env node
/**
 * The TIMING performance budgets (workbench spec, section 10.3; wired by task C9 into
 * `scripts/verify.sh`):
 *
 *   - time to interactive under 2.5 s on a cold load from a local server;
 *   - opening AND validating the 320 KB cholesterol example under 1 s, UI-observed.
 *
 * The bundle-size budgets live in `scripts/check-budgets.mjs` (they read the build output); this
 * script measures the two timings in a real browser (the pinned Playwright Chromium from
 * `web/node_modules`) against `vite preview` serving the built `web/dist`.
 *
 * ── The methodology (recorded here AND in docs/ARCHITECTURE.md, per the advisor's condition —
 *    the numbers below are only meaningful together with it) ─────────────────────────────────
 *
 * ENVIRONMENT: `vite preview --port 4187 --strictPort` serves `web/dist` (the same production
 * build the e2e gate tests). The port is strict: if it is taken the script FAILS with a message
 * instead of quietly moving — a measurement that silently runs against a different server is not
 * a measurement. The browser is a fresh Playwright Chromium; each SAMPLE runs in its own fresh
 * browser context (cold cache per sample — contexts do not share the HTTP cache).
 *
 * TTI (time to interactive), cold:
 *   - metric: `performance.now()` (milliseconds since the navigation start, `timeOrigin`) taken
 *     at the moment the worker status chip first reads "worker ready". The chip renders with the
 *     app shell, so "chip ready" means BOTH the shell is on screen and the worker can serve
 *     requests — the first moment the user can act. The measurement carries at most one
 *     polling frame (~16 ms) of `waitForFunction` latency, which is recorded variance, not
 *     masking.
 *   - start point: the navigation start (`performance.timeOrigin`, i.e. `performance.now()`'s
 *     zero) — `page.goto(..., {waitUntil: 'commit'})` resolves at commit and the clock runs from
 *     there.
 *   - warmup: 2 full loads discarded (the first loads pay one-time OS/disk costs);
 *   - samples: 5, each in a fresh context; the GATE checks the MEDIAN (the mean would let one
 *     outlier decide), and the script prints every sample plus min/max so the variance is
 *     visible. No retries: a slow sample stays slow in the record.
 *   - budget: median < 2500 ms (spec section 10.3).
 *
 * Cholesterol open+validate, UI-observed:
 *   - what is measured: the time the USER perceives between "the file was chosen" and "the
 *     validation results are on screen" — from the file input's `change` event (a capture-phase
 *     listener installed in the page, which fires before the app's React-delegated handler) to
 *     the moment the status bar's issue count first renders. The automatic validation's debounce
 *     (400 ms by default) is INSIDE the window on purpose: it is part of what the user waits for.
 *   - fixture: `web/public/examples/cholesterol_metabolism_and_atherosclerosis.xml` (~320 KB,
 *     300 issues — the library's own reference model).
 *   - warmup: 1 full open+validate cycle discarded; samples: 3, each a fresh context with a
 *     fresh page load (the document state resets; the cache does not carry across contexts).
 *   - the gate checks the MEDIAN; every sample is printed with min/max.
 *   - budget: median < 1000 ms (spec section 10.3).
 *
 * ENVIRONMENT SENSITIVITY: both budgets are hardware-sensitive (the spec's own §2 numbers were
 * taken on different hardware). The script prints the measured values; `docs/PROGRESS.md` records
 * this machine's figures and the headroom. If a budget is exceeded the gate FAILS and reports —
 * the thresholds are never loosened silently (the honesty rule of section 10.3 and of every
 * earlier budget task); a machine that cannot meet them gets its variance recorded in the TASK-LOG
 * instead.
 *
 * Usage: `node scripts/check-perf-budgets.mjs` from the repository root, AFTER `npm run build`
 * in `web/` (verify.sh orders it that way). Exit code 0 = both budgets met.
 */

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = resolve(REPO_ROOT, 'web');
const DIST = resolve(WEB, 'dist');
const CHOLESTEROL = resolve(
  WEB,
  'public/examples/cholesterol_metabolism_and_atherosclerosis.xml',
);

const { chromium } = createRequire(resolve(WEB, 'package.json'))('playwright-core');

const PORT = 4187;
const BASE_URL = `http://127.0.0.1:${PORT}/`;

const TTI_BUDGET_MS = 2500;
const TTI_WARMUPS = 2;
const TTI_SAMPLES = 5;

const FIXTURE_BUDGET_MS = 1000;
const FIXTURE_WARMUPS = 1;
const FIXTURE_SAMPLES = 3;

function fail(message) {
  console.error(`FAIL ${message}`);
  process.exit(1);
}

if (!existsSync(resolve(DIST, 'index.html'))) {
  fail(`${DIST}/index.html is missing — run \`npm run build\` in web/ first`);
}
if (!existsSync(CHOLESTEROL)) {
  fail(`the fixture is missing: ${CHOLESTEROL}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer() {
  // Server startup waiting (NOT a measurement retry): poll until the preview answers, at most
  // 30 s. This is infrastructure readiness, not a second chance for a slow number.
  const deadline = Date.now() + 30_000;
  for (;;) {
    try {
      const response = await fetch(BASE_URL);
      if (response.ok) {
        return;
      }
    } catch {
      // not up yet
    }
    if (Date.now() > deadline) {
      fail(`the preview server did not answer on ${BASE_URL} within 30 s`);
    }
    await sleep(200);
  }
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Waits until the worker status chip reads "worker ready" (the app's own honesty signal). */
async function waitForWorkerReady(page) {
  await page.waitForFunction(
    () => {
      const chip = document.querySelector('[data-testid="worker-status"]');
      return chip !== null && chip.textContent !== null && chip.textContent.includes('ready');
    },
    null,
    { timeout: 30_000 },
  );
}

async function main() {
  // Spawn the vite binary DIRECTLY (not through `npx`): the script must be able to kill the
  // server it started — an `npx` wrapper can orphan its child, and an orphan holding the stdio
  // pipes keeps this process alive after the measurement is done.
  const viteBin = resolve(WEB, 'node_modules/.bin/vite');
  const preview = spawn(
    process.execPath,
    [viteBin, 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'],
    { cwd: WEB, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let browser;
  try {
    await waitForServer();
    browser = await chromium.launch();

    /* ---- TTI: cold load from the local server -------------------------------------------- */
    const ttiSamples = [];
    for (let index = 0; index < TTI_WARMUPS + TTI_SAMPLES; index += 1) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(BASE_URL, { waitUntil: 'commit' });
      await waitForWorkerReady(page);
      // The clock's zero IS the navigation start (timeOrigin); performance.now() at the moment
      // the chip reads ready is the UI-observed time-to-interactive (± one polling frame).
      const tti = await page.evaluate(() => performance.now());
      if (index >= TTI_WARMUPS) {
        ttiSamples.push(tti);
      }
      await context.close();
    }
    const ttiMedian = median(ttiSamples);

    /* ---- Cholesterol open+validate, UI-observed ------------------------------------------ */
    const fixtureSamples = [];
    for (let index = 0; index < FIXTURE_WARMUPS + FIXTURE_SAMPLES; index += 1) {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(BASE_URL, { waitUntil: 'commit' });
      await waitForWorkerReady(page);
      // The capture-phase listener fires BEFORE the app's React-delegated change handler: the
      // clock starts at the user action, not after the app's own bookkeeping.
      await page.evaluate(() => {
        const input = document.querySelector('[data-testid="file-input"]');
        if (input === null) {
          throw new Error('the file input is missing');
        }
        input.addEventListener(
          'change',
          () => {
            (window).__c9aStart = performance.now();
          },
          true,
        );
      });
      await page.setInputFiles('[data-testid="file-input"]', CHOLESTEROL);
      // The end of the window: the status bar's issue count renders (the automatic validation
      // has landed — its debounce is inside the measured window on purpose).
      await page.waitForFunction(
        () => {
          const count = document.querySelector('[data-testid="status-issue-count"]');
          if (count !== null && count.textContent !== null && count.textContent.includes('issues')) {
            (window).__c9aEnd = performance.now();
            return true;
          }
          return false;
        },
        null,
        { timeout: 60_000 },
      );
      const elapsed = await page.evaluate(() => (window).__c9aEnd - (window).__c9aStart);
      if (index >= FIXTURE_WARMUPS) {
        fixtureSamples.push(elapsed);
      }
      await context.close();
    }
    const fixtureMedian = median(fixtureSamples);

    /* ---- The report ------------------------------------------------------------------------ */
    const fmt = (values) =>
      values.map((value) => value.toFixed(0)).join(', ');
    console.log('');
    console.log('  TIMING BUDGETS (spec section 10.3; methodology in docs/ARCHITECTURE.md)');
    console.log('');
    console.log(
      `  TTI, cold (median of ${TTI_SAMPLES} fresh-context samples after ${TTI_WARMUPS} warmups):`,
    );
    console.log(`      samples: ${fmt(ttiSamples)} ms`);
    console.log(
      `      median ${ttiMedian.toFixed(0)} ms  (min ${Math.min(...ttiSamples).toFixed(0)}, max ${Math.max(...ttiSamples).toFixed(0)})`,
    );
    const ttiOk = ttiMedian < TTI_BUDGET_MS;
    console.log(
      `      budget ${TTI_BUDGET_MS} ms — ${ttiOk ? 'PASS' : 'FAIL'} (median)`,
    );
    console.log('');
    console.log(
      `  Cholesterol open+validate, UI-observed (median of ${FIXTURE_SAMPLES} samples after ${FIXTURE_WARMUPS} warmup):`,
    );
    console.log(`      samples: ${fmt(fixtureSamples)} ms`);
    console.log(
      `      median ${fixtureMedian.toFixed(0)} ms  (min ${Math.min(...fixtureSamples).toFixed(0)}, max ${Math.max(...fixtureSamples).toFixed(0)})`,
    );
    const fixtureOk = fixtureMedian < FIXTURE_BUDGET_MS;
    console.log(
      `      budget ${FIXTURE_BUDGET_MS} ms — ${fixtureOk ? 'PASS' : 'FAIL'} (median)`,
    );
    console.log('');

    if (!ttiOk || !fixtureOk) {
      process.exitCode = 1;
      console.error('FAIL one or more timing budgets exceeded (the numbers above are the record)');
    }
  } finally {
    if (browser !== undefined) {
      await browser.close().catch(() => {});
    }
    // Kill the server we started and do NOT wait on it: a lingering child holding the stdio
    // pipes would keep this process alive. The explicit exit makes the gate deterministic.
    preview.kill('SIGKILL');
  }
}

await main().catch((error) => {
  console.error(error);
  process.exit(1);
});
// The exit code was set above when a budget failed; make sure a clean run ends 0 and a failed
// measurement never hangs on a lingering handle.
process.exit(process.exitCode ?? 0);