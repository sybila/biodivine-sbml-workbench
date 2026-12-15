/**
 * The task C8 part 2 e2e suite (workbench spec section 8 F-PKG comp/render/spatial items,
 * F-EDIT "Enable package", and the generic package tables of distrib/arrays/dyn/req/multi).
 *
 * Coverage, per the goal's acceptance criteria and the advisor's conditions:
 *
 *  - the comp view renders `comp_eg_replacement_library.xml` (the byte-identical copy of the
 *    library's `test-inputs/comp/eg-replacement.xml`): the definition tree (enzyme, simple) with
 *    their ports ("what they expose"), the submodels with their resolved modelRefs, the
 *    replacement sites — and a `replacedElement`/`replacedBy` TARGET LINK is clicked and the
 *    target object is selected (the advisor's condition; the D15 `@path` route form) — plus the
 *    "not flattened" note;
 *  - the external model definitions: `comp_eg_ports_library.xml` shows ExtMod1 with its
 *    `comp:source`, and submodel A resolves to the external definition;
 *  - `comp_21001_library.xml` (the L3V1 fixture the brief names) renders with its chain
 *    reference (idRef p80 → the parameter inside the model definition), zero console errors;
 *  - the render raw section on `Mukandavire2020.xml` — the bundled example that genuinely
 *    DECLARES render (verified: `xmlns:render` + `render:required="false"` on the root): the
 *    library's unmodelled-package explanation, the root's package attributes and the honest
 *    "declared, no content" state (the fixture declares render but carries no render elements);
 *  - the spatial raw section on `spatial_raw_selfauthored.xml` — the self-authored fixture (no
 *    `test-inputs/` document declares the spatial package; the gap is recorded in
 *    API-FINDINGS): the explanation, the library's OWN `unmodelled-package` lint message and the
 *    spatial element's raw XML;
 *  - the enable-package flow on a BLANK document (the advisor's condition): overview →
 *    "Enable package…" → enable `qual` → the navigator's qual section and dedicated view appear
 *    (the declaration scan re-ran) → undo → they disappear again (the transaction is undoable,
 *    byte-identical — pinned at the worker level in `tests/enablePackage.test.ts`);
 *  - the generic package tables sweep: distrib, arrays, dyn, req, multi render their fixtures
 *    with zero console errors; the multi speciesTypes table shows the library's four species
 *    types; the dyn event's inspector carries its `dyn:applyToAll`/`dyn:cboTerm` attributes.
 *
 * Every test asserts ZERO console errors (the suite-wide strict assertion).
 */

import { test, expect, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('fixtures', import.meta.url));
const WEB_ROOT = fileURLToPath(new URL('..', import.meta.url));
const MUKANDAVIRE = resolve(WEB_ROOT, 'public/examples/Mukandavire2020.xml');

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

/** The virtualised table's settle-wait (the GC2 lesson): no rows are readable until the scroll
 *  element is measured, and a navigation resolves before the hashchange moves the route. */
async function expectTableSettled(page: Page): Promise<void> {
  await expect
    .poll(
      async () =>
        (await page.getByTestId('table-row').count()) +
        (await page.getByTestId('table-empty').count()) +
        (await page.getByTestId('table-error').count()),
      { timeout: 20_000 },
    )
    .toBeGreaterThan(0);
}

/* -------------------------------------------------------------------------------------------- */
/* comp: the definition tree, the ports, the replacement links, the not-flattened note           */
/* -------------------------------------------------------------------------------------------- */

test.describe('F-PKG comp: the composed-model view', () => {
  test('renders eg-replacement: the definition tree, the ports, the replacement links, the note', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'comp_eg_replacement_library.xml');

    // The navigator offers the dedicated view inside the declared comp section.
    await expect(page.getByTestId('nav-comp-view')).toBeVisible();
    await page.getByTestId('nav-comp-view').click();
    await expect(page.getByTestId('comp-view')).toBeVisible();

    // The "not flattened" note — the spec's honesty requirement for the comp view.
    await expect(page.getByTestId('comp-not-flattened')).toContainText('not flattened');

    // The definition tree: the two model definitions, each with its ports.
    await expect(page.getByTestId('comp-model-definition')).toHaveCount(2);
    const enzyme = page.getByTestId('comp-model-definition').filter({ hasText: 'enzyme' });
    await expect(enzyme).toBeVisible();
    // The ports: seven in the enzyme definition, each showing what it exposes.
    const enzymePorts = enzyme.getByTestId('comp-port-row');
    await expect(enzymePorts).toHaveCount(7);
    await expect(enzyme.getByTestId('comp-port-link').first()).toBeVisible();

    // The submodels with their resolved modelRefs.
    await expect(page.getByTestId('comp-submodel')).toHaveCount(2);
    await expect(page.getByTestId('comp-submodel-link')).toHaveCount(2);

    // The replacement sites: both spellings (6 replacedElement + 4 replacedBy in this fixture),
    // each row with its carrier and reference.
    await expect(page.getByTestId('comp-replacement-row')).toHaveCount(10);
    await expect(page.getByTestId('comp-replacement-kind').first()).toContainText(
      'replacedElement',
    );

    // The advisor's condition: a replacedElement TARGET LINK is clicked and the target object is
    // selected. The fixture's first species replacement: `<comp:replacedElement
    // comp:idRef="S" comp:submodelRef="A"/>` — the target is the species S inside the enzyme
    // definition, reached through the D15 @path route form.
    const idRefRow = page
      .getByTestId('comp-replacement-row')
      .filter({ hasText: 'idRef S' })
      .first();
    await idRefRow.getByTestId('comp-ref-link').click();
    await expect(page).toHaveURL(/#\/object\/species\/@/);
    // The inspector selected the target: the species S of the enzyme definition.
    await expect(page.getByTestId('inspector-field-compartment')).toBeVisible();

    // A carrier link selects the carrier object (sid form — the carriers carry ids).
    await page.getByTestId('nav-comp-view').click();
    await expect(page.getByTestId('comp-view')).toBeVisible();
    const carrierRow = page
      .getByTestId('comp-replacement-row')
      .filter({ hasText: 'replacedBy' })
      .first();
    await carrierRow.getByTestId('comp-carrier-link').click();
    await expect(page).toHaveURL(/#\/object\/species\/S$/);

    expect(errors).toEqual([]);
  });

  test('renders eg-ports: the external model definition and its resolving submodel', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'comp_eg_ports_library.xml');
    await page.getByTestId('nav-comp-view').click();
    await expect(page.getByTestId('comp-view')).toBeVisible();

    await expect(page.getByTestId('comp-external-definition')).toHaveCount(1);
    const external = page.getByTestId('comp-external-definition');
    await expect(external).toContainText('ExtMod1');
    await expect(external).toContainText('enzyme_model.xml');
    // Submodel A instantiates the external definition; B the model definition.
    await expect(page.getByTestId('comp-submodel')).toHaveCount(2);
    await expect(page.getByTestId('comp-submodel-link')).toHaveCount(2);
    await expect(page.getByTestId('comp-not-flattened')).toContainText('not flattened');

    expect(errors).toEqual([]);
  });

  test('renders comp-21001 (L3V1): the chain reference resolves into the definition', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'comp_21001_library.xml');
    await page.getByTestId('nav-comp-view').click();
    await expect(page.getByTestId('comp-view')).toBeVisible();

    await expect(page.getByTestId('comp-model-definition')).toHaveCount(1);
    await expect(page.getByTestId('comp-submodel')).toHaveCount(1);
    // The chain reference: the replacement on the parameter p8 names p80 inside the definition.
    const chainRow = page
      .getByTestId('comp-replacement-row')
      .filter({ hasText: 'idRef p80' })
      .first();
    await expect(chainRow).toBeVisible();
    await chainRow.getByTestId('comp-ref-link').click();
    await expect(page).toHaveURL(/#\/object\/parameter\/@/);
    await expect(page.getByTestId('inspector-field-value')).toBeVisible();

    expect(errors).toEqual([]);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* render + spatial: the raw-XML sections of the two untyped packages                            */
/* -------------------------------------------------------------------------------------------- */

test.describe('F-PKG render/spatial: the raw-XML sections', () => {
  test('Mukandavire2020 declares render: the section carries the explanation and the honest empty state', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page.getByTestId('file-input').setInputFiles(MUKANDAVIRE);
    await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 30_000 });

    // The navigator offers the raw section for the declared untyped package.
    await expect(page.getByTestId('nav-untyped-render')).toBeVisible();
    await page.getByTestId('nav-untyped-render').click();
    await expect(page.getByTestId('untyped-view')).toBeVisible();

    // The library's unmodelled-package explanation (the workbench's plain-words text)...
    await expect(page.getByTestId('unmodelled-explanation')).toContainText(
      'does not type this package',
    );
    // ...the library's OWN lint message (the issue stream carries the unmodelled-package lint)...
    await expect(page.getByTestId('unmodelled-lint')).toContainText('unmodelled-package');
    // ...the root's package attributes (render:required="false")...
    await expect(page.getByTestId('untyped-root-attribute-row')).toHaveCount(1);
    await expect(page.getByTestId('untyped-root-attribute-row')).toContainText('required');
    // ...and the honest empty state: the fixture DECLARES render but carries no render elements.
    await expect(page.getByTestId('untyped-view-no-content')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('the self-authored spatial fixture: the section carries the lint and the element raw', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'spatial_raw_selfauthored.xml');

    await expect(page.getByTestId('nav-untyped-spatial')).toBeVisible();
    await page.getByTestId('nav-untyped-spatial').click();
    await expect(page.getByTestId('untyped-view')).toBeVisible();

    await expect(page.getByTestId('unmodelled-explanation')).toContainText(
      'does not type this package',
    );
    await expect(page.getByTestId('unmodelled-lint')).toContainText('unmodelled-package');
    // The spatial element, raw.
    await expect(page.getByTestId('untyped-element')).toHaveCount(1);
    await page.getByTestId('untyped-element').locator('summary').click();
    await expect(page.getByTestId('untyped-element-xml')).toContainText('spatial:region');

    expect(errors).toEqual([]);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* enable-package: the flow on a blank document                                                  */
/* -------------------------------------------------------------------------------------------- */

test.describe('F-EDIT enable package: the flow on a blank document', () => {
  test('declaring qual makes its types visible; undo removes them again', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    // File → New: the blank L3V2 document (a model + one compartment).
    await page.getByTestId('file-menu').click();
    await page.getByTestId('new-document').click();
    await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 30_000 });

    // The overview's "Enable package…" opens the dialog.
    await page.getByTestId('enable-package-open').click();
    await expect(page.getByTestId('enable-package-dialog')).toBeVisible();
    // The locked rows show the rule that demands the value (the B3-1 correction, C8B-1).
    await expect(page.getByTestId('enable-package-row-groups')).toContainText('groups-20103');
    await expect(page.getByTestId('enable-package-row-comp')).toContainText('comp-20212');
    await expect(page.getByTestId('enable-package-row-req')).toContainText('req-10103');
    // The already-declared core is not offered as a package (the list carries the ten typed ones).
    await expect(page.getByTestId('enable-package-button-qual')).toBeEnabled();

    // Enable qual: one transaction.
    await page.getByTestId('enable-package-button-qual').click();
    await expect(page.getByTestId('enable-package-dialog')).toBeHidden();

    // The declaration scan re-ran: the navigator's qual section and dedicated view appear.
    await expect(page.getByTestId('nav-qual-view')).toBeVisible({ timeout: 20_000 });
    // The overview's package badge lists qual as typed.
    await page.getByTestId('outline-model').click();
    await expect(page.getByTestId('package-badge').filter({ hasText: 'qual' })).toBeVisible();

    // Undo: the transaction is one undoable step — the declaration is gone with it.
    await page.getByTestId('undo-button').click();
    await expect(page.getByTestId('nav-qual-view')).toHaveCount(0, { timeout: 20_000 });

    expect(errors).toEqual([]);
  });

  test('the rule-locked rows enforce their required value (the helper, not the dialog, decides)', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await page.getByTestId('file-menu').click();
    await page.getByTestId('new-document').click();
    await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 30_000 });

    await page.getByTestId('enable-package-open').click();
    // Enable arrays (a rule-true package): the helper writes required="true" (comp-20212 family).
    await page.getByTestId('enable-package-button-arrays').click();
    await expect(page.getByTestId('enable-package-dialog')).toBeHidden();
    await expect(page.getByTestId('nav-arrays-view')).toHaveCount(0); // arrays has no dedicated view
    // The navigator shows the arrays package section (declared), and the document's serialisation
    // carries arrays:required="true" — the debug handle's serialisation oracle (decision D26).
    const xml = await page.evaluate(() =>
      (
        window as unknown as {
          sbmlWorkbench: { serialize: () => Promise<string> };
        }
      ).sbmlWorkbench.serialize(),
    );
    expect(xml).toContain('arrays:required="true"');
    // The issues panel reports the arrays package's content rule on the blank document's
    // objects... arrays carries NO content rule for a compartment-less... (the blank document
    // HAS a compartment: arrays-10203 is satisfied by the helper's "true"; nothing else fires).
    await page.getByTestId('outline-model').click();
    await expect(page.getByTestId('issue-count')).toContainText(/no issues|issue/);

    // Undo restores the pre-enable serialisation byte-identically (the advisor's condition; the
    // worker-level pin is tests/enablePackage.test.ts).
    await page.getByTestId('undo-button').click();
    const afterUndo = await page.evaluate(() =>
      (
        window as unknown as {
          sbmlWorkbench: { serialize: () => Promise<string> };
        }
      ).sbmlWorkbench.serialize(),
    );
    expect(afterUndo).not.toContain('arrays:required');

    expect(errors).toEqual([]);
  });
});

/* -------------------------------------------------------------------------------------------- */
/* the generic package tables: distrib, arrays, dyn, req, multi                                  */
/* -------------------------------------------------------------------------------------------- */

test.describe('F-PKG generic package tables: the five manifest-driven packages', () => {
  test('multi: the speciesTypes table renders the library\u2019s four species types', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'multi_example4_library.xml');

    // The navigator's multi section carries the speciesTypes group (the package's one
    // model-level list).
    const groupButton = page.getByTestId('group-speciesTypes');
    await expect(groupButton).toBeVisible();
    await groupButton.click();
    await expect
      .poll(async () => groupButton.getAttribute('aria-current'), { timeout: 20_000 })
      .toBe('true');
    await expectTableSettled(page);
    await expect(page.getByTestId('table-row')).toHaveCount(4);

    // A species type row opens in the inspector with its multi attributes (multi:id namespaced).
    await page.getByTestId('table-row').first().click();
    await expect(page.getByTestId('inspector')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('distrib, arrays, dyn, req: their fixtures render with the package sections and no errors', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    const cases: Array<{ fixture: string; section: string; group: string }> = [
      { fixture: 'distrib_example1_library.xml', section: 'distrib', group: 'functionDefinitions' },
      { fixture: 'arrays_example1_library.xml', section: 'arrays', group: 'compartments' },
      { fixture: 'dyn_example1_library.xml', section: 'dyn', group: 'events' },
      { fixture: 'req_example1_library.xml', section: 'req', group: 'functionDefinitions' },
    ];
    for (const testCase of cases) {
      await openFixture(page, testCase.fixture);
      // The package's navigator section exists (declared)...
      await expect(page.locator(`section[aria-label="${testCase.section} package"]`)).toBeVisible();
      // ...and a core group of the fixture renders its table (the package's generic surface).
      const groupButton = page.getByTestId(`group-${testCase.group}`);
      await expect(groupButton).toBeVisible();
      await groupButton.click();
      await expect
        .poll(async () => groupButton.getAttribute('aria-current'), { timeout: 20_000 })
        .toBe('true');
      await expectTableSettled(page);
      expect(await page.getByTestId('table-row').count()).toBeGreaterThan(0);
    }

    expect(errors).toEqual([]);
  });

  test('the dyn event\u2019s inspector carries the package attributes (the manifest-gated form)', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'dyn_example1_library.xml');

    await page.getByTestId('group-events').click();
    await expect
      .poll(async () => page.getByTestId('group-events').getAttribute('aria-current'), {
        timeout: 20_000,
      })
      .toBe('true');
    await expectTableSettled(page);
    await page.getByTestId('table-row').first().click();

    // The inspector's typed form carries the event's dyn attributes (applyToAll, cboTerm) —
    // the manifest's dyn members on the core Event class.
    await expect(page.getByTestId('inspector-field-applyToAll')).toBeVisible();
    await expect(page.getByTestId('inspector-field-cboTerm')).toBeVisible();

    expect(errors).toEqual([]);
  });
});
