/**
 * The settings view end to end (task C9; workbench spec section 8 F-SETTINGS): "Changes take
 * effect live and persist across reload."
 *
 *  1. theme: dark pins the document element live, survives the reload; SYSTEM follows
 *     `prefers-color-scheme` (emulated both ways);
 *  2. label mode: the rendered formula's `ci` labels switch live (names ↔ ids) and survive;
 *  3. validation on/off: with it off, an edit schedules NO automatic validation (the request
 *     counter proves it) while the Validate button still runs;
 *  4. the debounce clamps to [100, 2000] and persists;
 *  5. the currency-metabolite list edits, persists and resets.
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

interface CountedRequest {
  type: string;
  kind?: string;
  options?: unknown;
}

/** Counts the worker's requests (the `tables.spec.ts` pattern): the validate messages are the
 *  automatic-validation signal. */
async function installRequestCounter(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const scope = window as unknown as { __sbmlRequests: CountedRequest[] };
    scope.__sbmlRequests = [];
    const original = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function patched(this: Worker, message: unknown) {
      try {
        if (
          typeof message === 'object' &&
          message !== null &&
          typeof (message as { type?: unknown }).type === 'string'
        ) {
          scope.__sbmlRequests.push(message as CountedRequest);
        }
      } catch {
        // counting must never break the app
      }
      return original.call(this, message as string);
    };
  });
}

function validateCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (
        window as unknown as { __sbmlRequests: CountedRequest[] }
      ).__sbmlRequests.filter((entry) => entry.type === 'validate').length,
  );
}

function localStorageValue(page: Page, key: string): Promise<string | null> {
  return page.evaluate((k) => window.localStorage.getItem(k), key);
}

/** The reload in these tests may land on the restore offer (an edit happened, so an autosave
 *  record may exist); the tests are about the SETTINGS, so the offer is discarded when it shows. */
async function dismissRestorePromptIfPresent(page: Page): Promise<void> {
  const prompt = page.getByTestId('restore-prompt-dialog');
  if (await prompt.isVisible().catch(() => false)) {
    await page.getByTestId('restore-discard').click();
  }
}

/** Opens the inspector fixture and selects reaction r1 (its formula is `k1 * A`, whose operands
 *  carry names — the label mode's visible effect). */
async function openFixtureAtFormula(page: Page): Promise<void> {
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(`${FIXTURES}/inspector_notes_math_selfauthored.xml`);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => {
    window.location.hash = '#/object/reaction/r1';
  });
  await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 15_000 });
  // The math field is a closed <details>: open it and wait for the rendered formula.
  await page.getByTestId('inspector-math-kineticLaw.math').locator('summary').click();
  await expect(page.getByTestId('math-rendered')).toBeVisible({ timeout: 15_000 });
}

test('the theme pins live and persists; system follows prefers-color-scheme', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');

  // Dark: the document element pins immediately (live), and survives the reload.
  await page.getByTestId('settings-button').click();
  await page.getByTestId('settings-theme-dark').click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.getAttribute('data-theme')))
    .toBe('dark');
  await page.getByTestId('settings-close').click();
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.getAttribute('data-theme')))
    .toBe('dark');
  await page.getByTestId('settings-button').click();
  await expect(page.getByTestId('settings-theme-dark')).toBeChecked();

  // System: back to the OS preference, following the emulation both ways.
  await page.getByTestId('settings-theme-system').click();
  await page.getByTestId('settings-close').click();
  await page.emulateMedia({ colorScheme: 'light' });
  const lightBackground = await page.evaluate(() =>
    window.getComputedStyle(window.document.body).backgroundColor,
  );
  await page.emulateMedia({ colorScheme: 'dark' });
  const darkBackground = await page.evaluate(() =>
    window.getComputedStyle(window.document.body).backgroundColor,
  );
  expect(darkBackground).not.toBe(lightBackground);
  // And the pin survives too: reload with system, no data-theme attribute, preference followed.
  await page.reload();
  expect(
    await page.evaluate(() => document.documentElement.getAttribute('data-theme')),
  ).toBeNull();
  const darkAfterReload = await page.evaluate(() =>
    window.getComputedStyle(window.document.body).backgroundColor,
  );
  expect(darkAfterReload).toBe(darkBackground);

  expect(errors).toEqual([]);
});

test('the label mode switches the rendered formula live and persists', async ({ page }) => {
  const errors = collectErrors(page);
  await openFixtureAtFormula(page);
  const rendered = page.getByTestId('math-rendered');

  // Name mode (the default): the operands render by their names.
  await expect(rendered).toContainText('Substrate A');
  await expect(rendered).toContainText('rate constant');

  // Switch to ids in the settings: the change is LIVE (no reload) — the formula re-renders.
  await page.getByTestId('settings-button').click();
  await page.getByTestId('settings-labels-id').click();
  await expect(rendered).toContainText('k1');
  await expect(rendered).not.toContainText('Substrate A');
  await page.getByTestId('settings-close').click();

  // And it persists across the reload. (The document itself is NOT kept across a reload — that
  // is what the autosave offer is for; this test is about the SETTING.)
  await page.reload();
  await dismissRestorePromptIfPresent(page);
  await page
    .getByTestId('file-input')
    .setInputFiles(`${FIXTURES}/inspector_notes_math_selfauthored.xml`);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => {
    window.location.hash = '#/object/reaction/r1';
  });
  await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('inspector-math-kineticLaw.math').locator('summary').click();
  await expect(page.getByTestId('math-rendered')).toContainText('k1', { timeout: 15_000 });
  await expect(page.getByTestId('math-rendered')).not.toContainText('Substrate A');

  expect(errors).toEqual([]);
});

test('validation off stops the automatic runs; the Validate button still works', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await installRequestCounter(page);
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(`${FIXTURES}/inspector_notes_math_selfauthored.xml`);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  // The open scheduled one automatic validation; let it land.
  await expect
    .poll(() => validateCount(page), { timeout: 15_000 })
    .toBeGreaterThanOrEqual(1);
  const baseline = await validateCount(page);

  // Turn the automatic validation off.
  await page.getByTestId('settings-button').click();
  await page.getByTestId('settings-validation-enabled').uncheck();
  await page.getByTestId('settings-close').click();

  // An edit no longer schedules a validation run.
  await page.evaluate(() => {
    window.location.hash = '#/object/species/A';
  });
  await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 15_000 });
  const nameField = page.getByTestId('field-input-name');
  await nameField.fill('Edited with validation off');
  await nameField.press('Tab');
  await page.waitForTimeout(1200); // longer than any configured debounce
  expect(await validateCount(page)).toBe(baseline);

  // The Validate button still runs on demand.
  await page.getByTestId('validate-button').click();
  await expect
    .poll(() => validateCount(page), { timeout: 15_000 })
    .toBe(baseline + 1);

  // The setting persists across the reload.
  await page.reload();
  await dismissRestorePromptIfPresent(page);
  await page.getByTestId('settings-button').click();
  await expect(page.getByTestId('settings-validation-enabled')).not.toBeChecked();

  expect(errors).toEqual([]);
});

test('the debounce clamps to the sane range and persists', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const debounce = page.getByTestId('settings-validation-debounce');

  // Below the range: clamps up to 100 on commit.
  await debounce.fill('50');
  await debounce.press('Enter');
  await expect(debounce).toHaveValue('100');
  expect(await localStorageValue(page, 'sbml-workbench:validation-debounce')).toBe('100');

  // Above the range: clamps down to 2000.
  await debounce.fill('5000');
  await debounce.press('Enter');
  await expect(debounce).toHaveValue('2000');
  expect(await localStorageValue(page, 'sbml-workbench:validation-debounce')).toBe('2000');

  // A value inside the range commits as written and survives the reload.
  await debounce.fill('750');
  await debounce.press('Enter');
  await expect(debounce).toHaveValue('750');
  await page.getByTestId('settings-close').click();
  await page.reload();
  await page.getByTestId('settings-button').click();
  await expect(page.getByTestId('settings-validation-debounce')).toHaveValue('750');

  expect(errors).toEqual([]);
});

test('the currency-metabolite list edits, persists and resets', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await page.getByTestId('settings-button').click();
  const currency = page.getByTestId('settings-currency');

  await currency.fill('ATP\nH2O\nTestCurrencyX');
  await page.getByTestId('settings-currency-apply').click();
  expect(
    await localStorageValue(page, 'sbml-workbench:currency-metabolites'),
  ).toBe(JSON.stringify(['ATP', 'H2O', 'TestCurrencyX']));

  await page.getByTestId('settings-close').click();
  await page.reload();
  await page.getByTestId('settings-button').click();
  await expect(page.getByTestId('settings-currency')).toHaveValue('ATP\nH2O\nTestCurrencyX');

  // Reset restores the spec's default list (F-NET — including its NAD(P)(H) expansion).
  await page.getByTestId('settings-currency-reset').click();
  const stored = await localStorageValue(page, 'sbml-workbench:currency-metabolites');
  expect(stored).not.toBeNull();
  const parsed = JSON.parse(stored ?? '[]') as string[];
  expect(parsed).toContain('H2O');
  expect(parsed).toContain('ATP');
  expect(parsed).not.toContain('TestCurrencyX');

  expect(errors).toEqual([]);
});