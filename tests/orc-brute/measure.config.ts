import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['tests/orc-brute/measure.ts'], testTimeout: 240_000 },
});
