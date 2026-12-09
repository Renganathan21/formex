import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The Form.io adapter installs its own jsdom globals; the test environment stays node.
    environment: 'node',
    // Form.io cases are slow (settling waits for debounced change cycles).
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // One process: Form.io installs globals and module-level state.
    fileParallelism: false,
  },
});
