#!/usr/bin/env node
/**
 * Captures the app's screenshots into `docs/screenshots/` (task C1A acceptance: "light and dark
 * mode screenshots of the shell exist in `docs/screenshots/`"). Task C9's milestone report will
 * refresh them; this script exists so the shots are reproducible, not hand-made.
 *
 *     node scripts/take-screenshots.mjs            # from the repository root
 *
 * It builds nothing: run `scripts/build-wasm.sh` and `npm run build` in `web/` first (the gates
 * order it that way), then this script serves `web/dist` with `vite preview` and drives it with
 * the pinned Playwright Chromium.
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

try {
  await waitUntilUp();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  // 1. the welcome view, light (the theme starts at `system`; the CI-style default here is the
  //    OS preference, which in this container is light — the toggle pins it explicitly anyway).
  await page.goto(URL);
  await page.getByTestId('theme-toggle').click(); // system -> light
  await page.waitForSelector('[data-testid="welcome-examples"]');
  await page.screenshot({ path: resolve(SHOTS, 'welcome-light.png'), fullPage: false });

  // 2. the opened model (overview + navigator + inspector), light.
  await page.getByTestId('file-menu').click();
  await page.getByTestId('examples-toggle').click();
  await page.getByTestId('example-Mukandavire2020').click();
  await page.waitForSelector('[data-testid="overview-count-species"]', { timeout: 20_000 });
  await page.waitForTimeout(300); // let the fonts and the notes settle
  await page.screenshot({ path: resolve(SHOTS, 'overview-light.png'), fullPage: false });

  // 3. the same state, dark (system -> light -> dark: two clicks from the initial state; the
  //    button cycles system, light, dark).
  await page.getByTestId('theme-toggle').click(); // light -> dark
  await page.waitForTimeout(200);
  await page.screenshot({ path: resolve(SHOTS, 'overview-dark.png'), fullPage: false });

  // 4. the navigator with the search open (dark), so the search UI is on record too.
  await page.getByTestId('object-search').fill('COPASI');
  await page.waitForSelector('[data-testid="search-result"]');
  await page.screenshot({ path: resolve(SHOTS, 'navigator-search-dark.png'), fullPage: false });

  await browser.close();
  console.log(`screenshots written to ${SHOTS}`);
} finally {
  try {
    process.kill(-preview.pid);
  } catch {
    // already gone
  }
}

/** A no-op assertion helper kept so the flow above reads like the e2e tests. */
function expect_(locator, _value) {
  return Boolean(locator);
}