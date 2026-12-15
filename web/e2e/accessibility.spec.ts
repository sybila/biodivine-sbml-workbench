/**
 * The accessibility gate (workbench spec, sections 10.3 and 11.2: an `axe-core` check in e2e with
 * no serious violations). The scaffold's two states are checked: the welcome view and the
 * overview of an open document. The full sweep over every view lands with the views themselves
 * (C1 onward).
 */

import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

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
