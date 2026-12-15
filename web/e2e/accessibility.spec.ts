/**
 * The accessibility gate (workbench spec, sections 10.3 and 11.2: an `axe-core` check in e2e with
 * no serious violations). The scaffold's two states are checked: the welcome view and the
 * overview of an open document. The full sweep over every view lands with the views themselves
 * (C1 onward).
 */

import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { fileURLToPath } from 'node:url';

test('no serious or critical axe violations in the welcome and overview states', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('file-menu').click();
  await page.getByTestId('examples-toggle').click();

  const welcome = await new AxeBuilder({ page }).analyze();
  const welcomeSerious = welcome.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(welcomeSerious.map((violation) => violation.id)).toEqual([]);

  // Open the small example so the overview state is checked too.
  await page.getByTestId('example-Mukandavire2020').click();
  await expect(page.getByTestId('summary-model-id')).toContainText('Mukandavire2020');

  const overview = await new AxeBuilder({ page }).analyze();
  const overviewSerious = overview.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(overviewSerious.map((violation) => violation.id)).toEqual([]);
});

test('no serious or critical axe violations in the table and inspector states (task C1B)', async ({
  page,
}) => {
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(
      new URL('../public/examples/cholesterol_metabolism_and_atherosclerosis.xml', import.meta.url)
        .pathname,
    );
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });

  // The component-table state: the virtualised grid with its headers, filter and picker.
  await page.evaluate(() => {
    window.location.hash = '#/group/species';
  });
  await expect(page.getByTestId('group-table')).toBeVisible();
  await expect(page.getByTestId('table-row').first()).toBeVisible({ timeout: 15_000 });
  const tableState = await new AxeBuilder({ page }).analyze();
  const tableSerious = tableState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    tableSerious.map((violation) => violation.id),
    JSON.stringify(tableSerious),
  ).toEqual([]);

  // The inspector state: the manifest-driven form of a selected object.
  await page.getByTestId('table-row').first().click();
  await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 10_000 });
  const inspectorState = await new AxeBuilder({ page }).analyze();
  const inspectorSerious = inspectorState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    inspectorSerious.map((violation) => violation.id),
    JSON.stringify(inspectorSerious),
  ).toEqual([]);
});

test('no serious or critical axe violations with the issues drawer open (task C2)', async ({
  page,
}) => {
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(
      new URL('../public/examples/cholesterol_metabolism_and_atherosclerosis.xml', import.meta.url)
        .pathname,
    );
  await expect(page.getByTestId('status-issue-count')).toHaveText(
    /300 issues found by the checks this library implements/,
    { timeout: 20_000 },
  );

  // The drawer open, grouped by severity: the severity chips carry icon + label + count (never
  // colour alone), the filters are labelled, and the issue rows are a list.
  await page.getByTestId('issues-toggle').click();
  await expect(page.getByTestId('issues-panel')).toBeVisible();
  await expect(page.getByTestId('issue-row').first()).toBeVisible();

  const drawerState = await new AxeBuilder({ page }).analyze();
  const drawerSerious = drawerState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    drawerSerious.map((violation) => violation.id),
    JSON.stringify(drawerSerious),
  ).toEqual([]);

  // The raw-XML gutter state too (the marked lines carry accessible names).
  await page
    .locator('[data-testid="issue-row"] [data-testid="issue-element-link"]')
    .first()
    .click();
  await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 10_000 });
  await page.getByTestId('inspector-rawxml').locator('summary').click();
  await expect(page.getByTestId('rawxml-gutter-note')).toBeVisible({ timeout: 15_000 });
  const gutterState = await new AxeBuilder({ page }).analyze();
  const gutterSerious = gutterState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    gutterSerious.map((violation) => violation.id),
    JSON.stringify(gutterSerious),
  ).toEqual([]);
});

test('no serious or critical axe violations in the editing states (task C4 part 1)', async ({
  page,
}) => {
  // The blank model document: the overview with its "Create an object" section.
  await page.goto('/');
  await page.getByTestId('file-menu').click();
  await page.getByTestId('new-document').click();
  await expect(page.getByTestId('summary-model-id')).toHaveText('model_1', { timeout: 20_000 });

  const overviewState = await new AxeBuilder({ page }).analyze();
  const overviewSerious = overviewState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(overviewSerious.map((violation) => violation.id)).toEqual([]);

  // The create dialog open (the reaction flavour: the reference fieldsets add the most markup).
  await page.getByTestId('create-from-overview-reaction').click();
  await expect(page.getByTestId('create-dialog')).toBeVisible();
  await page.getByTestId('create-add-reactants').click();
  const createDialogState = await new AxeBuilder({ page }).analyze();
  const createSerious = createDialogState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    createSerious.map((violation) => violation.id),
    JSON.stringify(createSerious),
  ).toEqual([]);
  await page.getByTestId('create-cancel').click();

  // The inspector with the editable form and the delete confirmation dialog.
  await page.evaluate(() => {
    window.location.hash = '#/group/compartments';
  });
  await expect(page.getByTestId('table-row').first()).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('table-row').first().click();
  await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 10_000 });
  const formState = await new AxeBuilder({ page }).analyze();
  const formSerious = formState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    formSerious.map((violation) => violation.id),
    JSON.stringify(formSerious),
  ).toEqual([]);

  await page.getByTestId('delete-object').click();
  await expect(page.getByTestId('confirm-dialog')).toBeVisible();
  const confirmState = await new AxeBuilder({ page }).analyze();
  const confirmSerious = confirmState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    confirmSerious.map((violation) => violation.id),
    JSON.stringify(confirmSerious),
  ).toEqual([]);
});

test('no serious or critical axe violations in the save/export states (task C4 part 2)', async ({
  page,
}) => {
  // A small document opened through the picker so the top bar's menus and the save notice are
  // reachable.
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(
      fileURLToPath(new URL('./fixtures/table_export_selfauthored.xml', import.meta.url)),
    );
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });

  // The Export menu open (its disabled entries and hints are part of the contract).
  await page.getByTestId('export-menu').click();
  await expect(page.getByTestId('export-table-csv')).toBeVisible();
  const exportState = await new AxeBuilder({ page }).analyze();
  const exportSerious = exportState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    exportSerious.map((violation) => violation.id),
    JSON.stringify(exportSerious),
  ).toEqual([]);
  await page.keyboard.press('Escape');

  // The first-save formatting notice dialog.
  await page.getByTestId('file-menu').click();
  await page.getByTestId('save-document').click();
  await expect(page.getByTestId('save-notice-dialog')).toBeVisible();
  const noticeState = await new AxeBuilder({ page }).analyze();
  const noticeSerious = noticeState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    noticeSerious.map((violation) => violation.id),
    JSON.stringify(noticeSerious),
  ).toEqual([]);
});

test('no serious or critical axe violations with the formula editor open (task C5)', async ({
  page,
}) => {
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(
      new URL('../public/examples/cholesterol_metabolism_and_atherosclerosis.xml', import.meta.url)
        .pathname,
    );
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });

  // The reaction's kinetic law in the infix editor: the CodeMirror field (a labelled group with
  // the Apply/Cancel controls and the status line), the preview and the error list.
  await page.evaluate(() => {
    window.location.hash = '#/object/reaction/reaction_1';
  });
  const details = page.getByTestId('inspector-math-kineticLaw.math');
  await expect(details).toBeVisible({ timeout: 15_000 });
  await details.locator('summary').click();
  await details.getByTestId('math-infix-button').click();
  const editor = details.getByTestId('formula-editor');
  await expect(editor).toBeVisible({ timeout: 15_000 });
  await expect(editor.locator('.cm-content')).toContainText('k1 * species_1', {
    timeout: 15_000,
  });

  const editorState = await new AxeBuilder({ page }).analyze();
  const editorSerious = editorState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    editorSerious.map((violation) => violation.id),
    JSON.stringify(editorSerious),
  ).toEqual([]);
});

test('no serious or critical axe violations in the reference states (task C6)', async ({
  page,
}) => {
  // The self-authored comp fixture: small, valid, and its object carries reference sites — the
  // "Used by" list, the rename dialog and the safe-delete confirmation all reach real content.
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(
      fileURLToPath(new URL('./fixtures/comp_chain_selfauthored.xml', import.meta.url)),
    );
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => {
    window.location.hash = '#/object/parameter/p80';
  });
  await expect(page.getByTestId('used-by-list')).toBeVisible({ timeout: 20_000 });

  const usedByState = await new AxeBuilder({ page }).analyze();
  const usedBySerious = usedByState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    usedBySerious.map((violation) => violation.id),
    JSON.stringify(usedBySerious),
  ).toEqual([]);

  // The rename dialog with its loaded preview (the site list + the labelled input).
  await page.getByTestId('rename-object').click();
  await expect(page.getByTestId('rename-preview-count')).toBeVisible({ timeout: 20_000 });
  const renameState = await new AxeBuilder({ page }).analyze();
  const renameSerious = renameState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    renameSerious.map((violation) => violation.id),
    JSON.stringify(renameSerious),
  ).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('rename-dialog')).toBeHidden();

  // The delete confirmation with the dangling-reference listing.
  await page.getByTestId('delete-object').click();
  await expect(page.getByTestId('delete-dangling-list')).toBeVisible({ timeout: 20_000 });
  const deleteState = await new AxeBuilder({ page }).analyze();
  const deleteSerious = deleteState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    deleteSerious.map((violation) => violation.id),
    JSON.stringify(deleteSerious),
  ).toEqual([]);
});

test('no serious or critical axe violations in the network and layout-drawing states (task C7)', async ({
  page,
}) => {
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(
      new URL('./fixtures/network_metabolites_selfauthored.xml', import.meta.url).pathname,
    );
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });

  // The reaction-network view: the toolbar's labelled controls, the aria-live summary, the
  // component list (the keyboard-accessible selection surface — decision D35) and the canvas,
  // which is aria-hidden (a canvas graph is not keyboard-reachable by nature; the claim the app
  // makes is the one D35 records, never more).
  await page.getByTestId('nav-network').click();
  await expect(page.getByTestId('network-summary')).toBeVisible({ timeout: 20_000 });
  await expect
    .poll(() => page.getByTestId('network-graph-canvas').isVisible(), { timeout: 20_000 })
    .toBe(true);
  const networkState = await new AxeBuilder({ page }).analyze();
  const networkSerious = networkState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    networkSerious.map((violation) => violation.id),
    JSON.stringify(networkSerious),
  ).toEqual([]);

  // The layout-drawing view (the honest empty state of this document, then the drawn state of
  // the layout fixture).
  await page.getByTestId('nav-layout').click();
  await expect(page.getByTestId('layout-view-none')).toBeVisible({ timeout: 20_000 });
  const layoutNoneState = await new AxeBuilder({ page }).analyze();
  const layoutNoneSerious = layoutNoneState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    layoutNoneSerious.map((violation) => violation.id),
    JSON.stringify(layoutNoneSerious),
  ).toEqual([]);

  await page
    .getByTestId('file-input')
    .setInputFiles(new URL('./fixtures/layout_example_library.xml', import.meta.url).pathname);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('nav-layout').click();
  await expect(page.getByTestId('layout-svg-host').locator('svg')).toBeVisible({
    timeout: 20_000,
  });
  const layoutState = await new AxeBuilder({ page }).analyze();
  const layoutSerious = layoutState.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    layoutSerious.map((violation) => violation.id),
    JSON.stringify(layoutSerious),
  ).toEqual([]);
});

test('no serious or critical axe violations in the dedicated package views (task C8)', async ({
  page,
}) => {
  const analyze = async (): Promise<string[]> => {
    const state = await new AxeBuilder({ page }).analyze();
    return state.violations
      .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
      .map((violation) => violation.id);
  };

  // The qual view: the plain-SVG regulatory graph (role="img" with a label), the species table
  // and the transition tables with their math fields.
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(new URL('./fixtures/qual_basic_example_library.xml', import.meta.url).pathname);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('nav-qual-view').click();
  await expect(page.getByTestId('qual-view')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('math-rendered').first()).toBeVisible({ timeout: 20_000 });
  expect(await analyze(), 'qual view').toEqual([]);

  // The fbc view: the bounds/objective/gene-product tables and the association expressions.
  await page
    .getByTestId('file-input')
    .setInputFiles(new URL('./fixtures/fbc_example_library.xml', import.meta.url).pathname);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('nav-fbc-view').click();
  await expect(page.getByTestId('fbc-view')).toBeVisible({ timeout: 20_000 });
  expect(await analyze(), 'fbc view').toEqual([]);

  // The groups view: the group cards with their member tables and links.
  await page
    .getByTestId('file-input')
    .setInputFiles(new URL('./fixtures/groups_example1_library.xml', import.meta.url).pathname);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('nav-groups-view').click();
  await expect(page.getByTestId('groups-view')).toBeVisible({ timeout: 20_000 });
  expect(await analyze(), 'groups view').toEqual([]);
});

test('no serious or critical axe violations in the C8 part 2 states (task C8 part 2)', async ({
  page,
}) => {
  const analyze = async (): Promise<string[]> => {
    const state = await new AxeBuilder({ page }).analyze();
    return state.violations
      .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
      .map((violation) => violation.id);
  };

  // The comp view: the definition cards with their port lists, the submodel cards and the
  // replacement table with its link buttons.
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(new URL('./fixtures/comp_eg_replacement_library.xml', import.meta.url).pathname);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('nav-comp-view').click();
  await expect(page.getByTestId('comp-view')).toBeVisible({ timeout: 20_000 });
  expect(await analyze(), 'comp view').toEqual([]);

  // The untyped raw-XML section (spatial): the explanation, the root attributes table and the
  // element details with their raw XML.
  await page
    .getByTestId('file-input')
    .setInputFiles(new URL('./fixtures/spatial_raw_selfauthored.xml', import.meta.url).pathname);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('nav-untyped-spatial').click();
  await expect(page.getByTestId('untyped-view')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('untyped-element').locator('summary').click();
  expect(await analyze(), 'untyped raw section').toEqual([]);

  // The enable-package dialog on a blank document: the labelled dialog, the locked rows and the
  // checkboxes of the either-value packages.
  await page.getByTestId('file-menu').click();
  await page.getByTestId('new-document').click();
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('enable-package-open').click();
  await expect(page.getByTestId('enable-package-dialog')).toBeVisible({ timeout: 20_000 });
  expect(await analyze(), 'enable-package dialog').toEqual([]);
});

test('no serious or critical axe violations in the multi view (task C10.2.2)', async ({ page }) => {
  const analyze = async (): Promise<string[]> => {
    const state = await new AxeBuilder({ page }).analyze();
    return state.violations
      .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
      .map((violation) => violation.id);
  };

  // The multi view on the richest fixture: the species-type cards with their nested tables, the
  // species feature cards with the link buttons, the possible-values and binding-sites tables,
  // the compartment cards and the ci-annotation table with its reaction links.
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(new URL('./fixtures/multi_example2_library.xml', import.meta.url).pathname);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('nav-multi-view').click();
  await expect(page.getByTestId('multi-view')).toBeVisible({ timeout: 20_000 });
  expect(await analyze(), 'multi view').toEqual([]);

  // The honest absent state on the self-authored empty fixture (the document DECLARES the
  // package and carries no content — the view says so plainly; the gate passes on the
  // declaration, so the view renders its absent state rather than the not-declared one).
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(new URL('./fixtures/multi_empty_selfauthored.xml', import.meta.url).pathname);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.getByTestId('nav-multi-view').click();
  await expect(page.getByTestId('multi-view-absent')).toBeVisible({ timeout: 20_000 });
  expect(await analyze(), 'multi absent state').toEqual([]);
});

/** Seeds the IndexedDB stores the way the app's own writes do (the facade's record shapes), so
 *  the restore prompt and the recent-files list have content to render in the axe states. */
async function seedLocalData(page: import('@playwright/test').Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise((resolvePromise, rejectPromise) => {
        const request = indexedDB.open('sbml-workbench', 1);
        request.onsuccess = () => {
          const database = request.result;
          const transaction = database.transaction(['autosave', 'recentFiles'], 'readwrite');
          transaction.objectStore('autosave').put({
            id: 'current',
            value: { snapshot: '<sbml/>', fileName: 'seeded.xml', savedAt: Date.now() },
          });
          transaction.objectStore('recentFiles').put({
            id: 'entries',
            value: [
              {
                name: 'seeded.xml',
                size: 128,
                openedAt: Date.now(),
                snapshot: '<sbml/>',
                snapshotNote: null,
              },
            ],
          });
          transaction.oncomplete = () => {
            database.close();
            resolvePromise(null);
          };
          transaction.onerror = () => rejectPromise(transaction.error);
        };
        request.onerror = () => rejectPromise(request.error);
      }),
  );
}

test('no serious or critical axe violations in the C9 states, light and dark (task C9)', async ({
  page,
}) => {
  const analyze = async (label: string): Promise<void> => {
    const state = await new AxeBuilder({ page }).analyze();
    const serious = state.violations
      .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
      .map((violation) => violation.id);
    expect(serious, label).toEqual([]);
  };

  for (const theme of ['light', 'dark'] as const) {
    // The theme is a persisted setting: seed it, seed the local data, and reload so the app
    // starts in this theme with content to offer.
    await page.goto('/');
    await page.evaluate((value) => {
      window.localStorage.setItem('sbml-workbench:theme', value);
    }, theme);
    await seedLocalData(page);
    await page.reload();

    // The restore prompt (it offers on load).
    await expect(page.getByTestId('restore-prompt-dialog')).toBeVisible({ timeout: 15_000 });
    await analyze(`restore prompt (${theme})`);
    await page.keyboard.press('Escape'); // dismiss: the record stays (the work is unsaved)
    await expect(page.getByTestId('restore-prompt-dialog')).toHaveCount(0);

    // The settings dialog.
    await page.getByTestId('settings-button').click();
    await expect(page.getByTestId('settings-dialog')).toBeVisible({ timeout: 10_000 });
    await analyze(`settings dialog (${theme})`);
    await page.keyboard.press('Escape');

    // The File menu's recent-files section with a real entry.
    await page.getByTestId('file-menu').click();
    await expect(page.getByTestId('recent-file-0')).toBeVisible({ timeout: 10_000 });
    await analyze(`recent files (${theme})`);
    await page.keyboard.press('Escape');

    // The notes editor over a real object.
    await page
      .getByTestId('file-input')
      .setInputFiles(
        new URL('./fixtures/inspector_notes_math_selfauthored.xml', import.meta.url).pathname,
      );
    await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
    await page.evaluate(() => {
      window.location.hash = '#/object/reaction/r1';
    });
    await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('notes-edit-toggle').click();
    await expect(page.getByTestId('notes-editor')).toBeVisible({ timeout: 10_000 });
    await analyze(`notes editor (${theme})`);
  }
});

test('no serious or critical axe violations on the About page (task C9 part 2)', async ({
  page,
}) => {
  // The "About this library" page (F-SHOWCASE) renders without a document; wait for its runtime
  // data (the compiled version and the rule table) so the analysis covers the rendered state.
  await page.goto('/#/about');
  await expect(page.getByTestId('about-library-version')).toContainText(/\d+\.\d+\.\d+/, {
    timeout: 20_000,
  });
  await expect(page.getByTestId('about-rule-coverage').locator('li').first()).toBeVisible({
    timeout: 20_000,
  });
  const state = await new AxeBuilder({ page }).analyze();
  const serious = state.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => violation.id);
  expect(serious).toEqual([]);
});

test('no serious or critical axe violations with the API peek open (task C9 part 2)', async ({
  page,
}) => {
  await page.goto('/');
  await page
    .getByTestId('file-input')
    .setInputFiles(new URL('./fixtures/broken_values_selfauthored.xml', import.meta.url).pathname);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => {
    window.location.hash = '#/object/species/s2';
  });
  await expect(page.getByTestId('inspector-form')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('api-peek-toggle').click();
  await expect(page.getByTestId('api-peek')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('api-peek-rust')).toContainText('.id().get()');
  const state = await new AxeBuilder({ page }).analyze();
  const serious = state.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => violation.id);
  expect(serious).toEqual([]);
});

test('no serious or critical axe violations in the remote-open dialog (task C9 part 2)', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('file-menu').click();
  await page.getByTestId('open-url-item').click();
  await expect(page.getByTestId('remote-open-dialog')).toBeVisible({ timeout: 10_000 });
  const urlState = await new AxeBuilder({ page }).analyze();
  const urlSerious = urlState.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => violation.id);
  expect(urlSerious).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('remote-open-dialog')).toHaveCount(0);
  await page.getByTestId('file-menu').click();
  await page.getByTestId('open-biomodels-item').click();
  await expect(page.getByTestId('remote-open-dialog')).toBeVisible({ timeout: 10_000 });
  const bioState = await new AxeBuilder({ page }).analyze();
  const bioSerious = bioState.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => violation.id);
  expect(bioSerious).toEqual([]);
});

test('no serious or critical axe violations with the repair walkthrough open (task C9 part 2)', async ({
  page,
}) => {
  // The "Fix a broken model" gallery example opens the walkthrough panel as the fourth grid
  // column; wait for its first derivation (the issue list lands with the automatic validation).
  await page.goto('/');
  await page.getByTestId('file-menu').click();
  await page.getByTestId('examples-toggle').click();
  await page.getByTestId('example-fix_broken_model_selfauthored').click();
  await expect(page.getByTestId('walkthrough-panel')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('walkthrough-go-20517')).toBeVisible({ timeout: 30_000 });
  const state = await new AxeBuilder({ page }).analyze();
  const serious = state.violations
    .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
    .map((violation) => violation.id);
  expect(serious).toEqual([]);
});
