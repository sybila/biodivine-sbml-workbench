/**
 * The annotation-editing and list-reordering e2e suite (task C10.3.1; workbench spec section 8
 * F-EDIT "Edit annotations (P2)" + "Reorder within a list (P2)").
 *
 *  - **qualifier add/remove** — the inspector's annotation section adds a `bqbiol:` statement
 *    through the form and removes it again; every change is one undoable transaction (undo/redo
 *    walk the statement counts), and the identifiers.org link behaviour is regression-pinned
 *    (the CHEBI resource still resolves to `https://identifiers.org/chebi/17234` with
 *    `rel="noopener noreferrer"` — the C1B rails the task must not change);
 *  - **the raw annotation XML swap** — the advanced editor applies a well-formed source (the
 *    statement follows), and the ADVISOR CONDITION's UI half: a source that is not well-formed
 *    XML is refused inline ("not well-formed"), the document does not move (the raw view still
 *    shows the previous annotation; zero console errors — no wasm trap, no half-applied swap);
 *  - **the reordering cycle** — the C4 AC pattern for a move: move -> undo -> redo restores
 *    BYTE-IDENTICAL serialisations (the `window.sbmlWorkbench` oracle, the editing suite's
 *    pattern), the selection survives the move (the inspector still names `beta`, and the URL
 *    hash carries the NEW structural path — the index-sensitive @path route re-routed through
 *    the move result), and the issue badge survives it (rule 20623 stays on `beta` in the
 *    inspector and the status-bar count does not move);
 *  - **keyboard accessibility** — one of the moves is driven by focus + Enter, not click.
 *
 * Every test also asserts ZERO console errors (the strict pattern of `inspectSweep.spec.ts`).
 */

import { test, expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('./fixtures', import.meta.url));
const FIXTURE = `${FIXTURES}/annotation_reorder_selfauthored.xml`;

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

/** The serialisation oracle: the `window.sbmlWorkbench` console handle (the editing suite's
 *  pattern — the AC's byte-identity oracle). */
async function serialize(page: Page): Promise<string> {
  return await page.evaluate(async () => {
    const handle = window.sbmlWorkbench;
    if (handle === undefined) {
      throw new Error('window.sbmlWorkbench is not installed');
    }
    return await handle.serialize();
  });
}

async function openFixture(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(FIXTURE);
  await expect(page.getByTestId('summary-model-id')).toHaveText('c10Demo', { timeout: 20_000 });
}

/** Selects one species through the navigator's table (the C1 pattern). */
async function selectSpecies(page: Page, id: string): Promise<void> {
  await page.locator('[data-testid="outline"] [data-testid="group-species"]').click();
  const row = page.getByTestId('table-row').filter({ hasText: id }).first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  await row.click();
  await expect(page.getByTestId('inspector')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('inspector-kind')).toHaveText('species');
}

/** The species ids in the table's order (the independent derivation of the document order). */
async function tableOrder(page: Page): Promise<string[]> {
  await expect(page.getByTestId('table-row').first()).toBeVisible({ timeout: 20_000 });
  return await page
    .getByTestId('table-row')
    .evaluateAll((rows) =>
      rows.map((row) => row.textContent?.match(/(alpha|beta|gamma)/)?.[1] ?? '?'),
    );
}

test.describe('the annotation editing and list reordering (task C10.3.1)', () => {
  test('qualifier add and remove are one undoable transaction each; the identifiers.org rails hold', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page);
    await selectSpecies(page, 'alpha');

    // The read side (task C1B, unchanged): THREE statements, the CHEBI one resolving through
    // identifiers.org with the safe link attributes (the regression pin).
    const rdf = page.getByTestId('inspector-rdf');
    await expect(rdf).toBeVisible();
    await expect(rdf.locator('a')).toHaveCount(3);
    const chebi = rdf.locator('a', { hasText: '17234' }).first();
    await expect(chebi).toHaveAttribute('href', 'https://identifiers.org/chebi/17234');
    await expect(chebi).toHaveAttribute('rel', 'noopener noreferrer');

    // ADD: the form offers the two qualifier families; the document spells bqbiol with a
    // trailing slash, so the write targets that variant.
    await page.getByTestId('annotation-add-toggle').click();
    const form = page.getByTestId('annotation-add-form');
    await expect(form).toBeVisible();
    await expect(page.getByTestId('annotation-qualifier-namespace')).toContainText('bqbiol');
    await page.getByTestId('annotation-qualifier-name').fill('is');
    await page.getByTestId('annotation-qualifier-resource').fill('urn:miriam:go:0009999');
    await page.getByTestId('annotation-add-apply').click();

    // The statement is there: FOUR links now, and the undo button enabled (one transaction).
    // The row shows the SHORT uri label (the C1B rendering — unchanged by this task); the full
    // resource rides the link's title.
    await expect(rdf.locator('a')).toHaveCount(4);
    await expect(rdf).toContainText('0009999');
    const addedLink = rdf.locator('a[title="urn:miriam:go:0009999"]');
    await expect(addedLink).toHaveCount(1);
    await expect(page.getByTestId('undo-button')).toBeEnabled();

    // UNDO restores the previous annotation in one step (three statements again)...
    await page.getByTestId('undo-button').click();
    await expect(rdf.locator('a')).toHaveCount(3);
    // ...and REDO brings the added statement back.
    await page.getByTestId('redo-button').click();
    await expect(rdf.locator('a')).toHaveCount(4);

    // REMOVE: the statement's own Remove button takes it out (one transaction)...
    const added = rdf.locator('dd', { hasText: '0009999' }).first();
    await added.getByTestId('annotation-remove').click();
    await expect(rdf.locator('a')).toHaveCount(3);
    // ...undoable in one step.
    await page.getByTestId('undo-button').click();
    await expect(rdf.locator('a')).toHaveCount(4);
    await page.getByTestId('undo-button').click();
    await expect(rdf.locator('a')).toHaveCount(3);

    // The read-only rails are untouched by all of it.
    await expect(chebi).toHaveAttribute('href', 'https://identifiers.org/chebi/17234');
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('the raw annotation XML swap applies, and a malformed source is refused with nothing moved', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page);
    await selectSpecies(page, 'alpha');

    const rdf = page.getByTestId('inspector-rdf');
    await expect(rdf.locator('a')).toHaveCount(3);

    // The advanced editor: the textarea starts from the FULL <annotation> element.
    await page.getByTestId('annotation-raw').locator('summary').click();
    await page.getByTestId('annotation-raw-edit-toggle').click();
    const editor = page.getByTestId('annotation-raw-editor');
    await expect(editor).toBeVisible();
    const source = page.getByTestId('annotation-raw-source');
    await expect(source).toHaveValue(/<annotation[\s>]/);

    // A well-formed edit: swap one resource; Apply commits ONE transaction and the statement
    // follows.
    const current = await source.inputValue();
    await source.fill(current.replace('urn:miriam:go:0008150', 'urn:miriam:go:0005576'));
    await page.getByTestId('annotation-raw-apply').click();
    await expect(rdf).toContainText('0005576');
    await expect(rdf).not.toContainText('0008150');
    await expect(page.getByTestId('undo-button')).toBeEnabled();

    // THE ADVISOR CONDITION'S UI HALF: a source that is not well-formed XML is refused inline,
    // and NOTHING moves — the raw view still shows the previous annotation (the swap did not
    // half-apply), the console stays clean (no wasm trap), and the undo stack is unchanged.
    await page.getByTestId('annotation-raw-edit-toggle').click();
    await source.fill('<annotation><rdf:RDF></annotation>');
    await page.getByTestId('annotation-raw-apply').click();
    const error = page.getByTestId('annotation-error');
    await expect(error).toBeVisible();
    await expect(error).toContainText('not well-formed XML');
    await page.getByTestId('annotation-raw-cancel').click();
    await page.getByTestId('annotation-raw').locator('summary').click();
    await expect(page.getByTestId('annotation-raw')).toContainText('0005576');
    await expect(page.getByTestId('annotation-raw')).not.toContainText('0008150');

    // Undo the successful swap: the original annotation is back, byte-faithful.
    await page.getByTestId('undo-button').click();
    await expect(rdf).toContainText('0008150');

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('move -> undo -> redo restores identical serialisations; selection and issue badge survive the move', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page);

    // The baseline: rule 20623 on `beta` (missing `constant`) plus its not-validated companion.
    await expect(page.getByTestId('status-issue-count')).toHaveText(
      /2 issues found by the checks this library implements/,
      { timeout: 20_000 },
    );
    const baseline = await serialize(page);

    await page.evaluate(() => {
      window.location.hash = '#/group/species';
    });
    expect(await tableOrder(page)).toEqual(['alpha', 'beta', 'gamma']);

    // Select `beta` — the species carrying the issue.
    await selectSpecies(page, 'beta');
    await expect(page.getByTestId('inspector-issues').first()).toContainText('20623');

    // MOVE UP — driven by focus + Enter (the keyboard-accessible route: native buttons, no
    // mouse). One transaction: the inspector stays on `beta`, re-routed to the NEW structural
    // path (the hash carries species[0] — the index-sensitive @path machinery re-routed through
    // the move result, not the stale slot).
    const up = page.getByTestId('move-object-up');
    await up.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('inspector-kind')).toHaveText('species');
    await expect(page.getByTestId('inspector')).toContainText('beta');
    // The hash carries the NEW structural path (URI-encoded — the @path route's spelling).
    await expect
      .poll(async () => decodeURIComponent(await page.evaluate(() => window.location.hash)))
      .toContain('species[0]');
    expect(await tableOrder(page)).toEqual(['beta', 'alpha', 'gamma']);

    // The issue badge survived: `beta` still carries rule 20623 in the inspector, and the
    // status-bar count did not move (the revalidation followed the element to its new slot).
    await expect(page.getByTestId('inspector-issues').first()).toContainText('20623');
    await expect(page.getByTestId('status-issue-count')).toHaveText(
      /2 issues found by the checks this library implements/,
    );

    // The C4 AC cycle: the move changed the serialisation, UNDO restores it byte-for-byte,
    // REDO re-applies it.
    const moved = await serialize(page);
    expect(moved).not.toBe(baseline);
    await page.getByTestId('undo-button').click();
    await expect.poll(async () => serialize(page)).toBe(baseline);
    expect(await tableOrder(page)).toEqual(['alpha', 'beta', 'gamma']);
    await page.getByTestId('redo-button').click();
    await expect.poll(async () => serialize(page)).toBe(moved);
    expect(await tableOrder(page)).toEqual(['beta', 'alpha', 'gamma']);

    // MOVE DOWN brings `beta` back. NOTE: the undo had left the inspector on whatever slot 0
    // held THEN (alpha — the route still names slot 0), so select `beta` explicitly before the
    // move (click route; the keyboard path is proven by the move-up above).
    await selectSpecies(page, 'beta');
    // Wait for the inspector to actually RENDER beta (the refetch after the row click is async;
    // clicking the move control before it lands would act on the stale object — the race this
    // wait closes).
    await expect(page.getByTestId('inspector')).toContainText('beta', { timeout: 10_000 });
    await expect(page.getByTestId('move-object-down')).toBeEnabled();
    await page.getByTestId('move-object-down').click();
    // Poll: the table refetches after the transaction's revision move (the single read raced
    // the refetch the first time this ran).
    await expect
      .poll(async () => tableOrder(page), { timeout: 10_000 })
      .toEqual(['alpha', 'beta', 'gamma']);

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});
