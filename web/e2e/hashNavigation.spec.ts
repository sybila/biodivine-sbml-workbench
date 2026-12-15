/**
 * The URL-hash navigation e2e (task C1A acceptance; workbench spec section 7.2: "Everything
 * selectable is linkable: selection is reflected in the URL hash (`#/species/glucose`), so the
 * back and forward buttons work within a session"). Decision D8 namespaces the routes:
 * `#/overview`, `#/group/<js>`, `#/object/<kind>/<id>`.
 */

import { test, expect, type Page } from '@playwright/test';

async function openMukandavire(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByTestId('file-menu').click();
  await page.getByTestId('examples-toggle').click();
  await page.getByTestId('example-Mukandavire2020').click();
  await expect(page.getByTestId('summary-model-id')).toContainText('Mukandavire2020');
}

test('selection lives in the URL hash, and back/forward walk it', async ({ page }) => {
  await openMukandavire(page);

  // Opening a document lands on the overview (a history *replace*: back leaves the app's
  // document state, it does not walk into a stale object route).
  await expect.poll(() => page.url()).toContain('#/overview');

  // The navigator's groups navigate by hash.
  await page.getByTestId('group-species').click();
  await expect.poll(() => page.url()).toContain('#/group/species');
  await expect(page.getByTestId('inspector')).toContainText('species');

  // A search result selects an object: the hash names kind and id.
  await page.getByTestId('object-search').fill('COPASI1');
  await expect(page.getByTestId('search-result').first()).toBeVisible();
  const firstResult = page.getByTestId('search-result').first();
  const resultText = (await firstResult.textContent()) ?? '';
  await firstResult.click();
  await expect.poll(() => page.url()).toContain('#/object/');
  // The object inspector renders (task C1B replaced the C1A placeholder copy): the manifest-
  // driven form is up, naming the selected kind.
  await expect(page.getByTestId('inspector-kind')).toBeVisible();
  expect(resultText.length).toBeGreaterThan(0);

  // Back walks to the group route, and the UI follows the URL (the store listens to hashchange).
  await page.goBack();
  await expect.poll(() => page.url()).toContain('#/group/species');
  await expect(page.getByTestId('inspector')).toContainText('Group:');

  // Forward walks back to the object.
  await page.goForward();
  await expect.poll(() => page.url()).toContain('#/object/');
  await expect(page.getByTestId('inspector-kind')).toBeVisible();

  // A cold load of the object URL (a fresh page): the hash names a selection, but the document
  // is gone with the old page — the app shows the welcome view rather than a phantom selection.
  const objectUrl = page.url();
  const coldPage = await page.context().newPage();
  await coldPage.goto(objectUrl);
  await expect(coldPage.getByTestId('welcome-examples')).toBeVisible();
});

test('the overview count cells navigate to the group route', async ({ page }) => {
  await openMukandavire(page);
  await page.getByTestId('overview-count-species').click();
  await expect.poll(() => page.url()).toContain('#/group/species');
  await expect(page.getByTestId('inspector')).toContainText('4 species');
});
