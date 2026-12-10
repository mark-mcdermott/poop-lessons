import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// For `pnpm sample:course`, which writes real lessons with a real model. It is kept apart from the tests so that
// running the tests never spends anything.
export default defineConfig({
  resolve: { alias: { 'astro:env/server': fileURLToPath(new URL('./apps/site/sample/env.ts', import.meta.url)) } },
  test: {
    include: ['apps/site/sample/*.sample.ts'],
    environment: 'node',
    // Nine courses of up to eight lessons, each lesson a minute or two of a model's time.
    testTimeout: 60 * 60 * 1000,
  },
});
