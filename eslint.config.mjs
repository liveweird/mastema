// Type-aware lint. Prettier owns formatting.
// The parser is TypeScript 6, installed as `typescript`; `tsc` is TypeScript 7 (ADR 0002).
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

// A run must replay from its seed and inputs: no clock and no unseeded chance.
const UNSEEDED = [
  { object: 'Math', property: 'random', message: 'Use the seeded generator.' },
  { object: 'globalThis', property: 'Math', message: 'Use Math directly.' },
  { object: 'globalThis', property: 'Date', message: 'Simulation time is counted in ticks.' },
  {
    object: 'globalThis',
    property: 'performance',
    message: 'Simulation time is counted in ticks.',
  },
];

// The last bits of these differ between JavaScript engines, so two runs could drift apart.
const INEXACT = [
  'acos',
  'acosh',
  'asin',
  'asinh',
  'atan',
  'atan2',
  'atanh',
  'cbrt',
  'cos',
  'cosh',
  'exp',
  'expm1',
  'hypot',
  'log',
  'log10',
  'log1p',
  'log2',
  'pow',
  'sin',
  'sinh',
  'tan',
  'tanh',
].map((property) => ({
  object: 'Math',
  property,
  message: 'Its last bits differ between engines: use angles.ts or plain arithmetic.',
}));

const POWER = 'The ** operator is Math.pow, whose last bits differ between engines.';

export default defineConfig(
  {
    ignores: [
      '.claude/',
      'spikes/',
      'coverage/',
      'test-results/',
      '**/dist/',
      'contracts/src/generated/',
      'tools/assets/.cache/',
    ],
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
    files: ['packages/*/src/**/*.{ts,tsx,mts,cts}'],
    rules: {
      // A reference directive in one file would add the DOM or Node to the whole package.
      '@typescript-eslint/triple-slash-reference': [
        'error',
        { lib: 'never', path: 'never', types: 'never' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression',
          message: 'packages/* use static imports only, so the boundary rules can see them.',
        },
        { selector: "BinaryExpression[operator='**']", message: POWER },
        { selector: "AssignmentExpression[operator='**=']", message: POWER },
      ],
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
    files: ['packages/**/*.{ts,tsx,mts,cts}'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'Date', message: 'Simulation time is counted in ticks.' },
        { name: 'performance', message: 'Simulation time is counted in ticks.' },
      ],
      'no-restricted-properties': ['error', ...UNSEEDED],
    },
  },
  {
    // Sources only: tests may compare with what Math gives. This replaces the entry above.
    files: ['packages/*/src/**/*.{ts,tsx,mts,cts}'],
    rules: { 'no-restricted-properties': ['error', ...UNSEEDED, ...INEXACT] },
  },
);
