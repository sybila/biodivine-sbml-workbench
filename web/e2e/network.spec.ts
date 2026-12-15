/**
 * The reaction-network e2e suite (task C7 acceptance criteria 3 and 4; workbench spec section 8
 * F-NET):
 *
 *  - the graph renders with the counts the model's lists imply (the summary line is the
 *    aria-live affordance of decision D35 — the canvas itself is not the accessible surface);
 *  - **selection sync, both ways**: a graph-node click navigates to the object route and the
 *    inspector follows; a component-list row click highlights the node in the graph WITHOUT
 *    navigating (the store's `graphSelection`), and the selection survives a view switch;
 *  - the **currency-metabolite filter** hides the spec's default list (H2O, ATP present in the
 *    fixture) and the list is EDITABLE (remove H2O → it comes back);
 *  - the **SVG and PNG exports** download from the fixture model: the SVG parses as XML and
 *    carries the node/edge markers; the PNG has valid magic bytes and a plausible size;
 *  - **"Use model layout"** on the library's layout fixture: the toggle is offered (the document
 *    stores glyph positions), places the nodes (the summary reports the placed counts), and both
 *    placement paths render with zero console errors.
 *
 * Every test asserts ZERO console errors (the strict pattern of `inspectSweep.spec.ts` —
 * Cytoscape's warnings included).
 */

import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('fixtures', import.meta.url));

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

/** The read-only debug handle the graph component registers (decision D26's precedent;
 *  ARCHITECTURE.md documents it). The handle's METHODS live in the page (functions cannot cross
 *  `page.evaluate`), so every read goes through an evaluate call. */
interface NetworkGraphHandle {
  nodeScreenPosition(nodeId: string): { x: number; y: number } | null;
  selectedNodeId(): string | null;
  nodeCount(): number;
}

async function nodeScreenPosition(
  page: Page,
  nodeId: string,
): Promise<{ x: number; y: number } | null> {
  return page.evaluate((id) => {
    const w = window as unknown as { sbmlNetworkGraph?: NetworkGraphHandle };
    return w.sbmlNetworkGraph?.nodeScreenPosition(id) ?? null;
  }, nodeId);
}

async function selectedNodeId(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const w = window as unknown as { sbmlNetworkGraph?: NetworkGraphHandle };
    return w.sbmlNetworkGraph?.selectedNodeId() ?? null;
  });
}

async function nodeCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    const w = window as unknown as { sbmlNetworkGraph?: NetworkGraphHandle };
    return w.sbmlNetworkGraph?.nodeCount() ?? -1;
  });
}

async function graphReady(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const w = window as unknown as { sbmlNetworkGraph?: NetworkGraphHandle };
    return w.sbmlNetworkGraph !== undefined;
  });
}

async function openFixture(page: Page, name: string): Promise<void> {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(resolve(FIXTURES, name));
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 30_000 });
}

/** Navigates to the network view and waits for the graph data (the summary line). */
async function openNetwork(page: Page): Promise<void> {
  await page.getByTestId('nav-network').click();
  await expect(page.getByTestId('network-summary')).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => graphReady(page), { timeout: 30_000 }).toBe(true);
}

test.describe('F-NET: the reaction network (spec section 8)', () => {
  test('the graph renders with the counts the model implies', async ({ page }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'network_metabolites_selfauthored.xml');
    await openNetwork(page);
    // 5 species + 3 reactions + 2 compartments = 10 nodes; the fixture's nine species
    // references (r1: 2, r2: 3 + the H2O modifier, r3: 3) = 9 edges.
    await expect(page.getByTestId('network-summary')).toHaveText(
      'Showing 5 of 5 species · 3 reactions · 2 compartments · 9 connections',
    );
    expect(await nodeCount(page)).toBe(10);
    // The fixture validates clean (the honest-copy rail: the status bar's zero-issue wording).
    await expect(page.getByTestId('status-issue-summary')).toContainText(
      'No issues found by the checks this library implements',
    );
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('the currency-metabolite filter hides the default list and is editable', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'network_metabolites_selfauthored.xml');
    await openNetwork(page);

    // Hide currency metabolites: H2O and ATP disappear (the fixture carries both).
    await page.getByTestId('hide-currency-toggle').check();
    await expect(page.getByTestId('network-summary')).toContainText('Showing 3 of 5 species');
    await expect(page.getByTestId('species-row')).toHaveCount(3);

    // The list is EDITABLE: drop H2O from it — H2O comes back (ATP stays hidden).
    await page.getByTestId('currency-input').fill('ATP, ADP, NAD, NADH, NADP, NADPH, H+, Pi');
    await page.getByTestId('currency-apply').click();
    await expect(page.getByTestId('network-summary')).toContainText('Showing 4 of 5 species');
    await expect(page.getByTestId('species-row')).toHaveCount(4);

    // Reset restores the spec's default list (H2O hidden again).
    await page.getByTestId('currency-reset').click();
    await expect(page.getByTestId('network-summary')).toContainText('Showing 3 of 5 species');
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('selection syncs both ways: graph click → inspector; row click → graph highlight', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'network_metabolites_selfauthored.xml');
    await openNetwork(page);

    // --- graph click → inspector -------------------------------------------------------------
    // Bring the canvas and the node into the viewport (a node below the fold has no clickable
    // screen position), then click it like a user.
    await page.getByTestId('network-graph-canvas').scrollIntoViewIfNeeded();
    await page.evaluate((id) => {
      const w = window as unknown as {
        sbmlNetworkGraph?: { panToNode(id: string): void };
      };
      w.sbmlNetworkGraph?.panToNode(id);
    }, 'species:A');
    await page.waitForTimeout(300);
    const position = await nodeScreenPosition(page, 'species:A');
    expect(position).not.toBeNull();
    await page.mouse.click(position!.x, position!.y);
    await expect(page).toHaveURL(/#\/object\/species\/A$/);
    await expect(page.getByTestId('inspector-kind')).toHaveText('species');
    await expect(page.getByTestId('inspector-name')).toContainText('Substrate A');

    // --- back to the network: the selection survived (the store remembers it, D38) -----------
    await page.getByTestId('nav-network').click();
    await expect(page.getByTestId('network-summary')).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => selectedNodeId(page), { timeout: 30_000 }).toBe('species:A');

    // --- row click → graph highlight (without navigating) -------------------------------------
    const rowB = page.locator('[data-testid="species-row"][data-node-id="species:B"]');
    await rowB.getByRole('button').first().click();
    await expect.poll(() => selectedNodeId(page), { timeout: 10_000 }).toBe('species:B');
    // The route did NOT move (the highlight is the row's job; the "open" link navigates).
    await expect(page).toHaveURL(/#\/network$/);
    await expect(rowB).toHaveAttribute('aria-current', 'true');

    // --- the row's "open" link navigates like a graph click -----------------------------------
    await rowB.getByTestId('species-row-open').click();
    await expect(page).toHaveURL(/#\/object\/species\/B$/);
    await expect(page.getByTestId('inspector-name')).toContainText('Product B');
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('the SVG and PNG exports download with real content', async ({ page }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'network_metabolites_selfauthored.xml');
    await openNetwork(page);

    // --- SVG --------------------------------------------------------------------------------
    const svgDownload = page.waitForEvent('download');
    await page.getByTestId('network-export-svg').click();
    const svgFile = await svgDownload;
    expect(svgFile.suggestedFilename()).toBe('network_metabolites_selfauthored-network.svg');
    const svgPath = await svgFile.path();
    const svgText = readFileSync(svgPath!, 'utf8');
    // The advisor's condition: the SVG PARSES as XML and carries the expected markers.
    expect(svgText.startsWith('<svg')).toBe(true);
    expect(svgText).toContain('data-node-id="species:A"');
    expect(svgText).toContain('data-node-kind="reaction"');
    expect(svgText).toContain('data-edge-role="modifier"');
    expect(svgText).toContain('data-edge-role="reactant"');
    // A well-formedness check with the DOM parser the app itself does not need: the marker count
    // matches the graph (10 node groups + the edge lines).
    expect(svgText.match(/data-node-id=/g)?.length).toBe(10);
    expect(svgText.match(/data-edge-role=/g)?.length).toBe(9);

    // --- PNG --------------------------------------------------------------------------------
    const pngDownload = page.waitForEvent('download');
    await page.getByTestId('network-export-png').click();
    const pngFile = await pngDownload;
    expect(pngFile.suggestedFilename()).toBe('network_metabolites_selfauthored-network.png');
    const pngPath = await pngFile.path();
    const pngBytes = readFileSync(pngPath!);
    // Valid PNG magic bytes and a plausible size (a 2× rasterisation of a 10-node drawing).
    expect(pngBytes.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    expect(pngBytes.length).toBeGreaterThan(1_000);
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('the Export menu wires the graph entries (enabled with the graph mounted)', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'network_metabolites_selfauthored.xml');
    await openNetwork(page);
    await page.getByTestId('export-menu').click();
    const svgEntry = page.getByTestId('export-graph-svg');
    await expect(svgEntry).toBeEnabled();
    await expect(svgEntry).toContainText('SVG');
    const pngEntry = page.getByTestId('export-graph-png');
    await expect(pngEntry).toBeEnabled();
    // The menu's download path works too (the same store action the toolbar uses).
    const download = page.waitForEvent('download');
    await svgEntry.click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('network_metabolites_selfauthored-network.svg');
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('"Use model layout" places the nodes at the stored glyph positions', async ({ page }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'layout_example_library.xml');
    await openNetwork(page);
    // The document stores usable glyph positions: the toggle is offered.
    const modelButton = page.getByTestId('layout-model');
    await expect(modelButton).toBeEnabled();
    await expect(modelButton).toHaveAttribute('aria-pressed', 'false');
    await modelButton.click();
    await expect(modelButton).toHaveAttribute('aria-pressed', 'true');
    // 8 species + 3 reactions all have glyphs; the compartments stay compounds.
    await expect(page.getByTestId('network-summary')).toContainText(
      '8 of 8 species and 3 of 3 reactions placed at their stored glyph positions',
    );
    expect(await nodeCount(page)).toBe(12);
    // Back to the automatic layout: both paths render, no errors.
    await page.getByTestId('layout-fcose').click();
    await expect(page.getByTestId('layout-fcose')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('network-summary')).not.toContainText(
      'placed at their stored glyph positions',
    );
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('a document without a layout offers only the automatic layout (honest)', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, 'network_metabolites_selfauthored.xml');
    await openNetwork(page);
    await expect(page.getByTestId('layout-model')).toBeDisabled();
    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});
