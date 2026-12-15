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
    // The build manifest (task C7, decision D34): the bundle-size budget gate reads it to tell
    // the INITIAL JavaScript (the entry chunks' static import closure — what the browser loads
    // before the app is interactive, spec section 10.3's budget wording) from the lazily imported
    // chunks (the network view's Cytoscape + fcose, decision D30's pattern). Both figures are
    // reported; the gate checks the spec's wording.
    manifest: true,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
