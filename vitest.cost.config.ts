// What times the game and so runs without coverage: `check:cost`, a part of `make check`.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['apps/game/test/*.cost.ts'],
    // Ten runs beside the other checks of `make check`: a busy machine must not fail one that is slow.
    testTimeout: 60_000,
    disableConsoleIntercept: true,
  },
});
