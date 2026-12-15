/**
 * The formula display e2e (task C3 acceptance; workbench spec section 8 F-MATH, display half):
 * "kinetic laws and rules in at least two example fixtures render as typeset MathML in the
 * inspector with no console errors".
 *
 * Fixtures and targets (verified against the files before writing the assertions):
 *
 *  - cholesterol's `assignmentRule[2]` (ActEndstim) carries `divide` and `exp` — the rendered
 *    MathML must carry an `mfrac` and the upright function name;
 *  - cholesterol's `reaction_1` kinetic law is `k1 * species_1` — an `mrow` with the `×` glyph;
 *  - Mukandavire2020's `Susceptible_to_Exposed` kinetic law calls the model-defined function
 *    `Rate_Law_for_reaction` — the ci-operator call form. The test FIRST asserts the fixture
 *    actually contains `<math>` content (count > 0 read from the file), per the honesty
 *    condition: a fixture without formulas must not be used to "prove" rendering.
 *
 * Also covered: the not-representable fallback on the self-authored `math_fallbacks_selfauthored`
 * fixture (the `<semantics>`, `<gcd/>` and `rational`-`cn` rules show the raw XML with the
 * worker's explanation, while the rest of the inspector keeps working — failure isolation), the
 * representable control rule on the same fixture, the label-mode toggle (names ↔ ids, the store
 * setting the renderer reads), and the disabled infix placeholder (C5).
 */

import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('fixtures', import.meta.url));
const EXAMPLES = fileURLToPath(new URL('../public/examples', import.meta.url));

/** Collects every console error and page error of the session (the suite's error discipline). */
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

async function openFile(page: Page, path: string): Promise<void> {
  await page.getByTestId('file-input').setInputFiles(path);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
}

/** Navigates by assigning the hash (the same thing pasting a URL does; the store's hashchange
 *  listener moves the route — spec section 7.2: selection is linkable). */
async function gotoHash(page: Page, hash: string): Promise<void> {
  await page.evaluate((value) => {
    window.location.hash = value;
  }, hash);
}

function objectHash(kind: string, id: string): string {
  return `#/object/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`;
}

function objectPathHash(kind: string, path: string): string {
  return `#/object/${encodeURIComponent(kind)}/@${encodeURIComponent(path)}`;
}

/** Opens the inspector's details of one math field and waits for the field's toolbar. */
async function openMathField(page: Page, field: string) {
  const details = page.getByTestId(`inspector-math-${field}`);
  await expect(details).toBeVisible({ timeout: 15_000 });
  await details.locator('summary').click();
  return details;
}

test.describe('F-MATH display (spec section 8): typeset formulas in the inspector', () => {
  test('a cholesterol rule with divide and exp renders as MathML, with no console errors', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openFile(page, resolve(EXAMPLES, 'cholesterol_metabolism_and_atherosclerosis.xml'));

    // assignmentRule[2] (the ActEndstim rule): its formula carries <divide> and <exp>.
    await gotoHash(
      page,
      objectPathHash('assignmentRule', 'sbml/model[0]/listOfRules[7]/assignmentRule[2]'),
    );
    const details = await openMathField(page, 'math');

    const rendered = details.getByTestId('math-rendered');
    await expect(rendered).toBeVisible({ timeout: 15_000 });
    const math = rendered.locator('math');
    await expect(math).toBeVisible();
    // The fraction of the <divide>, the upright function name, and identifiers.
    await expect(rendered.locator('mfrac').first()).toBeVisible();
    await expect(
      rendered.locator('mi[mathvariant="normal"]', { hasText: 'exp' }).first(),
    ).toBeVisible();
    await expect(rendered.locator('mn').first()).toBeVisible();
    await expect(rendered.locator('mi').first()).toBeVisible();
    // The fallback and the error paths must NOT have fired for a representable formula.
    await expect(details.getByTestId('math-fallback')).toHaveCount(0);
    await expect(details.getByTestId('math-error')).toHaveCount(0);
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('a cholesterol reaction kinetic law renders (k1 * species_1)', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openFile(page, resolve(EXAMPLES, 'cholesterol_metabolism_and_atherosclerosis.xml'));

    await gotoHash(page, objectHash('reaction', 'reaction_1'));
    const details = await openMathField(page, 'kineticLaw.math');
    const rendered = details.getByTestId('math-rendered');
    await expect(rendered).toBeVisible({ timeout: 15_000 });
    await expect(rendered.locator('math')).toBeVisible();
    // `times` renders as the × glyph between two identifiers.
    await expect(rendered.locator('mo', { hasText: '×' }).first()).toBeVisible();
    await expect(rendered.locator('mi', { hasText: 'k1' }).first()).toBeVisible();
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('the second bundled example renders too — after proving it HAS formulas', async ({
    page,
  }) => {
    // Honesty condition (the advisor's): assert the fixture actually contains <math> content
    // BEFORE asserting rendered MathML for it.
    const text = readFileSync(resolve(EXAMPLES, 'Mukandavire2020.xml'), 'utf8');
    const mathCount = (text.match(/<math[\s>]/g) ?? []).length;
    expect(
      mathCount,
      'the second example must contain formulas to prove rendering with',
    ).toBeGreaterThan(0);

    const errors = collectErrors(page);
    await page.goto('/');
    await openFile(page, resolve(EXAMPLES, 'Mukandavire2020.xml'));

    // Susceptible_to_Exposed: its law calls the model-defined function Rate_Law_for_reaction —
    // the ci-operator call form renders as an upright name with parentheses. In the default
    // "names" label mode the call shows the function's NAME ("Rate Law for reaction") — the
    // worker's ci-label resolution proving itself in the browser.
    await gotoHash(page, objectHash('reaction', 'Susceptible_to_Exposed'));
    const details = await openMathField(page, 'kineticLaw.math');
    const rendered = details.getByTestId('math-rendered');
    await expect(rendered).toBeVisible({ timeout: 15_000 });
    await expect(rendered.locator('math')).toBeVisible();
    await expect(
      rendered.locator('mi[mathvariant="normal"]', { hasText: 'Rate Law for reaction' }).first(),
    ).toBeVisible();
    await expect(rendered.locator('mo', { hasText: '×' }).first()).toBeVisible();
    await expect(details.getByTestId('math-fallback')).toHaveCount(0);
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});

test.describe('F-MATH fallbacks and controls (spec section 8): the self-authored fixture', () => {
  test('an unrepresentable formula shows the raw XML with the explanation; the rest of the inspector keeps working', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openFile(page, resolve(FIXTURES, 'math_fallbacks_selfauthored.xml'));

    // The <semantics> rule: fallback + explanation + stored XML; no typeset surface.
    await gotoHash(page, objectHash('assignmentRule', 'rule_with_semantics'));
    const semantics = await openMathField(page, 'math');
    await expect(semantics.getByTestId('math-fallback')).toBeVisible({ timeout: 15_000 });
    await expect(semantics.getByTestId('math-fallback')).toContainText('<semantics>');
    await expect(semantics.getByTestId('math-fallback')).toContainText(
      'typesets only what the formula tree can represent faithfully',
    );
    await expect(semantics.getByTestId('math-raw')).toContainText('<semantics>');
    await expect(semantics.getByTestId('math-rendered')).toHaveCount(0);
    // Failure isolation: the object's own form is still there (it comes from read.object).
    await expect(page.getByTestId('inspector-form')).toBeVisible();
    await expect(page.getByTestId('inspector-kind')).toContainText('assignmentRule');

    // The out-of-subset operator (<gcd/>) and the rational number literal fall back too.
    await gotoHash(page, objectHash('assignmentRule', 'rule_with_gcd'));
    const gcd = await openMathField(page, 'math');
    await expect(gcd.getByTestId('math-fallback')).toContainText('<gcd>', { timeout: 15_000 });

    await gotoHash(page, objectHash('assignmentRule', 'rule_with_rational_cn'));
    const rational = await openMathField(page, 'math');
    await expect(rational.getByTestId('math-fallback')).toContainText('<sep>', { timeout: 15_000 });

    // The control rule renders (the fallback is not a blanket failure).
    await gotoHash(page, objectHash('assignmentRule', 'rule_plain_math'));
    const plain = await openMathField(page, 'math');
    await expect(plain.getByTestId('math-rendered')).toBeVisible({ timeout: 15_000 });
    await expect(plain.getByTestId('math-rendered').locator('math')).toBeVisible();
    await expect(plain.getByTestId('math-fallback')).toHaveCount(0);

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('the label-mode toggle switches identifiers between the object name and the id', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openFile(page, resolve(FIXTURES, 'math_fallbacks_selfauthored.xml'));
    await gotoHash(page, objectHash('assignmentRule', 'rule_plain_math'));
    const details = await openMathField(page, 'math');
    const rendered = details.getByTestId('math-rendered');
    await expect(rendered).toBeVisible({ timeout: 15_000 });

    // Default mode: names — the parameter `p1` has the name "p1 concentration".
    await expect(rendered.locator('mi', { hasText: 'p1 concentration' }).first()).toBeVisible();
    // Switch to ids: the rendered formula shows the id and no longer the name.
    await page.getByTestId('label-mode-toggle').getByRole('button', { name: 'ids' }).click();
    await expect(rendered.locator('mi', { hasText: 'p1 concentration' })).toHaveCount(0, {
      timeout: 10_000,
    });
    await expect(rendered.locator('mi', { hasText: /^p1$/ }).first()).toBeVisible();
    // And back.
    await page.getByTestId('label-mode-toggle').getByRole('button', { name: 'names' }).click();
    await expect(rendered.locator('mi', { hasText: 'p1 concentration' }).first()).toBeVisible();

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('the raw-XML view shows the stored source, and the infix control opens the C5 editor for a lossless formula', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openFile(page, resolve(FIXTURES, 'math_fallbacks_selfauthored.xml'));
    await gotoHash(page, objectHash('assignmentRule', 'rule_plain_math'));
    const details = await openMathField(page, 'math');

    const rawButton = details.getByRole('button', { name: 'Raw XML' });
    await rawButton.click();
    await expect(details.getByTestId('math-raw')).toContainText('<apply>', { timeout: 10_000 });
    await expect(details.getByTestId('math-rendered')).toHaveCount(0);
    await details.getByRole('button', { name: 'Typeset' }).click();
    await expect(details.getByTestId('math-rendered')).toBeVisible();

    // Task C5: the infix control is live — this formula (`p1 + 1`) is losslessly editable, so
    // the button opens the CodeMirror editor seeded with the A3 verdict's text.
    const infix = details.getByTestId('math-infix-button');
    await expect(infix).toBeEnabled();
    await infix.click();
    await expect(details.getByTestId('formula-editor')).toBeVisible();
    await expect(details.locator('.cm-content')).toContainText('p1 + 1', { timeout: 10_000 });
    // The editor's first parse runs immediately: the clean text enables nothing to apply (the
    // text is unchanged) and the status says so.
    await expect(details.getByTestId('formula-apply')).toBeDisabled();
    await expect(details.getByTestId('formula-status')).toContainText(/parses/);

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});
