/** Runs chart package tests with shared setup and a simulated browser environment. */

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['packages/*/test/*.test.ts'],
    setupFiles: ['./test/setup.ts'],
  },
});
