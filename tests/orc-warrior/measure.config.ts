import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['tests/orc-warrior/measure.ts'], testTimeout: 60_000 },
});
