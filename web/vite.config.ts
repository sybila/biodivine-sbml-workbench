/**
 * The Vite configuration (workbench spec, sections 3.2, 4.2 and 13 Q2).
 *
 *  - `base` is configurable through the `VITE_BASE` environment variable (default `/`), so the
 *    static output can be deployed under any path; nothing is deployed by this repository;
 *  - the test config runs the Vitest unit suites of `web/tests/` in a plain Node environment
 *    (they cover the protocol schemas and the structural-path logic, not the DOM);
 *  - no plugin reaches the network, no CDN, no telemetry (spec section 10.3).
 */

import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env['VITE_BASE'] ?? '/',
  plugins: [react()],
  build: {
    target: 'esnext',
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
