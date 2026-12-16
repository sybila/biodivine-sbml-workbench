/**
 * The Vite configuration.
 *
 *  - `base` is configurable through the `VITE_BASE` environment variable (default `/`), so the
 *    static output can be deployed under any path; nothing is deployed by this repository;
 *  - the test config runs the Vitest unit suites of `web/tests/` in a plain Node environment
 *    (they cover the protocol schemas and the structural-path logic, not the DOM);
 *  - no plugin reaches the network, no CDN, no telemetry.
 */

import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env['VITE_BASE'] ?? '/',
  plugins: [react()],
  build: {
    target: 'esnext',
    // The build manifest: the bundle-size budget gate reads it to tell the INITIAL JavaScript
    // (the entry chunks' static import closure — what the browser loads before the app is
    // interactive) from the lazily imported chunks (the network view's Cytoscape + fcose). Both
    // figures are reported; the gate checks the initial one.
    manifest: true,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
