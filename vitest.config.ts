import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Any test file anywhere runs, so a misplaced one cannot be skipped in silence.
    include: ['**/*.{test,spec}.{ts,tsx,mts,cts}'],
    exclude: [...configDefaults.exclude, '.claude/**', 'spikes/**', 'e2e/**'],
    // Properties run many cases, and a busy machine must not fail one that is only slow.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    coverage: {
      provider: 'v8',
      // Files that no test imports count too.
      include: ['packages/*/src/**/*.ts'],
      reporter: ['text'],
      thresholds: { lines: 90 },
    },
  },
});
