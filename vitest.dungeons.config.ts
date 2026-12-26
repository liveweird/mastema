// The proof over a thousand dungeons, which times itself and takes too long under coverage:
// `check:dungeons`, a part of `make check`.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/proof/*.dungeons.ts'],
    disableConsoleIntercept: true,
  },
});
