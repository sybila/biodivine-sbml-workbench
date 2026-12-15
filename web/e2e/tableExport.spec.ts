/**
 * The table CSV export e2e suite (task C4 part 2 acceptance; workbench spec sections 8 F-SAVE and
 * F-TABLES, decision D28).
 *
 * The load-bearing assertions:
 *
 *  - the export mirrors the table ON SCREEN: the species table of a self-authored fixture whose
 *    names carry commas and double quotes exports with RFC 4180 quoting end-to-end (the
 *    advisor's "filtered view whose rows match the exported content, including at least one row
 *    with a comma/quote" condition);
 *  - the CURRENT FILTER is honoured: filtering the table to one row exports exactly that row;
 *  - the Export menu's states are honest: "Current table" is disabled with no table mounted, the
 *    graph entries are disabled with a tooltip naming C7, and the validation-report entries wire
 *    C2's export (cholesterol: 300 issues in, 301 CSV lines / issueCount 300 out);
 *  - a truncated export (a generated 11 000-species model against the 10 000-row cap) downloads
 *    the capped file AND raises the honest truncation notice — never a silently partial CSV.
 *
 * Every test also asserts ZERO console errors (the strict pattern of `inspectSweep.spec.ts`).
 */

import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RECORDED_CHOLESTEROL_ISSUES as RECORDED } from '../tests/recordedIssueCounts';

const EXAMPLES = fileURLToPath(new URL('../public/examples', import.meta.url));
const FIXTURES = fileURLToPath(new URL('./fixtures', import.meta.url));
const REPO_ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
/** A generated model with 11 000 species — over the 10 000-row export cap (decision D28). */
const TRUNCATION_MODEL = resolve(REPO_ROOT, 'web/test-results/truncation-model.xml');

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

async function openViaPicker(page: Page, path: string): Promise<void> {
  await page.getByTestId('file-input').setInputFiles(path);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
}

async function downloadText(page: Page, trigger: () => Promise<void>): Promise<string> {
  const [download] = await Promise.all([page.waitForEvent('download'), trigger()]);
  const path = await download.path();
  expect(path, 'the download must be readable').not.toBeNull();
  return readFileSync(path as string, 'utf8');
}

/** The virtualised table renders no rows until its scroll element is measured (the C2 lesson):
 *  wait for a settled state before counting. */
async function expectTableSettled(page: Page): Promise<void> {
  const settled = page
    .getByTestId('table-row')
    .or(page.getByTestId('table-empty'))
    .or(page.getByTestId('table-error'));
  await expect(settled.first()).toBeVisible({ timeout: 20_000 });
}

/** Non-empty lines of a CRLF CSV. */
function csvLines(csv: string): string[] {
  return csv.split('\r\n').filter((line) => line.length > 0);
}

test.describe('F-SAVE: the table CSV export (spec section 8, task C4 part 2)', () => {
  test('exports the current table with its filter, quoting commas and quotes per RFC 4180', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openViaPicker(page, resolve(FIXTURES, 'table_export_selfauthored.xml'));
    await page.evaluate(() => {
      window.location.hash = '#/group/species';
    });
    await expectTableSettled(page);
    await expect(page.getByTestId('table-row')).toHaveCount(3, { timeout: 20_000 });

    // Unfiltered: header + the three species, with the special characters quoted.
    await page.getByTestId('export-menu').click();
    const csv = await downloadText(page, () => page.getByTestId('export-table-csv').click());
    const lines = csvLines(csv);
    expect(lines).toHaveLength(4);
    // The header mirrors the visible columns: identity first, the issues badge last.
    expect(lines[0]?.startsWith('id,name,')).toBe(true);
    expect(lines[0]?.endsWith(',issues')).toBe(true);
    expect(lines[0]).toContain('compartment');
    // RFC 4180: a comma forces quoting; a double quote inside is doubled.
    expect(csv).toContain('s_acetate,"Acetate, ""bound"""');
    expect(csv).toContain('"Citrate, trans-aconitate"');
    expect(csv).toContain('s_malate,Malate,');
    await expectNoExportNotice(page);

    // Filtered: exactly the one matching row.
    await page.getByTestId('table-filter').fill('acetate');
    await expect(page.getByTestId('table-row')).toHaveCount(1, { timeout: 20_000 });
    await page.getByTestId('export-menu').click();
    const filtered = await downloadText(page, () => page.getByTestId('export-table-csv').click());
    const filteredLines = csvLines(filtered);
    expect(filteredLines).toHaveLength(2);
    expect(filtered).toContain('s_acetate');
    expect(filtered).not.toContain('Malate');
    expect(filtered).not.toContain('Citrate');

    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });

  test('the menu states are honest: no table → disabled; graph entries wait for the view; reports wire C2', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openViaPicker(page, resolve(FIXTURES, 'table_export_selfauthored.xml'));

    // On the overview no table is mounted: "Current table" is disabled with a reason, and the
    // graph entries are disabled with their reason — task C7 WIRED them (they export the network
    // view on screen); without the view mounted they must not promise a file (the C4 part 2
    // rule). The enabled state is pinned by e2e/network.spec.ts ("the Export menu wires the
    // graph entries").
    await page.getByTestId('export-menu').click();
    await expect(page.getByTestId('export-table-csv')).toBeDisabled();
    await expect(page.getByTestId('export-table-csv')).toHaveAttribute(
      'title',
      /Open a component table/,
    );
    await expect(page.getByTestId('export-graph-svg')).toBeDisabled();
    await expect(page.getByTestId('export-graph-svg')).toHaveAttribute(
      'title',
      /Open the Reaction network view/,
    );
    await expect(page.getByTestId('export-graph-png')).toBeDisabled();
    await expect(page.getByTestId('export-graph-png')).toHaveAttribute(
      'title',
      /Open the Reaction network view/,
    );
    // This fixture has no issues: the validation-report entries are disabled too (nothing to say).
    await expect(page.getByTestId('export-issues-csv')).toBeDisabled();
    await expect(page.getByTestId('export-issues-json')).toBeDisabled();
    await page.keyboard.press('Escape');

    // Cholesterol: 300 issues — the report entries export exactly what the panel shows.
    await openViaPicker(page, resolve(EXAMPLES, 'cholesterol_metabolism_and_atherosclerosis.xml'));
    await expect(page.getByTestId('status-issue-count')).toHaveText(
      `${RECORDED.total} issues found by the checks this library implements`,
      { timeout: 20_000 },
    );
    await page.getByTestId('export-menu').click();
    const csv = await downloadText(page, () => page.getByTestId('export-issues-csv').click());
    expect(csvLines(csv)).toHaveLength(RECORDED.total + 1);
    await page.getByTestId('export-menu').click();
    const json = await downloadText(page, () => page.getByTestId('export-issues-json').click());
    const parsed = JSON.parse(json) as { format: string; issueCount: number };
    expect(parsed.format).toBe('sbml-workbench-issues');
    expect(parsed.issueCount).toBe(RECORDED.total);

    // Now with a table mounted the entry is enabled and names the kind.
    await page.evaluate(() => {
      window.location.hash = '#/group/species';
    });
    await expectTableSettled(page);
    await page.getByTestId('export-menu').click();
    await expect(page.getByTestId('export-table-csv')).toBeEnabled();
    await expect(page.getByTestId('export-table-csv')).toHaveAttribute('title', /species table/);

    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });
});

test.describe('F-SAVE: the truncated table export (@large)', () => {
  test.beforeAll(() => {
    // Deterministic generator (same arguments, same bytes); regenerate only when missing.
    if (!existsSync(TRUNCATION_MODEL) || statSync(TRUNCATION_MODEL).size < 1024 * 1024) {
      execFileSync(
        'node',
        [
          resolve(REPO_ROOT, 'scripts/generate-large-model.mjs'),
          '--out',
          TRUNCATION_MODEL,
          '--species',
          '11000',
          '--reactions',
          '1',
        ],
        { stdio: 'inherit' },
      );
    }
  });

  test('an export over the row cap downloads the capped file AND says so', async ({ page }) => {
    test.slow();
    const errors = collectErrors(page);
    await page.goto('/');
    await openViaPicker(page, TRUNCATION_MODEL);
    await page.evaluate(() => {
      window.location.hash = '#/group/species';
    });
    await expectTableSettled(page);
    // The grid's aria-rowcount carries the filtered total (11 000 — over the 10 000-row cap).
    await expect(page.getByTestId('group-table')).toHaveAttribute('aria-rowcount', '11000', {
      timeout: 20_000,
    });

    await page.getByTestId('export-menu').click();
    const downloadPromise = page.waitForEvent('download', { timeout: 60_000 });
    await page.getByTestId('export-table-csv').click();
    const download = await downloadPromise;
    const path = await download.path();
    expect(path).not.toBeNull();
    const csv = readFileSync(path as string, 'utf8');
    // Header + exactly the cap's worth of rows — not the full 11 000.
    expect(csvLines(csv)).toHaveLength(10_001);

    // The truncation is surfaced honestly (decision D28): the file is partial and why.
    const notice = page.getByTestId('export-notice');
    await expect(notice).toContainText('TRUNCATED');
    await expect(notice).toContainText('11000');
    await expect(notice).toContainText('10000');
    await expect(notice).toContainText('Narrow the filter');

    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });
});

/** The export notice must NOT be present in the non-truncated tests. */
async function expectNoExportNotice(page: Page): Promise<void> {
  await expect(page.getByTestId('export-notice')).toHaveCount(0);
}
