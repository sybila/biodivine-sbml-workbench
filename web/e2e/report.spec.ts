/**
 * The self-contained HTML model report e2e suite (task C10.3.2 acceptance; workbench spec
 * section 8 F-SAVE P2, decision D67).
 *
 * The load-bearing assertions, per the advisor's conditions:
 *
 *  - **self-containedness, specifically** — the downloaded file is parsed and asserted to carry
 *    no loadable external reference: no `<script>`/`<link>`/`<iframe>`/`<object>`/`<embed>`
 *    element, no `src`/`srcset`/`poster`/`background`/`data` attribute on ANY tag, no event-
 *    handler attribute, no CSS `url()`/`@import`, and every `href` sits on an `<a>` anchor (an
 *    anchor navigates only when clicked; it loads nothing). The file is then LOADED from disk
 *    (`file://`) in a second page: no script element runs, `window.__reportXss` stays undefined,
 *    and the hostile payload is present only as escaped TEXT;
 *  - **escaping, end to end** — the hostile fixture (`report_hostile_selfauthored.xml`: hostile
 *    ids/names, hostile annotation URIs and creator text, malicious notes) shows its payload
 *    only in escaped form in the file, and inert in the loaded page;
 *  - **honest copy** — a document the validator finds nothing on says "No issues found by the
 *    checks this library implements." (a fresh blank model), never "valid"; a document WITH
 *    issues carries the issue table and the coverage note;
 *  - **the export machinery** — the report goes through the existing download path (the Export
 *    menu item, the anchor download of `lib/download.ts`), with the report file name.
 *
 * Every test also asserts ZERO console errors (the strict pattern of `inspectSweep.spec.ts`).
 */

import { test, expect, type Page, type Download } from '@playwright/test';
import { copyFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('./fixtures', import.meta.url));
const TEST_RESULTS = fileURLToPath(new URL('../test-results', import.meta.url));

function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

async function openViaPicker(page: Page, path: string): Promise<void> {
  await page.getByTestId('file-input').setInputFiles(path);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
}

/** Waits for the automatic validation (debounced 400 ms, spec section 8 F-VALIDATE) to have
 *  produced its results, so the export reads the settled issue list — the status bar's summary
 *  is the app's own "validation answered" signal. */
async function waitValidationSettled(page: Page, text: string): Promise<void> {
  await expect(page.getByTestId('status-issue-summary')).toContainText(text, {
    timeout: 20_000,
  });
}

/** Triggers the report export through the Export menu and returns the download + its text. */
async function exportReport(page: Page): Promise<{ download: Download; text: string }> {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    (async () => {
      await page.getByTestId('export-menu').click();
      await page.getByTestId('export-html-report').click();
    })(),
  ]);
  const path = await download.path();
  expect(path, 'the download must be readable').not.toBeNull();
  return { download, text: readFileSync(path as string, 'utf8') };
}

/** The self-containedness assertions on the report's TEXT (the advisor's "specific" condition).
 *  Model-sourced strings are escaped, so a raw `<` or a raw `="` can only come from generated
 *  markup — which is exactly what this checks tag by tag. */
function assertSelfContained(html: string): void {
  const lower = html.toLowerCase();
  // No executable or linkable elements at all — the report carries NO JavaScript (decision D67).
  expect(lower).not.toContain('<script');
  expect(lower).not.toContain('<link');
  expect(lower).not.toContain('<iframe');
  expect(lower).not.toContain('<object');
  expect(lower).not.toContain('<embed');
  // No CSS that could load a resource.
  expect(lower).not.toContain('url(');
  expect(lower).not.toContain('@import');
  expect(lower).not.toContain('srcset');
  // Walk the REAL tags (escaped model text carries no raw `<`, so every match is generated
  // markup or sanitised-note output): no loadable attribute, no event handler, and every href
  // sits on an anchor.
  const tags = html.match(/<[a-zA-Z][^>]*>/g) ?? [];
  expect(tags.length).toBeGreaterThan(0);
  for (const tag of tags) {
    expect(tag).not.toMatch(
      /\s(src|srcset|poster|background|data|action|formaction|ping|longdesc|codebase)\s*=/i,
    );
    expect(tag).not.toMatch(/\son[a-z]+\s*=/i);
    if (/\shref\s*=/i.test(tag)) {
      expect(tag, `href outside an anchor: ${tag}`).toMatch(/^<a[\s>]/i);
    }
  }
  // It IS a complete HTML document.
  expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
  expect(html).toContain('<meta charset="utf-8">');
}

test.describe('F-SAVE P2: the self-contained HTML model report (task C10.3.2)', () => {
  test('the hostile fixture exports a self-contained file whose payloads appear only escaped', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openViaPicker(page, resolve(FIXTURES, 'report_hostile_selfauthored.xml'));
    // The fixture validates with 10 issues; wait for the settled list before exporting.
    await waitValidationSettled(page, 'found by the checks');

    const { download, text } = await exportReport(page);
    expect(download.suggestedFilename()).toMatch(
      /^report_hostile_selfauthored-report-rev\d+\.html$/,
    );

    // 1. Self-containedness (the specific parse-and-assert condition).
    assertSelfContained(text);

    // 2. The hostile payloads appear ONLY in escaped form.
    expect(text).not.toContain('<script>alert(1)</script>');
    expect(text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(text).toContain('&lt;iframe');
    expect(text).toContain('&lt;img src=x onerror=alert(1)&gt;');
    // The malicious notes were SANITISED (decision D67): the payload is gone, the content stays.
    // (`onerror` DOES appear elsewhere — as ESCAPED text of the hostile dc:creator — which is
    // inert; the tag walk above is what proves no event-handler ATTRIBUTE survives anywhere.)
    expect(text.toLowerCase()).not.toContain('__reportxss');
    expect(text).toContain('<b>bold</b>');

    // 3. Honest copy: the fixture validates with issues — the report says what it found and
    //    carries the coverage note; it never claims the model "is valid".
    expect(text).toContain('Validation found');
    expect(text).toContain('NOT checked');
    expect(text).not.toMatch(/\bis valid\b/i);

    // 4. Loaded from disk, the file is inert: no script runs, the payload is text only.
    //    (`download.path()` hands back an extension-less artifact file — Chromium would render
    //    that as text/plain; copy it to a `.html` name so the browser parses it as HTML.)
    const path = await download.path();
    const localCopy = resolve(TEST_RESULTS, `report-hostile-${Date.now()}.html`);
    copyFileSync(path as string, localCopy);
    const viewer = await page.context().newPage();
    const viewerErrors = collectErrors(viewer);
    await viewer.goto(`file://${localCopy}`);
    expect(await viewer.evaluate(() => document.contentType)).toBe('text/html');
    const fired = await viewer.evaluate(
      () => (window as unknown as { __reportXss?: number }).__reportXss,
    );
    expect(fired).toBeUndefined();
    const dom = await viewer.evaluate(() => ({
      scripts: document.querySelectorAll('script').length,
      links: document.querySelectorAll('link').length,
      imgs: document.querySelectorAll('img[src]').length,
      text: document.body.textContent ?? '',
    }));
    expect(dom.scripts).toBe(0);
    expect(dom.links).toBe(0);
    expect(dom.imgs).toBe(0);
    // The hostile id is present as LITERAL TEXT (escaped in the source, inert in the DOM).
    expect(dom.text).toContain('<script>alert(1)</script>');
    expect(viewerErrors).toEqual([]);
    await viewer.close();
    expect(errors).toEqual([]);
  });

  test('a fresh blank model reports the honest clean bill', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page.getByTestId('file-menu').click();
    await page.getByTestId('new-document').click();
    await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
    // The blank model validates cleanly — wait for the settled clean bill before exporting.
    await waitValidationSettled(page, 'No issues found by the checks');

    const { download, text } = await exportReport(page);
    expect(download.suggestedFilename()).toMatch(/^document-report-rev\d+\.html$/);
    assertSelfContained(text);
    // The honest copy rail (spec sections 10.3 and 8 F-VALIDATE): never "valid".
    expect(text).toContain('No issues found by the checks this library implements.');
    expect(text).not.toMatch(/\bis valid\b/i);
    // The blank model's own facts: one compartment, level 3.
    expect(text).toContain('compartment');
    expect(text).toContain('<td>1</td>');
    expect(errors).toEqual([]);
  });
});
