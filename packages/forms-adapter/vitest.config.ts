import { defineConfig } from 'vitest/config';
// @ts-expect-error plain JavaScript test helper
import { react18Config } from '../../tools/react18/alias.mjs';

// FORMX_REACT=18 runs the same tests on React 18.3 (see tools/react18).
const react18 = react18Config();

export default defineConfig({
  resolve: { alias: react18.alias },
  test: {
    environment: 'jsdom',
    setupFiles: [...react18.setupFiles, './test/setup-libs.ts'],
    testTimeout: 30_000,
    // Loading on-demand editors in a beforeAll can pass 10 s while every file runs at once.
    hookTimeout: 30_000,
    server: { deps: { inline: react18.inline } },
  },
});
