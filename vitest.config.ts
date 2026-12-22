import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // PGlite boots Postgres (WASM) and applies every migration per test file.
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
