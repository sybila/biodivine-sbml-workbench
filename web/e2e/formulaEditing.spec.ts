/**
 * The formula-editing e2e (task C5 acceptance criteria; workbench spec sections 8 F-MATH and
 * F-EDIT).
 *
 *  1. **the deferred C4A create clause, completed**: creating a species, a reaction using it AND
 *     a kinetic law from infix text ends with ZERO validation issues — the whole-document
 *     status bar reads "no issues found by the checks this library implements", which is
 *     stronger than "zero on the new elements". The kinetic law is typed into the CodeMirror
 *     editor the inspector offers for a reaction without one, and Apply commits it as exactly
 *     ONE transaction (the history depth grows by one; one undo removes the law again);
 *  2. **a non-lossless formula opens in raw-XML mode with the explanation**: the self-authored
 *     `math_fallbacks_selfauthored.xml` fixture's `<semantics>` rule — the A3 verdict flags it,
 *     so the Infix control routes to the raw view with the honest refusal (spec section 8
 *     F-MATH: "Formulas the printer cannot render losslessly as text open in raw XML mode with
 *     an explanation");
 *  3. **the parser's errors underline at their spans and the autocomplete offers the in-scope
 *     identifiers** — on cholesterol's `reaction_1` kinetic law (`k1 * species_1`, whose kinetic
 *     law carries the local parameter `k1`): breaking the text shows the error list and disables
 *     Apply; restoring it enables Apply; typing a prefix opens the completion popup with the
 *     model's identifiers AND the kinetic law's local parameter (the scope is the worker's
 *     `read.mathScope`, derived from the object index — pinned data-driven in the unit tests).
 *
 * The exhaustive infix → apply → re-read sweep over the 235/226/9 census is
 * `tests/formulaSweep.test.ts`; the span mapping's non-ASCII proof is `tests/infixEditor.test.ts`.
 */

import { test, expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('fixtures', import.meta.url));
const EXAMPLES = fileURLToPath(new URL('../public/examples', import.meta.url));

const NO_ISSUES = /No issues found by the checks this library implements/;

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

async function historyState(page: Page): Promise<{ depth: number }> {
  return page.evaluate(async () => {
    const handle = window.sbmlWorkbench;
    if (handle === undefined) {
      throw new Error('window.sbmlWorkbench is not installed');
    }
    return await handle.historyState();
  });
}

async function newBlankModel(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByTestId('file-menu').click();
  await page.getByTestId('new-document').click();
  await expect(page.getByTestId('summary-model-id')).toHaveText('model_1', { timeout: 20_000 });
  await expect(page.getByTestId('issue-count')).toContainText(NO_ISSUES, { timeout: 20_000 });
}

async function createFromOverview(page: Page, kind: string): Promise<void> {
  await page.evaluate(() => {
    window.location.hash = '#/overview';
  });
  await page.getByTestId(`create-from-overview-${kind}`).click();
  await expect(page.getByTestId('create-dialog')).toBeVisible();
}

async function gotoHash(page: Page, hash: string): Promise<void> {
  await page.evaluate((value) => {
    window.location.hash = value;
  }, hash);
}

/** Opens a closed math-field `<details>` (the inspector's pattern) and returns it. */
async function openMathField(page: Page, field: string) {
  const details = page.getByTestId(`inspector-math-${field}`);
  await expect(details).toBeVisible({ timeout: 15_000 });
  // The reaction-without-a-law section renders OPEN; a stored field renders closed.
  const open = await details.evaluate((node) => (node as HTMLDetailsElement).open);
  if (!open) {
    await details.locator('summary').click();
  }
  return details;
}

/** Types text into the CodeMirror field: click its content (the editor owns the focus), move the
 *  caret to the END of the line — a click places the caret at the click point, and appending
 *  there could land mid-token — then type. */
async function typeFormula(editor: ReturnType<Page['getByTestId']>, text: string): Promise<void> {
  const content = editor.locator('.cm-content');
  await content.click();
  await content.press('End');
  await editor.page().keyboard.type(text);
}

test.describe('the C5 formula editing (spec section 8 F-MATH/F-EDIT)', () => {
  // The suite drives the 320 KB cholesterol fixture and waits for debounced worker parses at
  // several points; the default 30 s per test is too tight for the whole editing cycle.
  test.describe.configure({ timeout: 120_000 });

  test('species + reaction + kinetic law from infix -> zero validation issues; Apply is one transaction', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await newBlankModel(page);

    // --- the species (the C4A dialog; the suggestion is s1, the compartment is the new model's) ---
    await createFromOverview(page, 'species');
    await expect(page.getByTestId('create-id')).toHaveValue('s1');
    await page.getByTestId('create-attr-compartment').fill('compartment_1');
    await page.getByTestId('create-optional').locator('summary').click();
    await page.getByTestId('create-optional-initialConcentration').fill('1');
    await page.getByTestId('create-submit').click();
    await expect(page.getByTestId('create-dialog')).toBeHidden();
    await expect(page.getByTestId('inspector-kind')).toHaveText('species', { timeout: 20_000 });
    // The create introduced no issues: the baseline state (zero) holds (the editing.spec
    // pattern — the status bar carries the honest wording on every route).
    await expect(page.getByText(NO_ISSUES).first()).toBeVisible({ timeout: 20_000 });

    // --- the reaction using it (one reactant, one transaction) ---
    await createFromOverview(page, 'reaction');
    await expect(page.getByTestId('create-id')).toHaveValue('r1');
    await page.getByTestId('create-attr-reversible').uncheck();
    await page.getByTestId('create-add-reactants').click();
    await page.getByTestId('create-reactants-species-0').fill('s1');
    await page.getByTestId('create-reactants-stoich-0').fill('1');
    await page.getByTestId('create-submit').click();
    await expect(page.getByTestId('create-dialog')).toBeHidden();
    await expect(page.getByTestId('inspector-kind')).toHaveText('reaction', { timeout: 20_000 });
    await expect(page.getByText(NO_ISSUES).first()).toBeVisible({ timeout: 20_000 });

    // --- the kinetic law from infix text: the reaction's inspector offers the editor (the
    //     reaction has no <kineticLaw> yet; Apply creates the container in one transaction) ---
    await gotoHash(page, '#/object/reaction/r1');
    const law = await openMathField(page, 'kineticLaw.math');
    const editor = law.getByTestId('formula-editor');
    await expect(editor).toBeVisible({ timeout: 15_000 });
    await typeFormula(editor, '2 * s1');
    // The debounced parse runs in the worker; the clean text enables the Apply.
    await expect(law.getByTestId('formula-status')).toContainText(/parses/, { timeout: 15_000 });
    const apply = law.getByTestId('formula-apply');
    await expect(apply).toBeEnabled({ timeout: 15_000 });

    const before = await historyState(page);
    await apply.click();

    // The editor closed, the law is stored, and the history grew by EXACTLY ONE entry.
    await expect(editor).toBeHidden({ timeout: 15_000 });
    const after = await historyState(page);
    expect(after.depth).toBe(before.depth + 1);
    const xml = await serialize(page);
    expect(xml).toContain('<kineticLaw>');
    expect(xml).toContain('xmlns="http://www.w3.org/1998/Math/MathML"');
    expect(xml).toContain('<ci>s1</ci>');
    expect(xml).toContain('<cn type="integer">2</cn>');

    // The deferred C4A clause, completed: the whole document reports no issues found by the
    // checks this library implements — zero on the new elements included.
    await expect(page.getByText(NO_ISSUES).first()).toBeVisible({ timeout: 20_000 });

    // And ONE undo removes the law again (the transaction was the only entry this Apply made).
    await page.keyboard.press('Control+z');
    await expect
      .poll(async () => (await serialize(page)).includes('<kineticLaw>'), { timeout: 15_000 })
      .toBe(false);
    await expect(page.getByText(NO_ISSUES).first()).toBeVisible({ timeout: 20_000 });

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('a non-lossless formula opens in raw-XML mode with the explanation', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page
      .getByTestId('file-input')
      .setInputFiles(`${FIXTURES}/math_fallbacks_selfauthored.xml`);
    await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
    await gotoHash(page, '#/object/assignmentRule/rule_with_semantics');
    const details = await openMathField(page, 'math');

    // The A3 verdict flags the <semantics> wrapper: the Infix control routes to the raw view
    // with the honest explanation instead of opening the editor.
    await details.getByTestId('math-infix-button').click();
    const refusal = details.getByTestId('math-infix-refusal');
    await expect(refusal).toBeVisible({ timeout: 15_000 });
    await expect(refusal).toContainText(/cannot round-trip losslessly as text/);
    await expect(details.getByTestId('math-raw')).toContainText('<semantics>', {
      timeout: 15_000,
    });
    // The editor did NOT open for a flagged formula.
    await expect(details.getByTestId('formula-editor')).toHaveCount(0);

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test("errors underline at their spans; the autocomplete offers in-scope identifiers and the law's local parameter", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page
      .getByTestId('file-input')
      .setInputFiles(`${EXAMPLES}/cholesterol_metabolism_and_atherosclerosis.xml`);
    await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 30_000 });
    await gotoHash(page, '#/object/reaction/reaction_1');
    const details = await openMathField(page, 'kineticLaw.math');
    await details.getByTestId('math-infix-button').click();
    const editor = details.getByTestId('formula-editor');
    await expect(editor).toBeVisible({ timeout: 15_000 });
    // The opening text is the A3 verdict's: the stored `k1 * species_1`.
    await expect(editor.locator('.cm-content')).toContainText('k1 * species_1', {
      timeout: 15_000,
    });
    await expect(details.getByTestId('formula-status')).toContainText(/parses/, {
      timeout: 15_000,
    });

    // --- break it: the error list appears, the Apply disables ---
    await typeFormula(editor, ' +');
    await expect(editor.getByTestId('formula-errors')).toBeVisible({ timeout: 15_000 });
    await expect(editor.getByTestId('formula-apply')).toBeDisabled();
    // The lint carriers rendered (the spans are pinned exactly in the unit tests; here the
    // browser must PAINT them): the gutter marker AND the underline decoration over the
    // offending span (@codemirror/lint's `cm-lint-marker` / `cm-lintPoint` classes).
    await expect(editor.locator('.cm-lint-marker-error').first()).toBeVisible({ timeout: 15_000 });
    // The underline carrier exists over the offending span (an empty inline widget — attached,
    // not "visible" in the box sense; the exact spans are pinned in the unit tests).
    await expect(editor.locator('.cm-lintPoint-error').first()).toBeAttached({ timeout: 15_000 });

    // --- restore it: select all, retype the original text (caret surgery on a click-placed
    //     caret is fragile; the select-all is not) ---
    await editor.locator('.cm-content').click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('k1 * species_1');
    await expect(editor.getByTestId('formula-status')).toContainText(/parses/, {
      timeout: 15_000,
    });
    await expect(editor.getByTestId('formula-apply')).toBeDisabled(); // unchanged since opened

    // --- the autocomplete: the model's identifiers AND the kinetic law's local parameter ---
    await editor.locator('.cm-content').click();
    await page.keyboard.press('Control+a');
    await page.keyboard.press('Backspace');
    await typeFormula(editor, 'k1');
    const popup = page.locator('.cm-tooltip-autocomplete');
    await expect(popup).toBeVisible({ timeout: 15_000 });
    await expect(popup).toContainText('k1');
    // The kind rides as the completion's icon class (CodeMirror renders `type` as an icon, not
    // text): the offered `k1` IS the kinetic law's local parameter (cholesterol declares no
    // global `k1`; the scope derivation is pinned data-driven in workerSetMath.test.ts).
    // (The kind rides as an aria-hidden icon element — attached, not box-visible.)
    await expect(popup.locator('.cm-completionIcon-localParameter').first()).toBeAttached({
      timeout: 15_000,
    });

    // Finish the formula — with a twist, so the text genuinely DIFFERS from the opening one
    // (an unchanged text must not offer Apply: that is the "repeated Applies are not duplicate
    // history entries" guard) — and apply it: one transaction.
    await page.keyboard.press('Escape');
    await typeFormula(editor, ' * species_1 * 2');
    await expect(editor.getByTestId('formula-status')).toContainText(/parses/, {
      timeout: 15_000,
    });
    const before = await historyState(page);
    await editor.getByTestId('formula-apply').click();
    await expect(editor).toBeHidden({ timeout: 15_000 });
    const after = await historyState(page);
    expect(after.depth).toBe(before.depth + 1);
    const xml = await serialize(page);
    expect(xml).toContain('<ci>species_1</ci>');
    expect(xml).toContain('<cn type="integer">2</cn>');

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});
