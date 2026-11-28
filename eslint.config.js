import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import svelteConfig from './svelte.config.js';

export default defineConfig(
  { ignores: ['dist/', 'coverage/', 'playwright-report/', 'test-results/'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  ...svelte.configs.recommended,
  prettier,
  ...svelte.configs.prettier,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      // One import statement per module; types inline as `type X`.
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      'no-duplicate-imports': 'error',
    },
  },
  {
    files: ['tests/**', 'scripts/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [{ group: ['**/src', '**/src/**'], message: 'Import source code via @/*.' }],
        },
      ],
    },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
        extraFileExtensions: ['.svelte'],
        svelteConfig,
      },
    },
  },
  {
    // PLAN section 2 + 5: src/sim is pure and deterministic.
    files: ['src/sim/**/*.ts'],
    languageOptions: { globals: {} },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../../*', '!../../sim/**'],
              message: 'src/sim must not import outside src/sim.',
            },
            {
              regex: '^[^.]',
              message: 'src/sim must not import packages or aliases.',
            },
          ],
        },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded RNG.' },
        { object: 'Date', property: 'now', message: 'Use ticks for time.' },
        { object: 'performance', property: 'now', message: 'Use ticks for time.' },
      ],
      'no-restricted-globals': ['error', 'window', 'document', 'self', 'performance', 'Date'],
    },
  },
  {
    // PLAN section 5: main-thread code may only use sim types; sim runs in the worker.
    files: [
      'src/bridge/**',
      'src/render/**',
      'src/ui/**',
      'src/persistence/**',
      'src/dev/**',
      'src/i18n/**',
    ],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/sim', '**/sim/**'],
              allowTypeImports: true,
              message: 'Only `import type` from sim is allowed here.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/ui/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['**/render', '**/render/**'], message: 'ui talks to render via bridge.' },
          ],
        },
      ],
    },
  },
  {
    files: ['src/render/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['**/ui', '**/ui/**'], message: 'render talks to ui via bridge.' }] },
      ],
    },
  },
);
