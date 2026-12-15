/**
 * The references e2e suite (task C6 acceptance criteria; workbench spec sections 6.2 and 8
 * F-EDIT/F-INSPECT):
 *
 *  - **the "Used by" list** — the inspector's reference sites on the cholesterol fixture's
 *    `species_7` (40 sites: 18 attribute + 22 MathML `<ci>`), each clickable to the referring
 *    element;
 *  - **the rename refactoring** — the dialog previews the changed sites (41: the declaration +
 *    40 references), applies as ONE transaction (the history depth moves by exactly one),
 *    updates the references INCLUDING the MathML `<ci>` occurrences, re-validates (the scoped
 *    comparison: cholesterol carries 300 pre-existing issues, so "clean" means the count does
 *    NOT grow — the multiset equality itself is pinned by `tests/workerReferences.test.ts`),
 *    and is undoable in one step (byte-identical restoration);
 *  - **the refusal** — renaming to a taken identifier shows the dialog's `alreadyTaken` state
 *    (the marker model; the unit test proves all three states branch on the marker, never on the
 *    message) and leaves the document byte-identical;
 *  - **the safe delete** — deleting a referenced species lists its dangling references in the
 *    confirmation;
 *  - **the comp chain** — on the self-authored comp fixture, the rename lists the chain
 *    reference with `rewritten: false` ("not rewritten (v1 scope)") and the serialisation keeps
 *    its value;
 *  - **the reference picker** — the compartment field's picker is manifest-driven (its options
 *    are the document's compartments), a non-matching value shows the warning, and picking a
 *    valid target clears it and commits.
 *
 * Every test also asserts ZERO console errors (the strict pattern of `inspectSweep.spec.ts`).
 */

import { test, expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const EXAMPLES = fileURLToPath(new URL('../public/examples', import.meta.url));
const FIXTURES = fileURLToPath(new URL('./fixtures', import.meta.url));

// Cholesterol's open + validate cycle plus a rename probe parse: the C5 suite's timeout, the
// default 30 s is too tight for the 320 KB fixture under parallel load.
test.describe.configure({ timeout: 120_000 });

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
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(path);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 30_000 });
}

/** Opens cholesterol and waits for the automatic (debounced) validation to land. */
async function openCholesterol(page: Page): Promise<void> {
  await openFile(page, `${EXAMPLES}/cholesterol_metabolism_and_atherosclerosis.xml`);
  await expect(page.getByTestId('status-issue-count')).toHaveText(
    '300 issues found by the checks this library implements',
    { timeout: 30_000 },
  );
}

/** Navigates by assigning the hash (the store's hashchange listener moves the route — the
 *  pattern the earlier suites established). */
async function gotoHash(page: Page, hash: string): Promise<void> {
  await page.evaluate((value) => {
    window.location.hash = value;
  }, hash);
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

async function historyState(page: Page): Promise<{ depth: number; canUndo: boolean }> {
  return page.evaluate(async () => {
    const handle = window.sbmlWorkbench;
    if (handle === undefined) {
      throw new Error('window.sbmlWorkbench is not installed');
    }
    return await handle.historyState();
  });
}

test.describe('the references features (task GC6)', () => {
  test('the inspector\u2019s "Used by" lists all 40 sites of species_7, MathML included, and they are clickable', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openCholesterol(page);
    await gotoHash(page, '#/object/species/species_7');

    const section = page.getByTestId('inspector-used-by');
    await expect(section).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('used-by-count')).toHaveText(
      '40 reference sites refer to species_7:',
      { timeout: 30_000 },
    );
    await expect(page.getByTestId('used-by-row')).toHaveCount(40);
    // The MathML `<ci>` sites are there (the fixture's formulas spell species_7 22 times).
    const mathRows = page.getByTestId('used-by-row').filter({
      hasText: 'formula identifier (MathML <ci>)',
    });
    expect(await mathRows.count()).toBe(22);

    // Clickable: the first MathML site's link selects the object whose formula holds it (the
    // route leaves species_7 and the inspector shows the owner).
    await mathRows.first().getByTestId('used-by-link').click();
    await expect(page.getByTestId('inspector-kind')).not.toHaveText('species', {
      timeout: 20_000,
    });
    expect(page.url()).toContain('#/object/');
    expect(page.url()).not.toContain('species_7');
    expect(errors).toEqual([]);
  });

  test('the rename refactoring: preview 41 sites, ONE transaction, <ci> sites included, scoped validation, one-step undo', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openCholesterol(page);
    await gotoHash(page, '#/object/species/species_7');
    await expect(page.getByTestId('inspector-kind')).toHaveText('species', { timeout: 30_000 });

    const baseline = await serialize(page);
    const before = await historyState(page);

    // --- the dialog opens with the preview (the sites + the declaration) ---
    await page.getByTestId('rename-object').click();
    const dialog = page.getByTestId('rename-dialog');
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('rename-preview-count')).toHaveText(
      '41 sites will change: the declaration of species_7 and 40 reference sites.',
      { timeout: 30_000 },
    );
    await expect(page.getByTestId('rename-site-row')).toHaveCount(41);
    // The preview names the formula sites too (the advisor's <ci> condition).
    await expect(
      page.getByTestId('rename-site-list').getByText('formula identifier (MathML <ci>)').first(),
    ).toBeVisible();

    // --- apply as ONE transaction ---
    await page.getByTestId('rename-new-id').fill('species_7x');
    await page.getByTestId('rename-apply').click();
    await expect(page.getByTestId('rename-outcome')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('rename-outcome-summary')).toContainText('41 sites changed');
    // No comp chain references in cholesterol: the not-rewritten section stays away.
    await expect(page.getByTestId('rename-not-rewritten')).toHaveCount(0);
    await page.getByTestId('rename-close').click();
    await expect(dialog).toBeHidden();

    // The selection followed the renamed object.
    await expect(page.getByTestId('inspector-kind')).toHaveText('species', { timeout: 30_000 });
    expect(page.url()).toContain('species_7x');

    // The document moved: the new id is in, the old one is out (the declaration AND the
    // references — the MathML <ci> texts included).
    const xml = await serialize(page);
    expect(xml).toContain('species_7x');
    expect(/species_7(?!x)/.test(xml)).toBe(false);

    // ONE transaction: the history depth moved by exactly one.
    const after = await historyState(page);
    expect(after.depth).toBe(before.depth + 1);
    expect(after.canUndo).toBe(true);

    // SCOPED validation (the advisor's condition): cholesterol carries 300 pre-existing issues —
    // "validates clean" would be a lie; what must hold is that the report does NOT grow.
    await expect(page.getByTestId('status-issue-count')).toHaveText(
      '300 issues found by the checks this library implements',
      { timeout: 30_000 },
    );

    // Undoable in ONE step: byte-identical restoration.
    await page.getByTestId('undo-button').click();
    await expect
      .poll(async () => (await serialize(page)) === baseline, { timeout: 30_000 })
      .toBe(true);
    expect(errors).toEqual([]);
  });

  test('a taken identifier is refused by the dialog\u2019s alreadyTaken state and writes nothing', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openCholesterol(page);
    await gotoHash(page, '#/object/species/species_7');
    const baseline = await serialize(page);

    await page.getByTestId('rename-object').click();
    await expect(page.getByTestId('rename-preview-count')).toHaveText(
      '41 sites will change: the declaration of species_7 and 40 reference sites.',
      { timeout: 30_000 },
    );
    await page.getByTestId('rename-new-id').fill('species_8'); // exists in the fixture
    await page.getByTestId('rename-apply').click();
    await expect(page.getByTestId('rename-refusal')).toContainText('already taken', {
      timeout: 30_000,
    });
    // The dialog stays open (the user can correct the value), and the document is untouched.
    await expect(page.getByTestId('rename-dialog')).toBeVisible();
    expect(await serialize(page)).toBe(baseline);
    const state = await historyState(page);
    expect(state.canUndo).toBe(false);

    // Escape closes it (the dialog pattern the axe gate holds every dialog to).
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('rename-dialog')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('deleting a referenced species lists its dangling references in the confirmation', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openCholesterol(page);
    await gotoHash(page, '#/object/species/species_7');
    await expect(page.getByTestId('inspector-kind')).toHaveText('species', { timeout: 30_000 });
    // The "Used by" scan lands first; the confirmation reads the same scan.
    await expect(page.getByTestId('used-by-count')).toHaveText(
      '40 reference sites refer to species_7:',
      { timeout: 30_000 },
    );

    const baseline = await serialize(page);
    await page.getByTestId('delete-object').click();
    await expect(page.getByTestId('confirm-dialog')).toBeVisible();
    await expect(page.getByTestId('delete-dangling-heading')).toHaveText(
      '40 reference sites would be left dangling:',
      { timeout: 20_000 },
    );
    await expect(page.getByTestId('delete-dangling-row')).toHaveCount(40);

    // Cancel leaves the document byte-identical.
    await page.getByTestId('confirm-dialog-cancel').click();
    await expect(page.getByTestId('confirm-dialog')).toBeHidden();
    expect(await serialize(page)).toBe(baseline);
    expect(errors).toEqual([]);
  });

  test('the comp chain: the rename lists the chain site as "not rewritten (v1 scope)" and keeps its value', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFile(page, `${FIXTURES}/comp_chain_selfauthored.xml`);
    // The self-authored fixture validates cleanly (pinned by the worker unit test too).
    await expect(page.getByTestId('status-issue-count')).toHaveCount(0, { timeout: 30_000 });

    // The definition's parameter is selectable by its identifier (the B2-4 index gap: the
    // object's subtree reaches the inspector through the @path/sid routes).
    await gotoHash(page, '#/object/parameter/p80');
    await expect(page.getByTestId('inspector-kind')).toHaveText('parameter', { timeout: 30_000 });
    await expect(page.getByTestId('used-by-count')).toHaveText('3 reference sites refer to p80:', {
      timeout: 30_000,
    });
    // All three sites link: the chain reference's owner is the model's p8 (the nearest indexed
    // object above it), the rule sites' owner is the rateRule itself.
    await expect(page.getByTestId('used-by-link')).toHaveCount(3);

    await page.getByTestId('rename-object').click();
    await expect(page.getByTestId('rename-preview-count')).toHaveText(
      '4 sites will change: the declaration of p80 and 3 reference sites.',
      { timeout: 30_000 },
    );
    await page.getByTestId('rename-new-id').fill('p80x');
    await page.getByTestId('rename-apply').click();
    await expect(page.getByTestId('rename-outcome')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('rename-outcome-summary')).toContainText('3 sites changed');

    // The comp chain reference: listed, NOT rewritten (v1 scope), value kept.
    await expect(page.getByTestId('rename-not-rewritten')).toBeVisible();
    await expect(page.getByTestId('rename-not-rewritten-row')).toHaveCount(1);
    await expect(page.getByTestId('rename-not-rewritten-row')).toContainText(
      'replacedElement.idRef',
    );
    await expect(page.getByTestId('rename-not-rewritten-row')).toContainText('keeps p80');
    await page.getByTestId('rename-close').click();

    const xml = await serialize(page);
    expect(xml).toContain('comp:idRef="p80"'); // the chain value survived
    expect(xml).toContain('id="p80x"');
    expect(xml).toContain('variable="p80x"');
    expect(errors).toEqual([]);
  });

  test('package objects: the @path route form selects qual:transition, and its sites link back (C4-4)', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFile(page, `${FIXTURES}/qual_transition_selfauthored.xml`);
    await expect(page.getByTestId('status-issue-count')).toHaveCount(0, { timeout: 30_000 });

    // The D15 `@path` route form with the structural path of a PACKAGE object. Task C6 extended
    // the TS path parser for qualified segments (API-FINDINGS C4-4); the empirical fact recorded
    // there is corrected by this test's fixture: the binding's `path()` emits LOCAL names even
    // for prefixed elements (`transition[0]`, `prefix()` = `qual`), so the route form works for
    // package objects — and keeps working if a segment ever carries a prefix.
    const transitionPath = 'sbml/model[0]/listOfTransitions[2]/transition[0]';
    await gotoHash(page, `#/object/transition/@${encodeURIComponent(transitionPath)}`);
    await expect(page.getByTestId('inspector-kind')).toHaveText('transition', { timeout: 30_000 });
    // The package object's own identifier (qual:id) is read: the form names it.
    await expect(page.getByTestId('inspector').getByText('t1').first()).toBeVisible();

    // A package object in "Used by": the qualitative species qs1 is referred to by the
    // transition's `qual:input`; the site's carrier lives below the transition (not directly in
    // the model), and its owner walk lands on the transition — the link selects it.
    await gotoHash(page, '#/object/qualitativeSpecies/qs1');
    await expect(page.getByTestId('used-by-count')).toHaveText('1 reference site refers to qs1:', {
      timeout: 30_000,
    });
    const row = page.getByTestId('used-by-row');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('input.qualitativeSpecies');
    await row.getByTestId('used-by-link').click();
    await expect(page.getByTestId('inspector-kind')).toHaveText('transition', {
      timeout: 30_000,
    });
    expect(page.url()).toContain('#/object/transition/t1');
    expect(errors).toEqual([]);
  });

  test('the reference picker is manifest-driven: options from refTargets, warning on a non-match, pick commits', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openCholesterol(page);
    await gotoHash(page, '#/object/species/species_7');
    await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 30_000 });

    // The compartment field is an SIdRef with refTargets [Compartment] (the A4 manifest schema):
    // the picker's options are the document's seven compartments — derived, not hardcoded.
    const picker = page.getByTestId('field-picker-compartment');
    await expect(picker).toBeVisible({ timeout: 30_000 });
    await expect(picker.locator('option')).toHaveCount(8); // the placeholder + 7 compartments
    for (const compartment of ['Intake', 'Plasma', 'HepaticTissue']) {
      await expect(picker.locator(`option[value="${compartment}"]`)).toHaveCount(1);
    }

    // The current value matches a candidate: no warning.
    await expect(page.getByTestId('field-picker-warning-compartment')).toHaveCount(0);

    // A value that matches no target: the warning (free text stays allowed — spec section 8
    // F-EDIT: "allow free text with a warning when the value matches no target").
    await page.getByTestId('field-input-compartment').fill('NoSuchCompartment');
    await expect(page.getByTestId('field-picker-warning-compartment')).toContainText(
      'matches no existing',
      { timeout: 20_000 },
    );

    // Picking a valid target clears the warning and commits (one transaction).
    await picker.selectOption('Plasma');
    await expect(page.getByTestId('field-picker-warning-compartment')).toHaveCount(0, {
      timeout: 30_000,
    });
    await expect
      .poll(async () => (await serialize(page)).includes('compartment="Plasma"'), {
        timeout: 30_000,
      })
      .toBe(true);
    expect(errors).toEqual([]);
  });
});
