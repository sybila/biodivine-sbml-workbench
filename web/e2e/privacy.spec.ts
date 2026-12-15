/**
 * The privacy audit (task C9 part 2, workbench spec section 10.3: "No analytics or telemetry.
 * No network requests beyond the app's own static assets and the explicit user actions
 * ('Open URL', 'Open from BioModels') when they land").
 *
 * This is the REGRESSION GATE for that rule (the advisor's condition: "wired into the test suite
 * so a future regression fails a gate, not a review"): a normal session — load, open an example,
 * browse, inspect, edit, undo, open the panels — is recorded request by request, and every
 * request must be the app's own origin (or an app-internal `blob:`/`data:` URL). The two explicit
 * remote-open actions are the sanctioned exceptions and are exercised in `remoteOpen.spec.ts`
 * against LOCAL servers; nothing in this suite ever touches the internet.
 *
 * A telemetry script, an analytics beacon, a CDN font, a crash reporter — anything that phones
 * home — fails this test as a cross-origin request.
 */

import { test, expect, type Page } from '@playwright/test';

/** Requests that are the app's own: same-origin as the page, plus the app-internal schemes
 *  (blob: URLs the worker's module loader and the export paths use; data: URLs). */
function isAppInternal(url: string, origin: string): boolean {
  if (url.startsWith(origin)) {
    return true;
  }
  return url.startsWith('blob:') || url.startsWith('data:');
}

async function openExample(page: Page, testId: string): Promise<void> {
  await page.getByTestId('file-menu').click();
  await page.getByTestId('examples-toggle').click();
  await page.getByTestId(testId).click();
}

test.describe('privacy: no network beyond static assets and the explicit opens (spec 10.3)', () => {
  test('a cold load makes no cross-origin request', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.goto('/');
    // The worker spawns and loads the wasm module; the app is interactive.
    await expect(page.getByTestId('summary-level')).toHaveCount(0);
    await page.waitForTimeout(1500);
    const origin = new URL(page.url()).origin;
    const crossOrigin = requests.filter((url) => !isAppInternal(url, origin));
    expect(crossOrigin, `cross-origin requests: ${crossOrigin.join(' | ')}`).toEqual([]);
    // The wasm module really was fetched (the audit is not vacuous).
    expect(requests.some((url) => url.includes('.wasm'))).toBe(true);
  });

  test('a full normal session stays same-origin (open, browse, inspect, edit, undo, panels)', async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.goto('/');

    // Open the walkthrough example through the gallery (its species carry names, so the edit
    // below runs on a real attribute), close its panel, browse the species group, inspect.
    await openExample(page, 'example-fix_broken_model_selfauthored');
    await expect(page.getByTestId('summary-model-id')).toContainText('walkthrough', {
      timeout: 30_000,
    });
    await expect(page.getByTestId('walkthrough-panel')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('walkthrough-close').click();
    await expect(page.getByTestId('walkthrough-chip')).toBeVisible();
    await page.getByTestId('group-species').click();
    await expect(page.getByTestId('table-row').first()).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('table-row').first().click();
    await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 20_000 });

    // Edit one attribute and undo it (the edit + history paths run wasm and re-validate).
    const nameInput = page.getByTestId('field-input-name');
    await expect(nameInput).toBeVisible({ timeout: 20_000 });
    await nameInput.fill('privacy audit edit');
    await nameInput.press('Enter');
    await expect(page.getByTestId('undo-button')).toBeEnabled({ timeout: 20_000 });
    await page.getByTestId('undo-button').click();
    await expect(page.getByTestId('redo-button')).toBeEnabled({ timeout: 20_000 });

    // The issues drawer and the API peek (both derive from local state / the worker).
    await page.getByTestId('issues-toggle').click();
    await expect(page.getByTestId('issues-panel')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('api-peek-toggle').click();
    await expect(page.getByTestId('api-peek')).toBeVisible({ timeout: 20_000 });

    const origin = new URL(page.url()).origin;
    const crossOrigin = requests.filter((url) => !isAppInternal(url, origin));
    expect(crossOrigin, `cross-origin requests: ${crossOrigin.join(' | ')}`).toEqual([]);
    // Not vacuous: the session really fetched the example and the wasm module.
    expect(requests.some((url) => url.includes('fix_broken_model_selfauthored.xml'))).toBe(true);
    expect(requests.some((url) => url.includes('.wasm'))).toBe(true);
    // And the sanctioned exceptions were NOT used: nothing went to BioModels or any remote host.
    expect(requests.filter((url) => url.includes('biomodels'))).toEqual([]);
  });
});
