// `make gallery`: the browser of the tests, drawing pictures to look at instead of judging them.
import { defineConfig } from '@playwright/test';

import browserTests from './playwright.config.ts';

export default defineConfig({
  ...browserTests,
  testDir: './e2e/gallery',
  // `make ui-pictures` has a config of its own.
  testIgnore: 'ui.spec.ts',
  outputDir: './test-results/gallery',
  // All shots are one test, and SwiftShader takes seconds for each.
  timeout: 20 * 60_000,
  use: { ...browserTests.use, viewport: { width: 1280, height: 720 } },
});
