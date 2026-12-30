// `make ui-pictures`: the browser of the gallery, taking the pictures of docs/design/ui.md.
import { defineConfig } from '@playwright/test';

import gallery from './playwright.gallery.config.ts';

export default defineConfig({
  ...gallery,
  testMatch: 'ui.spec.ts',
  testIgnore: [],
  outputDir: './test-results/ui',
  // A dungeon that runs takes minutes on SwiftShader.
  timeout: 10 * 60_000,
});
