// The long batches of fights, which `make check` leaves out: `make difficulty` and
// `make fights-update`.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['apps/game/test/difficulty/*.measure.ts'],
    // One batch is one test, on one core.
    testTimeout: 20 * 60_000,
    disableConsoleIntercept: true,
  },
});
