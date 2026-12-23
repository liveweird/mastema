import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['**/test/**/*.test.ts', 'tests/**/*.test.ts'],
    exclude: [...configDefaults.exclude, '.claude/**', 'spikes/**', 'e2e/**'],
    coverage: {
      provider: 'v8',
      // Files that no test imports count too.
      include: ['packages/*/src/**'],
      reporter: ['text'],
      thresholds: { lines: 90 },
    },
  },
});
