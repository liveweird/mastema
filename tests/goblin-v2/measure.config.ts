import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['tests/goblin-v2/measure.ts'], testTimeout: 60_000 },
});
