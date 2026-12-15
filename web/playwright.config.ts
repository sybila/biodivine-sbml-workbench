/**
 * The Playwright configuration (workbench spec, sections 4.2 and 11.2: the e2e gate runs against
 * `vite preview`, the production build served locally).
 *
 * The bundled browser for this pinned `@playwright/test` version must be installed once per
 * project (`npx playwright install chromium`); the version is pinned exactly, not floated, so the
 * gate and the preinstalled browser cannot drift apart.
 */

import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    // Firefox and WebKit are spec section 4.2's stated targets ("Chromium + Firefox; WebKit
    // should pass too"); they join the gate when their browser builds are installed in the
    // environment (recorded in docs/PROGRESS.md).
  ],
  webServer: {
    command: `npm run preview -- --port ${PORT} --strictPort --host 127.0.0.1`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
