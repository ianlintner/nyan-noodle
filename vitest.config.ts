import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: false,
    include: ['packages/**/src/**/*.test.ts', 'apps/**/src/**/*.test.ts', 'scripts/**/*.test.mjs'],
    exclude: ['**/node_modules/**', '**/dist/**', 'e2e/**'],
    passWithNoTests: true,
    // Art generation and long balance simulations can exceed the 5s default
    // on slower CI runners; keep the suite deterministic across hosts.
    testTimeout: 30_000,
    reporters: ['default'],
  },
});
