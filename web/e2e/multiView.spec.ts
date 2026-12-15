/**
 * The multi dedicated view's e2e suite (task C10.2.2; workbench spec section 8 F-PKG, multi
 * item: "species types, their features and possible values, and binding sites" — P2).
 *
 * Coverage, per the goal's acceptance criteria and the advisor's conditions:
 *
 *  - `multi_example2_library.xml` (the richest bundled fixture — the byte-identical copy of the
 *    library's `test-inputs/multi/multi_example2.xml`): ALL FOUR SECTIONS POPULATED (species
 *    types / features / possible values / binding sites) with their counts, the honest UNRESOLVED
 *    markers for the partial model's dangling `multi:speciesType` references (the library README
 *    records this fixture as "the negative case of the reference checks" — it names species types
 *    it does not declare), a resolved speciesType link and a species link clicked into the
 *    inspector, and the compartment annotations. The possible-values section is populated HERE
 *    because this fixture genuinely contains `possibleSpeciesFeatureValue` elements (U, P under
 *    sft_Y1068) — the advisor's reality check searched for the literal `possibleValue`, which is
 *    NOT an element of the multi package; DECISIONS D64 records the verification.
 *  - `multi_example4_library.xml` (REUSED byte-identically — the fixture already in
 *    `e2e/fixtures/`, verified with cmp + SHA-256 against the library checkout; no duplicate
 *    copy): the ci-annotation section with the honest degradation note (the library's text
 *    verdict flags formulas carrying `multi:speciesReference` / `multi:representationType` as
 *    not losslessly editable — the raw-XML view is the sanctioned fallback), the reaction link
 *    clicked into the inspector, and the honest per-section EMPTY states (this fixture carries no
 *    features and no possible values).
 *  - `multi_empty_selfauthored.xml` (SELF-AUTHORED, D4/D11-labelled): the honest ABSENT state —
 *    the document declares the multi package and carries no multi content at all; the view says
 *    so plainly instead of inventing claims (the advisor's binding empty-state condition).
 *  - the visibility gate: cholesterol (declares no multi) shows NO navigator entry, and the
 *    typed URL `#/package/multi` answers the honest not-declared state.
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

async function openMultiView(page: Page): Promise<void> {
  await page.getByTestId('nav-multi-view').click();
  await expect(page.getByTestId('multi-view')).toBeVisible({ timeout: 20_000 });
}

/* -------------------------------------------------------------------------------------------- */
/* multi_example2: the four sections populated + the honest unresolved markers                  */
/* -------------------------------------------------------------------------------------------- */

test.describe('F-PKG multi: the dedicated view (multi_example2)', () => {
  test('renders all four sections populated, with the unresolved markers and the links', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'multi_example2_library.xml');
    await openMultiView(page);

    // The counts line: the walk's honest totals (the unit suite derives every one of them from
    // the library list total and an independent text scan).
    await expect(page.getByTestId('multi-counts')).toContainText('6 species types');
    await expect(page.getByTestId('multi-counts')).toContainText('7 features');
    await expect(page.getByTestId('multi-counts')).toContainText('2 possible values');

    // Section 1 — species types: 6 cards (the read.list total, derived in the unit suite).
    const typesSection = page.getByTestId('multi-species-types-section');
    await expect(typesSection).toBeVisible();
    await expect(typesSection.getByTestId('multi-species-type-row')).toHaveCount(6);
    // The kind badges cross the local name verbatim (this fixture declares plain species types).
    await expect(typesSection.getByTestId('multi-species-type-kind').first()).toHaveText(
      'speciesType',
    );
    // The type structure: 2 instances, 4 component indexes, 1 feature type.
    await expect(typesSection.getByTestId('multi-instance-row')).toHaveCount(2);
    await expect(typesSection.getByTestId('multi-component-index-row')).toHaveCount(4);
    await expect(typesSection.getByTestId('multi-feature-type-row')).toHaveCount(1);

    // Section 2 — features: 3 species cards; 7 feature leaves; 2 subList groupings with the
    // relation badge verbatim (`and`).
    const featuresSection = page.getByTestId('multi-features-section');
    await expect(featuresSection.getByTestId('multi-species-features-row')).toHaveCount(3);
    await expect(featuresSection.getByTestId('multi-feature-row')).toHaveCount(7);
    await expect(featuresSection.getByTestId('multi-sublist-row')).toHaveCount(2);
    await expect(featuresSection.getByTestId('multi-sublist-relation').first()).toHaveText('and');
    // The feature values cross as badges (sp_EGFR_free_U states sft_Y1068 = U).
    await expect(featuresSection.getByTestId('multi-feature-value').first()).toHaveText('U');

    // Section 3 — possible values: the fixture GENUINELY contains possibleSpeciesFeatureValue
    // elements (U, P under sft_Y1068) — the section is populated with them, their owners shown.
    const valuesSection = page.getByTestId('multi-possible-values-section');
    await expect(valuesSection.getByTestId('multi-possible-value-row')).toHaveCount(2);
    await expect(valuesSection.getByTestId('multi-possible-value-row').first()).toContainText('U');
    await expect(valuesSection).toContainText('sft_Y1068');

    // Section 4 — binding sites: 4 outward sites + 1 in-type bond.
    const sitesSection = page.getByTestId('multi-binding-sites-section');
    await expect(sitesSection.getByTestId('multi-outward-site-row')).toHaveCount(4);
    await expect(sitesSection.getByTestId('multi-binding-status').first()).toHaveText('unbound');
    await expect(sitesSection.getByTestId('multi-bond-row')).toHaveCount(1);

    // The compartment annotations: Vo and V (isType false, verbatim).
    await expect(page.getByTestId('multi-compartment-row')).toHaveCount(2);

    // The HONEST unresolved markers: the partial model's dangling multi:speciesType references
    // (instance EGFR → st_EGFR, sp_EGFR_free_U → st_EGFR, sp_A2 → st_A) show the stored text
    // with the marker — never a wrong link. Two references resolve (instance R → st_EGF_bs_R,
    // sp_EGF_free → st_EGF) and show as links.
    await expect(page.getByTestId('multi-species-type-unresolved')).toHaveCount(3);
    await expect(page.getByTestId('multi-species-type-link')).toHaveCount(2);

    // No ci section: this fixture carries no MathML at all.
    await expect(page.getByTestId('multi-ci-section')).toHaveCount(0);

    // A resolved speciesType link opens the inspector on the species type (its real local name
    // as the route kind). The object route replaces the MAIN pane (the multi view unmounts; the
    // inspector aside stays), so the second link click re-enters the view first.
    await page.getByTestId('multi-species-type-link').first().click();
    await expect(page.getByTestId('inspector')).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/#\/object\/speciesType\/st_EGF_bs_R/);

    await openMultiView(page);
    // A species link opens the inspector on the species.
    await page.getByTestId('multi-species-link').first().click();
    await expect(page.getByTestId('inspector')).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/#\/object\/species\/sp_EGF_free/);

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* multi_example4: the ci annotations, the honest degradation, the empty states                 */
/* -------------------------------------------------------------------------------------------- */

test.describe('F-PKG multi: the ci annotations and the empty states (multi_example4)', () => {
  test('renders the ci section with the degradation note; the empty sections say so plainly', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'multi_example4_library.xml');
    await openMultiView(page);

    // The species types: 4 (the count the C8B suite already pins through read.list).
    await expect(page.getByTestId('multi-species-type-row')).toHaveCount(4);

    // The features section: 13 species cards with multi content, NONE stating features — the
    // cards say so plainly instead of inventing feature rows.
    await expect(page.getByTestId('multi-species-features-row')).toHaveCount(13);
    await expect(page.getByTestId('multi-feature-row')).toHaveCount(0);
    await expect(page.getByTestId('multi-species-features-row').first()).toContainText(
      'states no features',
    );

    // The possible-values section: the honest EMPTY state (this fixture declares no feature
    // types at all).
    await expect(page.getByTestId('multi-possible-values-empty')).toBeVisible();
    await expect(page.getByTestId('multi-possible-values-empty')).toContainText(
      'No possible values are declared',
    );

    // The binding sites: 15 outward sites + 4 in-type bonds.
    await expect(page.getByTestId('multi-outward-site-row')).toHaveCount(15);
    await expect(page.getByTestId('multi-bond-row')).toHaveCount(4);

    // The compartment annotations: membrane + inter_membrane (isType true), the latter with the
    // m1/m2 references the spec's compartment-reference example declares.
    await expect(page.getByTestId('multi-compartment-row')).toHaveCount(2);
    await expect(page.getByTestId('multi-compartment-reference-row')).toHaveCount(2);

    // The ci section: 4 annotations (3 multi:speciesReference + 1 multi:representationType),
    // attributed to their two reactions, with the honest degradation note — the view NEVER
    // claims an infix rendering for them; the raw-XML view is the sanctioned fallback.
    const ciSection = page.getByTestId('multi-ci-section');
    await expect(ciSection).toBeVisible();
    await expect(ciSection.getByTestId('multi-ci-row')).toHaveCount(4);
    await expect(ciSection.getByTestId('multi-reaction-link')).toHaveCount(4);
    await expect(ciSection.getByTestId('multi-ci-note')).toContainText('not losslessly editable');
    await expect(ciSection.getByTestId('multi-ci-note')).toContainText('raw-XML');
    await expect(ciSection).toContainText('Cis_Association_r1');
    await expect(ciSection).toContainText('sum');

    // The reaction link opens the inspector on the reaction (where the workbench's raw-XML view
    // is the sanctioned fallback for the flagged formula).
    await page.getByTestId('multi-reaction-link').first().click();
    await expect(page.getByTestId('inspector')).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/#\/object\/reaction\/rc_Cis_Association/);

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* The self-authored empty fixture: the honest absent state                                     */
/* -------------------------------------------------------------------------------------------- */

test.describe('F-PKG multi: the honest empty state (multi_empty_selfauthored)', () => {
  test('declares the package, carries no content: the view says so plainly', async ({ page }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'multi_empty_selfauthored.xml');

    // The declaration scan classifies the package as typed multi — the navigator offers the
    // entry (the gate passes on the DECLARATION, not on the content).
    await expect(page.getByTestId('nav-multi-view')).toBeVisible();
    await page.getByTestId('nav-multi-view').click();

    // The walk answers `present: false` — a fact, never an error: the view states that the
    // package is declared and the content is absent, and invents nothing.
    const absent = page.getByTestId('multi-view-absent');
    await expect(absent).toBeVisible({ timeout: 20_000 });
    await expect(absent).toContainText('declares the multi package');
    await expect(absent).toContainText('no multi content');
    // No sections at all — nothing fabricated.
    await expect(page.getByTestId('multi-view')).toHaveCount(0);
    await expect(page.getByTestId('multi-species-types-section')).toHaveCount(0);
    await expect(page.getByTestId('multi-features-section')).toHaveCount(0);
    await expect(page.getByTestId('multi-possible-values-section')).toHaveCount(0);
    await expect(page.getByTestId('multi-binding-sites-section')).toHaveCount(0);

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* The visibility gate                                                                          */
/* -------------------------------------------------------------------------------------------- */

test.describe('F-PKG multi visibility: the view appears only for a declaring document', () => {
  test('cholesterol (no multi) hides the navigator entry; the typed URL says so', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page.getByTestId('file-input').setInputFiles(CHOLESTEROL);
    await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 60_000 });

    // No navigator entry for the multi view (the declaration scan finds no multi declaration —
    // the document's only namespaces are the core, MathML, XHTML and the annotation
    // vocabularies).
    await expect(page.getByTestId('nav-multi-view')).toHaveCount(0);

    // The typed URL still answers — with the honest not-declared state.
    await page.evaluate(() => {
      window.location.hash = '#/package/multi';
    });
    await expect(page.getByTestId('package-view-undeclared-multi')).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId('package-view-undeclared')).toContainText('does not declare');

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});
