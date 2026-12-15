/**
 * The editing e2e suite (task C4 part 1 acceptance criteria; workbench spec sections 4.6 and 8
 * F-EDIT).
 *
 *  - **the AC cycle** — create a species, create a reaction referencing it, delete the reaction,
 *    undo, redo: the document serialisation matches at each step (compared byte-for-byte through
 *    the `window.sbmlWorkbench` console handle — the read-only subset of F-SHOWCASE's developer
 *    handle that landed with this task, and the oracle the AC needs), and the CREATE actions
 *    introduce no validation issues. The advisor's scoping condition is honoured explicitly: the
 *    baseline is stated (a fresh blank model reports "no issues found by the checks this library
 *    implements" — zero issues), and every create must leave that state untouched. The
 *    kinetic-law-from-infix half of the AC's create clause is task C5's (noted in PROGRESS.md);
 *    a reaction without a kinetic law validates cleanly, so the cycle does not need it.
 *  - **the stale-selection guard** — select the created object, undo its creation: the UI lands
 *    on a clean overview state with zero console errors (the advisor's condition).
 *  - **the 20517 repair** — the library README's example (a compartment missing `constant`)
 *    repaired through the inspector's form clears the rule (spec section 9.1 row 9's AC).
 *  - **the dirty marker and the close guard** — the title/tab marker appears after an edit and
 *    the `beforeunload` handler is registered and exercised (the method is recorded in the
 *    TASK-LOG block: Playwright cannot show the native prompt headless, so the test verifies the
 *    handler's registration AND calls it with a synthetic event, asserting the signal it sets).
 *
 * Every test also asserts ZERO console errors (the strict pattern of `inspectSweep.spec.ts`).
 */

import { test, expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('./fixtures', import.meta.url));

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

/** The serialisation oracle: the `window.sbmlWorkbench` console handle (the read-only subset of
 *  spec section 8 F-SHOWCASE's developer handle, landed with task C4 part 1 as the AC's oracle). */
async function serialize(page: Page): Promise<string> {
  const xml = await page.evaluate(async () => {
    const handle = window.sbmlWorkbench;
    if (handle === undefined) {
      throw new Error('window.sbmlWorkbench is not installed');
    }
    return await handle.serialize();
  });
  return xml;
}

async function newBlankModel(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByTestId('file-menu').click();
  await page.getByTestId('new-document').click();
  await expect(page.getByTestId('summary-model-id')).toHaveText('model_1', { timeout: 20_000 });
  // The baseline, stated explicitly (the advisor's scoping condition): a fresh blank model
  // reports no issues found by the checks this library implements.
  await expect(page.getByTestId('issue-count')).toContainText(
    'No issues found by the checks this library implements.',
    { timeout: 20_000 },
  );
}

/** The virtualised table renders no rows until its scroll element is measured (an async
 *  ResizeObserver; it lags seconds under parallel load — the pattern the C2 suite established),
 *  so every row count waits for the settled state first: a row, the empty note, or the error. */
async function expectTableSettled(page: Page): Promise<void> {
  const settled = page
    .getByTestId('table-row')
    .or(page.getByTestId('table-empty'))
    .or(page.getByTestId('table-error'));
  await expect(settled.first()).toBeVisible({ timeout: 20_000 });
}

/** Creates one object through the overview's "Create an object" section. */
async function createFromOverview(page: Page, kind: string): Promise<void> {
  await page.evaluate(() => {
    window.location.hash = '#/overview';
  });
  await page.getByTestId(`create-from-overview-${kind}`).click();
  await expect(page.getByTestId('create-dialog')).toBeVisible();
}

test.describe('the C4 editing cycle (task GC4A)', () => {
  test('create species -> create reaction -> delete -> undo -> redo, serialisation matching at each step', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await newBlankModel(page);
    const baseline = await serialize(page);
    expect(baseline).toContain('<model');
    expect(baseline).toContain('<compartment');

    // --- create the species (the dialog asks the required attributes; the suggestion is s1) ---
    await createFromOverview(page, 'species');
    await expect(page.getByTestId('create-id')).toHaveValue('s1');
    await page.getByTestId('create-attr-compartment').fill('compartment_1');
    // A species needs exactly one of initialConcentration/initialAmount/initialCount; the
    // dialog's optional-attributes disclosure carries it (the manifest does not mark it
    // required, and the validator reports the rest — the dialog knows no class by name).
    await page.getByTestId('create-optional').locator('summary').click();
    await page.getByTestId('create-optional-initialConcentration').fill('1');
    await page.getByTestId('create-submit').click();
    await expect(page.getByTestId('create-dialog')).toBeHidden();
    await expect(page.getByTestId('inspector-kind')).toHaveText('species', { timeout: 20_000 });
    await expect(page.getByTestId('inspector-name')).toHaveCount(0);
    // The create introduced no issues: the baseline state (zero) holds (the advisor's scoping).
    // The status bar carries the honest wording (the overview's issue-count lives behind the
    // object route's table view — decision D16).
    await expect(page.getByText(NO_ISSUES).first()).toBeVisible({ timeout: 20_000 });
    const afterSpecies = await serialize(page);
    expect(afterSpecies).not.toBe(baseline);
    expect(afterSpecies).toContain('id="s1"');
    expect(afterSpecies).toContain('<listOfSpecies>');

    // --- create the reaction referencing it: two reactants would be one transaction; here one ---
    await createFromOverview(page, 'reaction');
    await expect(page.getByTestId('create-id')).toHaveValue('r1');
    // `reversible` is required by the manifest and defaults to SBML's own default: true.
    await expect(page.getByTestId('create-attr-reversible')).toBeChecked();
    await page.getByTestId('create-add-reactants').click();
    await page.getByTestId('create-reactants-species-0').fill('s1');
    await page.getByTestId('create-reactants-stoich-0').fill('1');
    await page.getByTestId('create-submit').click();
    await expect(page.getByTestId('create-dialog')).toBeHidden();
    await expect(page.getByTestId('inspector-kind')).toHaveText('reaction', { timeout: 20_000 });
    await expect(page.getByText(NO_ISSUES).first()).toBeVisible({ timeout: 20_000 });
    const afterReaction = await serialize(page);
    expect(afterReaction).toContain('<reaction');
    expect(afterReaction).toContain('species="s1"');

    // --- delete the reaction (task C6: the confirmation lists the references that would be
    //     left dangling — this one has none, and the dialog says so honestly) ---
    await page.getByTestId('delete-object').click();
    await expect(page.getByTestId('confirm-dialog')).toBeVisible();
    await expect(page.getByTestId('delete-dangling-none')).toContainText(
      'No references to r1 were found',
      { timeout: 20_000 },
    );
    await page.getByTestId('confirm-delete').click();
    await expect(page.getByTestId('confirm-dialog')).toBeHidden();
    // The selection named the deleted object: the stale-selection guard lands on the overview.
    await expect(page.getByTestId('inspector')).toContainText('Nothing selected', {
      timeout: 20_000,
    });
    const afterDelete = await serialize(page);
    expect(afterDelete).not.toContain('<reaction');
    expect(afterDelete).toContain('id="s1"'); // the species survives

    // --- undo restores the reaction byte-for-byte; redo deletes it again ---
    await expect(page.getByTestId('undo-button')).toBeEnabled();
    await page.getByTestId('undo-button').click();
    await expect(page.getByTestId('redo-button')).toBeEnabled();
    expect(await serialize(page)).toBe(afterReaction);

    await page.getByTestId('redo-button').click();
    expect(await serialize(page)).toBe(afterDelete);

    // --- and the whole cycle undoes back to the baseline, byte-for-byte (three transactions:
    //     species create, reaction create, reaction delete) ---
    for (let i = 0; i < 3; i += 1) {
      await page.getByTestId('undo-button').click();
    }
    await expect(page.getByTestId('undo-button')).toBeDisabled();
    expect(await serialize(page)).toBe(baseline);

    expect(errors).toEqual([]);
  });

  test('selecting the created object and undoing its creation leaves a usable UI', async ({
    page,
  }) => {
    // The advisor's stale-handle condition: after an undo re-parses the document, a selection
    // that no longer resolves must clear or re-resolve — here it clears to the overview, with no
    // console errors and no crash.
    const errors = collectErrors(page);
    await newBlankModel(page);
    await createFromOverview(page, 'species');
    await expect(page.getByTestId('create-id')).toHaveValue('s1');
    await page.getByTestId('create-attr-compartment').fill('compartment_1');
    await page.getByTestId('create-optional').locator('summary').click();
    await page.getByTestId('create-optional-initialConcentration').fill('1');
    await page.getByTestId('create-submit').click();
    await expect(page.getByTestId('inspector-kind')).toHaveText('species', { timeout: 20_000 });
    expect(page.url()).toContain('#/object/');

    await page.getByTestId('undo-button').click();
    // The selection named the deleted species: the guard lands on the overview, cleanly.
    await expect(page.getByTestId('inspector')).toContainText('Nothing selected', {
      timeout: 20_000,
    });
    await expect(page.getByTestId('undo-button')).toBeDisabled();
    // The document is usable again: the compartment is still there and selectable.
    await page.evaluate(() => {
      window.location.hash = '#/group/compartments';
    });
    await expectTableSettled(page);
    await expect(page.getByTestId('table-row')).toHaveCount(1, { timeout: 20_000 });
    await page.getByTestId('table-row').first().click();
    await expect(page.getByTestId('inspector-kind')).toHaveText('compartment', {
      timeout: 20_000,
    });
    expect(errors).toEqual([]);
  });

  test('repairing the README example (missing constant) through the form clears rule 20517', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page
      .getByTestId('file-input')
      .setInputFiles(`${FIXTURES}/readme_compartment_selfauthored.xml`);
    await expect(page.getByTestId('summary-model-id')).toHaveText('example', { timeout: 20_000 });
    // The baseline: rule 20517 plus its not-validated note — two issues.
    await expect(page.getByTestId('status-issue-count')).toHaveText(
      '2 issues found by the checks this library implements',
      { timeout: 20_000 },
    );

    await page.evaluate(() => {
      window.location.hash = '#/group/compartments';
    });
    await expectTableSettled(page);
    await expect(page.getByTestId('table-row')).toHaveCount(1, { timeout: 20_000 });
    await page.getByTestId('table-row').first().click();
    await expect(page.getByTestId('inspector-kind')).toHaveText('compartment', {
      timeout: 20_000,
    });

    // The `constant` attribute is absent: the field offers the set control, and the boolean
    // picker writes `true` (the README's own repair: "The cell has a fixed size").
    await expect(page.getByTestId('field-set-constant')).toBeVisible();
    await page.getByTestId('field-set-constant').click();
    await page.getByTestId('field-select-constant').selectOption('true');

    // The repair: the rule is gone and the document reports no issues found by the checks this
    // library implements (the README's claim: "the validator runs those checks and returns an
    // empty report").
    await expect(page.getByTestId('status-issue-count')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByText(NO_ISSUES).first()).toBeVisible();
    const xml = await serialize(page);
    expect(xml).toContain('constant="true"');
    // The field is now a real checkbox carrying the value.
    await expect(page.getByTestId('field-checkbox-constant')).toBeChecked();

    expect(errors).toEqual([]);
  });

  test('the dirty marker appears after an edit and the beforeunload guard is registered and fires', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await newBlankModel(page);
    // A fresh document is clean: no marker, no handler.
    expect(await page.title()).toBe('SBML Workbench');
    expect(await page.evaluate(() => window.onbeforeunload)).toBe(null);

    // One edit transaction: the model's `name` attribute (absent -> set -> text).
    await page.evaluate(() => {
      window.location.hash = '#/object/model/model_1';
    });
    await expect(page.getByTestId('inspector-kind')).toHaveText('model', { timeout: 20_000 });
    await expect(page.getByTestId('field-set-name')).toBeVisible();
    await page.getByTestId('field-set-name').click();
    await page.getByTestId('field-input-name').fill('Test model');
    await page.getByTestId('field-input-name').press('Enter');

    // The dirty marker (spec section 8 F-EDIT: "The window title and tab show a dirty marker").
    await expect.poll(async () => page.title()).toMatch(/^● /);
    // The close guard: the handler is registered AND it sets the signal (the method is recorded
    // in the TASK-LOG block — Playwright cannot show the native prompt headless, so the test
    // exercises the handler's own logic instead of the browser chrome).
    const guard = await page.evaluate(() => {
      const handler = window.onbeforeunload as ((event: Event) => unknown) | null;
      if (handler === null) {
        return { registered: false };
      }
      const event = new Event('beforeunload', { cancelable: true });
      const returnValue = handler(event);
      return {
        registered: true,
        prevented: event.defaultPrevented,
        returnValue: typeof returnValue === 'string' ? returnValue : null,
      };
    });
    expect(guard.registered).toBe(true);
    expect(guard.prevented).toBe(true);
    expect(guard.returnValue).toContain('not saved');

    // A reload drops the session (autosave is task C9's F-PERSIST) and the title is clean again.
    await page.reload();
    await expect(page.locator('[data-document-open="no"]')).toBeVisible({ timeout: 20_000 });
    expect(await page.title()).not.toMatch(/^● /);
    expect(await page.evaluate(() => window.onbeforeunload)).toBe(null);

    expect(errors).toEqual([]);
  });

  test('an invalid SId does not commit: the field shows the syntax error inline', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await newBlankModel(page);
    await page.evaluate(() => {
      window.location.hash = '#/group/compartments';
    });
    await expectTableSettled(page);
    await expect(page.getByTestId('table-row')).toHaveCount(1, { timeout: 20_000 });
    await page.getByTestId('table-row').first().click();
    await expect(page.getByTestId('inspector-kind')).toHaveText('compartment', {
      timeout: 20_000,
    });
    // The id field carries a valid SId; replacing it with an invalid one and pressing Enter is
    // refused inline (decision D23: validation on input, an invalid value does not commit).
    const before = await serialize(page);
    await page.getByTestId('field-input-id').fill('9 bad id');
    await page.getByTestId('field-input-id').press('Enter');
    await expect(page.getByTestId('field-error-id')).toContainText('not a valid SId', {
      timeout: 10_000,
    });
    expect(await serialize(page)).toBe(before);
    // A valid value commits.
    await page.getByTestId('field-input-id').fill('cell_renamed');
    await page.getByTestId('field-input-id').press('Enter');
    await expect.poll(async () => (await serialize(page)).includes('id="cell_renamed"')).toBe(true);
    expect(errors).toEqual([]);
  });
});
