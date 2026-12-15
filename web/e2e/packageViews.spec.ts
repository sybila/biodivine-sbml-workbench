/**
 * The dedicated package views' e2e suite (task C8 acceptance criteria 1 and 4; workbench spec
 * section 8 F-PKG, the qual/fbc/groups items).
 *
 * Coverage, per the goal's acceptance criteria:
 *
 *  - the qual view renders `test-qual/basic_example.xml` (the library fixture copy): the
 *    regulatory graph (9 edges under the counting convention — one per resolved input × output
 *    pair — with the arrow/bar heads per `sign`), the species table with the initial/maximum
 *    levels, and the transition table with the function terms rendered as math (the C3
 *    pipeline: `math-rendered` per function term);
 *  - the fbc view renders `test-fbc/example_fbc.xml`: the flux bounds RESOLVED to the bound
 *    parameters' values, the objective with its coefficient, the gene products and the
 *    gene-product associations as readable boolean expressions (the spec's `b3916 or (b1723 and
 *    b0001)` shape — here over the fixture's own labels);
 *  - the MALFORMED-resilience pair (the advisor's condition, made explicit):
 *    `test-fbc/strict_model.xml` — the library's `unreadable_attributes` SOURCE fixture —
 *    renders with its resolved bounds and zero console errors; and the self-authored
 *    `fbc_malformed_selfauthored.xml` (the library test's malformed SHAPES materialised:
 *    `1 bad` on strict and coefficient, a malformed charge, a malformed bound value, an
 *    unresolved sid, two out-of-grammar associations) renders every broken value RAW with its
 *    marker, keeps the well-formed parts working, and stays console-error-free. A crash or a
 *    silent drop here fails the task (spec §1's "read a broken document").
 *  - the groups view renders the groups fixtures: the member links resolve (clicking one
 *    navigates to the object route), and the component species table carries the membership
 *    badges from the same walk;
 *  - the visibility gate (criterion 4): cholesterol — a document that declares no qual/fbc/groups
 *    (verified: its only namespaces are the core, MathML, XHTML and the annotation vocabularies)
 *    shows NO navigator entry for the three views, and the typed URL `#/package/qual` answers the
 *    honest not-declared state.
 *
 * Every test asserts ZERO console errors (the suite-wide strict assertion).
 */

import { test, expect, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('fixtures', import.meta.url));
const WEB_ROOT = fileURLToPath(new URL('..', import.meta.url));
const CHOLESTEROL = resolve(
  WEB_ROOT,
  'public/examples/cholesterol_metabolism_and_atherosclerosis.xml',
);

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

/* -------------------------------------------------------------------------------------------- */
/* qual                                                                                          */
/* -------------------------------------------------------------------------------------------- */

test.describe('F-PKG qual: the regulatory graph and the transition table', () => {
  test('renders the library fixture with the graph, the levels and the math terms', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'qual_basic_example_library.xml');

    // The navigator offers the dedicated view ONLY inside the declared package's section.
    await expect(page.getByTestId('nav-qual-view')).toBeVisible();
    await expect(page.getByTestId('nav-fbc-view')).toHaveCount(0);
    await expect(page.getByTestId('nav-groups-view')).toHaveCount(0);
    await page.getByTestId('nav-qual-view').click();
    await expect(page).toHaveURL(/#\/package\/qual$/);
    await expect(page.getByTestId('qual-view')).toBeVisible({ timeout: 30_000 });

    // The counts line (derived from the walk; the fixture's known content).
    await expect(page.getByTestId('qual-counts')).toContainText('4 qualitative species');
    await expect(page.getByTestId('qual-counts')).toContainText('4 transitions');
    await expect(page.getByTestId('qual-counts')).toContainText('5 function terms');

    // The species table: initial and maximum levels (the fixture's four species).
    const speciesRows = page.getByTestId('qual-species-row');
    await expect(speciesRows).toHaveCount(4);
    await expect(speciesRows.filter({ hasText: 's_Cl' }).first()).toContainText('s_Cl');

    // The regulatory graph: 4 species nodes; 9 edges (the counting convention: one per resolved
    // input × output pair — 2 + 2 + 3 + 2 over the four transitions); one self-loop (tr_Cro's
    // s_Cro input and output); the signs render as arrow/bar heads per the marker selection.
    const graph = page.getByTestId('qual-graph');
    await expect(graph.locator('[data-testid="qual-node"]')).toHaveCount(4);
    const edges = graph.locator('[data-testid="qual-edge"]');
    await expect(edges).toHaveCount(9);
    await expect(graph.locator('[data-self-loop="true"]')).toHaveCount(1);
    await expect(graph.locator('[data-sign="positive"]')).toHaveCount(1);
    await expect(graph.locator('[data-sign="negative"]')).toHaveCount(8);
    // Every edge also carries a <title> naming the transition and the sign (colour is never the
    // only carrier; the data attributes above are the primary pin).
    await expect(edges.first().locator('title')).toHaveCount(1);

    // The transition table: the function terms render as math through the C3 pipeline — every
    // functionTerm row carries a rendered MathML field (the fixture has 10 of them).
    const termRows = page.getByTestId('qual-term-row');
    await expect(termRows).toHaveCount(9); // 4 default + 5 function terms
    await expect(termRows.filter({ has: page.getByTestId('math-rendered') })).toHaveCount(5);

    // Zero console errors.
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* fbc                                                                                           */
/* -------------------------------------------------------------------------------------------- */

test.describe('F-PKG fbc: bounds, objectives and gene-product expressions', () => {
  test('renders the library fixture: resolved bounds, the active objective, readable GPRs', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'fbc_example_library.xml');

    await expect(page.getByTestId('nav-fbc-view')).toBeVisible();
    await expect(page.getByTestId('nav-qual-view')).toHaveCount(0);
    await page.getByTestId('nav-fbc-view').click();
    await expect(page).toHaveURL(/#\/package\/fbc$/);
    await expect(page.getByTestId('fbc-view')).toBeVisible({ timeout: 30_000 });

    // The flux bounds table: every reaction's bounds RESOLVED to the parameter values (the
    // fixture stores the fbc keyword INF for the upper bound of GK/ATPPROD).
    const fluxRows = page.getByTestId('fbc-reaction-row');
    await expect(fluxRows).toHaveCount(4);
    await expect(page.locator('[data-testid="fbc-bound"]').first()).toBeVisible();
    await expect(fluxRows.first()).toContainText('Glucokinase');
    // The resolved values with their parameter sids.
    await expect(page.getByTestId('fbc-bound')).toHaveCount(8); // 4 reactions × 2 bounds
    await expect(page.getByTestId('fbc-bound-unresolved')).toHaveCount(0);

    // The objective: active, with its flux objective and coefficient.
    await expect(page.getByTestId('fbc-objective-row')).toHaveCount(1);
    await expect(page.getByTestId('fbc-objective-row')).toContainText('atp_consume_max');
    await expect(page.getByTestId('fbc-objective-row')).toContainText('maximize');
    await expect(page.getByTestId('fbc-flux-objective').first()).toContainText('ATPPROD');
    await expect(page.getByTestId('fbc-flux-objective').first()).toContainText('1');

    // The gene products and the readable boolean expressions (the fixture's labels:
    // g1=b3670, g2=b3671, g3=b0077, g4=b0078).
    await expect(page.getByTestId('fbc-gene-product-row')).toHaveCount(5);
    const associations = page.getByTestId('fbc-association');
    await expect(associations).toHaveCount(4);
    await expect(page.locator('[data-testid="fbc-association"][data-reaction="GK"]')).toHaveText(
      'b3670',
    );
    await expect(
      page.locator('[data-testid="fbc-association"][data-reaction="ATPPROD"]'),
    ).toHaveText('b3670 and b0078');
    await expect(
      page.locator('[data-testid="fbc-association"][data-reaction="EX_glc"]'),
    ).toHaveText('b3671 or b0077');
    await expect(
      page.locator('[data-testid="fbc-association"][data-reaction="EX_g6p"]'),
    ).toHaveText('(b3670 and b0078) or (b3670 and b0077)');
    await expect(page.getByTestId('fbc-association-raw')).toHaveCount(0);

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('the library unreadable_attributes SOURCE fixture renders with its bounds resolved', async ({
    page,
  }) => {
    // test-fbc/strict_model.xml — the source the library's unreadable_attributes test synthesises
    // its malformed variants from. The copy itself is well-formed; the view renders it fully and
    // the console stays clean (the malformed SHAPES are the next test's explicit coverage).
    const errors = collectErrors(page);
    await openFixture(page, 'fbc_strict_library.xml');
    await page.getByTestId('nav-fbc-view').click();
    await expect(page.getByTestId('fbc-view')).toBeVisible({ timeout: 30_000 });

    await expect(page.getByTestId('fbc-counts')).toContainText('fbc:strict');
    await expect(page.getByTestId('fbc-counts')).toContainText('true');
    // The bounds resolve: LB_R1 = 0, UB_R1 = 1000.
    await expect(page.getByTestId('fbc-reaction-row')).toHaveCount(1);
    await expect(page.getByTestId('fbc-bound')).toHaveCount(2);
    await expect(page.getByTestId('fbc-bound').first()).toContainText('0');
    await expect(page.getByTestId('fbc-bound').nth(1)).toContainText('1000');
    await expect(page.getByTestId('fbc-bound-unresolved')).toHaveCount(0);
    // The objective: obj active, R1 × 1.
    await expect(page.getByTestId('fbc-objective-row')).toContainText('obj');
    await expect(page.getByTestId('fbc-flux-objective').first()).toContainText('R1');
    await expect(page.getByTestId('fbc-flux-objective').first()).toContainText('1');

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('the malformed fixture renders every broken value raw — the view stays usable', async ({
    page,
  }) => {
    // The advisor's first-class resilience test: the library's unreadable_attributes SHAPES
    // materialised (strict/coefficient = "1 bad"), plus a malformed charge, a malformed bound
    // value, an unresolved sid and two out-of-grammar associations. Each broken value must be
    // VISIBLE (raw + marker), nothing may crash, and the well-formed parts must keep working.
    const errors = collectErrors(page);
    await openFixture(page, 'fbc_malformed_selfauthored.xml');
    await page.getByTestId('nav-fbc-view').click();
    await expect(page.getByTestId('fbc-view')).toBeVisible({ timeout: 30_000 });

    // The malformed strict flag and coefficient render raw with the ⚠ marker.
    await expect(page.getByTestId('fbc-counts')).toContainText('1 bad');
    await expect(page.getByTestId('fbc-malformed-value').first()).toBeVisible();
    // The malformed charge (species A) and the malformed bound value (LB_R1 = "12 x").
    const malformed = page.getByTestId('fbc-malformed-value');
    // Three cells carry the marker: the malformed charge (species A), the malformed coefficient
    // (the objective) and the malformed bound value (LB_R1 = "12 x"). The malformed strict flag
    // renders in the counts line (above), not in a cell.
    await expect(malformed).toHaveCount(3);
    await expect(page.locator('[data-reaction="R1"]').first()).toContainText('12 x');

    // The unresolved bound sid stays visible as stored.
    await expect(page.getByTestId('fbc-bound-unresolved')).toHaveCount(1);
    await expect(page.locator('[data-testid="fbc-bound-unresolved"]')).toContainText(
      'no_such_parameter',
    );
    // R3 states no lower bound.
    await expect(page.locator('[data-reaction="R3"]')).toContainText('no bound stated');

    // The associations: the well-formed one prints; the two out-of-grammar ones fall back to
    // the raw XML — never a crash, never a wrong expression.
    await expect(page.locator('[data-testid="fbc-association"][data-reaction="R1"]')).toHaveText(
      // The printer shows the LABELS (the fixture's gene products carry fbc:label geneA/geneB/
      // geneC) — the spec's readable form over whatever the document labels its genes with.
      'geneA or (geneB and geneC)',
    );
    await expect(page.getByTestId('fbc-association-raw')).toHaveCount(2);
    await expect(page.locator('[data-testid="fbc-association-raw"]').first()).toContainText(
      'mysteryElement',
    );

    // The view stays usable: the well-formed objective and the resolved bounds still show.
    // Four resolved-bound cells: R1 lower (raw "12 x" inside a resolved cell), R1 upper,
    // R2 upper, R3 upper.
    await expect(page.getByTestId('fbc-objective-row')).toContainText('obj');
    await expect(page.getByTestId('fbc-bound')).toHaveCount(4);

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* groups                                                                                        */
/* -------------------------------------------------------------------------------------------- */

test.describe('F-PKG groups: resolved members and the table badges', () => {
  test('renders the fixture: the member link navigates, the species table badges', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'groups_example1_library.xml');

    await expect(page.getByTestId('nav-groups-view')).toBeVisible();
    await expect(page.getByTestId('nav-qual-view')).toHaveCount(0);
    await page.getByTestId('nav-groups-view').click();
    await expect(page).toHaveURL(/#\/package\/groups$/);
    await expect(page.getByTestId('groups-view')).toBeVisible({ timeout: 30_000 });

    await expect(page.getByTestId('groups-counts')).toContainText('1 group');
    await expect(page.getByTestId('groups-counts')).toContainText('2 members');
    const group = page.getByTestId('groups-group').first();
    await expect(group).toContainText('ATP');
    await expect(page.getByTestId('groups-group-kind').first()).toHaveText('classification');

    // The members resolve to clickable references: clicking ATPc's link opens the object route.
    const links = page.getByTestId('groups-member-link');
    await expect(links).toHaveCount(2);
    await expect(page.getByTestId('groups-member-unresolved')).toHaveCount(0);
    await links.first().click();
    await expect(page).toHaveURL(/#\/object\/species\/ATPc$/);
    await expect(page.getByTestId('inspector')).toContainText('ATPc');

    // The membership badges in the component species table (the same walk).
    await page.getByTestId('group-species').click();
    await expect(page.getByTestId('group-species')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('table-row').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('membership-badges')).toHaveCount(2); // ATPc and ATPm
    await expect(page.getByTestId('membership-badges').first()).toContainText('ATP');

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('the nested fixture: a list member resolves unclickably; the unresolved stays honest', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'groups_nested_library.xml');
    await page.getByTestId('nav-groups-view').click();
    await expect(page.getByTestId('groups-view')).toBeVisible({ timeout: 30_000 });

    // ATP_all's member ATP_organelle_list references a listOfMembers container: resolved, but
    // without an object route.
    await expect(page.getByTestId('groups-member-list-ref').first()).toBeVisible();
    // The sid members resolve as usual.
    await expect(page.getByTestId('groups-member-link').first()).toBeVisible();
    await expect(page.getByTestId('groups-member-unresolved')).toHaveCount(0);

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* The visibility gate (criterion 4)                                                             */
/* -------------------------------------------------------------------------------------------- */

test.describe('F-PKG visibility: the views appear only for a declaring document', () => {
  test('cholesterol (no qual/fbc/groups) hides the navigator entries; the typed URL says so', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page.getByTestId('file-input').setInputFiles(CHOLESTEROL);
    await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 60_000 });

    // No navigator entry for any of the three dedicated views (the declaration scan finds no
    // qual/fbc/groups declaration — the document's only namespaces are the core, MathML, XHTML
    // and the annotation vocabularies).
    await expect(page.getByTestId('nav-qual-view')).toHaveCount(0);
    await expect(page.getByTestId('nav-fbc-view')).toHaveCount(0);
    await expect(page.getByTestId('nav-groups-view')).toHaveCount(0);

    // The typed URL still answers — with the honest not-declared state, per view.
    for (const name of ['qual', 'fbc', 'groups'] as const) {
      await page.evaluate((packageName) => {
        window.location.hash = `#/package/${packageName}`;
      }, name);
      await expect(page.getByTestId(`package-view-undeclared-${name}`)).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByTestId('package-view-undeclared')).toContainText('does not declare');
    }

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});
