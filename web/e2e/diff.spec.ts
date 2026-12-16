/**
 * The document comparison e2e suite.
 *
 *  - **the diff table** — open the baseline fixture, reach the view through the File menu's
 *    "Compare with…" entry (route `#/diff`), load the comparison fixture through the view's own
 *    file input: the added/removed/changed tables show the known differences, including the
 *    attribute-level change (p1's value 3 → 4) and the malformed value (s1's initialAmount
 *    "oops", shown raw with the marker);
 *  - **the single-document invariant in the browser** — the `window.sbmlWorkbench`
 *    serialization and history state are unchanged after the comparison (the comparison
 *    document never reaches the open document's history, the autosave or the recent-files list);
 *  - **the malformed comparison document** — pasted, not well-formed XML: the parse error shows
 *    as reported, the app stays usable, and the strict zero-console-error
 *    assertion still passes.
 *
 * Every test asserts ZERO console errors (the strict pattern of `inspectSweep.spec.ts`).
 */

import { test, expect, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('fixtures', import.meta.url));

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

/** Opens the baseline fixture through the app's file input and waits for the summary. */
async function openBaseline(page: Page): Promise<void> {
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(resolve(FIXTURES, 'diff_baseline_selfauthored.xml'));
  await expect(page.getByTestId('summary-model-id')).toHaveText('diffBaseline', {
    timeout: 20_000,
  });
}

/** The serialization + history oracle (the `window.sbmlWorkbench` read-only handle). */
async function liveState(page: Page): Promise<{ xml: string; history: unknown }> {
  return await page.evaluate(async () => {
    const handle = window.sbmlWorkbench;
    if (handle === undefined) {
      throw new Error('window.sbmlWorkbench is not installed');
    }
    return { xml: await handle.serialize(), history: await handle.historyState() };
  });
}

test.describe('the document comparison', () => {
  test('a second document loads and the diff table shows the known differences', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openBaseline(page);
    const before = await liveState(page);

    // The File menu's entry (the navigator's top-bar action) reaches the lazy view.
    await page.getByTestId('file-menu').click();
    await page.getByTestId('compare-document-item').click();
    await expect(page.getByTestId('diff-view')).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(/#\/diff$/);

    // The comparison document loads through the view's OWN file input — it never goes through
    // the open path (no autosave, no recent-files entry, no history move).
    await page
      .getByTestId('diff-file-input')
      .setInputFiles(resolve(FIXTURES, 'diff_comparison_selfauthored.xml'));

    // The facts frame and the counts.
    await expect(page.getByTestId('diff-facts')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('diff-count-added')).toContainText('1');
    await expect(page.getByTestId('diff-count-removed')).toContainText('1');
    await expect(page.getByTestId('diff-count-changed')).toContainText('3');

    // The added/removed identities.
    await expect(page.getByTestId('diff-added')).toContainText('s_new');
    await expect(page.getByTestId('diff-removed')).toContainText('s_gone');

    // The attribute-level change: p1's value 3 → 4, and the malformed value shown raw with the
    // marker (color is not the only carrier; the ⚠ icon and the raw text are).
    const changed = page.getByTestId('diff-changed');
    await expect(changed).toContainText('p1');
    await expect(changed).toContainText('4');
    await expect(page.getByTestId('diff-malformed-value').first()).toBeVisible();
    await expect(changed).toContainText('oops');

    // No duplicate ids in this pair.
    await expect(page.getByTestId('diff-duplicates')).toHaveCount(0);

    // THE INVARIANT: the open document's serialization and history
    // are byte-identical after the comparison.
    const after = await liveState(page);
    expect(after.xml).toBe(before.xml);
    expect(after.history).toEqual(before.history);

    await page.waitForTimeout(600);
    expect(errors, `console errors during the diff: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('a pasted document diffs too (the paste path)', async ({ page }) => {
    const errors = collectErrors(page);
    await openBaseline(page);
    await page.evaluate(() => {
      window.location.hash = '#/diff';
    });
    await expect(page.getByTestId('diff-view')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('diff-paste-input').fill(`<?xml version="1.0" encoding="UTF-8"?>
<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core" level="3" version="2">
  <model id="diffBaseline" name="Pasted comparison">
    <listOfCompartments><compartment id="c1" size="1"/></listOfCompartments>
    <listOfSpecies>
      <species id="s1" compartment="c1" initialConcentration="9"/>
      <species id="s_added" compartment="c1" initialConcentration="1"/>
    </listOfSpecies>
    <listOfParameters><parameter id="p1" value="3"/></listOfParameters>
  </model>
</sbml>`);
    await page.getByTestId('diff-compare-button').click();
    await expect(page.getByTestId('diff-count-added')).toContainText('1', { timeout: 20_000 });
    await expect(page.getByTestId('diff-count-removed')).toContainText('1');
    // s1 gained initialConcentration and lost initialAmount — two attribute-level differences.
    await expect(page.getByTestId('diff-changed')).toContainText('initialConcentration');
    await expect(page.getByTestId('diff-changed')).toContainText('initialAmount');

    await page.waitForTimeout(600);
    expect(errors, `console errors during the paste diff: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('a malformed comparison document shows the parse error honestly — the app stays usable', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openBaseline(page);
    const before = await liveState(page);
    await page.evaluate(() => {
      window.location.hash = '#/diff';
    });
    await expect(page.getByTestId('diff-view')).toBeVisible({ timeout: 20_000 });

    // Not well-formed XML: the comparison answers the binding layer's parse error, shown as
    // reported (never a crash, never a silent drop).
    await page
      .getByTestId('diff-paste-input')
      .fill('<sbml xmlns="http://www.sbml.org/sbml/level3/version2/core"><model id="m"><species');
    await page.getByTestId('diff-compare-button').click();
    const errorPanel = page.getByTestId('diff-error');
    await expect(errorPanel).toBeVisible({ timeout: 20_000 });
    await expect(errorPanel).toContainText('parseError');
    // No diff result is shown next to an error (an error replaces the table, not accompanies it).
    await expect(page.getByTestId('diff-counts')).toHaveCount(0);

    // The app stays usable: the open document is untouched, and the navigator still works.
    const after = await liveState(page);
    expect(after.xml).toBe(before.xml);
    expect(after.history).toEqual(before.history);
    await page.evaluate(() => {
      window.location.hash = '#/overview';
    });
    await expect(page.getByTestId('summary-model-id')).toHaveText('diffBaseline');

    await page.waitForTimeout(600);
    expect(
      errors,
      `console errors during the malformed comparison: ${errors.join(' | ')}`,
    ).toHaveLength(0);
  });
});
