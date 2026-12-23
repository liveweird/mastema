// Type-aware lint. Prettier owns formatting.
// The parser is TypeScript 6, installed as `typescript`; `tsc` is TypeScript 7 (ADR 0002).
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    ignores: ['.claude/', 'spikes/', 'coverage/', 'test-results/', '**/dist/'],
  },
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['**/*.{js,mjs}'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },
  {
    // Packages are engine-free: they run headless, in tests as in the game.
    files: ['packages/*/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['playcanvas', 'playcanvas/*', 'jolt-physics', 'jolt-physics/*'],
              message: 'packages/* stay engine-free. Engine code belongs in apps/.',
            },
            {
              group: ['@mastema/game', '**/apps/**'],
              message: 'packages/* must not depend on an app.',
            },
            {
              group: ['node:*'],
              message: 'packages/* run in the browser too: no Node modules.',
            },
          ],
        },
      ],
    },
  },
  {
    // A run must replay from its seed and inputs: no clock and no unseeded chance.
    files: ['packages/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'Date', message: 'Simulation time is counted in ticks.' },
        { name: 'performance', message: 'Simulation time is counted in ticks.' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded generator.' },
        { object: 'globalThis', property: 'Date', message: 'Simulation time is counted in ticks.' },
        {
          object: 'globalThis',
          property: 'performance',
          message: 'Simulation time is counted in ticks.',
        },
      ],
    },
  },
);
