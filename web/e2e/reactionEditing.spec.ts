/**
 * The reaction editor e2e (task GHGAPS, gap GAP-3; workbench spec section 8 F-EDIT: "Reaction
 * editor (P1): add and remove reactants, products and modifiers with species pickers and
 * stoichiometry").
 *
 * The surface is the inspector's "Reaction references" section on an EXISTING reaction
 * (cholesterol's `reaction_1` — reactant `species_1`, product `species_2`, modifier
 * `species_1`, irreversible, rate law `k1 * species_1`):
 *
 *  1. **add** — the species picker (the C6 manifest-driven `refTargets` picker: the candidates
 *     come from `read.list` over the manifest's target mapping) plus a stoichiometry field, via
 *     `edit.create` (parentHandle + listName): ONE undoable transaction. The serialised output
 *     carries `constant="false"` (L3V2 rule 21116 — the typed constructors do not set it,
 *     API-FINDINGS C4-2), the equation column of the reaction table UPDATES (the revision-tagged
 *     store discipline), and the history depth grows by exactly one;
 *  2. **undo** restores the byte-identical serialisation and the equation column follows back;
 *  3. **remove** — an existing product reference leaves via `edit.remove` (by path): one
 *     transaction, undoable; and the MODIFIER side is exercised end to end too (add via the
 *     picker — the equation shows it as `[E]` — remove, undo back through both states);
 *  4. **stoichiometry** — an existing reference's stoichiometry edits through the inspector's
 *     own `EditableAttribute` (the manifest's double widget), one transaction.
 *
 * Every test also asserts ZERO console errors (the strict pattern of `inspectSweep.spec.ts`).
 */

import { test, expect, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const EXAMPLES = fileURLToPath(new URL('../public/examples', import.meta.url));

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
  return page.evaluate(async () => {
    const handle = window.sbmlWorkbench;
    if (handle === undefined) {
      throw new Error('window.sbmlWorkbench is not installed');
    }
    return await handle.serialize();
  });
}

async function historyDepth(page: Page): Promise<number> {
  return page.evaluate(async () => {
    const handle = window.sbmlWorkbench;
    if (handle === undefined) {
      throw new Error('window.sbmlWorkbench is not installed');
    }
    const state = await handle.historyState();
    return state.depth;
  });
}

/** The virtualised table renders no rows until its scroll element is measured (the C2 lesson),
 *  so every row count waits for the settled state first. */
async function expectTableSettled(page: Page): Promise<void> {
  const settled = page
    .getByTestId('table-row')
    .or(page.getByTestId('table-empty'))
    .or(page.getByTestId('table-error'));
  await expect(settled.first()).toBeVisible({ timeout: 20_000 });
}

/** Opens cholesterol and lands on reaction_1's object route. The object route renders the owning
 *  group's table as well (decision D16), so the equation column of the same reaction is on screen
 *  next to the inspector's reference section. */
async function openReaction1(page: Page): Promise<void> {
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(resolve(EXAMPLES, 'cholesterol_metabolism_and_atherosclerosis.xml'));
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => {
    window.location.hash = '#/object/reaction/reaction_1';
  });
  await expect(page.getByTestId('inspector-kind')).toHaveText('reaction', { timeout: 20_000 });
  await expect(page.getByTestId('reaction-references')).toBeVisible({ timeout: 20_000 });
  await expectTableSettled(page);
}

/** The equation cell of the reaction_1 row (the table the object route renders, D16). The row is
 *  the FIRST row: reaction_1 is the document's first reaction and the table sorts by index. (A
 *  `hasText: 'reaction_1'` locator would also match reaction_10…reaction_19 — the ids' prefix
 *  makes it ambiguous.) */
function equationCell(page: Page) {
  return page.getByTestId('table-row').first().getByTestId('equation-cell');
}

function reactantRows(page: Page) {
  return page.getByTestId('reaction-side-reactants').getByTestId('reaction-ref-row');
}

function productRows(page: Page) {
  return page.getByTestId('reaction-side-products').getByTestId('reaction-ref-row');
}

// The cholesterol-driven cycle needs the debounced worker parses the C5 suite allows.
test.describe.configure({ timeout: 120_000 });

test.describe('the reaction editor (task GHGAPS gap GAP-3; spec section 8 F-EDIT)', () => {
  test("the inspector shows reaction_1's three reference sides with the stored text", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openReaction1(page);
    // The stored sides: reactant species_1, product species_2, modifier species_1.
    await expect(reactantRows(page)).toHaveCount(1);
    await expect(reactantRows(page).first()).toContainText('species_1');
    await expect(productRows(page).first()).toContainText('species_2');
    await expect(page.getByTestId('reaction-side-modifiers')).toContainText('species_1');
    // The rate-law column of the same route shows the infix rendering (gap GAP-1's AC).
    await expect(equationCell(page)).toContainText('→', { timeout: 10_000 });
    expect(errors).toEqual([]);
  });

  test('add a reactant with the species picker + stoichiometry: one transaction, equation updates, constant="false", undo restores', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openReaction1(page);
    const baseline = await serialize(page);
    const depthBefore = await historyDepth(page);
    const equationBefore = await equationCell(page).innerText();
    expect(equationBefore).toContain('species_1');

    // The species picker offers the document's species (the manifest-driven candidates).
    const picker = page.getByTestId('reaction-add-picker-reactants');
    await expect(picker).toBeEnabled({ timeout: 20_000 });
    await picker.selectOption('species_3');
    await page.getByTestId('reaction-add-stoich-reactants').fill('2');
    await page.getByTestId('reaction-add-submit-reactants').click();

    // ONE transaction: the history grows by exactly one; the new reference row appears.
    await expect(reactantRows(page)).toHaveCount(2, { timeout: 20_000 });
    await expect(reactantRows(page).nth(1)).toContainText('species_3');
    expect(await historyDepth(page)).toBe(depthBefore + 1);

    // The serialised output carries constant="false" (rule 21116; API-FINDINGS C4-2).
    const xml = await serialize(page);
    expect(xml).not.toBe(baseline);
    expect(xml).toMatch(/<speciesReference[^>]*species="species_3"[^>]*>/);
    const created = xml.match(/<speciesReference[^>]*species="species_3"[^>]*>/)?.[0] ?? '';
    expect(created).toContain('constant="false"');
    expect(created).toContain('stoichiometry="2"');

    // The equation column UPDATES through the revision-tagged store discipline.
    await expect(equationCell(page)).toContainText('2 species_3', { timeout: 20_000 });

    // Undo: the byte-identical baseline, the row gone, the equation back.
    await page.getByTestId('undo-button').click();
    await expect(reactantRows(page)).toHaveCount(1, { timeout: 20_000 });
    expect(await serialize(page)).toBe(baseline);
    await expect(equationCell(page)).toHaveText(equationBefore, { timeout: 20_000 });
    expect(errors).toEqual([]);
  });

  test('remove an existing product reference: one transaction, undoable', async ({ page }) => {
    const errors = collectErrors(page);
    await openReaction1(page);
    await expect(productRows(page)).toHaveCount(1);
    const baseline = await serialize(page);
    const depthBefore = await historyDepth(page);

    await productRows(page).first().getByTestId('reaction-ref-remove').click();
    await expect(productRows(page)).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByTestId('reaction-side-products-empty')).toBeVisible();
    expect(await historyDepth(page)).toBe(depthBefore + 1);
    const xml = await serialize(page);
    expect(xml).not.toBe(baseline);
    // The equation column loses the product (the honest `(none)` side).
    await expect(equationCell(page)).toContainText('(none)', { timeout: 20_000 });

    await page.getByTestId('undo-button').click();
    await expect(productRows(page)).toHaveCount(1, { timeout: 20_000 });
    expect(await serialize(page)).toBe(baseline);
    expect(errors).toEqual([]);
  });

  test('the modifier side: add via the species picker (the equation shows it as [E]) and remove it', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openReaction1(page);
    const baseline = await serialize(page);
    const depthBefore = await historyDepth(page);
    await expect(page.getByTestId('reaction-side-modifiers')).toContainText('species_1');

    // Add a modifier: the picker offers the document's species; the new reference carries
    // constant="false" (rule 21116) and lands in listOfModifiers as modifierSpeciesReference.
    await page.getByTestId('reaction-add-picker-modifiers').selectOption('species_3');
    await page.getByTestId('reaction-add-submit-modifiers').click();
    await expect(
      page.getByTestId('reaction-side-modifiers').getByTestId('reaction-ref-row'),
    ).toHaveCount(2, { timeout: 20_000 });
    expect(await historyDepth(page)).toBe(depthBefore + 1);
    const xml = await serialize(page);
    expect(xml).toMatch(/<modifierSpeciesReference[^>]*species="species_3"[^>]*>/);
    const created = xml.match(/<modifierSpeciesReference[^>]*species="species_3"[^>]*>/)?.[0] ?? '';
    expect(created).toContain('constant="false"');
    // The equation column shows the modifier after the arrow as [E] (F-TABLES).
    await expect(equationCell(page)).toContainText('[species_3]', { timeout: 20_000 });

    // Remove it again: one transaction, the equation back, undo restores the baseline.
    const rows = page.getByTestId('reaction-side-modifiers').getByTestId('reaction-ref-row');
    await rows.nth(1).getByTestId('reaction-ref-remove').click();
    await expect(rows).toHaveCount(1, { timeout: 20_000 });
    await expect(equationCell(page)).not.toContainText('[species_3]', { timeout: 20_000 });
    await page.getByTestId('undo-button').click();
    await expect(rows).toHaveCount(2, { timeout: 20_000 });
    expect(await serialize(page)).toBe(xml);
    // And the pre-add baseline is one more undo away.
    await page.getByTestId('undo-button').click();
    expect(await serialize(page)).toBe(baseline);
    expect(errors).toEqual([]);
  });

  test('the stoichiometry of an existing reference edits in one transaction', async ({ page }) => {
    const errors = collectErrors(page);
    await openReaction1(page);
    await expect(reactantRows(page)).toHaveCount(1);
    const baseline = await serialize(page);

    // The reference row's stoichiometry field is the inspector's own EditableAttribute (the
    // manifest's double widget); blur commits (decision D23).
    const input = reactantRows(page).first().getByTestId('field-input-stoichiometry');
    await input.fill('3');
    await input.press('Enter');

    await expect
      .poll(async () => (await serialize(page)).includes('stoichiometry="3"'), {
        timeout: 20_000,
      })
      .toBe(true);
    const xml = await serialize(page);
    expect(xml).not.toBe(baseline);
    // The equation column follows the new stoichiometry.
    await expect(equationCell(page)).toContainText('3 species_1', { timeout: 20_000 });

    await page.getByTestId('undo-button').click();
    expect(await serialize(page)).toBe(baseline);
    expect(errors).toEqual([]);
  });
});
