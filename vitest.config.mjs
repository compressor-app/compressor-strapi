import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './test/build.mjs',
    hookTimeout: 120_000,
    include: ['test/**/*.test.ts'],
    testTimeout: 30_000,
  },
});
