/**
 * The inspector sweep (task C1B acceptance; workbench spec section 8 F-INSPECT: "selecting each
 * object type in the examples shows a form with no runtime errors (e2e sweep over all objects of
 * two fixture models)").
 *
 * The sweep is driven from the OUTLINE (the navigator's group list — `lib/outline.ts`'s groups,
 * the same source the table and the form are generated from): every component group of a fixture
 * gets its table opened and its first row selected, so a new library class can't slip through
 * untested — whatever the document declares is swept. The swept kinds are logged per fixture,
 * and the second fixture must contribute object types the first lacks (the qual fixture's
 * `qualitativeSpecies`; the test asserts that, per the advisor's sweep-coverage-honesty
 * condition).
 *
 * Also in this file: the package-visibility criterion on the FORM (a declared package's
 * attributes show by default, an undeclared one does not, "Show all attributes" reveals it), and
 * the malicious-notes criterion (the DOMPurify fixture renders neutralised: no script element,
 * no event-handler attribute, the injected script never ran).
 */

import { test, expect, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('fixtures', import.meta.url));
const EXAMPLES = fileURLToPath(new URL('../public/examples', import.meta.url));

/** Collects every console error and page error of the session (the "no runtime errors" half of
 *  the F-INSPECT acceptance criterion). */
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

/** The navigator's group list: the outline's groups, in document order. The outline arrives
 *  asynchronously after the open (its own worker request), so the wait is a poll, not a sleep. */
async function sweptGroups(page: Page): Promise<string[]> {
  await expect(page.locator('[data-testid="outline"]')).toBeVisible({ timeout: 10_000 });
  await expect
    .poll(
      async () =>
        (
          await page
            .locator('[data-testid="outline"] [data-testid^="group-"]')
            .evaluateAll((elements) =>
              elements.map((element) => element.getAttribute('data-testid') ?? ''),
            )
        ).length,
      { timeout: 10_000 },
    )
    .toBeGreaterThan(0);
  const testIds = await page
    .locator('[data-testid="outline"] [data-testid^="group-"]')
    .evaluateAll((elements) =>
      elements.map((element) => element.getAttribute('data-testid') ?? ''),
    );
  return testIds.map((testId) => testId.slice('group-'.length));
}

test.describe('F-INSPECT: the inspector sweep (spec section 8)', () => {
  test('selecting every object type of cholesterol and of the qual fixture shows a form, with no console errors', async ({
    page,
  }) => {
    const errors = collectErrors(page);

    const fixtures: Array<{ name: string; path: string }> = [
      {
        name: 'cholesterol',
        path: resolve(EXAMPLES, 'cholesterol_metabolism_and_atherosclerosis.xml'),
      },
      { name: 'qual-minimal', path: resolve(FIXTURES, 'qual_minimal_selfauthored.xml') },
    ];
    const kindsByFixture = new Map<string, Set<string>>();

    for (const fixture of fixtures) {
      await page.goto('/');
      await openFile(page, fixture.path);
      const groups = await sweptGroups(page);
      expect(groups.length, `${fixture.name}: the outline lists component groups`).toBeGreaterThan(
        0,
      );

      const kinds = new Set<string>();
      for (const js of groups) {
        await page.locator(`[data-testid="outline"] [data-testid="group-${js}"]`).click();
        // The click resolves BEFORE the hashchange reaches the store: wait for the navigator to
        // mark this group current (the store's route has moved) so the waits below apply to the
        // NEW table, not to the previous one that is still mounted for a moment.
        await expect(
          page.locator(`[data-testid="outline"] [data-testid="group-${js}"]`),
        ).toHaveAttribute('aria-current', 'true', { timeout: 15_000 });
        await expect(page.getByTestId('group-table')).toBeVisible({ timeout: 10_000 });
        // Wait for the page to settle (the first page is a worker request; reading the row
        // count mid-flight would misreport an empty group).
        await expect(page.getByTestId('table-loading')).toHaveCount(0, { timeout: 15_000 });
        // The virtualised table renders its rows only once the scroll window has been MEASURED
        // (an async ResizeObserver step that can lag seconds under parallel load — a latent race
        // exposed by task C2's re-render fan-out). Wait for one of the table's honest settled
        // states — the empty notice, the error notice, or at least one rendered row — so that a
        // row count of 0 truly means "empty group" and not "not measured yet".
        await expect(
          page
            .locator(
              '[data-testid="table-empty"], [data-testid="table-error"], [data-testid="table-row"]',
            )
            .first(),
        ).toBeVisible({ timeout: 15_000 });
        const rows = page.getByTestId('table-row');
        const rowCount = await rows.count();
        if (rowCount === 0) {
          // An empty group still renders honestly (the table says so); there is no object to
          // select, and the sweep records that.
          await expect(
            page.locator('[data-testid="table-empty"], [data-testid="table-error"]'),
          ).toBeVisible();
          continue;
        }
        await rows.first().click();
        // The inspector shows the manifest-driven form for the selected object.
        await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 10_000 });
        const kind = await page.getByTestId('inspector-kind').innerText();
        expect(kind.length, 'the inspector names the selected kind').toBeGreaterThan(0);
        kinds.add(kind);
        // The form carries at least one field row.
        const fields = page.getByTestId('inspector-form').locator('> div');
        await expect(fields.first()).toBeVisible();
      }
      kindsByFixture.set(fixture.name, kinds);
      console.log(
        `${fixture.name}: swept ${kinds.size} object types — ${[...kinds].sort().join(', ')}`,
      );
    }

    // No runtime errors anywhere in the sweep (the acceptance criterion's other half).
    expect(errors, `console errors during the sweep: ${errors.join(' | ')}`).toHaveLength(0);

    // Sweep-coverage honesty: the qual fixture contributes a type cholesterol lacks, and the
    // cholesterol sweep covers the core types the qual fixture does not.
    const cholesterol = kindsByFixture.get('cholesterol') ?? new Set<string>();
    const qual = kindsByFixture.get('qual-minimal') ?? new Set<string>();
    expect(qual.has('qualitativeSpecies'), 'the qual fixture contributes qualitativeSpecies').toBe(
      true,
    );
    expect(
      cholesterol.has('qualitativeSpecies'),
      'cholesterol does not declare qual — its sweep cannot have it',
    ).toBe(false);
    for (const kind of ['compartment', 'species', 'reaction', 'parameter', 'functionDefinition']) {
      expect(cholesterol.has(kind), `cholesterol's sweep covers ${kind}`).toBe(true);
    }
  });

  test('a declared package shows its attributes in the form; an undeclared one does not', async ({
    page,
  }) => {
    const errors = collectErrors(page);

    // The qual fixture DECLARES qual: the qualitative-species form shows its attributes by
    // default, tagged with their package.
    await page.goto('/');
    await openFile(page, resolve(FIXTURES, 'qual_minimal_selfauthored.xml'));
    await page.locator('[data-testid="outline"] [data-testid="group-qualitativeSpecies"]').click();
    await expect(page.getByTestId('table-row').first()).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('table-row').first().click();
    await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('inspector-field-initialLevel')).toBeAttached();
    await expect(page.getByTestId('inspector-field-maxLevel')).toBeAttached();
    await expect(page.getByTestId('inspector-form')).toContainText('qual');

    // Cholesterol declares no package: the species form hides `speciesType` (a `multi`
    // attribute) by default; "Show all attributes" reveals it, tagged and marked.
    await openFile(page, resolve(EXAMPLES, 'cholesterol_metabolism_and_atherosclerosis.xml'));
    await page.locator('[data-testid="outline"] [data-testid="group-species"]').click();
    await expect(page.getByTestId('table-row').first()).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('table-row').first().click();
    await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('inspector-field-initialAmount')).toBeAttached();
    await expect(page.getByTestId('inspector-field-speciesType')).toHaveCount(0);
    await page.getByTestId('show-all-attributes').click();
    await expect(page.getByTestId('inspector-field-speciesType')).toBeAttached();
    await expect(page.getByTestId('inspector-form')).toContainText('multi — not declared');

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('malicious notes are neutralised, annotations link to identifiers.org, the SBO label shows', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openFile(page, resolve(FIXTURES, 'malicious_notes_selfauthored.xml'));
    await page.locator('[data-testid="outline"] [data-testid="group-species"]').click();
    await expect(page.getByTestId('table-row').first()).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('table-row').first().click(); // species s1: the malicious notes

    // The notes render, sanitised: no script element, no event-handler attribute, no external
    // resource, and the injected script NEVER ran.
    const notes = page.getByTestId('inspector-notes');
    await expect(notes).toBeVisible();
    await expect(notes).toContainText('Legitimate note with');
    const fired = await page.evaluate(
      () => (window as unknown as { __xssFired?: number }).__xssFired,
    );
    expect(fired, 'the injected script must never run').toBeUndefined();
    const notesHtml = await notes.innerHTML();
    expect(notesHtml.toLowerCase()).not.toContain('<script');
    expect(notesHtml.toLowerCase()).not.toContain('onerror');
    expect(notesHtml.toLowerCase()).not.toContain('onclick');
    expect(notesHtml.toLowerCase()).not.toContain('javascript:');
    expect(notesHtml).not.toContain('example.invalid');

    // The annotation: the bqbiol/bqmodel statements render as links; the identifiers.org one
    // resolves, and every annotation link carries rel="noopener noreferrer".
    const rdf = page.getByTestId('inspector-rdf');
    await expect(rdf).toBeVisible();
    await expect(rdf).toContainText('is described by (bqbiol)');
    await expect(rdf).toContainText('is described by (bqmodel)');
    const links = rdf.locator('a');
    await expect(links).toHaveCount(2);
    for (const link of await links.all()) {
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(link).toHaveAttribute('target', '_blank');
    }
    await expect(rdf.locator('a', { hasText: '17234' }).first()).toHaveAttribute(
      'href',
      'https://identifiers.org/chebi/17234',
    );

    // The SBO term shows its id and the bundled label.
    await expect(page.getByTestId('inspector-sbo')).toContainText('SBO:0000247');
    await expect(page.getByTestId('inspector-sbo')).toContainText('simple chemical');

    // The issues section is honest about what it is (the full panel is C2).
    await expect(page.getByTestId('inspector-issues')).toBeVisible();

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});
