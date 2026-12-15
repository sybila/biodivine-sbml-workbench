/**
 * The "About this library" page e2e (task C9 part 2, workbench spec section 8 F-SHOWCASE):
 *
 *  - the top bar carries it and `#/about` is a real, linkable route — the page renders WITHOUT an
 *    open document (the version and the rule table come from the wasm module, not from a
 *    document);
 *  - the compiled version it shows equals the version cargo resolved in `wasm/Cargo.lock` (the
 *    acceptance criterion: "the compiled library version matching the actual dependency version" —
 *    compared here against the lockfile read from disk, never a hardcoded string);
 *  - the coverage numbers are the rule table's: the per-package counts sum to the printed total,
 *    and the GB3 buckets (`core`, `lint`) are present;
 *  - the docs.rs link carries `rel="noopener noreferrer"` (spec section 10.3);
 *  - the strict console-error assertion runs over the whole flow.
 */

import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** The version cargo resolved for `biodivine-lib-sbml` in the wasm crate's lockfile — the same
 *  file `wasm/build.rs` reads, so this compares the page against cargo's metadata. */
function lockfileVersion(): string {
  const lock = readFileSync(resolve(REPO_ROOT, 'wasm/Cargo.lock'), 'utf-8');
  for (const block of lock.split('[[package]]')) {
    if (/^name = "biodivine-lib-sbml"$/m.test(block)) {
      const version = /^version = "([^"]+)"$/m.exec(block)?.[1];
      if (version !== undefined) {
        return version;
      }
    }
  }
  throw new Error('wasm/Cargo.lock has no biodivine-lib-sbml entry');
}

function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

test.describe('F-SHOWCASE: About this library (spec section 8)', () => {
  test('the top bar opens the page, without a document', async ({ page }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('/');
    await expect(page.getByTestId('welcome-examples')).toBeVisible();
    await page.getByTestId('about-button').click();
    await expect(page.getByTestId('about-page')).toBeVisible();
    // The welcome screen is gone; the route is linkable.
    await expect(page).toHaveURL(/#\/about$/);
    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });

  test('#/about is a deep link from a cold load', async ({ page }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('/#/about');
    await expect(page.getByTestId('about-page')).toBeVisible();
    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });

  test('shows the version compiled into the app, matching Cargo.lock', async ({ page }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('/#/about');
    const versionCell = page.getByTestId('about-library-version');
    await expect(versionCell).toContainText(/\d+\.\d+\.\d+/);
    // The acceptance criterion: the page's version IS the dependency version cargo resolved.
    await expect(versionCell).toContainText(lockfileVersion());
    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });

  test('the coverage numbers are the rule table\u2019s: the buckets sum to the total', async ({
    page,
  }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('/#/about');
    const total = page.getByTestId('about-rule-total');
    await expect(total).toBeVisible();
    const totalText = (await total.textContent()) ?? '';
    const totalMatch = /implements\s+(\d+)\s+rules/.exec(totalText);
    expect(totalMatch, `the total reads: ${totalText}`).not.toBeNull();
    const items = page.getByTestId('about-rule-coverage').locator('li');
    await expect(items.first()).toBeVisible();
    let sum = 0;
    const packages: string[] = [];
    const count = await items.count();
    for (let i = 0; i < count; i += 1) {
      const text = (await items.nth(i).textContent()) ?? '';
      const match = /^([a-z]+):\s+(\d+)\s+rules?$/.exec(text.trim());
      expect(match, `coverage item reads: ${text}`).not.toBeNull();
      sum += Number(match?.[2]);
      packages.push(match?.[1] ?? '');
    }
    expect(sum).toBe(Number(totalMatch?.[1]));
    // The GB3 buckets (task B3): core and lint are always there; the lint bucket is not a
    // package — the page groups "by the package they belong to" and the lint entry is honest.
    expect(packages).toContain('core');
    expect(packages).toContain('lint');
    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });

  test('the docs.rs link is outbound and safe (rel noopener noreferrer)', async ({ page }) => {
    await page.goto('/#/about');
    const link = page.getByTestId('about-docs-link');
    await expect(link).toHaveAttribute('href', 'https://docs.rs/biodivine-lib-sbml');
    const rel = (await link.getAttribute('rel')) ?? '';
    expect(rel).toContain('noopener');
    expect(rel).toContain('noreferrer');
  });

  test('the usage snippets are rendered', async ({ page }) => {
    await page.goto('/#/about');
    await expect(
      page.getByTestId('about-snippet-read-validate-and-write-a-document'),
    ).toBeVisible();
    await expect(
      page.getByTestId('about-snippet-the-same-access-from-javascript-the-thin-bindings'),
    ).toBeVisible();
    await expect(page.getByTestId('about-rule-total')).toContainText('rules');
  });
});
