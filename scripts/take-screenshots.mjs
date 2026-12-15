#!/usr/bin/env node
/**
 * Captures the app's screenshots into `docs/screenshots/`, reproducibly (task C1A introduced the
 * script; the M1 milestone report — SPEC §9.4 — extended it to the ten required shots: five
 * views × light and dark).
 *
 *     node scripts/take-screenshots.mjs            # from the repository root
 *
 * It builds nothing: run `scripts/build-wasm.sh` and `npm run build` in `web/` first (the gates
 * order it that way), then this script serves `web/dist` with `vite preview` and drives it with
 * the pinned Playwright Chromium.
 *
 * The ten milestone shots:
 *
 *   overview-light/dark        — the F-OVERVIEW dashboard of the cholesterol model;
 *   table-light/dark           — the F-TABLES reactions table (equation + rate-law columns);
 *   inspector-light/dark       — the F-INSPECT form of an object with a formula AND notes
 *                                (the self-authored fixture; no bundled model has that shape);
 *   issues-light/dark          — the F-VALIDATE issues drawer over the cholesterol model;
 *   network-state-light/dark   — the HONEST pre-C7 state: the main area where the network view
 *                                (task C7, P1) would live, shown on Mukandavire2020 — the model
 *                                that declares the layout package and would drive "Use model
 *                                layout". No placeholder view was built for this shot; the
 *                                overview IS the current state, and the milestone report labels
 *                                the shot accordingly.
 *
 * Plus two extras kept from C1A: welcome-light (the landing state) and navigator-search-dark.
 */

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = resolve(REPO_ROOT, 'web');
// playwright-core lives in `web/node_modules` (the pinned @playwright/test dependency); resolve
// it from there so the script runs from the repository root.
const { chromium } = createRequire(resolve(WEB, 'package.json'))('playwright-core');
const SHOTS = resolve(REPO_ROOT, 'docs/screenshots');
const INSPECTOR_FIXTURE = resolve(
  WEB,
  'e2e/fixtures/inspector_notes_math_selfauthored.xml',
);
const PORT = 4180;
const URL = `http://127.0.0.1:${PORT}/`;

mkdirSync(SHOTS, { recursive: true });

const preview = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
  cwd: WEB,
  stdio: 'ignore',
  detached: true,
});

async function waitUntilUp(tries = 30) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const response = await fetch(URL);
      if (response.ok) {
        return;
      }
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('vite preview did not come up');
}

/** Opens the File menu → Examples and clicks the named bundled example. */
async function openExample(page, file) {
  await page.getByTestId('file-menu').click();
  await page.getByTestId('examples-toggle').click();
  await page.getByTestId(`example-${file.replace(/\.xml$/, '')}`).click();
  await page.waitForSelector('[data-testid="summary-level"]', { timeout: 20_000 });
}

/** Opens a file from disk through the file picker (the F-OPEN file-picker path). */
async function openFileFromDisk(page, path) {
  await page.getByTestId('file-input').setInputFiles(path);
  await page.waitForSelector('[data-testid="summary-level"]', { timeout: 20_000 });
}

/** Navigates to a component group's table and waits for it to settle (the virtualised table
 *  renders no rows until its scroll element is measured — wait for a row, not just for loading). */
async function openGroupTable(page, groupJs) {
  await page.getByTestId(`group-${groupJs}`).click();
  await page.waitForSelector('[data-testid="group-table"]', { timeout: 20_000 });
  await page.waitForSelector('[data-testid="table-row"]', { timeout: 20_000 });
}

/** Selects the inspector's first maths field (the `<details>` start closed) and waits for the
 *  field to render. */
async function openFirstMathField(page) {
  const summary = page.locator('details:has([data-testid^="math-field-"]) summary').first();
  await summary.click();
  await page.waitForSelector('[data-testid="math-rendered"], [data-testid="math-fallback"], [data-testid="math-error"]', {
    timeout: 20_000,
  });
}

async function shoot(page, name) {
  await page.screenshot({ path: resolve(SHOTS, `${name}.png`), fullPage: false });
  console.log(`  ${name}.png`);
}

try {
  await waitUntilUp();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  // --- light phase ----------------------------------------------------------------------------
  // The theme starts at `system`; one click pins it to light (the button cycles system → light →
  // dark, and the container's OS preference is not what the shots should depend on).
  await page.goto(URL);
  await page.getByTestId('theme-toggle').click(); // system -> light
  await page.waitForSelector('[data-testid="welcome-examples"]');
  await shoot(page, 'welcome-light'); // (extra, kept from C1A)

  // Overview (cholesterol — the model the whole M1 record is built on).
  await openExample(page, 'cholesterol_metabolism_and_atherosclerosis.xml');
  await page.waitForSelector('[data-testid="overview-count-species"]', { timeout: 20_000 });
  await page.waitForTimeout(300); // let the fonts and the notes settle
  await shoot(page, 'overview-light');

  // Reactions table (equation + rate-law columns visible).
  await openGroupTable(page, 'reactions');
  await shoot(page, 'table-light');

  // Issues drawer (the status bar's toggle; the drawer opens in flow — decision D17).
  await page.getByTestId('issues-toggle').click();
  await page.waitForSelector('[data-testid="issues-panel"]');
  await page.waitForTimeout(300);
  await shoot(page, 'issues-light');
  await page.getByTestId('issues-toggle').click(); // close again for the next state
  await page.waitForSelector('[data-testid="issues-panel"]', { state: 'detached' }).catch(() => {});

  // Inspector: an object with a formula AND notes (the self-authored fixture — no bundled model
  // has that shape; see web/e2e/fixtures/README.md).
  await openFileFromDisk(page, INSPECTOR_FIXTURE);
  await openGroupTable(page, 'reactions');
  await page.locator('[data-testid="table-row"]').first().click();
  await page.waitForSelector('[data-testid="inspector-form"]');
  await openFirstMathField(page);
  await shoot(page, 'inspector-light');

  // Network-state: the honest pre-C7 state of the main area, on the model that declares layout.
  await openExample(page, 'Mukandavire2020.xml');
  await page.waitForSelector('[data-testid="overview-count-species"]', { timeout: 20_000 });
  await page.waitForTimeout(300);
  await shoot(page, 'network-state-light');

  // --- dark phase -----------------------------------------------------------------------------
  await page.getByTestId('theme-toggle').click(); // light -> dark
  await page.waitForTimeout(200);

  await openExample(page, 'cholesterol_metabolism_and_atherosclerosis.xml');
  await page.waitForSelector('[data-testid="overview-count-species"]', { timeout: 20_000 });
  await page.waitForTimeout(300);
  await shoot(page, 'overview-dark');

  await openGroupTable(page, 'reactions');
  await shoot(page, 'table-dark');

  await page.getByTestId('issues-toggle').click();
  await page.waitForSelector('[data-testid="issues-panel"]');
  await page.waitForTimeout(300);
  await shoot(page, 'issues-dark');
  await page.getByTestId('issues-toggle').click();
  await page.waitForSelector('[data-testid="issues-panel"]', { state: 'detached' }).catch(() => {});

  await openFileFromDisk(page, INSPECTOR_FIXTURE);
  await openGroupTable(page, 'reactions');
  await page.locator('[data-testid="table-row"]').first().click();
  await page.waitForSelector('[data-testid="inspector-form"]');
  await openFirstMathField(page);
  await shoot(page, 'inspector-dark');

  await openExample(page, 'Mukandavire2020.xml');
  await page.waitForSelector('[data-testid="overview-count-species"]', { timeout: 20_000 });
  await page.waitForTimeout(300);
  await shoot(page, 'network-state-dark');

  // (extra, kept from C1A) the navigator with the search open (dark), over cholesterol's
  // COPASI metaids.
  await openExample(page, 'cholesterol_metabolism_and_atherosclerosis.xml');
  await page.waitForSelector('[data-testid="overview-count-species"]', { timeout: 20_000 });
  await page.getByTestId('object-search').fill('COPASI');
  await page.waitForSelector('[data-testid="search-result"]');
  await shoot(page, 'navigator-search-dark');

  await browser.close();
  console.log(`screenshots written to ${SHOTS}`);
} finally {
  try {
    process.kill(-preview.pid);
  } catch {
    // already gone
  }
}