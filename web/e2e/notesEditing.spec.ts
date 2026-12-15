/**
 * The notes editor end to end (task C9; workbench spec section 8 F-EDIT "Edit notes (P1)" and
 * section 10.3's sanitising rule).
 *
 * The fixture is the self-authored `inspector_notes_math_selfauthored.xml`: a valid L3V2
 * document whose reaction `r1` carries XHTML notes (and a kinetic law, unused here). The spec
 * drives:
 *
 *  1. the read-only rendering (sanitised) and the Edit… affordance;
 *  2. the editor: the textarea prefilled with the `<notes>` CONTENT, the live preview
 *     DOMPurify-sanitised — a hostile source never executes and never renders as markup;
 *  3. Apply = ONE transaction: the serialisation oracle (D26) shows the new notes with the XHTML
 *     namespace, the history grew by exactly one, and ONE undo restores the previous notes;
 *  4. the add path: a species WITHOUT notes gains them through the same editor.
 *
 * Every test asserts ZERO console errors (the strict pattern of `inspectSweep.spec.ts`).
 */

import { test, expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('./fixtures', import.meta.url));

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

async function serialize(page: Page): Promise<string> {
  return await page.evaluate(async () => {
    const handle = window.sbmlWorkbench;
    if (handle === undefined) {
      throw new Error('window.sbmlWorkbench is not installed');
    }
    return await handle.serialize();
  });
}

async function historyState(page: Page): Promise<{
  revision: number;
  canUndo: boolean;
  canRedo: boolean;
  depth: number;
}> {
  return await page.evaluate(async () => {
    const handle = window.sbmlWorkbench;
    if (handle === undefined) {
      throw new Error('window.sbmlWorkbench is not installed');
    }
    return await handle.historyState();
  });
}

/** Opens the fixture and selects reaction r1 (the object with notes). */
async function openFixtureAtReaction(page: Page): Promise<void> {
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(`${FIXTURES}/inspector_notes_math_selfauthored.xml`);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => {
    window.location.hash = '#/object/reaction/r1';
  });
  await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 15_000 });
}

test('the notes editor replaces the notes in one transaction, sanitised, and undo restores them', async ({
  page,
}) => {
  const errors = collectErrors(page);
  await openFixtureAtReaction(page);

  // The read-only rendering (sanitised) with the Edit… affordance.
  const notes = page.getByTestId('inspector-notes');
  await expect(notes).toContainText('A simple first-order conversion');
  await page.getByTestId('notes-edit-toggle').click();

  // The editor opens prefilled with the <notes> CONTENT (the wrapper excluded).
  const source = page.getByTestId('notes-source');
  await expect(source).toBeVisible();
  await expect(source).toHaveValue(/A simple first-order conversion/);
  await expect(source).not.toHaveValue(/<notes/);

  // A hostile source: the live preview is sanitised — no script element, no execution.
  await source.fill('<p>edited note</p><script>window.__notesXss = 1</script>');
  const preview = page.getByTestId('notes-preview');
  await expect(preview.locator('script')).toHaveCount(0);
  await expect(preview).toContainText('edited note');
  expect(
    await page.evaluate(() => (window as unknown as { __notesXss?: number }).__notesXss),
  ).toBeUndefined();

  // Apply: one transaction — the history grows by exactly one, the serialisation carries the new
  // notes in the XHTML namespace, and the stored bytes are the user's (sanitising is the
  // renderer's job).
  const before = await historyState(page);
  await page.getByTestId('notes-apply').click();
  await expect(page.getByTestId('notes-editor')).toHaveCount(0, { timeout: 15_000 });
  const after = await historyState(page);
  expect(after.depth).toBe(before.depth + 1);
  expect(after.revision).toBe(before.revision + 1);

  const xml = await serialize(page);
  expect(xml).toContain('edited note');
  expect(xml).toContain('xmlns="http://www.w3.org/1999/xhtml"');
  expect(xml).not.toContain('A simple first-order conversion');

  // The rendering shows the new note, sanitised like always.
  await expect(page.getByTestId('inspector-notes')).toContainText('edited note');

  // ONE undo restores the previous notes (byte-level: the oracle's serialisation returns).
  await page.getByTestId('undo-button').click();
  await expect
    .poll(async () => (await serialize(page)).includes('A simple first-order conversion'), {
      timeout: 15_000,
    })
    .toBe(true);
  await expect(page.getByTestId('inspector-notes')).toContainText(
    'A simple first-order conversion',
  );

  expect(errors).toEqual([]);
});

test('a species without notes gains them through the same editor', async ({ page }) => {
  const errors = collectErrors(page);
  await openFixtureAtReaction(page);

  await page.evaluate(() => {
    window.location.hash = '#/object/species/A';
  });
  await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 15_000 });
  // The notes section says there are none and offers the add path.
  await expect(page.getByTestId('inspector-notes')).toHaveCount(0);
  await expect(page.getByTestId('notes-edit-toggle')).toHaveText('Add notes…');
  await page.getByTestId('notes-edit-toggle').click();

  await page.getByTestId('notes-source').fill('<p>Notes added from the editor.</p>');
  await page.getByTestId('notes-apply').click();
  await expect(page.getByTestId('notes-editor')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('inspector-notes')).toContainText('Notes added from the editor');

  const xml = await serialize(page);
  expect(xml).toContain('Notes added from the editor');

  // A malformed source is refused inline and writes nothing.
  await page.getByTestId('notes-edit-toggle').click();
  await page.getByTestId('notes-source').fill('<p>unclosed');
  await page.getByTestId('notes-apply').click();
  await expect(page.getByTestId('notes-editor-error')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('notes-editor-error')).toContainText('well-formed');
  const xmlAfterRefusal = await serialize(page);
  expect(xmlAfterRefusal).toBe(xml); // nothing was written
  await page.getByTestId('notes-cancel').click();

  expect(errors).toEqual([]);
});
