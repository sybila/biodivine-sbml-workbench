/**
 * The developer-console handle e2e suite (task C10.3.2 acceptance; workbench spec section 8
 * F-SHOWCASE P2, decision D68 — the advisor's condition: read-only BY ENFORCEMENT).
 *
 * The load-bearing assertions:
 *
 *  - **the refusal is real** — an edit-family request CONSTRUCTED in the page and pushed through
 *    `window.sbmlWorkbench.request` is refused with the stable `window.sbmlWorkbench is
 *    read-only` message, the session state-changers and the history movers too, and the document
 *    is provably untouched afterwards (the serialisation is byte-identical and the history did
 *    not move);
 *  - **the surface has no edit methods by name either** (the omission half — the enforcement
 *    above is the load-bearing one);
 *  - **representative read calls answer** — summary, issues, list and the D26 pair
 *    (`serialize`/`historyState`, the editing e2e's oracle — its byte-identity specs keep
 *    passing untouched, and this suite re-pins them here);
 *  - the allowlist is introspectable and holds the read family.
 *
 * Every test also asserts ZERO console errors (the strict pattern of `inspectSweep.spec.ts`).
 */

import { test, expect, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FIXTURES = fileURLToPath(new URL('./fixtures', import.meta.url));

/** The handle's shape as the page sees it (the e2e's local mirror of WorkbenchConsoleHandle). */
interface ConsoleHandle {
  serialize(): Promise<string>;
  historyState(): Promise<{ revision: number; canUndo: boolean; canRedo: boolean; depth: number }>;
  summary(): Promise<{
    revision: number;
    summary: { level: number | null; version: number | null };
  }>;
  issues(): Promise<{ revision: number; issues: Array<{ rule: string; severity: string }> }>;
  list(kind: string): Promise<{ revision: number; total: number }>;
  request(type: string, args?: Record<string, unknown>): Promise<unknown>;
  readOnlyRequestTypes: readonly string[];
}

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

test.describe('F-SHOWCASE P2: the developer console handle (task C10.3.2)', () => {
  test('representative read calls answer, and the D26 pair keeps working', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openViaPicker(page, resolve(FIXTURES, 'readme_compartment_selfauthored.xml'));

    const summary = await page.evaluate(async () => {
      const handle = (window as unknown as { sbmlWorkbench?: ConsoleHandle }).sbmlWorkbench;
      if (handle === undefined) {
        throw new Error('window.sbmlWorkbench is not installed');
      }
      return await handle.summary();
    });
    expect(summary.summary.level).toBe(3);

    const issues = await page.evaluate(async () => {
      const handle = (window as unknown as { sbmlWorkbench?: ConsoleHandle }).sbmlWorkbench;
      if (handle === undefined) {
        throw new Error('window.sbmlWorkbench is not installed');
      }
      return await handle.issues();
    });
    // The fixture's planted rule 20517 (the missing `constant` on the compartment).
    expect(issues.issues.map((issue) => issue.rule)).toContain('20517');

    const compartments = await page.evaluate(async () => {
      const handle = (window as unknown as { sbmlWorkbench?: ConsoleHandle }).sbmlWorkbench;
      if (handle === undefined) {
        throw new Error('window.sbmlWorkbench is not installed');
      }
      return await handle.list('listOfCompartments');
    });
    expect(compartments.total).toBe(1);

    // The D26 pair (the editing e2e's oracle) — same shapes as before C10.3.2.
    const d26 = await page.evaluate(async () => {
      const handle = (window as unknown as { sbmlWorkbench?: ConsoleHandle }).sbmlWorkbench;
      if (handle === undefined) {
        throw new Error('window.sbmlWorkbench is not installed');
      }
      return { xml: await handle.serialize(), history: await handle.historyState() };
    });
    expect(d26.xml).toContain('<sbml');
    expect(d26.history).toMatchObject({ canUndo: false, canRedo: false });
    expect(d26.history.depth).toBeGreaterThanOrEqual(1);

    expect(errors).toEqual([]);
  });

  test('an edit-family request through the proxy is REFUSED and the document is untouched', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await openViaPicker(page, resolve(FIXTURES, 'readme_compartment_selfauthored.xml'));

    const before = await page.evaluate(async () => {
      const handle = (window as unknown as { sbmlWorkbench?: ConsoleHandle }).sbmlWorkbench;
      if (handle === undefined) {
        throw new Error('window.sbmlWorkbench is not installed');
      }
      return { xml: await handle.serialize(), history: await handle.historyState() };
    });

    // The enforcement: the caller CONSTRUCTS an edit request and pushes it through the handle's
    // low-level passthrough. The refusal must happen at the client boundary — the worker must
    // never see it, and the document must not move.
    const outcome = await page.evaluate(async () => {
      const handle = (window as unknown as { sbmlWorkbench?: ConsoleHandle }).sbmlWorkbench;
      if (handle === undefined) {
        throw new Error('window.sbmlWorkbench is not installed');
      }
      const attempts: Array<{ type: string; message: string | null }> = [];
      const tryRequest = async (type: string, args?: Record<string, unknown>): Promise<void> => {
        try {
          await handle.request(type, args);
          attempts.push({ type, message: null }); // the refusal did NOT happen — a test failure.
        } catch (error) {
          attempts.push({ type, message: error instanceof Error ? error.message : String(error) });
        }
      };
      await tryRequest('edit.setAttribute', {
        handle: { revision: 1, nodeId: 'x', path: 'model', id: null },
        name: 'constant',
        value: 'true',
      });
      await tryRequest('edit.remove', {
        handle: { revision: 1, nodeId: 'x', path: 'model', id: null },
      });
      await tryRequest('history.undo');
      await tryRequest('session.newDocument');
      return attempts;
    });
    expect(outcome.length).toBe(4);
    for (const attempt of outcome) {
      expect(attempt.message, `${attempt.type} was NOT refused`).toContain(
        'window.sbmlWorkbench is read-only',
      );
    }
    expect(outcome[0]?.message).toContain('allowlist');

    // The document is provably untouched: byte-identical serialisation, history unmoved.
    const after = await page.evaluate(async () => {
      const handle = (window as unknown as { sbmlWorkbench?: ConsoleHandle }).sbmlWorkbench;
      if (handle === undefined) {
        throw new Error('window.sbmlWorkbench is not installed');
      }
      return { xml: await handle.serialize(), history: await handle.historyState() };
    });
    expect(after.xml).toBe(before.xml);
    expect(after.history).toEqual(before.history);

    // The omission half: no edit-shaped method exists on the handle either.
    const methodNames = await page.evaluate(() =>
      Object.keys((window as unknown as { sbmlWorkbench?: ConsoleHandle }).sbmlWorkbench ?? {}),
    );
    expect(
      methodNames.filter((name) =>
        /^(edit|undo|redo|set|create|remove|move|duplicate|rename|save|enable|open|new|close)/i.test(
          name,
        ),
      ),
    ).toEqual([]);

    expect(errors).toEqual([]);
  });

  test('the allowlist is introspectable and holds the read family', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    const allowlist = await page.evaluate(
      () =>
        (window as unknown as { sbmlWorkbench?: ConsoleHandle }).sbmlWorkbench
          ?.readOnlyRequestTypes,
    );
    expect(allowlist).toBeDefined();
    expect(allowlist).toContain('read.summary');
    expect(allowlist).toContain('read.list');
    expect(allowlist).toContain('validate');
    expect(allowlist).toContain('history.state');
    expect(allowlist).not.toContain('edit.setAttribute');
    expect(allowlist).not.toContain('history.undo');
    expect(errors).toEqual([]);
  });
});
