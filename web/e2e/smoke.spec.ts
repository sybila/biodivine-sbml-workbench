/**
 * The smoke e2e test: the app loads from `vite preview`, a bundled example
 * opens through the worker, the summary (level, version, model id) and the issue count arrive
 * over the protocol, and **the main thread never instantiates wasm** — the hook installed by
 * `addInitScript` runs in the page's main world only, so a zero-length record proves the wasm
 * module loaded inside the worker.
 *
 * The pinned counts: the cholesterol fixture reports 300 issues (150 error, 150 info) with the
 * library version the crate depends on, reproduced both in Node against the built cdylib and
 * natively by the library's own tests.
 */

import { test, expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    /** The main-thread `WebAssembly` instantiation records. */
    __wasmInstantiations?: { name: string; at: number }[];
  }
}

/** Hooks the three `WebAssembly` entry points on the main thread and records every call. Runs
 *  before any page script (`addInitScript`), inside the page's main world — worker code has its
 *  own global and is not affected, which is exactly the distinction the test needs. */
const WASM_MAIN_THREAD_GUARD = () => {
  const scope = window as unknown as {
    __wasmInstantiations: { name: string; at: number }[];
  };
  scope.__wasmInstantiations = [];
  for (const name of ['instantiate', 'compile', 'instantiateStreaming'] as const) {
    const original = WebAssembly[name];
    Object.defineProperty(WebAssembly, name, {
      configurable: true,
      writable: true,
      value: (...args: unknown[]) => {
        scope.__wasmInstantiations.push({ name, at: Date.now() });
        return (original as (...a: unknown[]) => unknown).apply(WebAssembly, args);
      },
    });
  }
};

async function mainThreadInstantiations(page: Page): Promise<number> {
  return page.evaluate(() => window.__wasmInstantiations?.length ?? -1);
}

test('opens the cholesterol example through the worker and keeps wasm off the main thread', async ({
  page,
}) => {
  await page.addInitScript(WASM_MAIN_THREAD_GUARD);
  await page.goto('/');

  // The supervisor brought the worker up.
  await expect(page.getByTestId('worker-status')).toContainText('worker ready');

  // Open the bundled example through the gallery, which lives behind the File menu.
  await page.getByTestId('file-menu').click();
  await page.getByTestId('examples-toggle').click();
  await page.getByTestId('example-cholesterol_metabolism_and_atherosclerosis').click();

  // The summary arrived over the worker protocol.
  await expect(page.getByTestId('summary-level')).toHaveText('Level 3 version 2');
  await expect(page.getByTestId('summary-model-id')).toHaveText(
    'McAuley2012___Whole_body_Cholesterol_Metabolism',
  );
  await expect(page.getByTestId('summary-model-name')).toContainText('Davies2023');

  // Validation ran automatically and its results arrived over the protocol: 300 issues, with the
  // severity split the library reports natively.
  await expect(page.getByTestId('issue-count')).toContainText('300 issues');
  await expect(page.getByTestId('issue-count')).toContainText('150 error');
  await expect(page.getByTestId('issue-count')).toContainText('150 info');

  // The document declares no packages; the overview says so honestly.
  await expect(page.getByText('none declared')).toBeVisible();

  // And the main thread never instantiated wasm: the module loaded inside the worker.
  expect(await mainThreadInstantiations(page)).toBe(0);
});

test('creates the blank Level 3 Version 2 document with no issues', async ({ page }) => {
  await page.addInitScript(WASM_MAIN_THREAD_GUARD);
  await page.goto('/');
  await page.getByTestId('file-menu').click();
  await page.getByTestId('new-document').click();

  await expect(page.getByTestId('summary-level')).toHaveText('Level 3 version 2');
  // New opens a blank L3V2 document the app can actually work in: the model and one compartment
  // are there, and the checks this library implements find no issues. (The binding layer's bare
  // `createBlank` — the empty root — is what the library exposes; the workbench's helper builds
  // on it.)
  await expect(page.getByTestId('summary-model-id')).toHaveText('model_1');
  await expect(page.getByTestId('issue-count')).toContainText(
    'No issues found by the checks this library implements.',
  );
  expect(await mainThreadInstantiations(page)).toBe(0);
});

test('a malformed document shows the parser error instead of crashing', async ({ page }) => {
  // Serve malformed XML in place of the cholesterol example: the fetch succeeds, the worker's
  // parse fails, and the typed `parseError` reaches the error dialog: a document that is not
  // well-formed XML shows the parser error message, not a crash.
  await page.route('**/examples/cholesterol_metabolism_and_atherosclerosis.xml', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/xml',
      body: '<sbml level="3" version="2"><model id="broken">',
    }),
  );
  await page.goto('/');
  await page.getByTestId('file-menu').click();
  await page.getByTestId('examples-toggle').click();
  await page.getByTestId('example-cholesterol_metabolism_and_atherosclerosis').click();

  // The parser-error dialog: the typed kind, and the parser's own
  // message verbatim.
  await expect(page.getByTestId('error-dialog')).toBeVisible();
  await expect(page.getByTestId('action-error')).toContainText('parseError');
  await expect(page.getByTestId('action-error-message')).toContainText('never closed');
  // The worker survived a broken document: it is still ready for the next request.
  await expect(page.getByTestId('worker-status')).toContainText('worker ready');
  // And no document state was invented.
  await expect(page.getByTestId('summary-level')).toHaveCount(0);
});
