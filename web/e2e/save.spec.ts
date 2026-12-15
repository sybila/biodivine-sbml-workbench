/**
 * The saving e2e suite (task C4 part 2 acceptance; workbench spec section 8 F-SAVE).
 *
 * The load-bearing assertions:
 *
 *  - **the round-trip guarantee** (the F-SAVE acceptance criterion): for two fixtures — cholesterol
 *    (notes, 113 annotations, 107 formulas) and the self-authored notes+formula document —
 *    `serialise → save → re-open → serialise` is BYTE-IDENTICAL, and the downloaded file's
 *    content is exactly the first serialisation. The download branch is exercised by stubbing the
 *    File System Access picker away (feature detection at call time), and the download event is
 *    asserted to have fired with the original filename — the advisor's "fallback path tested in
 *    substance" condition;
 *  - **the File System Access branch**: a stubbed picker receives the write call with the right
 *    suggested name (the remembered filename) and the exact serialisation; its handle's name then
 *    becomes the suggested name of the next save (save-back continuity);
 *  - **the once-per-session notice**: two saves in one tab session show it exactly once; a fresh
 *    tab (fresh sessionStorage = a fresh session) shows it again before the first save;
 *  - **the filename logic**: the picker keeps the original name (round-trip tests), paste and
 *    drag-drop save as `model.xml`, a new document saves as `model.xml`;
 *  - **saving is not a transaction**: after an edit (dirty), a save leaves the history depth and
 *    the revision untouched, clears the dirty marker, and removes the beforeunload guard.
 *
 * Every test also asserts ZERO console errors (the strict pattern of `inspectSweep.spec.ts`).
 */

import { test, expect, type Page, type Download } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXAMPLES = fileURLToPath(new URL('../public/examples', import.meta.url));
const FIXTURES = fileURLToPath(new URL('./fixtures', import.meta.url));
const TEST_RESULTS = fileURLToPath(new URL('../test-results', import.meta.url));
const NOTICE_KEY = 'sbml-workbench:save-notice-shown';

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

async function serialize(page: Page): Promise<string> {
  return await page.evaluate(async () => {
    const handle = window.sbmlWorkbench;
    if (handle === undefined) {
      throw new Error('window.sbmlWorkbench is not installed');
    }
    return await handle.serialize();
  });
}

/** The snapshot history's state through the console handle (D26's read-only oracle). */
async function historyState(page: Page): Promise<{
  revision: number;
  canUndo: boolean;
  canRedo: boolean;
  depth: number;
}> {
  return await page.evaluate(async () => {
    const handle = window.sbmlWorkbench;
    if (handle === undefined) {
      throw new Error('window.sbmlWorkbench is not installed');
    }
    return await handle.historyState();
  });
}

/** Opens a file through the hidden file input (the picker path — it remembers the filename). */
async function openViaPicker(page: Page, path: string): Promise<void> {
  await page.getByTestId('file-input').setInputFiles(path);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
}

/** Stubs the File System Access picker AWAY (feature detection false → the download branch). */
async function stubPickerAway(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showSaveFilePicker', {
      value: undefined,
      configurable: true,
      writable: true,
    });
  });
}

/** The recorded calls + written bytes of a stubbed File System Access picker. */
interface PickerRecord {
  calls: Array<{ suggestedName?: string }>;
  written: string[];
}

/** Installs a stubbed `showSaveFilePicker` that records its options and the written bytes. The
 *  fake handle's name is FIXED ('renamed-by-picker.xml') so the test can prove the store adopts
 *  the picker's name for the NEXT save (save-back continuity). */
async function stubPickerRecorder(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const scope = window as unknown as {
      __pickCalls: Array<{ suggestedName?: string }>;
      __pickWritten: string[];
    };
    scope.__pickCalls = [];
    scope.__pickWritten = [];
    Object.defineProperty(window, 'showSaveFilePicker', {
      value: async (options?: { suggestedName?: string }) => {
        scope.__pickCalls.push(options ?? {});
        return {
          name: 'renamed-by-picker.xml',
          createWritable: async () => ({
            write: async (data: string) => {
              scope.__pickWritten.push(String(data));
            },
            close: async () => {},
          }),
        };
      },
      configurable: true,
      writable: true,
    });
  });
}

async function pickerRecord(page: Page): Promise<PickerRecord> {
  return await page.evaluate(() => {
    const scope = window as unknown as {
      __pickCalls: Array<{ suggestedName?: string }>;
      __pickWritten: string[];
    };
    return { calls: scope.__pickCalls, written: scope.__pickWritten };
  });
}

/** Clicks File → Save and acknowledges the formatting notice iff it appears (the notice shows
 *  before the FIRST save of the tab session only — sessionStorage decides, read here so the
 *  helper is race-free). */
async function clickSave(page: Page): Promise<void> {
  await page.getByTestId('file-menu').click();
  await page.getByTestId('save-document').click();
  const seen = await page.evaluate((key) => window.sessionStorage.getItem(key) === '1', NOTICE_KEY);
  if (seen) {
    await expect(page.getByTestId('save-notice-dialog')).toHaveCount(0);
  } else {
    await expect(page.getByTestId('save-notice-dialog')).toBeVisible();
    await page.getByTestId('save-notice-confirm').click();
  }
}

/** Clicks File → Save (notice handled) and returns the download that the save produced. */
async function saveAndCaptureDownload(page: Page): Promise<Download> {
  const downloadPromise = page.waitForEvent('download');
  await clickSave(page);
  return await downloadPromise;
}

/** A minimal well-formed document for the paste/drop filename tests (opening.spec's fixture). */
const PASTED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core" level="3" version="2">
  <model id="pastedModel" name="Pasted by the test">
    <listOfCompartments><compartment id="c1" size="1.0" constant="true"/></listOfCompartments>
  </model>
</sbml>`;

test.describe('F-SAVE: saving (spec section 8, task C4 part 2)', () => {
  const roundTrips: Array<{ name: string; path: string }> = [
    {
      name: 'cholesterol (notes, 113 annotations, 107 formulas, 300 issues)',
      path: resolve(EXAMPLES, 'cholesterol_metabolism_and_atherosclerosis.xml'),
    },
    {
      name: 'the self-authored notes + formula document',
      path: resolve(FIXTURES, 'inspector_notes_math_selfauthored.xml'),
    },
  ];

  for (const fixture of roundTrips) {
    test(`the downloaded file re-opens with the same serialisation — ${fixture.name}`, async ({
      page,
    }) => {
      const errors = collectErrors(page);
      await stubPickerAway(page);
      await page.goto('/');
      await openViaPicker(page, fixture.path);

      const first = await serialize(page);
      expect(first).toContain('<model');

      // Save through the DOWNLOAD branch (the picker is stubbed away): the download event fires
      // (the branch actually ran), the filename is the remembered one, the content is exactly the
      // serialisation, and re-opening the file re-serialises byte-identically.
      const download = await saveAndCaptureDownload(page);
      expect(download.suggestedFilename()).toBe(basename(fixture.path));
      const tmp = resolve(TEST_RESULTS, `roundtrip-${basename(fixture.path)}`);
      await download.saveAs(tmp);
      expect(readFileSync(tmp, 'utf8')).toBe(first);

      await openViaPicker(page, tmp);
      const second = await serialize(page);
      expect(second).toBe(first);

      expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
    });
  }

  test('the File System Access picker is used when the browser offers it', async ({ page }) => {
    const errors = collectErrors(page);
    await stubPickerRecorder(page);
    await page.goto('/');
    const fixture = resolve(FIXTURES, 'table_export_selfauthored.xml');
    await openViaPicker(page, fixture);
    const first = await serialize(page);

    // First save: the picker receives the REMEMBERED name (the file-picker open path) and the
    // exact serialisation — the picker path provably ran.
    await clickSave(page);
    await expect
      .poll(async () => (await pickerRecord(page)).calls.length, { timeout: 10_000 })
      .toBe(1);
    let record = await pickerRecord(page);
    expect(record.calls[0]?.suggestedName).toBe('table_export_selfauthored.xml');
    expect(record.written).toEqual([first]);

    // The picker's own name wins for the NEXT save (save-back continuity).
    await clickSave(page);
    await expect
      .poll(async () => (await pickerRecord(page)).calls.length, { timeout: 10_000 })
      .toBe(2);
    record = await pickerRecord(page);
    expect(record.calls[1]?.suggestedName).toBe('renamed-by-picker.xml');
    expect(record.written).toHaveLength(2);

    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });

  test('the download fallback runs when the picker is absent — with the exact serialisation', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await stubPickerAway(page);
    await page.goto('/');
    await openViaPicker(page, resolve(FIXTURES, 'table_export_selfauthored.xml'));
    const first = await serialize(page);

    // The advisor's condition: not merely that the stub was installed — the DOWNLOAD branch
    // actually ran: a download event fired and its content equals the serialisation.
    const download = await saveAndCaptureDownload(page);
    expect(download.suggestedFilename()).toBe('table_export_selfauthored.xml');
    const path = await download.path();
    expect(path).not.toBeNull();
    expect(readFileSync(path as string, 'utf8')).toBe(first);

    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });

  test('the formatting notice appears exactly once per session, and again in a fresh tab session', async ({
    page,
    context,
  }) => {
    const errors = collectErrors(page);
    await stubPickerAway(page);
    await page.goto('/');
    const fixture = resolve(FIXTURES, 'inspector_notes_math_selfauthored.xml');
    await openViaPicker(page, fixture);

    // Save #1: the notice appears BEFORE the save and confirming it saves.
    await page.getByTestId('file-menu').click();
    await page.getByTestId('save-document').click();
    await expect(page.getByTestId('save-notice-dialog')).toBeVisible();
    await expect(page.getByTestId('save-notice-title')).toContainText(
      'Before the first save of this session',
    );
    await page.getByTestId('save-notice-confirm').click();
    const first = await page.waitForEvent('download');
    expect(first.suggestedFilename()).toBe('inspector_notes_math_selfauthored.xml');
    expect(await page.evaluate((key) => window.sessionStorage.getItem(key), NOTICE_KEY)).toBe('1');

    // Save #2 in the SAME session: no notice, straight to the download.
    const downloadPromise = page.waitForEvent('download');
    await clickSave(page); // clickSave asserts the notice is absent when the flag is set
    await downloadPromise;

    // A fresh tab (fresh sessionStorage = a fresh session) shows it again before the first save.
    const freshPage = await context.newPage();
    const freshErrors = collectErrors(freshPage);
    await freshPage.goto('/');
    await openViaPicker(freshPage, fixture);
    await freshPage.getByTestId('file-menu').click();
    await freshPage.getByTestId('save-document').click();
    await expect(freshPage.getByTestId('save-notice-dialog')).toBeVisible();
    // Cancelling saves nothing: the dialog closes and no download follows.
    await freshPage.getByTestId('save-notice-cancel').click();
    await expect(freshPage.getByTestId('save-notice-dialog')).toHaveCount(0);
    let downloaded = false;
    freshPage.on('download', () => {
      downloaded = true;
    });
    await freshPage.waitForTimeout(500);
    expect(downloaded).toBe(false);
    await freshPage.close();

    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
    expect(freshErrors, `fresh-tab console errors: ${freshErrors.join(' | ')}`).toEqual([]);
  });

  test('paste and drag-drop opens save as model.xml; a new document does too', async ({ page }) => {
    const errors = collectErrors(page);
    await stubPickerAway(page);
    await page.goto('/');

    // Paste: no file identity — a save suggests model.xml.
    await page.evaluate((xml) => {
      const transfer = new DataTransfer();
      transfer.setData('text/plain', xml);
      document.body.dispatchEvent(
        new ClipboardEvent('paste', {
          clipboardData: transfer,
          bubbles: true,
          cancelable: true,
        }),
      );
    }, PASTED_XML);
    await expect(page.getByTestId('summary-model-id')).toHaveText('pastedModel');
    let download = await saveAndCaptureDownload(page);
    expect(download.suggestedFilename()).toBe('model.xml');

    // Drag-and-drop: also no save-back target — model.xml again.
    await page.evaluate((xml) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([xml], 'dropped.xml', { type: 'text/xml' }));
      window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: transfer, bubbles: true }));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true }));
    }, PASTED_XML);
    await expect(page.getByTestId('summary-model-id')).toHaveText('pastedModel');
    download = await saveAndCaptureDownload(page);
    expect(download.suggestedFilename()).toBe('model.xml');

    // A new document: model.xml.
    await page.getByTestId('file-menu').click();
    await page.getByTestId('new-document').click();
    await expect(page.getByTestId('summary-model-id')).toHaveText('model_1', { timeout: 20_000 });
    download = await saveAndCaptureDownload(page);
    expect(download.suggestedFilename()).toBe('model.xml');

    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });

  test('saving is not a transaction: history and revision unchanged, dirty marker cleared', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await stubPickerAway(page);
    await page.goto('/');
    await page.getByTestId('file-menu').click();
    await page.getByTestId('new-document').click();
    await expect(page.getByTestId('summary-model-id')).toHaveText('model_1', { timeout: 20_000 });

    // One edit transaction makes the document dirty (editing.spec's pattern).
    await page.evaluate(() => {
      window.location.hash = '#/object/model/model_1';
    });
    await expect(page.getByTestId('inspector-kind')).toHaveText('model', { timeout: 20_000 });
    await page.getByTestId('field-set-name').click();
    await page.getByTestId('field-input-name').fill('Test model');
    await page.getByTestId('field-input-name').press('Enter');
    await expect.poll(async () => page.title()).toMatch(/^● /);

    const historyBefore = await historyState(page);
    const serialBefore = await serialize(page);
    expect(historyBefore.depth).toBe(2);

    const download = await saveAndCaptureDownload(page);
    const saved = readFileSync((await download.path()) as string, 'utf8');
    expect(saved).toBe(serialBefore);

    // The save pushed NOTHING onto the history and moved NO revision.
    const historyAfter = await historyState(page);
    expect(historyAfter).toEqual(historyBefore);
    expect(historyAfter.depth).toBe(2);

    // The dirty marker cleared and the close guard is gone.
    await expect(page).toHaveTitle('SBML Workbench');
    await expect
      .poll(async () => await page.evaluate(() => window.onbeforeunload === null))
      .toBe(true);

    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });
});
