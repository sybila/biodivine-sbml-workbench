/**
 * The layout-drawing e2e suite (task C7 acceptance criterion 5; workbench spec section 8 F-PKG,
 * layout item): "a read-only drawing of the layout ... in SVG ... a faithful rendering of the
 * stored layout", rendered for the library's `test-inputs/test-layout/layout_example.xml` (copied
 * to `e2e/fixtures/layout_example_library.xml` with its provenance recorded in the fixtures
 * README) — with a screenshot and ZERO console errors.
 *
 * The glyph counts the summary reports are pinned here against the fixture's known content (the
 * unit tests `tests/modelLayout.test.ts` pin the walk's coordinates; this suite pins the DRAWING
 * in the real app).
 */

import { test, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('fixtures', import.meta.url));
const SHOTS = fileURLToPath(new URL('../test-results/layout-drawing', import.meta.url));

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

async function openFixture(page: Page, name: string): Promise<void> {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(resolve(FIXTURES, name));
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 30_000 });
}

test.describe('F-PKG layout: the stored-layout drawing (spec section 8)', () => {
  test('renders the fixture\u2019s glyphs with the faithful counts and a screenshot', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'layout_example_library.xml');
    await page.getByTestId('nav-layout').click();
    await expect(page.getByTestId('layout-view')).toBeVisible({ timeout: 30_000 });

    // The fixture's known content (the same facts tests/modelLayout.test.ts pins on the walk).
    await expect(page.getByTestId('layout-summary')).toContainText('1 compartment glyphs');
    await expect(page.getByTestId('layout-summary')).toContainText('8 species glyphs');
    await expect(page.getByTestId('layout-summary')).toContainText('3 reaction glyphs');
    await expect(page.getByTestId('layout-summary')).toContainText('8 text glyphs');
    await expect(page.getByTestId('layout-summary')).toContainText('1 general glyphs');
    await expect(page.getByTestId('layout-summary')).toContainText('2 curves');
    await expect(page.getByTestId('layout-summary')).not.toContainText('could not be placed');
    await expect(page.getByTestId('layout-summary')).not.toContainText('plain lines');

    // The SVG really is in the DOM: every glyph kind is queryable, at the stored coordinates.
    const host = page.getByTestId('layout-svg-host');
    await expect(host.locator('[data-glyph-kind="speciesGlyph"]')).toHaveCount(8);
    await expect(host.locator('[data-glyph-kind="reactionGlyph"]')).toHaveCount(3);
    await expect(host.locator('[data-glyph-kind="compartmentGlyph"]')).toHaveCount(1);
    await expect(host.locator('[data-glyph-kind="generalGlyph"]')).toHaveCount(1);
    await expect(host.locator('[data-glyph-kind="textGlyph"]')).toHaveCount(8);
    // The fixture stores a curve on rg0 (LineSegment) and rg1 (CubicBezier); rg2 has none.
    await expect(host.locator('path[data-curve-for]')).toHaveCount(2);
    // sg0's stored box: (50,50) 40×20 — the faithful-rendering pin (decision D37's convention).
    await expect(host.locator('[data-glyph-id="sg0"] rect').first()).toHaveAttribute('x', '50');
    await expect(host.locator('[data-glyph-id="sg0"] rect').first()).toHaveAttribute('y', '50');

    // The screenshot (the milestone report refreshes from these; test-results is gitignored).
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({
      path: resolve(SHOTS, 'layout-drawing.png'),
      fullPage: true,
    });
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('a document without layout content says so honestly', async ({ page }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'network_metabolites_selfauthored.xml');
    await page.getByTestId('nav-layout').click();
    await expect(page.getByTestId('layout-view-none')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('layout-view-none')).toContainText('stores no layout');
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});
