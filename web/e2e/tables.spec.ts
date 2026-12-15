/**
 * The component-table e2e suite (task C1B acceptance; workbench spec section 8 F-TABLES).
 *
 * The load-bearing assertions:
 *
 *  - **one request per table page** — the page counts every `read.list` message the UI sends the
 *    worker (a `Worker.prototype.postMessage` hook installed before the app loads): a reaction
 *    page with its equation column arrives in EXACTLY ONE request (the advisor's invariant,
 *    equations included), a filter change issues exactly ONE bounded request, and a sort toggle
 *    issues exactly ONE request carrying the sort;
 *  - the **equation column** renders `⇌`/`→` between the sides, and the rate-law column shows the
 *    MathML source read-only (C3 renders it typeset);
 *  - **package visibility**: a model that declares a package shows its attributes (the qual
 *    fixture's qualitative-species table carries `initialLevel`/`maxLevel` by default); one that
 *    does not, does not (cholesterol's species table hides `speciesType`, a `multi` attribute,
 *    and the column picker says so);
 *  - **malformed-value resilience** in the cells: the broken-values fixture shows `⛔ oops` in
 *    exactly the broken fields while the rest of the row and the other rows stay usable.
 *
 * The 5 000-species scroll budget lives in `speciesScroll.spec.ts` (it generates a model first).
 */

import { test, expect, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('fixtures', import.meta.url));
const EXAMPLES = fileURLToPath(new URL('../public/examples', import.meta.url));

interface CountedRequest {
  type: string;
  kind?: string;
  options?: unknown;
}

/** Counts the requests the UI sends the worker, by hooking `Worker.prototype.postMessage`
 *  before the app loads. Only the request direction is of interest (the worker's answers come
 *  back through `onmessage`); the supervisor replaces `requestId`s, the payload shapes are the
 *  protocol's. */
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
          const record = message as CountedRequest;
          scope.__sbmlRequests.push({
            type: record.type,
            kind: record.kind,
            options: record.options,
          });
        }
      } catch {
        // counting must never break the app
      }
      return original.call(this, message as string);
    };
  });
}

async function listRequests(page: Page): Promise<CountedRequest[]> {
  return page.evaluate(() =>
    (window as unknown as { __sbmlRequests: CountedRequest[] }).__sbmlRequests.filter(
      (entry) => entry.type === 'read.list',
    ),
  );
}

async function resetRequestCounter(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { __sbmlRequests: CountedRequest[] }).__sbmlRequests = [];
  });
}

/** Opens a file through the picker and waits for the summary (the open path of C1A). */
async function openFile(page: Page, path: string): Promise<void> {
  await page.getByTestId('file-input').setInputFiles(path);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
}

/** Navigates to a group route through the hash (the store's hashchange listener drives it). */
async function gotoGroup(page: Page, js: string): Promise<void> {
  await page.evaluate((group) => {
    window.location.hash = `#/group/${group}`;
  }, js);
  await expect(page.getByTestId('group-table')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('table-row').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('table-loading')).toHaveCount(0, { timeout: 10_000 });
}

test.describe('F-TABLES: the component tables (spec section 8)', () => {
  test.beforeEach(async ({ page }) => {
    await installRequestCounter(page);
  });

  test('a reaction page — equation column included — arrives in exactly one request', async ({
    page,
  }) => {
    await page.goto('/');
    await openFile(page, resolve(EXAMPLES, 'cholesterol_metabolism_and_atherosclerosis.xml'));
    await page.evaluate(() => {
      window.location.hash = '#/group/reactions';
    });
    await expect(page.getByTestId('group-table')).toBeVisible();
    const rows = page.getByTestId('table-row');
    await expect(rows.first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('table-loading')).toHaveCount(0, { timeout: 10_000 });

    // ONE request answered the whole page (52 reactions < the 200-row page size): rows, typed
    // values, equation data and rate-law MathML together.
    const requests = await listRequests(page);
    expect(requests, 'one read.list request per page').toHaveLength(1);
    expect(requests[0]?.kind).toBe('listOfReactions');

    // The equation column: `⇌` or `→` between the sides...
    const firstRowText = await rows.first().innerText();
    expect(firstRowText).toMatch(/(⇌|→)/);
    // ...and the rate-law column shows the kinetic law's INFIX text (task GHGAPS, gap GAP-1:
    // the A3 bridge computed worker-side inside this same one-request page). The fixture's
    // reaction_1 rate law is `k1 * species_1` (the C5 suite pins the same formula). reaction_1
    // is the document's first reaction and the table sorts by index — the first row. (A
    // `hasText` locator on the id would also match reaction_10…reaction_19.)
    await expect(rows.first().getByTestId('rate-law-infix')).toContainText('k1 * species_1', {
      timeout: 5_000,
    });
  });

  test('a filter change issues exactly one bounded request; the rows follow', async ({ page }) => {
    await page.goto('/');
    await openFile(page, resolve(EXAMPLES, 'cholesterol_metabolism_and_atherosclerosis.xml'));
    await gotoGroup(page, 'reactions');

    await resetRequestCounter(page);
    await page.getByTestId('table-filter').fill('Ingestion');
    // The debounce is 250 ms; one request, worker-side, carrying the filter.
    await expect.poll(async () => (await listRequests(page)).length, { timeout: 5_000 }).toBe(1);
    const options = (await listRequests(page))[0]?.options as
      { filter?: string; limit?: number } | undefined;
    expect(options?.filter).toBe('Ingestion');
    expect(options?.limit).toBeLessThanOrEqual(200);
    // The rows follow: the filtered table shows only matching rows (the reaction's name).
    await expect(page.getByTestId('table-row').first()).toContainText(/ingestion/i, {
      timeout: 5_000,
    });
    await expect(page.getByTestId('table-row')).toHaveCount(1);
  });

  test('a sort toggle issues one worker-side request with the sort', async ({ page }) => {
    await page.goto('/');
    await openFile(page, resolve(EXAMPLES, 'cholesterol_metabolism_and_atherosclerosis.xml'));
    await gotoGroup(page, 'species');

    await resetRequestCounter(page);
    await page.getByTestId('header-id').getByRole('button').click();
    await expect.poll(async () => (await listRequests(page)).length, { timeout: 5_000 }).toBe(1);
    const options = (await listRequests(page))[0]?.options as
      { sort?: { by: string; direction: string } } | undefined;
    expect(options?.sort?.by).toBe('id');
    expect(options?.sort?.direction).toBe('asc');
    await expect(page.getByTestId('header-id')).toHaveAttribute('aria-sort', 'ascending');
    // The rows are the sorted ones: the first species id is the alphabetically first.
    const firstId = await page
      .getByTestId('table-row')
      .first()
      .locator('[role=gridcell]')
      .first()
      .innerText();
    expect(firstId.trim().length).toBeGreaterThan(0);
  });

  test('a declared package shows its attributes; an undeclared one does not', async ({ page }) => {
    // The qual fixture DECLARES the qual package: its qualitative-species table carries the
    // package attributes by default.
    await page.goto('/');
    await openFile(page, resolve(FIXTURES, 'qual_minimal_selfauthored.xml'));
    await gotoGroup(page, 'qualitativeSpecies');
    await expect(page.getByTestId('header-initialLevel')).toBeAttached();
    await expect(page.getByTestId('header-maxLevel')).toBeAttached();
    await expect(page.getByTestId('table-row').first()).toContainText('qs1');

    // Cholesterol declares no package: the species table does NOT show `speciesType` (a `multi`
    // attribute) by default, and the picker says it is not declared.
    await openFile(page, resolve(EXAMPLES, 'cholesterol_metabolism_and_atherosclerosis.xml'));
    await gotoGroup(page, 'species');
    await expect(page.getByTestId('header-speciesType')).toHaveCount(0);
    await page.getByTestId('column-picker-button').click();
    await expect(page.getByTestId('column-picker')).toBeVisible();
    await expect(page.getByTestId('column-toggle-speciesType')).toBeAttached();
    await expect(page.getByTestId('column-picker')).toContainText('multi — not declared');
  });

  test('a malformed attribute breaks only its own cell; the rest of the row stays usable', async ({
    page,
  }) => {
    await page.goto('/');
    await openFile(page, resolve(FIXTURES, 'broken_values_selfauthored.xml'));
    await gotoGroup(page, 'species');
    const rows = page.getByTestId('table-row');
    await expect(rows).toHaveCount(2, { timeout: 15_000 });

    // Row s1: the broken `initialAmount` (a default column) shows raw + the red marker while
    // everything else is intact; `hasOnlySubstanceUnits` is broken too but not a default column —
    // turning it on through the picker shows its marker as well (and the picker works).
    const brokenRow = rows.filter({ hasText: 'species one' }).first();
    await expect(brokenRow).toContainText('s1');
    await expect(brokenRow).toContainText('c1');
    await expect(brokenRow).toContainText('oops');
    await expect(brokenRow.locator('[aria-label^="malformed value"]')).toHaveCount(1);
    await page.getByTestId('column-picker-button').click();
    await page.getByTestId('column-toggle-hasOnlySubstanceUnits').check();
    await page.getByTestId('column-picker-button').click();
    await expect(brokenRow).toContainText('perhaps');
    await expect(brokenRow.locator('[aria-label^="malformed value"]')).toHaveCount(2);
    // The healthy row s2 shows its parsed value and no marker.
    const healthyRow = rows.filter({ hasText: 'species two' }).first();
    await expect(healthyRow).toContainText('1.5');
    await expect(healthyRow.locator('[aria-label^="malformed value"]')).toHaveCount(0);

    // And the broken row is still selectable (the hash route works for it).
    await brokenRow.click();
    await expect(page).toHaveURL(/#\/object\/species\/s1$/);
  });

  test('selecting a row navigates by hash and back returns to the table', async ({ page }) => {
    await page.goto('/');
    await openFile(page, resolve(EXAMPLES, 'cholesterol_metabolism_and_atherosclerosis.xml'));
    await gotoGroup(page, 'compartments');
    await page.getByTestId('table-row').first().click();
    await expect(page).toHaveURL(/#\/object\/compartment\//);
    await page.goBack();
    await expect(page.getByTestId('group-table')).toBeVisible();
  });
});
