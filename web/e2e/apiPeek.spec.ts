/**
 * The API peek e2e (task C9 part 2, workbench spec section 8 F-SHOWCASE: the inspector's "</>"
 * toggle shows how to obtain the selected value with the library, generated from the manifest and
 * the object's path).
 *
 * The unit-level contract (golden strings, the .d.ts and library-source cross-checks, the
 * no-frozen-strings mutation proof) is `web/tests/apiPeek.test.ts`; this spec drives the real UI:
 * the toggle, the attribute selector, the generated snippets for a CORE object and for a PACKAGE
 * object, and the provenance line naming the structural path.
 */

import { test, expect } from '@playwright/test';

const FIXTURE = new URL('./fixtures/broken_values_selfauthored.xml', import.meta.url).pathname;

/** The qual fixture (the library's basic example, L3V1) carries QualitativeSpecies — the package
 *  class of the second golden case. Its species carry namespaced ids (`qual:id="s_Cl"`). */
const QUAL_FIXTURE = new URL('./fixtures/qual_basic_example_library.xml', import.meta.url).pathname;

test.describe('F-SHOWCASE: API peek (spec section 8)', () => {
  test('the inspector toggle generates the snippets for a core object', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('file-input').setInputFiles(FIXTURE);
    await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
    await page.evaluate(() => {
      window.location.hash = '#/object/species/s2';
    });
    await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 15_000 });

    // The toggle is off: no panel.
    await expect(page.getByTestId('api-peek')).toHaveCount(0);
    await page.getByTestId('api-peek-toggle').click();
    await expect(page.getByTestId('api-peek')).toBeVisible();

    // The default selection is `id` (the generator's default): the snippets read it through the
    // chain the path describes (model → listOfSpecies → species).
    await expect(page.getByTestId('api-peek-attr')).toHaveValue('id');
    await expect(page.getByTestId('api-peek-rust')).toContainText('.id().get()');
    await expect(page.getByTestId('api-peek-rust')).toContainText('.get_checked(');
    await expect(page.getByTestId('api-peek-js')).toContainText('getSpeciesList()');
    await expect(page.getByTestId('api-peek-js')).toContainText('species.getId()');

    // The provenance line names the structural path (the second generation input).
    await expect(page.getByTestId('api-peek')).toContainText('sbml/model[0]/listOfSpecies');

    // Selecting another attribute regenerates BOTH snippets (manifest+path-driven, no frozen
    // strings): `initialAmount` reads through `initial_amount()` / `getInitialAmount()`.
    const before = (await page.getByTestId('api-peek-rust').textContent()) ?? '';
    await page.getByTestId('api-peek-attr').selectOption('initialAmount');
    const after = (await page.getByTestId('api-peek-rust').textContent()) ?? '';
    expect(after).not.toBe(before);
    await expect(page.getByTestId('api-peek-rust')).toContainText('.initial_amount().get()');
    await expect(page.getByTestId('api-peek-js')).toContainText('.getInitialAmount()');
    // The optional-property caveat rides along.
    await expect(page.getByTestId('api-peek')).toContainText('optional property');

    // The toggle closes the panel again.
    await page.getByTestId('api-peek-toggle').click();
    await expect(page.getByTestId('api-peek')).toHaveCount(0);
  });

  test('the package golden case: a qual object\u2019s maxLevel', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('file-input').setInputFiles(QUAL_FIXTURE);
    await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
    await page.evaluate(() => {
      window.location.hash = '#/object/qualitativeSpecies/s_Cl';
    });
    await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('api-peek-toggle').click();
    await expect(page.getByTestId('api-peek')).toBeVisible();
    await page.getByTestId('api-peek-attr').selectOption('maxLevel');
    await expect(page.getByTestId('api-peek-rust')).toContainText('.qual_species()');
    await expect(page.getByTestId('api-peek-rust')).toContainText('.max_level().get()');
    await expect(page.getByTestId('api-peek-js')).toContainText('getQualSpeciesList()');
    await expect(page.getByTestId('api-peek-js')).toContainText('.getMaxLevel()');
    // The package caveat: reading the list requires a document declaring qual.
    await expect(page.getByTestId('api-peek')).toContainText('qual');
  });
});
