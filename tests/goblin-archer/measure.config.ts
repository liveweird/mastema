import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['tests/goblin-archer/measure.ts'], testTimeout: 60_000 },
});
