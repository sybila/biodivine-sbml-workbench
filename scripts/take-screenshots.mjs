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
 *
 * The M2 milestone shots (task GM2 — the editor milestone, SPEC §9.4), light and dark:
 *
 *   formula-editor-light/dark   — the inspector of cholesterol's reaction_1 with the C5 infix
 *                                 formula editor OPEN (CodeMirror, the stored `k1 * species_1`,
 *                                 the "parses" status and the live preview);
 *   save-notice-light/dark      — the F-SAVE first-save formatting notice (File → Save);
 *   export-menu-light/dark      — the single Export menu over cholesterol (the validation-report
 *                                 items enabled by the model's 300 issues).
 *
 * The C9 shots (task C9 — persistence and settings), light and dark:
 *
 *   settings-light/dark         — the F-SETTINGS dialog: theme, labels, validation, debounce,
 *                                 currency list and clearing local data;
 *   restore-prompt-light/dark   — the F-PERSIST restore offer over a seeded autosave record
 *                                 (the real fixture text, so name/size/date are genuine).
 *
 * The M3 milestone shots (task GM3 — the showcase milestone, SPEC §9.4), light and dark. These
 * fill the coverage gaps the C9 refresh left (its set predated the C7/C8 views' dedicated shots;
 * `network-state-*` stays as the historical pre-C7 record referenced by the M1/M2 reports):
 *
 *   network-light/dark          — the F-NET reaction network (C7) over the library's
 *                                 layout_example fixture copy, with "Use model layout" on
 *                                 (all 12 nodes at their stored glyph positions — the
 *                                 deterministic placement; the plain fcose path drifts across
 *                                 runs despite its seed, measured at GM3);
 *   layout-light/dark           — the F-PKG layout drawing (C7) over the library's
 *                                 layout_example fixture copy (the faithful stored-glyph render);
 *   packageview-light/dark      — the F-PKG qual dedicated view (C8 part 1) over the library's
 *                                 basic qual fixture (the regulatory graph, the levels and the
 *                                 math-rendered function terms).
 */

import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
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

/** Pins the theme through the toggle (the button cycles system → light → dark) and verifies the
 *  document's `data-theme` attribute — the shots must not depend on the OS preference. */
async function setTheme(page, name) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    if (current === name) {
      return;
    }
    await page.getByTestId('theme-toggle').click();
    await page.waitForTimeout(150);
  }
  throw new Error(`could not pin the theme to ${name}`);
}

/** Waits until the automatic validation of the OPEN document has landed (the store resets
 *  `issues` to null on open, so the settled text can only come from THIS document's results).
 *  Without it the navigator/table issue badges race the 400 ms-debounced validation and the
 *  shots of badge-bearing views are not reproducible across runs (observed on table-light at
 *  task GM3 — the deterministic fix of the drift). */
async function waitValidationSettled(page) {
  await page.waitForFunction(
    () => {
      const summary = document.querySelector('[data-testid="status-issue-summary"]');
      if (summary === null) {
        return false;
      }
      return (
        document.querySelector('[data-testid="status-issue-count"]') !== null ||
        /No issues found/.test(summary.textContent ?? '')
      );
    },
    undefined,
    { timeout: 60_000 },
  );
}

/** M2 shot: the inspector of cholesterol's reaction_1 with the C5 formula editor open — the
 *  same driving pattern as `e2e/formulaEditing.spec.ts` test 3 (the object route, the closed
 *  `<details>`, the Infix button), stopping at the fully-open editor: the stored text loaded,
 *  the status reading "parses" (the debounced worker parse answered) and the preview rendered.
 *  The route selection retries: opening a document resets the route to `#/overview` AFTER its
 *  await resolves (the store's history-replace), which can bounce an earlier hash assignment —
 *  re-assigning after the reset lands on the object route. */
async function shootFormulaEditor(page, name) {
  const details = page.getByTestId('inspector-math-kineticLaw.math');
  let opened = false;
  for (let attempt = 0; attempt < 4 && !opened; attempt += 1) {
    await page.evaluate(() => {
      window.location.hash = '#/object/reaction/reaction_1';
    });
    try {
      await details.waitFor({ timeout: 10_000 });
      opened = true;
    } catch {
      await page.waitForTimeout(500); // bounced by a document-open route reset; retry
    }
  }
  if (!opened) {
    throw new Error('the reaction_1 kinetic-law field never appeared in the inspector');
  }
  const open = await details.evaluate((node) => node.open);
  if (!open) {
    await details.locator('summary').click();
  }
  await details.getByTestId('math-infix-button').click();
  await page.waitForSelector('[data-testid="formula-editor"] .cm-content', { timeout: 20_000 });
  // The opening text is the A3 verdict's; then the debounced parse must have answered.
  await page.waitForFunction(
    () => document.querySelector('[data-testid="formula-editor"] .cm-content')?.textContent?.includes('k1 * species_1'),
    undefined,
    { timeout: 20_000 },
  );
  await page.waitForFunction(
    () => /parses/.test(document.querySelector('[data-testid="formula-status"]')?.textContent ?? ''),
    undefined,
    { timeout: 20_000 },
  );
  // The live typeset preview must be rendered in the shot (the C3 renderer's output).
  await page.waitForSelector('[data-testid="formula-preview"] math, [data-testid="formula-preview"] svg, [data-testid="formula-preview-note"]', {
    timeout: 10_000,
  });
  await page.waitForTimeout(300); // let the fonts and the preview settle
  await shoot(page, name);
  // Close the editor so the next shot starts from a clean inspector.
  await details.getByTestId('formula-cancel').click();
  await page.waitForSelector('[data-testid="formula-editor"]', { state: 'detached', timeout: 10_000 });
}

/** M2 shot: the F-SAVE first-save formatting notice (File → Save; the notice shows before the
 *  first save of the tab session — the CANCEL keeps the flag unset, so every phase sees it). */
async function shootSaveNotice(page, name) {
  await page.getByTestId('file-menu').click();
  await page.getByTestId('save-document').click();
  await page.waitForSelector('[data-testid="save-notice-dialog"]', { timeout: 10_000 });
  await page.waitForTimeout(300);
  await shoot(page, name);
  await page.getByTestId('save-notice-cancel').click();
  await page.waitForSelector('[data-testid="save-notice-dialog"]', { state: 'detached', timeout: 10_000 });
}

/** M2 shot: the single Export menu over cholesterol — the menu's items render only while it is
 *  open, so: open, wait for the validation-report items to become enabled (the auto-validation
 *  must have landed its 300 issues), shoot the menu's honest enabled/disabled states, close. */
async function shootExportMenu(page, name) {
  await page.getByTestId('export-menu').click();
  await page.waitForSelector('[aria-label="Export menu"]', { timeout: 10_000 });
  await page.waitForFunction(
    () => {
      const button = document.querySelector('[data-testid="export-issues-csv"]');
      return button !== null && !button.disabled;
    },
    undefined,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(300);
  await shoot(page, name);
  await page.getByTestId('export-menu').click(); // toggle closed again
  await page.waitForSelector('[aria-label="Export menu"]', { state: 'detached', timeout: 10_000 });
}

/** Takes a screenshot, retrying until two consecutive captures are pixel-identical (bounded).
 *  The app has a few sub-pixel-varying surfaces (font antialiasing at a couple of pixels, the
 *  CodeMirror caret blink); a single capture is not reproducible across runs without this wait —
 *  measured and fixed at task GM3 (the M2 shots drifted by 2-7 pixels before it). The network
 *  view uses its own longer-stability variant (fcose placement). */
async function shoot(page, name) {
  let previous = await page.screenshot({ fullPage: false });
  for (let round = 0; round < 12; round += 1) {
    await page.waitForTimeout(350);
    const current = await page.screenshot({ fullPage: false });
    if (current.equals(previous)) {
      const { writeFileSync } = await import('node:fs');
      writeFileSync(resolve(SHOTS, `${name}.png`), current);
      console.log(`  ${name}.png`);
      return;
    }
    previous = current;
  }
  // Bounded: write the last capture and say so rather than fail the whole set over a flicker.
  const { writeFileSync } = await import('node:fs');
  writeFileSync(resolve(SHOTS, `${name}.png`), previous);
  console.log(`  ${name}.png (NOT pixel-stable after 12 rounds — written anyway)`);
}

/** C9 shot helper: seeds the autosave record with the REAL fixture text (the same record shape
 *  the app's facade writes), so the restore prompt offers a realistic snapshot — name and size
 *  come from genuine data. `savedAt` is a FIXED timestamp (the dialog renders
 *  `new Date(savedAt).toLocaleString()`, so a `Date.now()` seed made the shot's date text — and
 *  its pixels — differ on every run; observed at task GM3 and pinned here). */
const SEEDED_SAVED_AT = Date.UTC(2026, 11, 15, 9, 30, 0);

async function seedAutosave(page) {
  const snapshot = readFileSync(INSPECTOR_FIXTURE, 'utf8');
  await page.evaluate(
    ({ text, savedAt }) =>
      new Promise((resolvePromise, rejectPromise) => {
        const request = indexedDB.open('sbml-workbench', 1);
        request.onsuccess = () => {
          const database = request.result;
          const transaction = database.transaction('autosave', 'readwrite');
          transaction.objectStore('autosave').put({
            id: 'current',
            value: {
              snapshot: text,
              fileName: 'inspector_notes_math_selfauthored.xml',
              savedAt,
            },
          });
          transaction.oncomplete = () => {
            database.close();
            resolvePromise(null);
          };
          transaction.onerror = () => rejectPromise(transaction.error);
        };
        request.onerror = () => rejectPromise(request.error);
      }),
    { text: snapshot, savedAt: SEEDED_SAVED_AT },
  );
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
  await waitValidationSettled(page); // the badges must be final before the shot (GM3 determinism)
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
  await waitValidationSettled(page);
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

  // --- M2 milestone shots (task GM2): the editor milestone's evidence ---------------------------
  // The document is ALREADY the open cholesterol model (the navigator-search shot above), so the
  // M2 block does NOT reopen it: `openDocument` resets the route to `#/overview` after its await
  // resolves, which races a following hash assignment (the store's history-replace). Clear the
  // search, pin the theme explicitly (the toggle cycles system → light → dark, and the previous
  // phase left it on dark), and drive the three shots on the open document.
  await page.getByTestId('object-search').fill('');
  await setTheme(page, 'light');

  await shootFormulaEditor(page, 'formula-editor-light');
  await shootSaveNotice(page, 'save-notice-light');
  await shootExportMenu(page, 'export-menu-light');

  // Dark phase: the same three shots on the same document and states.
  await setTheme(page, 'dark');
  await page.waitForTimeout(200);
  await shootFormulaEditor(page, 'formula-editor-dark');
  await shootSaveNotice(page, 'save-notice-dark');
  await shootExportMenu(page, 'export-menu-dark');

  // --- C9 shots (task C9): the settings dialog and the restore prompt, light and dark ----------
  // The settings dialog (F-SETTINGS): theme, labels, validation, debounce, currency list and
  // clearing local data — the whole surface in one shot.
  await setTheme(page, 'light');
  await page.getByTestId('settings-button').click();
  await page.waitForSelector('[data-testid="settings-dialog"]');
  await page.waitForTimeout(200);
  await shoot(page, 'settings-light');
  await page.keyboard.press('Escape');
  await page
    .waitForSelector('[data-testid="settings-dialog"]', { state: 'detached' })
    .catch(() => {});

  // The restore prompt (F-PERSIST): the seeded autosave record is offered on the next start.
  await seedAutosave(page);
  await page.reload();
  await page.waitForSelector('[data-testid="restore-prompt-dialog"]', { timeout: 15_000 });
  await page.waitForTimeout(200);
  await shoot(page, 'restore-prompt-light');
  await page.getByTestId('restore-discard').click(); // the record is gone; the dark phase re-seeds
  await page
    .waitForSelector('[data-testid="restore-prompt-dialog"]', { state: 'detached' })
    .catch(() => {});

  // --- C9 part 2 shots (task GC9B): the showcase surfaces, light -------------------------------
  // The About page (F-SHOWCASE): the compiled version (from the build) + the runtime rule-table
  // coverage, both waited for so the shot shows the rendered state, not the loading state.
  await page.evaluate(() => {
    window.location.hash = '#/about';
  });
  await page.waitForSelector('[data-testid="about-rule-coverage"] li', { timeout: 20_000 });
  await page.waitForFunction(
    () => {
      const el = document.querySelector('[data-testid="about-library-version"]');
      return el !== null && /\d+\.\d+\.\d+/.test(el.textContent ?? '');
    },
    { timeout: 20_000 },
  );
  await page.waitForTimeout(200);
  await shoot(page, 'about-light');

  // The API peek (F-SHOWCASE): the inspector's </> toggle over a real object.
  await openFileFromDisk(page, INSPECTOR_FIXTURE);
  await openGroupTable(page, 'reactions');
  await page.locator('[data-testid="table-row"]').first().click();
  await page.waitForSelector('[data-testid="inspector-form"]');
  await page.getByTestId('api-peek-toggle').click();
  await page.waitForSelector('[data-testid="api-peek-rust"]');
  await page.waitForTimeout(200);
  await shoot(page, 'api-peek-light');

  // The repair walkthrough (F-SHOWCASE): the panel over the planted-issues example.
  await openExample(page, 'fix_broken_model_selfauthored.xml');
  await page.waitForSelector('[data-testid="walkthrough-go-20517"]', { timeout: 30_000 });
  await page.waitForTimeout(300);
  await shoot(page, 'walkthrough-light');
  await page.getByTestId('walkthrough-close').click(); // the chip state is not shot

  // The remote-open dialog (F-OPEN P1): the Open URL… form. Opening it makes NO request.
  await page.getByTestId('file-menu').click();
  await page.getByTestId('open-url-item').click();
  await page.waitForSelector('[data-testid="remote-open-dialog"]');
  await page.waitForTimeout(200);
  await shoot(page, 'remote-open-light');
  await page.keyboard.press('Escape');
  await page
    .waitForSelector('[data-testid="remote-open-dialog"]', { state: 'detached' })
    .catch(() => {});

  await setTheme(page, 'dark');
  await page.waitForTimeout(200);
  await page.getByTestId('settings-button').click();
  await page.waitForSelector('[data-testid="settings-dialog"]');
  await page.waitForTimeout(200);
  await shoot(page, 'settings-dark');
  await page.keyboard.press('Escape');
  await page
    .waitForSelector('[data-testid="settings-dialog"]', { state: 'detached' })
    .catch(() => {});

  await seedAutosave(page);
  await page.reload();
  await page.waitForSelector('[data-testid="restore-prompt-dialog"]', { timeout: 15_000 });
  await page.waitForTimeout(200);
  await shoot(page, 'restore-prompt-dark');
  await page.getByTestId('restore-discard').click();
  await page
    .waitForSelector('[data-testid="restore-prompt-dialog"]', { state: 'detached' })
    .catch(() => {});

  // --- C9 part 2 shots (task GC9B, dark): the About page and the walkthrough panel -------------
  await page.evaluate(() => {
    window.location.hash = '#/about';
  });
  await page.waitForSelector('[data-testid="about-rule-coverage"] li', { timeout: 20_000 });
  await page.waitForTimeout(200);
  await shoot(page, 'about-dark');

  await openExample(page, 'fix_broken_model_selfauthored.xml');
  await page.waitForSelector('[data-testid="walkthrough-go-20517"]', { timeout: 30_000 });
  await page.waitForTimeout(300);
  await shoot(page, 'walkthrough-dark');

  // --- M3 milestone shots (task GM3): the network view, the layout drawing and a dedicated
  // package view — the three main-view pairs the C9 refresh left uncovered. All three are driven
  // by NAVIGATOR clicks (the store's `navigate()` is the only route writer, so there is no
  // hash-assignment race with a document-open's route reset — the GM2 lesson), each on the
  // fixture its own e2e suite uses.
  const QUAL_FIXTURE = resolve(WEB, 'e2e/fixtures/qual_basic_example_library.xml');
  const LAYOUT_FIXTURE = resolve(WEB, 'e2e/fixtures/layout_example_library.xml');

  /** The F-NET view on the library's layout fixture, switched to **"Use model layout"**: every
   *  species and reaction node carries a glyph, so all 12 nodes land at their STORED coordinates
   *  — a deterministic placement. (The plain fcose path is NOT pixel-stable across runs despite
   *  its `seed: 42` — measured at task GM3, ~18k pixels of placement drift — and the metabolite
   *  fixture has no layout to place from; the model-layout shot doubles as evidence of the
   *  F-NET feature the spec asks for.) The stability loop still guards the canvas paint. */
  async function shootNetworkView(page, name) {
    await openFileFromDisk(page, LAYOUT_FIXTURE);
    await page.getByTestId('nav-network').click();
    await page.waitForSelector('[data-testid="network-summary"]', { timeout: 30_000 });
    await page.waitForFunction(() => window.sbmlNetworkGraph !== undefined, { timeout: 30_000 });
    await page.getByTestId('layout-model').click();
    await page.waitForSelector('[data-testid="layout-model"][aria-pressed="true"]', {
      timeout: 10_000,
    });
    await page.waitForFunction(
      () =>
        /placed at their stored glyph positions/.test(
          document.querySelector('[data-testid="network-summary"]')?.textContent ?? '',
        ),
      undefined,
      { timeout: 30_000 },
    );
    let previous = await page.screenshot({ fullPage: false });
    for (let round = 0; round < 10; round += 1) {
      await page.waitForTimeout(600);
      const current = await page.screenshot({ fullPage: false });
      if (current.equals(previous)) {
        const { writeFileSync } = await import('node:fs');
        writeFileSync(resolve(SHOTS, `${name}.png`), current);
        console.log(`  ${name}.png`);
        return;
      }
      previous = current;
    }
    throw new Error(`${name}: the network view never reached a stable render`);
  }

  /** The F-PKG layout drawing: the plain-SVG faithful render of the stored glyphs (D37). */
  async function shootLayoutView(page, name) {
    await openFileFromDisk(page, LAYOUT_FIXTURE);
    await page.getByTestId('nav-layout').click();
    await page.waitForSelector('[data-testid="layout-view"]', { timeout: 30_000 });
    await page.waitForSelector(
      '[data-testid="layout-svg-host"] [data-glyph-kind="speciesGlyph"]',
      { timeout: 30_000 },
    );
    await page.waitForTimeout(300);
    await shoot(page, name);
  }

  /** The F-PKG qual dedicated view: the regulatory graph (plain SVG, D39) + the levels + the
   *  math-rendered function terms. */
  async function shootPackageView(page, name) {
    await openFileFromDisk(page, QUAL_FIXTURE);
    await page.getByTestId('nav-qual-view').click();
    await page.waitForSelector('[data-testid="qual-view"]', { timeout: 30_000 });
    await page.waitForSelector('[data-testid="qual-graph"] [data-testid="qual-edge"]', {
      timeout: 30_000,
    });
    await page.waitForTimeout(300);
    await shoot(page, name);
  }

  // Light phase first (the walkthrough block left the theme on dark).
  await setTheme(page, 'light');
  await shootNetworkView(page, 'network-light');
  await shootLayoutView(page, 'layout-light');
  await shootPackageView(page, 'packageview-light');

  await setTheme(page, 'dark');
  await page.waitForTimeout(200);
  await shootNetworkView(page, 'network-dark');
  await shootLayoutView(page, 'layout-dark');
  await shootPackageView(page, 'packageview-dark');

  await browser.close();
  console.log(`screenshots written to ${SHOTS}`);
} finally {
  try {
    process.kill(-preview.pid);
  } catch {
    // already gone
  }
}