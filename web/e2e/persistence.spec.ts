/**
 * Persistence end to end (task C9; workbench spec sections 4.6 and 8 F-PERSIST).
 *
 * The spec drives, against the REAL IndexedDB of the browser (the unit tests drive an in-memory
 * fake of the same facade):
 *
 *  1. reload with unsaved edits → the restore prompt appears and RESTORING yields exactly the
 *     pre-reload serialisation (the advisor's persistence-fidelity condition: content equality,
 *     not "something restores");
 *  2. discarding deletes the record (the IndexedDB store is empty afterwards);
 *  3. the recent-files list caps at 10 entries (name, size, date) and can be cleared;
 *  4. "clear all local data" wipes BOTH the IndexedDB stores and the `sbml-workbench:`
 *     localStorage keys.
 *
 * Every test asserts ZERO console errors (the strict pattern of `inspectSweep.spec.ts`).
 */

import { test, expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('./fixtures', import.meta.url));

test.describe.configure({ timeout: 120_000 });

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

/** The record counts of both IndexedDB stores (the real ones the app writes). */
function idbCounts(page: Page): Promise<Record<string, number>> {
  return page.evaluate(
    () =>
      new Promise((resolvePromise) => {
        const request = indexedDB.open('sbml-workbench', 1);
        request.onsuccess = () => {
          const database = request.result;
          const counts: Record<string, number> = {};
          const names = [...database.objectStoreNames];
          if (names.length === 0) {
            database.close();
            resolvePromise(counts);
            return;
          }
          let pending = names.length;
          for (const name of names) {
            const counter = database.transaction(name).objectStore(name).count();
            counter.onsuccess = () => {
              counts[name] = counter.result;
              pending -= 1;
              if (pending === 0) {
                database.close();
                resolvePromise(counts);
              }
            };
            counter.onerror = () => {
              counts[name] = -1;
              pending -= 1;
              if (pending === 0) {
                database.close();
                resolvePromise(counts);
              }
            };
          }
        };
        request.onerror = () => resolvePromise({ error: -1 });
      }),
  );
}

/** The `sbml-workbench:`-prefixed localStorage keys. */
function workbenchLocalStorageKeys(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Object.keys(window.localStorage).filter((key) => key.startsWith('sbml-workbench:')),
  );
}

/** Opens the small self-authored fixture and edits species A's name (commit on blur — decision
 *  D23), leaving the document dirty with an autosave on its way. */
async function openAndEdit(page: Page): Promise<void> {
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(`${FIXTURES}/inspector_notes_math_selfauthored.xml`);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => {
    window.location.hash = '#/object/species/A';
  });
  await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 15_000 });
  const nameField = page.getByTestId('field-input-name');
  await nameField.fill('Renamed before the reload');
  await nameField.press('Tab'); // blur commits the edit (D23)
  // The dirty marker is the document's own signal that an edit landed.
  await expect
    .poll(async () => await page.evaluate(() => window.document.title.startsWith('●')), {
      timeout: 15_000,
    })
    .toBe(true);
}

test('reload with unsaved edits offers the restore, and restoring is content-identical', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await openAndEdit(page);
  const before = await serialize(page);

  // The autosave is debounced by 2 s (spec section 4.6): wait it out, then reload.
  await page.waitForTimeout(2600);
  const counts = await idbCounts(page);
  expect(counts['autosave']).toBe(1);

  await page.reload();
  const prompt = page.getByTestId('restore-prompt-dialog');
  await expect(prompt).toBeVisible({ timeout: 15_000 });
  await expect(prompt).toContainText('inspector_notes_math_selfauthored.xml');

  await page.getByTestId('restore-restore').click();
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  // The restored document IS the snapshot — byte-equal to the pre-reload serialisation.
  expect(await serialize(page)).toBe(before);
  // The record stays: the work is open but still unsaved (the prompt is honest about that).
  expect((await idbCounts(page))['autosave']).toBe(1);

  expect(errors).toEqual([]);
});

test('discarding the offer deletes the record', async ({ page }) => {
  const errors = collectErrors(page);
  await openAndEdit(page);
  await page.waitForTimeout(2600);
  await page.reload();
  await expect(page.getByTestId('restore-prompt-dialog')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('restore-discard').click();
  await expect(page.getByTestId('restore-prompt-dialog')).toHaveCount(0);
  // No document was opened (the welcome view shows) and the store is empty.
  await expect(page.getByTestId('summary-level')).toHaveCount(0);
  expect((await idbCounts(page))['autosave'] ?? 0).toBe(0);
  expect(errors).toEqual([]);
});

test('the recent-files list caps at ten entries and can be cleared', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');

  // Eleven small in-memory documents (distinct names — a name replaces its entry).
  const minimal = (index: number) =>
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core" level="3" version="2">` +
    `<model id="m${index}"><listOfCompartments><compartment id="c" size="1" constant="true"/>` +
    `</listOfCompartments></model></sbml>`;
  for (let index = 0; index < 11; index += 1) {
    await page.getByTestId('file-input').setInputFiles({
      name: `recent-m${index}.xml`,
      mimeType: 'text/xml',
      buffer: Buffer.from(minimal(index)),
    });
    await expect(page.getByTestId('summary-model-id')).toHaveText(`m${index}`, {
      timeout: 20_000,
    });
  }

  await page.getByTestId('file-menu').click();
  const entries = page.locator('[data-testid^="recent-file-"]');
  await expect(entries).toHaveCount(10); // the cap (spec section 8 F-PERSIST)
  // Newest first, and the entry shows name + size + date.
  await expect(entries.first()).toContainText('recent-m10.xml');
  await expect(entries.first()).toContainText(/KB/);
  await expect(entries.first()).toContainText(/\d/); // a date digit
  await expect(entries.nth(9)).toContainText('recent-m1.xml');
  await expect(entries.filter({ hasText: 'recent-m0.xml' })).toHaveCount(0); // trimmed off the end

  // The list can be cleared.
  await page.getByTestId('clear-recent-files').click();
  await expect(entries).toHaveCount(0);
  await expect(page.getByTestId('file-menu').locator('..')).toContainText(
    'Nothing opened yet in this browser.',
  );
  // And the store agrees.
  expect((await idbCounts(page))['recentFiles'] ?? 0).toBe(0);
  expect(errors).toEqual([]);
});

test('"clear all local data" wipes the IndexedDB stores and the workbench localStorage keys', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await openAndEdit(page);
  await page.waitForTimeout(2600); // the autosave lands
  // A setting to persist as well (theme dark — the settings dialog owns it).
  await page.getByTestId('settings-button').click();
  await page.getByTestId('settings-theme-dark').click();
  await page.getByTestId('settings-close').click();
  expect(await idbCounts(page).then((counts) => counts['autosave'])).toBe(1);
  expect((await workbenchLocalStorageKeys(page)).length).toBeGreaterThan(0);

  await page.getByTestId('settings-button').click();
  await page.getByTestId('settings-clear').click();
  await page.getByTestId('settings-clear-yes').click();
  await expect(page.getByTestId('settings-clear-notice')).toBeVisible({ timeout: 15_000 });

  // BOTH halves are gone: the stores are empty and every workbench key was removed…
  const counts = await idbCounts(page);
  expect(counts['autosave'] ?? 0).toBe(0);
  expect(counts['recentFiles'] ?? 0).toBe(0);
  expect(await workbenchLocalStorageKeys(page)).toEqual([]);
  // …and the in-memory settings reset to the defaults (the dialog shows them).
  await expect(page.getByTestId('settings-theme-system')).toBeChecked();
  expect(errors).toEqual([]);
});
