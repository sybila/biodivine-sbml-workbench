/**
 * The validation-panel e2e suite (task C2 acceptance; workbench spec section 8 F-VALIDATE).
 *
 * The load-bearing assertions:
 *
 *  - the STATUS BAR shows the recorded issue counts for the cholesterol fixture — the same
 *    constant `tests/issueCountParity.test.ts` pins against a LIVE library run (recorded AND
 *    live-checked, per the advisor's condition);
 *  - the ISSUES PANEL groups by severity / rule / package and filters by all three axes, marks
 *    the two kinds visibly apart, and explains the `notValidated` marker inline;
 *  - CLICKING AN ISSUE selects the element: the inspector shows it and its issues, and the
 *    component table that owns it is rendered with the row SCROLLED INTO VIEW — the advisor's
 *    condition: the row's bounding box must sit INSIDE the scroll container, not merely "the
 *    hash changed";
 *  - F8 cycles the issues (spec section 7.2) and Esc closes the drawer;
 *  - the navigator groups and the table carry ISSUE BADGES;
 *  - the CSV / JSON EXPORTS download with content matching the CURRENT visible list — and a
 *    filter change provably changes the exported content;
 *  - the raw-XML view carries GUTTER MARKERS, with the honest note that they refer to the
 *    library's re-serialisation (spec section 6.4).
 *
 * Every test also asserts ZERO console errors (the strict pattern of `inspectSweep.spec.ts`).
 */

import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  RECORDED_CHOLESTEROL_ISSUES as RECORDED,
  RECORDED_CHOLESTEROL_RULE_COUNTS,
} from '../tests/recordedIssueCounts';

const EXAMPLES = fileURLToPath(new URL('../public/examples', import.meta.url));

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

/** Opens cholesterol and waits for the automatic (debounced) validation to land. */
async function openCholesterol(page: Page): Promise<void> {
  await openFile(page, resolve(EXAMPLES, 'cholesterol_metabolism_and_atherosclerosis.xml'));
  await expect(page.getByTestId('status-issue-count')).toHaveText(
    `${RECORDED.total} issues found by the checks this library implements`,
    { timeout: 20_000 },
  );
}

/** Counts the CSV data rows per rule, robustly for THIS fixture (no embedded newlines in its
 *  messages or summaries — the quoting itself is pinned by `tests/issues.test.ts`). */
function csvRuleCounts(csv: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const line of csv.split('\r\n')) {
    if (line.length === 0) {
      continue;
    }
    const match = /^(?:error|warning|info),(?:spec|lint),([^,]+),/.exec(line);
    if (match !== null) {
      counts[match[1] as string] = (counts[match[1] as string] ?? 0) + 1;
    }
  }
  return counts;
}

async function downloadText(page: Page, trigger: () => Promise<void>): Promise<string> {
  const [download] = await Promise.all([page.waitForEvent('download'), trigger()]);
  const path = await download.path();
  expect(path, 'the download must be readable').not.toBeNull();
  return readFileSync(path as string, 'utf8');
}

test.describe('F-VALIDATE: the issues panel, badges, navigation and export (spec section 8)', () => {
  test('the status bar shows exactly the recorded issue counts (recorded AND live-checked)', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openCholesterol(page);

    const summary = page.getByTestId('status-issue-summary');
    await expect(summary).toContainText(`${RECORDED.total} issues found by the checks`);
    await expect(summary).toContainText(`${RECORDED.bySeverity.error} errors`);
    await expect(summary).toContainText(`${RECORDED.bySeverity.info} infos`);
    // The severity chips carry icon + label + count — never colour alone (spec section 10.3).
    await expect(page.getByTestId('status-severity-error')).toContainText('error');
    await expect(page.getByTestId('status-severity-info')).toContainText('info');
    // The blank-document case stays honest too: "no issues found by the checks this library
    // implements" — never "the model is valid".
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('the panel groups by severity, rule and package, and filters by all three', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openCholesterol(page);
    await page.getByTestId('issues-toggle').click();
    const panel = page.getByTestId('issues-panel');
    await expect(panel).toBeVisible();

    // Default grouping: severity — error (150) and info (150), in that order.
    const groups = panel.getByTestId('issue-group');
    await expect(groups).toHaveCount(2);
    await expect(groups.nth(0)).toHaveAttribute('data-group-key', 'error');
    await expect(groups.nth(1)).toHaveAttribute('data-group-key', 'info');
    await expect(groups.nth(0)).toContainText(`${RECORDED.bySeverity.error} issues`);
    await expect(groups.nth(1)).toContainText(`${RECORDED.bySeverity.info} issues`);

    // Grouping by rule: 20623 ×51, 21116 ×99, not-validated ×150 — the recorded distribution.
    await page.getByTestId('issue-grouping').selectOption('rule');
    await expect(groups).toHaveCount(3);
    await expect(panel.getByTestId('issue-group').nth(0)).toHaveAttribute(
      'data-group-key',
      '20623',
    );
    await expect(panel.getByTestId('issue-group').nth(1)).toHaveAttribute(
      'data-group-key',
      '21116',
    );
    await expect(panel.getByTestId('issue-group').nth(2)).toHaveAttribute(
      'data-group-key',
      'not-validated',
    );
    await expect(panel.getByTestId('issue-group').nth(0)).toContainText(
      `${RECORDED_CHOLESTEROL_RULE_COUNTS['20623']} issues`,
    );

    // Grouping by package: core (150) and lint (150) — the library's lints report the package
    // "lint": the rule table states no package for a lint, and the binding buckets it there.
    await page.getByTestId('issue-grouping').selectOption('package');
    await expect(groups).toHaveCount(2);
    await expect(panel.getByTestId('issue-group').nth(0)).toHaveAttribute('data-group-key', 'core');
    await expect(panel.getByTestId('issue-group').nth(1)).toHaveAttribute('data-group-key', 'lint');

    // Filtering by severity: uncheck error → only the 150 info issues remain.
    await page.getByTestId('issue-grouping').selectOption('severity');
    await page.getByTestId('severity-filter-error').uncheck();
    await expect(panel.getByTestId('issue-row')).toHaveCount(RECORDED.bySeverity.info);
    await expect(panel.getByTestId('issue-group')).toHaveCount(1);
    await page.getByTestId('severity-filter-error').check();
    await expect(panel.getByTestId('issue-row')).toHaveCount(RECORDED.total);

    // Filtering by rule: 20623 only → 51 rows, all with the visible kind marking.
    await page.getByTestId('rule-filter').selectOption('20623');
    await expect(panel.getByTestId('issue-row')).toHaveCount(
      RECORDED_CHOLESTEROL_RULE_COUNTS['20623'],
    );
    const kindBadges = panel.getByTestId('issue-kind');
    await expect(kindBadges.first()).toHaveText('specification rule');
    await expect(kindBadges.first()).toHaveAttribute('data-kind', 'spec');
    // The clear-filters button appears while a filter is active and restores everything.
    await expect(page.getByTestId('clear-issue-filters')).toBeVisible();
    await page.getByTestId('clear-issue-filters').click();
    await expect(panel.getByTestId('issue-row')).toHaveCount(RECORDED.total);

    // Filtering by package: the library's own lints live in package 'lint'.
    await page.getByTestId('package-filter').selectOption('lint');
    await expect(panel.getByTestId('issue-row')).toHaveCount(RECORDED.bySeverity.info);
    await page.getByTestId('clear-issue-filters').click();

    // The two kinds are marked VISIBLY apart (spec section 8 F-VALIDATE), and the
    // `notValidated` marker carries its inline explanation.
    await page.getByTestId('rule-filter').selectOption('not-validated');
    const lintRow = panel.getByTestId('issue-row').first();
    await expect(lintRow.getByTestId('issue-kind')).toHaveText('library lint');
    await expect(lintRow.getByTestId('issue-kind')).toHaveAttribute('data-kind', 'lint');
    await expect(lintRow.getByTestId('issue-not-validated')).toBeVisible();
    await expect(lintRow.getByTestId('issue-not-validated-explanation')).toContainText(
      'further checks on this element were skipped because of an earlier problem',
    );
    // The rule-table summary is shown with the issue.
    await expect(lintRow).toContainText('type check');

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('clicking an issue selects the element: inspector AND the table scrolled to the row', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openCholesterol(page);
    await page.getByTestId('issues-toggle').click();
    const panel = page.getByTestId('issues-panel');

    // Filter to the 51 species issues and take the LAST one — its row sits far down the species
    // table, so "the row is in the viewport" is a real scroll assertion, not a triviality.
    await page.getByTestId('rule-filter').selectOption('20623');
    const rows = panel.getByTestId('issue-row');
    await expect(rows).toHaveCount(RECORDED_CHOLESTEROL_RULE_COUNTS['20623']);
    const lastRow = rows.last();
    const elementPath = await lastRow.getAttribute('data-element-path');
    expect(elementPath).toMatch(/listOfSpecies\[\d+\]\/species\[\d+\]$/);

    await lastRow.getByTestId('issue-element-link').click();

    // (a) The inspector selected the element and shows ITS issues.
    await expect(page).toHaveURL(/#\/object\/species\//);
    await expect(page.getByTestId('inspector-kind')).toHaveText('species');
    await expect(page.getByTestId('inspector-issues')).toContainText('20623');

    // (b) The main pane shows the species table (the group that owns the element)...
    await expect(page.getByTestId('group-table')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('table-loading')).toHaveCount(0, { timeout: 15_000 });
    await expect(
      page
        .locator(
          '[data-testid="table-empty"], [data-testid="table-error"], [data-testid="table-row"]',
        )
        .first(),
    ).toBeVisible({ timeout: 15_000 });

    // ...with the row SCROLLED INTO VIEW: the row is rendered AND its bounding box sits inside
    // the scroll container's box (the advisor's condition — not merely "the hash changed").
    const row = page.locator(`[data-row-path="${elementPath}"]`);
    // Generous timeouts: under parallel load the virtualised table's first measurement can lag
    // (the same latent race the inspectSweep wait documents).
    await expect(row).toHaveAttribute('data-focused-row', 'true', { timeout: 15_000 });
    await expect(row).toBeVisible({ timeout: 15_000 });
    const rowBox = await row.boundingBox();
    const tableBox = await page.getByTestId('group-table').boundingBox();
    expect(rowBox).not.toBeNull();
    expect(tableBox).not.toBeNull();
    expect(rowBox!.y).toBeGreaterThanOrEqual(tableBox!.y - 1);
    expect(rowBox!.y + rowBox!.height).toBeLessThanOrEqual(tableBox!.y + tableBox!.height + 1);
    // The scroll actually happened (the row is the LAST of 51 — it cannot be in view without it).
    const scrollTop = await page.evaluate(() => {
      const scroller = document.querySelector('[data-testid="group-table"]');
      return (scroller as HTMLElement | null)?.scrollTop ?? -1;
    });
    expect(scrollTop).toBeGreaterThan(0);

    // The raw-XML view of the selected element carries the gutter markers, with the honest note.
    await page.getByTestId('inspector-rawxml').locator('summary').click();
    await expect(page.getByTestId('rawxml-gutter-note')).toBeVisible({ timeout: 15_000 });
    const issueLines = page.getByTestId('rawxml-issue-line');
    await expect(issueLines.first()).toBeVisible();
    await expect(issueLines.first()).toHaveAttribute('data-line', '1');
    await expect(issueLines.first()).toHaveAttribute('title', /20623/);
    await expect(page.getByTestId('rawxml-gutter-note')).toContainText('re-serialisation');

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('F8 cycles the issues and selects their elements; Esc closes the panel', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openCholesterol(page);

    // F8 from a closed panel: it OPENS the drawer and selects the first visible issue — the
    // error group comes first (severity grouping), and its first issue is a 20623 on a species.
    await page.keyboard.press('F8');
    const panel = page.getByTestId('issues-panel');
    await expect(panel).toBeVisible();
    const activeRow = panel.locator('[data-testid="issue-row"][aria-current="true"]');
    await expect(activeRow).toHaveCount(1);
    await expect(page).toHaveURL(/#\/object\/species\//);
    const firstIndex = await activeRow.getAttribute('data-issue-index');
    expect(firstIndex).not.toBeNull();

    // A second F8 moves the selection to the NEXT issue (display order, wrapping).
    await page.keyboard.press('F8');
    await expect(activeRow).toHaveCount(1);
    const secondIndex = await activeRow.getAttribute('data-issue-index');
    expect(secondIndex).not.toBe(firstIndex);

    // The status bar's "Next issue" button does the same thing.
    const urlBefore = page.url();
    await page.getByTestId('next-issue').click();
    const thirdIndex = await activeRow.getAttribute('data-issue-index');
    expect(thirdIndex).not.toBe(secondIndex);
    expect(page.url()).not.toBe(urlBefore);

    // Esc closes the drawer (spec section 7.2).
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('the navigator groups and the table carry issue badges', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openCholesterol(page);

    // The species group: 51 × (20623 + not-validated) = 102 issues on its elements.
    await expect(page.getByTestId('issue-badge-species')).toContainText('102');
    // The reactions group: 99 × (21116 + not-validated) on the speciesReferences INSIDE the
    // reactions — the badge counts issues on a group's elements OR inside them.
    await expect(page.getByTestId('issue-badge-reactions')).toContainText('198');
    // The tooltip breaks the count down by rule (the cheap per-rule extension).
    await expect(page.getByTestId('issue-badge-species')).toHaveAttribute('title', /20623 ×51/);

    // The table's badge column: every species row carries two issues.
    await page.getByTestId('outline').getByTestId('group-species').click();
    await expect(page.getByTestId('group-table')).toBeVisible();
    await expect(page.getByTestId('table-row').first()).toContainText('⚠ 2');

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('the CSV and JSON exports match the visible list — and a filter changes the export', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openCholesterol(page);
    await page.getByTestId('issues-toggle').click();
    const panel = page.getByTestId('issues-panel');

    // Unfiltered: the full recorded list, in display order (error group first).
    const csv = await downloadText(page, () => page.getByTestId('export-csv').click());
    expect(csvRuleCounts(csv)).toEqual({ ...RECORDED_CHOLESTEROL_RULE_COUNTS });
    const lines = csv.split('\r\n').filter((line) => line.length > 0);
    expect(lines).toHaveLength(RECORDED.total + 1); // header + one row per issue
    expect(lines[0]).toBe(
      'severity,kind,rule,rulePackage,notValidated,message,ruleSummary,elementKind,elementPath,elementId',
    );
    expect(lines[1]?.startsWith('error,spec,20623,core,false,')).toBe(true);

    // Filter to the errors only: the export MUST change with the filter (advisor condition).
    await page.getByTestId('severity-filter-info').uncheck();
    await expect(panel.getByTestId('issue-row')).toHaveCount(RECORDED.bySeverity.error);
    const filteredCsv = await downloadText(page, () => page.getByTestId('export-csv').click());
    expect(csvRuleCounts(filteredCsv)).toEqual({
      '20623': RECORDED_CHOLESTEROL_RULE_COUNTS['20623'],
      '21116': RECORDED_CHOLESTEROL_RULE_COUNTS['21116'],
    });
    expect(filteredCsv.split('\r\n').filter((line) => line.length > 0)).toHaveLength(
      RECORDED.bySeverity.error + 1,
    );

    // JSON export: the envelope counts exactly the visible issues.
    const json = await downloadText(page, () => page.getByTestId('export-json').click());
    const parsed = JSON.parse(json) as {
      format: string;
      issueCount: number;
      issues: Array<{ rule: string }>;
    };
    expect(parsed.format).toBe('sbml-workbench-issues');
    expect(parsed.issueCount).toBe(RECORDED.bySeverity.error);
    expect(parsed.issues).toHaveLength(RECORDED.bySeverity.error);
    expect(parsed.issues.every((issue) => issue.rule !== 'not-validated')).toBe(true);

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('the unmodelled-level and unmodelled-package lints carry plain-words explanations', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');

    // The Level 1 fixture: exactly one lint, on the document root.
    await openFile(page, resolve(EXAMPLES, 'level1_minimal_selfauthored.xml'));
    await expect(page.getByTestId('status-issue-count')).toHaveText(
      '1 issue found by the checks this library implements',
      { timeout: 20_000 },
    );
    await page.getByTestId('issues-toggle').click();
    const row = page.getByTestId('issue-row').first();
    await expect(row).toHaveAttribute('data-issue-rule', 'unmodelled-level');
    await expect(row.getByTestId('issue-unmodelled-explanation')).toContainText('does not model');
    // The root-level issue badges the Model item in the navigator.
    await expect(page.getByTestId('issue-badge-root')).toContainText('1');

    // Mukandavire declares the untyped render package: the unmodelled-package lint explains
    // itself the same honest way.
    await openFile(page, resolve(EXAMPLES, 'Mukandavire2020.xml'));
    await expect(page.getByTestId('status-issue-count')).toHaveText(
      '4 issues found by the checks this library implements',
      { timeout: 20_000 },
    );
    await page.getByTestId('rule-filter').selectOption('unmodelled-package');
    const packageRow = page.getByTestId('issue-row').first();
    await expect(packageRow.getByTestId('issue-unmodelled-explanation')).toContainText(
      'was not checked',
    );

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('the Validate button re-runs the checks on demand', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openCholesterol(page);
    await page.getByTestId('validate-button').click();
    // The count survives the re-run (the results are re-tagged with the same revision).
    await expect(page.getByTestId('status-issue-count')).toHaveText(
      `${RECORDED.total} issues found by the checks this library implements`,
      { timeout: 20_000 },
    );
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});
