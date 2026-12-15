/**
 * The responsive single-column layout (task C9 polish; workbench spec section 7.1: "A three-pane
 * desktop layout, with a single column and tab switching below 900 px").
 *
 * Below 900 px the pane tab bar appears and exactly ONE pane shows at a time (the shell's
 * `data-tab` attribute drives it); at desktop width the three panes show side by side and the tab
 * bar hides. The assertions are the computed visibility of the panes — the same mechanism the
 * CSS media query implements.
 */

import { test, expect } from '@playwright/test';

test('below 900 px the layout is a single column with pane tab switching', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));

  await page.setViewportSize({ width: 800, height: 700 });
  await page.goto('/');

  // The tab bar exists below 900 px, and the shell starts on the main pane.
  await expect(page.getByTestId('tab-navigator')).toBeVisible();
  await expect(page.getByTestId('tab-main')).toBeVisible();
  await expect(page.getByTestId('tab-inspector')).toBeVisible();
  await expect(page.locator('.pane-main')).toBeVisible();
  await expect(page.locator('.pane-navigator')).toBeHidden();
  await expect(page.locator('.pane-inspector')).toBeHidden();

  // Switching tabs shows one pane at a time.
  await page.getByTestId('tab-navigator').click();
  await expect(page.locator('.pane-navigator')).toBeVisible();
  await expect(page.locator('.pane-main')).toBeHidden();
  await expect(page.locator('.pane-inspector')).toBeHidden();

  await page.getByTestId('tab-inspector').click();
  await expect(page.locator('.pane-inspector')).toBeVisible();
  await expect(page.locator('.pane-navigator')).toBeHidden();
  await expect(page.locator('.pane-main')).toBeHidden();

  await page.getByTestId('tab-main').click();
  await expect(page.locator('.pane-main')).toBeVisible();

  expect(errors).toEqual([]);
});

test('at desktop width the three panes show side by side and the tab bar hides', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');

  await expect(page.getByTestId('tab-navigator')).toBeHidden();
  await expect(page.locator('.pane-navigator')).toBeVisible();
  await expect(page.locator('.pane-main')).toBeVisible();
  await expect(page.locator('.pane-inspector')).toBeVisible();

  expect(errors).toEqual([]);
});
