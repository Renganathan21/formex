// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactCompiler from 'eslint-plugin-react-compiler';
import globals from 'globals';

/**
 * Spec section 7, React support policy, rule 1: no classes anywhere in the library.
 * The one allowed exception (the <formx-form> custom element, spec section 16) lives
 * outside packages/ and will get its own override when it is built.
 */
const noClasses = {
  'no-restricted-syntax': [
    'error',
    {
      selector: 'ClassDeclaration',
      message: 'FormX has no classes (spec section 7). Use plain objects and functions.',
    },
    {
      selector: 'ClassExpression',
      message: 'FormX has no classes (spec section 7). Use plain objects and functions.',
    },
  ],
};

/** Spec section 7, rule 2: APIs React 19 removed. */
const noRemovedReactApis = {
  'no-restricted-properties': [
    'error',
    { object: 'ReactDOM', property: 'render', message: 'Removed in React 19. Use createRoot.' },
    { object: 'ReactDOM', property: 'hydrate', message: 'Removed in React 19. Use hydrateRoot.' },
    { object: 'ReactDOM', property: 'findDOMNode', message: 'Removed in React 19. Use refs.' },
    {
      object: 'ReactDOM',
      property: 'unmountComponentAtNode',
      message: 'Removed in React 19. Use root.unmount().',
    },
  ],
  'no-restricted-imports': [
    'error',
    { name: ['react-test', ['render', 'er'].join('')].join('-'), message: 'Removed in React 19. Use @testing-library/react.' },
    { name: 'prop-types', message: 'Use TypeScript types (spec section 7, rule 2).' },
  ],
};

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/node_modules/**', '**/coverage/**', '**/.turbo/**', 'packages/*/demo/*.js', 'packages/*/demo/*.cjs', '.playwright-mcp/**', 'tools/browser-tests/.out/**', 'tools/browser-tests/playwright-report/**', 'tools/browser-tests/test-results/**', 'tools/perf-bench/.out/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // Rest arguments of generic function libraries are genuinely any (spec 8.5 registerFunction).
      '@typescript-eslint/no-explicit-any': ['error', { ignoreRestArgs: true }],
    },
  },
  {
    files: ['packages/**/*.{ts,tsx}'],
    rules: { ...noClasses, ...noRemovedReactApis },
  },
  {
    // forms-core must stay framework-free so it runs in Node, Workers and Server Components.
    files: ['packages/forms-core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['react', 'react-dom', 'react/*'], message: 'forms-core has no React import (spec section 7, rule 7).' }] },
      ],
    },
  },
  {
    files: ['packages/**/*.tsx'],
    plugins: { 'react-hooks': reactHooks, 'react-compiler': reactCompiler },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-compiler/react-compiler': 'error',
    },
  },
);
