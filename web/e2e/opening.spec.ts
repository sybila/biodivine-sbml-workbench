/**
 * The opening e2e suite (task C1A acceptance, workbench spec section 8 F-OPEN): every bundled
 * example opens with no error state; a malformed XML file shows the parser-error dialog with the
 * parser's own location wording; a pasted XML string opens; the file picker, drag-and-drop and
 * the gallery all work; the 20 MB cap is enforced; and a Level 1 document opens with the
 * library's `unmodelled-level` notice prominent.
 *
 * All four open paths of F-OPEN get coverage: the file picker (`setInputFiles` on the hidden
 * input), drag-and-drop (a synthetic `DataTransfer` drop event — headless Chromium supports the
 * constructor), paste (a synthetic `ClipboardEvent`), and the gallery click.
 */

import { test, expect, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXAMPLES } from '../src/lib/examples';

const FIXTURES = fileURLToPath(new URL('fixtures', import.meta.url));

/** Opens the File menu (the gallery lives behind it since C1, spec section 7.1). */
async function openFileMenu(page: Page): Promise<void> {
  await page.getByTestId('file-menu').click();
}

/** A minimal well-formed SBML document the tests paste and drop. */
const PASTED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core" level="3" version="2">
  <model id="pastedModel" name="Pasted by the test">
    <listOfCompartments><compartment id="c1" size="1.0" constant="true"/></listOfCompartments>
  </model>
</sbml>`;

test.describe('F-OPEN: the open paths (spec section 8)', () => {
  test('every bundled example opens with no error state', async ({ page }) => {
    // The UI-side half of the M1 open-everything sweep (docs/m1-sweep-results.md): the gallery
    // sweep runs in the real app, so it carries the strict console-error assertion — any console
    // error (including a React warning) or page error fails the sweep. The Node-side half (every
    // `test-inputs/` fixture through `DocumentSession`) is `tests/openEverythingSweep.test.ts`.
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') {
        errors.push(message.text());
      }
    });
    page.on('pageerror', (error) => errors.push(String(error)));
    await page.goto('/');
    for (const example of EXAMPLES) {
      await openFileMenu(page);
      await page.getByTestId('examples-toggle').click();
      await page.getByTestId(`example-${example.file.replace(/\.xml$/, '')}`).click();
      // The summary arrives; no error dialog, no incident banner.
      await expect(page.getByTestId('summary-level')).toBeVisible();
      await expect(page.getByTestId('error-dialog')).toHaveCount(0);
      await expect(page.getByTestId('error-banner')).toHaveCount(0);
      if (example.file === 'level1_minimal_selfauthored.xml') {
        await expect(page.getByTestId('unmodelled-level-notice')).toBeVisible();
      }
      // Close the gallery state for the next iteration: navigating re-renders, but the gallery
      // closes on pick already; the loop re-opens the menu each time.
    }
    // Let any late console error (a debounced validation, a lazy render) land before asserting.
    await page.waitForTimeout(600);
    expect(errors, `console errors during the gallery sweep: ${errors.join(' | ')}`).toHaveLength(
      0,
    );
  });

  test('the file picker opens a well-formed document and a malformed one shows the parser error', async ({
    page,
  }) => {
    await page.goto('/');

    // A valid, well-formed document that is *not* in the gallery: the qual fixture.
    await page
      .getByTestId('file-input')
      .setInputFiles(resolve(FIXTURES, 'qual_minimal_selfauthored.xml'));
    await expect(page.getByTestId('summary-level')).toHaveText('Level 3 version 1');
    await expect(page.getByTestId('summary-model-id')).toHaveText('qualMinimal');
    await expect(page.getByTestId('error-dialog')).toHaveCount(0);

    // The malformed document: the dialog shows the parser's message with its location, verbatim
    // (the unit test pins that the message carries no invented line/column).
    await page
      .getByTestId('file-input')
      .setInputFiles(resolve(FIXTURES, 'malformed_attributes.xml'));
    await expect(page.getByTestId('error-dialog')).toBeVisible();
    await expect(page.getByTestId('action-error')).toContainText('parseError');
    await expect(page.getByTestId('action-error-message')).toContainText(
      'attribute value not closed',
    );
    // Dismissing the dialog leaves the previous document open — no state was invented.
    await page.getByTestId('error-dialog-close').click();
    await expect(page.getByTestId('summary-model-id')).toHaveText('qualMinimal');
  });

  test('a pasted XML string opens', async ({ page }) => {
    await page.goto('/');
    await page.evaluate((xml) => {
      const transfer = new DataTransfer();
      transfer.setData('text/plain', xml);
      const event = new ClipboardEvent('paste', {
        clipboardData: transfer,
        bubbles: true,
        cancelable: true,
      });
      document.body.dispatchEvent(event);
    }, PASTED_XML);
    await expect(page.getByTestId('summary-model-id')).toHaveText('pastedModel');
    await expect(page.getByTestId('error-dialog')).toHaveCount(0);
  });

  test('a dropped file opens', async ({ page }) => {
    await page.goto('/');
    await page.evaluate((xml) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([xml], 'dropped.xml', { type: 'text/xml' }));
      const enter = new DragEvent('dragenter', {
        dataTransfer: transfer,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(enter);
      const drop = new DragEvent('drop', {
        dataTransfer: transfer,
        bubbles: true,
        cancelable: true,
      });
      window.dispatchEvent(drop);
    }, PASTED_XML);
    await expect(page.getByTestId('summary-model-id')).toHaveText('pastedModel');
    await expect(page.getByTestId('error-dialog')).toHaveCount(0);
  });

  test('a file over the 20 MB cap is refused with a clear message (F-OPEN)', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => {
      // 20 MB + 1 byte of inert content; the cap check runs before the text is read.
      const big = new File([new Uint8Array(20 * 1024 * 1024 + 1)], 'too-big.xml', {
        type: 'text/xml',
      });
      const transfer = new DataTransfer();
      transfer.items.add(big);
      const input = document.querySelector<HTMLInputElement>('[data-testid="file-input"]');
      if (input === null) {
        throw new Error('the file input is missing');
      }
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect(page.getByTestId('error-dialog')).toBeVisible();
    await expect(page.getByTestId('action-error-message')).toContainText('20 MB');
  });

  test('the Level 1 example opens with the unmodelled-level notice and read-only views', async ({
    page,
  }) => {
    await page.goto('/');
    await openFileMenu(page);
    await page.getByTestId('examples-toggle').click();
    await page.getByTestId('example-level1_minimal_selfauthored').click();

    const notice = page.getByTestId('unmodelled-level-notice');
    await expect(notice).toBeVisible();
    // The library's own message, verbatim, names the level and the fact that nothing was checked.
    await expect(page.getByTestId('unmodelled-level-message')).toContainText('Level 1 Version 2');
    await expect(page.getByTestId('unmodelled-level-message')).toContainText('does not model');
    // The read-only statement is part of the notice (spec section 8 F-OPEN). Since task C4
    // part 1 the inspector and the tables DO carry edit controls — for an unmodelled level they
    // are gated off (the library's object model describes Level 3), so "read-only" holds by
    // construction, not by absence.
    await expect(notice).toContainText('read-only');
    // The document still opens: level, version and the structural outline are there.
    await expect(page.getByTestId('summary-level')).toHaveText('Level 1 version 2');
    await expect(page.getByTestId('summary-model-id')).toHaveText('—');
    await expect(page.getByTestId('outline-model')).toBeVisible();
  });
});
