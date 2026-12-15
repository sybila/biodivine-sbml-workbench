/**
 * The layout position saving e2e suite (task C10.2.1; workbench spec section 8 F-NET P2
 * "Saving positions back into the layout package is P2: create or update `Layout` glyphs").
 *
 * The acceptance criterion this suite pins: **drag a node → save → re-read shows the saved
 * positions**. The drag is a REAL pointer drag through the canvas (the node's screen position
 * from the `window.sbmlNetworkGraph` debug handle, decision D35's precedent — the positions are
 * never injected programmatically: dragging itself is the feature under test), the save goes
 * through the view's dialog (ONE transaction), and the read-back asserts the MAPPED coordinates
 * — the stored glyph box re-placed through the C7 "Use model layout" machinery AND the serialised
 * attribute values (the `window.sbmlWorkbench` oracle, decision D26).
 *
 * The three document states are each covered (decision D61):
 *  (a) the library's layout fixture — existing glyphs updated (drag → save → re-read, plus the
 *      undo test);
 *  (b) the bundled Mukandavire2020 example — the layout package declared (unpublished URL) with
 *      no content: a layout is created;
 *  (c) a document with no layout package — the package is enabled and the glyphs created in the
 *      SAME undoable step (the undo removes BOTH).
 *
 * Every test asserts ZERO console errors (the strict pattern of `network.spec.ts`).
 */

import { test, expect, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('fixtures', import.meta.url));
const EXAMPLES = fileURLToPath(new URL('../public/examples', import.meta.url));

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

/** The read-only debug handles (decisions D26 and D35; ARCHITECTURE.md documents both). */
interface NetworkGraphHandle {
  nodeScreenPosition(nodeId: string): { x: number; y: number } | null;
  panToNode(nodeId: string): void;
  /** The node's ABSOLUTE model position (compound-aware — the position the save stores; D61). */
  nodePosition(nodeId: string): { x: number; y: number } | null;
  nodeCount(): number;
}
interface WorkbenchHandle {
  serialize(): Promise<string>;
  historyState(): Promise<{ canUndo: boolean; canRedo: boolean; depth: number }>;
}

async function graphHandle(page: Page): Promise<NetworkGraphHandle | undefined> {
  return page.evaluate(() => {
    const w = window as unknown as { sbmlNetworkGraph?: NetworkGraphHandle };
    return w.sbmlNetworkGraph;
  });
}

async function nodePosition(page: Page, nodeId: string): Promise<{ x: number; y: number } | null> {
  return page.evaluate((id) => {
    const w = window as unknown as { sbmlNetworkGraph?: NetworkGraphHandle };
    return w.sbmlNetworkGraph?.nodePosition(id) ?? null;
  }, nodeId);
}

async function serialize(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const w = window as unknown as { sbmlWorkbench?: WorkbenchHandle };
    if (w.sbmlWorkbench === undefined) {
      throw new Error('the console handle is not mounted');
    }
    return w.sbmlWorkbench.serialize();
  });
}

async function openFixture(page: Page, path: string): Promise<void> {
  await page.goto('/');
  await page.getByTestId('file-input').setInputFiles(path);
  await expect(page.getByTestId('summary-level')).toBeVisible({ timeout: 30_000 });
}

async function openNetwork(page: Page): Promise<void> {
  await page.getByTestId('nav-network').click();
  await expect(page.getByTestId('network-summary')).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(() => graphHandle(page).then((handle) => handle !== undefined), { timeout: 30_000 })
    .toBe(true);
}

/** Waits until the graph has settled after a document move (the view rebuilds the graph on every
 *  revision: the summary line is back AND the canvas is mounted again). */
async function graphSettled(page: Page): Promise<void> {
  await expect(page.getByTestId('network-summary')).toBeVisible({ timeout: 30_000 });
  await expect
    .poll(() => graphHandle(page).then((handle) => handle !== undefined), { timeout: 30_000 })
    .toBe(true);
}

/** The REAL drag: the node's screen position from the debug handle, then raw pointer events
 *  (the advisor's condition — dragging itself is the feature under test; the positions are never
 *  injected). Returns the on-screen delta in viewport pixels. */
async function dragNode(page: Page, nodeId: string, dx: number, dy: number): Promise<void> {
  const canvas = page.getByTestId('network-graph-canvas');
  await canvas.scrollIntoViewIfNeeded();
  await page.evaluate((id) => {
    const w = window as unknown as { sbmlNetworkGraph?: NetworkGraphHandle };
    w.sbmlNetworkGraph?.panToNode(id);
  }, nodeId);
  await page.waitForTimeout(150); // the pan settles before the screen position is read
  const handle = await graphHandle(page);
  const screen = handle === undefined ? null : await nodeScreenPosition(page, nodeId);
  if (screen === null) {
    throw new Error(`the node ${nodeId} has no screen position`);
  }
  await page.mouse.move(screen.x, screen.y);
  await page.mouse.down();
  await page.mouse.move(screen.x + dx / 2, screen.y + dy / 2, { steps: 6 });
  await page.mouse.move(screen.x + dx, screen.y + dy, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(150);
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

/** The stored bounding box of the glyph that references `refId` (the serialisation oracle's view
 *  of the save — the mapped coordinates, decision D61's inverse mapping). */
/** The stored bounding box of the glyph that references `refId` (the serialisation oracle's view
 *  of the save — the mapped coordinates, decision D61's inverse mapping). The attribute ORDER is
 *  not assumed (the writer's order is its own); each attribute is read by local name. */
function glyphBoxOf(
  xml: string,
  refId: string,
): { x: number; y: number; w: number; h: number } | null {
  const glyph = new RegExp(
    `<[\\w]*:?(?:speciesGlyph|reactionGlyph|compartmentGlyph)[^>]*(?:species|reaction|compartment)="${refId}"[\\s\\S]*?</[\\w]*:?(?:speciesGlyph|reactionGlyph|compartmentGlyph)>`,
  ).exec(xml);
  if (glyph === null) {
    return null;
  }
  const read = (name: string): number | null => {
    const match = new RegExp(`(?:layout:)?${name}="([^"]+)"`).exec(glyph[0]);
    return match === null ? null : Number(match[1]);
  };
  const x = read('x');
  const y = read('y');
  const w = read('width');
  const h = read('height');
  if (x === null || y === null || w === null || h === null) {
    return null;
  }
  return { x, y, w, h };
}

test.describe('F-NET P2: dragging and saving the positions (spec section 8)', () => {
  test('(a) drag → save → re-read shows the saved positions; undo restores byte-identically', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, resolve(FIXTURES, 'layout_example_library.xml'));
    await openNetwork(page);

    // The drag: a species node INSIDE the compartment compound (cytoscape stores a compound
    // child's position absolute — D61's source trail — so the drag and the save both work in the
    // one coordinate space the glyph boxes live in).
    const before = await nodePosition(page, 'species:__s0');
    expect(before).not.toBeNull();
    await dragNode(page, 'species:__s0', 130, 90);
    const after = await nodePosition(page, 'species:__s0');
    expect(after).not.toBeNull();
    // The drag MOVED the node on screen (the feature under test — a real pointer drag).
    expect(Math.abs(after!.x - before!.x) + Math.abs(after!.y - before!.y)).toBeGreaterThan(20);

    const preSave = await serialize(page);

    // The save through the view's dialog (ONE transaction; the dialog states the on-screen rule).
    await page.getByTestId('layout-save-positions').click();
    await expect(page.getByTestId('save-positions-dialog')).toBeVisible();
    await expect(page.getByTestId('save-positions-counts')).toContainText('8 species');
    await page.getByTestId('save-positions-confirm').click();
    await expect(page.getByTestId('layout-save-status')).toBeVisible({ timeout: 30_000 });

    // The read-back #1 — the MAPPED coordinates through the serialisation oracle: the stored
    // glyph box re-centres on the dragged position (centre = box + extent/2, D37/D61).
    const saved = await serialize(page);
    const box = glyphBoxOf(saved, '__s0');
    expect(box).not.toBeNull();
    const centre = { x: box!.x + box!.w / 2, y: box!.y + box!.h / 2 };
    expect(centre.x).toBeCloseTo(after!.x, 1);
    expect(centre.y).toBeCloseTo(after!.y, 1);

    // The read-back #2 — the GC7 "Use model layout" machinery: the toggle is offered (the
    // document now stores usable positions) and placing the nodes from the stored glyphs puts the
    // dragged node back at its saved position.
    await graphSettled(page);
    const modelToggle = page.getByTestId('layout-model');
    await expect(modelToggle).toBeEnabled();
    await modelToggle.click();
    // The placement lands once the refetched layout arrives and the canvas re-places the nodes
    // (poll — the fetch is a worker round trip, not a frame).
    await expect
      .poll(
        async () => {
          const pos = await nodePosition(page, 'species:__s0');
          return (
            pos !== null && Math.abs(pos.x - after!.x) < 0.5 && Math.abs(pos.y - after!.y) < 0.5
          );
        },
        { timeout: 15_000, message: 'the node never reached its saved position' },
      )
      .toBe(true);

    // ONE undo restores the pre-save serialisation byte-for-byte (the save is ONE transaction).
    await expect(page.getByTestId('undo-button')).toBeEnabled();
    await page.getByTestId('undo-button').click();
    await graphSettled(page);
    expect(await serialize(page)).toBe(preSave);
    // The fixture's OWN layout is still there (the undo restored its stored positions, it did
    // not remove the layout): the toggle stays enabled, and the model layout now places the node
    // at its ORIGINAL glyph centre — the fixture's sg0 box (50,50,40,20) centres on (70,60)
    // (the D37 convention, the C7 mapping's pinned values).
    await expect(modelToggle).toBeEnabled();
    await expect
      .poll(
        async () => {
          const pos = await nodePosition(page, 'species:__s0');
          return pos !== null && Math.abs(pos.x - 70) < 0.5 && Math.abs(pos.y - 60) < 0.5;
        },
        { timeout: 15_000, message: 'the node never returned to its original glyph centre' },
      )
      .toBe(true);

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('(c) no layout package: the save enables it and creates the glyphs in ONE undoable step', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, resolve(FIXTURES, 'network_metabolites_selfauthored.xml'));
    await openNetwork(page);

    const preSave = await serialize(page);
    expect(preSave).not.toContain('xmlns:layout');

    await page.getByTestId('layout-save-positions').click();
    // The honest copy: the dialog says the package will be ENABLED as part of the same step.
    await expect(page.getByTestId('save-positions-dialog')).toContainText('ENABLE it');
    await page.getByTestId('save-positions-confirm').click();
    await expect(page.getByTestId('layout-save-status')).toBeVisible({ timeout: 30_000 });

    const saved = await serialize(page);
    expect(saved).toContain(
      'xmlns:layout="http://www.sbml.org/sbml/level3/version1/layout/version1"',
    );
    expect(saved).toContain('layout:required="false"');
    expect(saved).toContain('<layout:speciesGlyph');
    expect(saved).toContain('<layout:listOfLayouts');

    // ONE undo removes BOTH the declaration and the created glyphs (the advisor's condition).
    await page.getByTestId('undo-button').click();
    await graphSettled(page);
    const undone = await serialize(page);
    expect(undone).toBe(preSave);
    expect(undone).not.toContain('xmlns:layout');

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('(b) the declared-without-content example (Mukandavire2020) gets a created layout', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await openFixture(page, resolve(EXAMPLES, 'Mukandavire2020.xml'));
    await openNetwork(page);

    const preSave = await serialize(page);
    expect(preSave).not.toContain('<layout:listOfLayouts'); // the C7 fact: declared, no content

    await page.getByTestId('layout-save-positions').click();
    // The honest copy for this state: declared, but no stored layout yet — one will be created.
    await expect(page.getByTestId('save-positions-dialog')).toContainText(
      'stores no layout content yet',
    );
    await page.getByTestId('save-positions-confirm').click();
    await expect(page.getByTestId('layout-save-status')).toBeVisible({ timeout: 30_000 });

    const saved = await serialize(page);
    expect(saved).toContain('<layout:listOfLayouts');
    expect(saved).toContain('<layout:speciesGlyph');
    // The rebind finding (D61): the content lives under the CANONICAL layout URL — the one the
    // library validates against.
    expect(saved).toContain(
      'xmlns:layout="http://www.sbml.org/sbml/level3/version1/layout/version1"',
    );

    // One undo removes the whole creation, byte-for-byte.
    await page.getByTestId('undo-button').click();
    await graphSettled(page);
    expect(await serialize(page)).toBe(preSave);

    expect(errors, `console errors: ${errors.join(' | ')}`).toHaveLength(0);
  });
});
