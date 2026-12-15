/**
 * The repair walkthrough e2e (task C9 part 2, workbench spec section 8 F-SHOWCASE: "an example in
 * the gallery ('Fix a broken model') opens a model with a few deliberate issues and a side panel
 * that guides the user through repairing it with the editor. This demonstrates the read, repair
 * and validate loop.").
 *
 * The test FOLLOWS THE PANEL: it opens the gallery example, then repairs the three planted
 * issues with the real editors — the inspector form (the compartment's `constant` checkbox), the
 * malformed-value repair path (species `A`'s `initialAmount="oops"`), and the infix formula
 * editor (rule `ar1`'s `ghost` → `A`) — waiting for the automatic re-validation after each
 * transaction. The END STATE is pinned by the walkthrough's own completion criterion (the
 * advisor's condition): the three PLANTED rule ids resolved (`walkthrough-complete`), and —
 * because this self-authored base carries no issues beyond the planted ones — the status bar's
 * honest clean-report wording. The fixture and its modifications are recorded in
 * `web/public/examples/README.md`.
 */

import { test, expect, type Page } from '@playwright/test';

/** Opens the walkthrough example from the gallery (the File menu carries it). */
async function openWalkthroughExample(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByTestId('file-menu').click();
  await page.getByTestId('examples-toggle').click();
  await page.getByTestId('example-fix_broken_model_selfauthored').click();
  // The panel opens with the example (the store keys it to the file name).
  await expect(page.getByTestId('walkthrough-panel')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
}

/** Waits for the first validation to land and the step's "Go to the element" button to appear
 *  (the derivation needs the issue list; before it, the steps are open without targets). */
async function waitStepReady(page: Page, ruleId: string): Promise<void> {
  await expect(page.getByTestId(`walkthrough-go-${ruleId}`)).toBeVisible({ timeout: 30_000 });
}

/** Waits for a planted step to close (its rule id left the report — the automatic validation
 *  re-ran after the edit; the debounce plus the validation is inside the timeout). */
async function waitStepFixed(page: Page, ruleId: string): Promise<void> {
  await expect(page.getByTestId(`walkthrough-step-${ruleId}`)).toHaveAttribute(
    'data-status',
    'fixed',
    { timeout: 30_000 },
  );
}

test.describe('F-SHOWCASE: the repair walkthrough (spec section 8)', () => {
  test.describe.configure({ timeout: 120_000 });

  test('the gallery example opens the panel with the three planted issues tracked', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') {
        errors.push(message.text());
      }
    });
    page.on('pageerror', (error) => errors.push(String(error)));
    await openWalkthroughExample(page);
    await expect(page.getByTestId('walkthrough-progress')).toContainText('0 of 3 planted');
    for (const ruleId of ['20517', '20618', '10215']) {
      await expect(page.getByTestId(`walkthrough-step-${ruleId}`)).toHaveAttribute(
        'data-status',
        'open',
      );
    }
    // The status bar carries the honest issue count (5: the three planted rules + their two
    // not-validated lints — the fixture's README and header comment pin this).
    await expect(page.getByTestId('issue-count')).toContainText('5 issues', { timeout: 30_000 });
    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });

  test('following the panel repairs all three planted issues until the report is clean', async ({
    page,
  }) => {
    await openWalkthroughExample(page);

    // --- 1. rule 20517: the compartment's missing `constant` — the inspector form's checkbox.
    await waitStepReady(page, '20517');
    await page.getByTestId('walkthrough-go-20517').click();
    await expect(page.getByTestId('inspector-kind')).toHaveText('compartment', {
      timeout: 20_000,
    });
    await expect(page.getByTestId('inspector-field-constant')).toBeVisible();
    // The attribute is ABSENT (that is the planted issue): the form shows the em dash and the
    // "set" control, which reveals the true/false picker (the 20517 repair path).
    await page.getByTestId('field-set-constant').click();
    await page.getByTestId('field-select-constant').selectOption('true');
    await waitStepFixed(page, '20517');
    await expect(page.getByTestId('walkthrough-progress')).toContainText('1 of 3');

    // --- 2. rule 20618: species A's `initialAmount="oops"` — the malformed-value repair path.
    await waitStepReady(page, '20618');
    await page.getByTestId('walkthrough-go-20618').click();
    await expect(page.getByTestId('inspector-kind')).toHaveText('species', { timeout: 20_000 });
    const amountInput = page.getByTestId('field-input-initialAmount');
    await expect(amountInput).toHaveValue('oops', { timeout: 20_000 });
    // The raw value with its parse error (the red marker path of F-INSPECT).
    await expect(page.getByTestId('inspector-field-initialAmount')).toContainText(/number|float/i);
    await amountInput.click();
    await amountInput.press('ControlOrMeta+a');
    await amountInput.fill('2.5');
    await amountInput.press('Enter'); // Enter commits (decision D23)
    await waitStepFixed(page, '20618');
    await expect(page.getByTestId('walkthrough-progress')).toContainText('2 of 3');

    // --- 3. rule 10215: the formula's `ghost` — the infix editor (the panel routes to the RULE,
    // not the <ci>: the ci has no editable form of its own).
    await waitStepReady(page, '10215');
    await page.getByTestId('walkthrough-go-10215').click();
    await expect(page.getByTestId('inspector-kind')).toHaveText('assignmentRule', {
      timeout: 20_000,
    });
    // The formula field: open its <details>, switch to the infix editor.
    const details = page.getByTestId('inspector-math-math');
    await expect(details).toBeVisible({ timeout: 20_000 });
    const open = await details.evaluate((node) => (node as HTMLDetailsElement).open);
    if (!open) {
      await details.locator('summary').click();
    }
    const infixButton = page.getByTestId('math-infix-button');
    await expect(infixButton).toBeEnabled({ timeout: 20_000 });
    await infixButton.click();
    const editor = page.getByTestId('formula-editor');
    await expect(editor).toBeVisible({ timeout: 20_000 });
    // The stored formula reads as `ghost + 1`; replace it with the declared species.
    const content = editor.locator('.cm-content');
    await content.click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('A + 1');
    await expect(page.getByTestId('formula-status')).toContainText(/parses/, { timeout: 20_000 });
    await page.getByTestId('formula-apply').click();
    await waitStepFixed(page, '10215');

    // --- The end state: the panel's completion criterion (the planted rule ids resolved) AND,
    // on this self-authored base, the clean report — both pinned.
    await expect(page.getByTestId('walkthrough-complete')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('walkthrough-complete')).toContainText(
      'All 3 planted issues are repaired',
    );
    // The status bar's honest clean-report wording (the zero-issues branch carries no count
    // testid; the overview's `issue-count` is not on screen — the route is on the rule).
    await expect(
      page.getByText(
        /No issues found by the checks this library implements — see the coverage box/,
      ),
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('status-issue-count')).toHaveCount(0);
    // The chip closes/reopens: the panel's close button hides it, the chip brings it back.
    await page.getByTestId('walkthrough-close').click();
    await expect(page.getByTestId('walkthrough-panel')).toHaveCount(0);
    const chip = page.getByTestId('walkthrough-chip');
    await expect(chip).toBeVisible();
    await expect(chip).toContainText('3/3 repaired');
    await chip.click();
    await expect(page.getByTestId('walkthrough-panel')).toBeVisible();
  });

  test('a different document does not carry the walkthrough (the panel is the example\u2019s)', async ({
    page,
  }) => {
    await openWalkthroughExample(page);
    await expect(page.getByTestId('walkthrough-panel')).toBeVisible();
    // Opening another example closes the walkthrough with the document.
    await page.getByTestId('file-menu').click();
    await page.getByTestId('examples-toggle').click();
    await page.getByTestId('example-level1_minimal_selfauthored').click();
    await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('walkthrough-panel')).toHaveCount(0);
    await expect(page.getByTestId('walkthrough-chip')).toHaveCount(0);
  });
});
