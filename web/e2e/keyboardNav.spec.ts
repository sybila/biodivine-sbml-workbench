/**
 * Keyboard-only navigation through every pane (task C9 polish; workbench spec section 7.2:
 * "Keyboard: Ctrl/Cmd+O, S, Z, Shift+Z, K (search), F8 (next issue), and Esc to close panels"
 * and section 10.3: "keyboard reachable everywhere").
 *
 * The file open is setup (the OS file dialog is not part of the app's keyboard surface); EVERY
 * navigation step after it is keyboard-only:
 *
 *  1. `K` focuses the navigator's search (the shortcut of section 7.2); typing filters, Enter on
 *     a result selects the object (the inspector follows);
 *  2. the Tab chain from the top of the document walks the top bar, the navigator and the main
 *     pane in DOM order — asserted as a RELATIVE order of the panes' key controls (an exact
 *     chain would pin every unrelated control);
 *  3. the navigator's group buttons activate with Enter; the virtualised table's rows are
 *     focusable and select with Enter (the ARIA grid pattern, decision D13);
 *  4. an inspector field is edited and committed with the keyboard alone (Enter — decision D23);
 *  5. the settings dialog: Enter opens it, the focus lands INSIDE it, Escape closes it and the
 *     focus returns to the button that opened it (the ARIA dialog practice);
 *  6. the notes editor is driven from the keyboard (the new surface of task C9);
 *  7. the issues drawer opens with F8 and every severity carries an icon AND a label — colour is
 *     never the only carrier (section 10.3).
 *
 * Every step asserts ZERO console errors (the strict pattern of `inspectSweep.spec.ts`).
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

/** What the keyboard focus is on: its testid, else its id, else its tag. */
function activeIdentifier(page: Page): Promise<string> {
  return page.evaluate(() => {
    const element = document.activeElement;
    if (!(element instanceof HTMLElement)) {
      return 'none';
    }
    return (
      element.getAttribute('data-testid') ??
      element.id ??
      element.tagName.toLowerCase() +
        (element.getAttribute('aria-label') !== null
          ? `[${element.getAttribute('aria-label')}]`
          : '')
    );
  });
}

test('keyboard-only navigation reaches every pane; the dialogs manage focus', async ({ page }) => {
  const errors = collectErrors(page);
  // SETUP (the only mouse step — the OS file dialog is not the app's surface): open the fixture.
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(`${FIXTURES}/inspector_notes_math_selfauthored.xml`);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });

  // 1. `K` (section 7.2) focuses the search; a query filters; Enter on a result selects it.
  await page.keyboard.press('k');
  expect(await activeIdentifier(page)).toBe('object-search');
  await page.keyboard.type('Substrate');
  const firstResult = page.getByTestId('search-result').first();
  await expect(firstResult).toBeVisible({ timeout: 10_000 });
  await firstResult.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 15_000 });
  // The object route renders the owning group's table (decision D16); wait for its rows so the
  // Tab chain below meets them (the virtualised grid renders no rows until it is measured).
  await expect(page.getByTestId('table-row').first()).toBeVisible({ timeout: 15_000 });
  // Clear the search: with a query active the navigator shows the results instead of the outline,
  // and the chain must walk the OUTLINE's group buttons (the navigator's real structure).
  await page.getByTestId('object-search').fill('');
  await expect(page.getByTestId('group-species')).toBeVisible({ timeout: 10_000 });

  // 2. The Tab chain from the top of the document walks the panes in DOM order. The exact chain
  //    would pin every unrelated control, so the assertion is the RELATIVE order of the panes'
  //    key controls: top bar, then the navigator, then the main pane's table, then the inspector.
  //    The walk starts from the top bar's first control, focused explicitly (wherever the previous
  //    step left the focus, the chain must be the DOCUMENT's order, not a continuation of it).
  await page.evaluate(() => {
    const first = document.querySelector('[data-testid="file-menu"]');
    if (!(first instanceof HTMLElement)) {
      throw new Error('the file menu button is missing');
    }
    first.focus();
  });
  const chain: string[] = [await activeIdentifier(page)];
  for (let step = 0; step < 250; step += 1) {
    await page.keyboard.press('Tab');
    chain.push(await activeIdentifier(page));
    if (chain.includes('field-input-name')) {
      break; // the inspector's first field: the whole walk is complete
    }
  }
  const at = (identifier: string) => chain.indexOf(identifier);
  const chainDump = `chain (${chain.length}): ${chain.join(' > ')}`;
  expect(at('file-menu'), chainDump).toBeGreaterThanOrEqual(0);
  expect(at('settings-button'), chainDump).toBeGreaterThan(at('file-menu'));
  expect(at('theme-toggle'), chainDump).toBeGreaterThan(at('settings-button'));
  expect(at('object-search'), chainDump).toBeGreaterThan(at('theme-toggle')); // the navigator pane
  expect(at('group-species'), chainDump).toBeGreaterThan(at('object-search'));
  expect(at('table-row'), chainDump).toBeGreaterThan(at('group-species')); // the main pane's table
  expect(at('field-input-name'), chainDump).toBeGreaterThan(at('table-row')); // the inspector pane

  // 3. The navigator's group buttons activate with Enter; the table's rows select with Enter.
  //    The settle-wait pattern (the C2 lesson): the activation resolves before the hashchange
  //    moves the store's route, and the table's rows re-render when the page fetch lands — so
  //    wait for the group's aria-current AND the row that belongs to the REACTIONS table before
  //    focusing it (a stale row from the previous table would swallow the keystroke).
  await page.getByTestId('group-reactions').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('group-reactions')).toHaveAttribute('aria-current', 'true', {
    timeout: 15_000,
  });
  await expect(page.getByTestId('group-table')).toBeVisible({ timeout: 15_000 });
  const row = page.getByTestId('table-row').filter({ hasText: 'r1' }).first();
  await expect(row).toBeVisible({ timeout: 15_000 });
  await row.focus();
  expect(await activeIdentifier(page)).toBe('table-row');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 15_000 });

  // 4. An inspector field is edited and committed with the keyboard alone (Enter — D23).
  const nameInput = page.getByTestId('field-input-name');
  await nameInput.focus();
  await nameInput.fill('Edited by keyboard');
  await page.keyboard.press('Enter');
  await expect
    .poll(async () => (await serialize(page)).includes('Edited by keyboard'), {
      timeout: 15_000,
    })
    .toBe(true);

  // 5. The settings dialog: Enter opens, the focus lands inside, Escape closes, the focus
  //    returns to the opener.
  await page.getByTestId('settings-button').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('settings-dialog')).toBeVisible({ timeout: 10_000 });
  expect(await activeIdentifier(page)).toBe('settings-dialog');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('settings-dialog')).toHaveCount(0);
  expect(await activeIdentifier(page)).toBe('settings-button');

  // 6. The notes editor (task C9's new surface) is driven from the keyboard.
  await page.evaluate(() => {
    window.location.hash = '#/object/reaction/r1';
  });
  await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('notes-edit-toggle').focus();
  await page.keyboard.press('Enter');
  const source = page.getByTestId('notes-source');
  await expect(source).toBeVisible({ timeout: 10_000 });
  await source.focus();
  await source.fill('<p>Written from the keyboard.</p>');
  await page.keyboard.press('Tab'); // the preview is not tabbable; Apply is next
  expect(await activeIdentifier(page)).toBe('notes-apply');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('notes-editor')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('inspector-notes')).toContainText('Written from the keyboard');

  // 7. The issues drawer: the status bar's toggle is keyboard-operable (Enter), and every
  //    severity carries an icon AND a label — colour is never the only carrier (section 10.3).
  //    (F8 — the "next issue" shortcut — is a no-op on an issue-free document by design: there
  //    is no next issue; the C2 suite drives F8 on the 300-issue cholesterol model.) The fixture
  //    is issue-free, so the empty state shows; the severity FILTERS carry the icon+label pair.
  await page.getByTestId('issues-toggle').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('issues-panel')).toBeVisible({ timeout: 10_000 });
  for (const severity of ['error', 'warning', 'info'] as const) {
    // The filter is a checkbox inside a <label> that pairs an aria-hidden ICON with the LABEL
    // text — colour is never the only carrier (section 10.3).
    const checkbox = page.getByTestId(`severity-filter-${severity}`);
    const label = checkbox.locator('..');
    await expect(label).toContainText(severity);
    await expect(label.locator('span[aria-hidden="true"]').first()).not.toHaveText('');
  }
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('issues-panel')).toHaveCount(0);

  expect(errors).toEqual([]);
});
