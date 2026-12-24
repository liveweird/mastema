import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  // `make gallery` has a config of its own.
  testIgnore: 'gallery/**',
  outputDir: './test-results',
  // One baseline for every machine: the Mac's containers and CI render alike (ADR 0003).
  snapshotPathTemplate: '{testDir}/__screenshots__/{arg}{ext}',
  // A missing baseline fails. Only `make e2e-update` writes one.
  updateSnapshots: 'none',
  forbidOnly: true,
  workers: 1,
  // One worker still runs them one by one. CI shares them out over machines by test, not by file.
  fullyParallel: true,
  retries: 0,
  timeout: 60_000,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 640, height: 360 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    launchOptions: {
      // WebGPU without a GPU, on SwiftShader. Without `--use-vulkan=swiftshader` there is an
      // adapter but the canvas never shows anything.
      args: [
        '--enable-unsafe-webgpu',
        '--enable-features=Vulkan',
        '--use-vulkan=swiftshader',
        '--use-angle=swiftshader',
        '--use-webgpu-adapter=swiftshader',
      ],
    },
  },
  // Serves the production build, which `npm run check:e2e` makes first.
  webServer: {
    command: 'npm run preview --workspace @mastema/game',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: false,
  },
});
