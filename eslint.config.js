import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const boundaryRules = {
  'no-restricted-imports': [
    'error',
    {
      paths: [
        {
          name: 'phaser',
          message: 'src/core must stay framework-agnostic: Phaser imports are forbidden.',
        },
      ],
      patterns: [
        {
          group: [
            'phaser/*',
            '@content/*',
            '@game/*',
            '@ui/*',
            '@platform/*',
            '@content',
            '@game',
            '@ui',
            '@platform',
            '..',
            '../*',
            '../**',
          ],
          message:
            'src/core may only import itself (relative ./ siblings or @core/*); framework, layer, and escaping parent-path imports are forbidden.',
        },
      ],
    },
  ],
  'no-restricted-syntax': [
    'error',
    {
      selector: 'ImportExpression',
      message: 'src/core must not use dynamic import(); use static imports inside src/core.',
    },
    {
      selector: "ImportDeclaration[source.value=/^\\.\\.(?:\\/|$)/]",
      message: 'src/core must not import parent-relative paths that can escape src/core.',
    },
    {
      selector: "ExportNamedDeclaration[source.value=/^\\.\\.(?:\\/|$)/]",
      message: 'src/core must not re-export parent-relative paths that can escape src/core.',
    },
    {
      selector: "ExportAllDeclaration[source.value=/^\\.\\.(?:\\/|$)/]",
      message: 'src/core must not re-export parent-relative paths that can escape src/core.',
    },
  ],
  'no-restricted-globals': [
    'error',
    { name: 'window', message: 'src/core must not depend on browser globals (window).' },
    { name: 'document', message: 'src/core must not depend on browser globals (document).' },
    { name: 'localStorage', message: 'src/core must not depend on browser globals (localStorage).' },
    { name: 'indexedDB', message: 'src/core must not depend on browser globals (indexedDB).' },
    { name: 'navigator', message: 'src/core must not depend on browser globals (navigator).' },
    { name: 'crypto', message: 'src/core must not depend on browser globals (crypto).' },
    { name: 'Date', message: 'src/core must be deterministic: Date is forbidden.' },
  ],
  'no-restricted-properties': [
    'error',
    {
      object: 'Math',
      property: 'random',
      message: 'src/core must be deterministic: use the seeded RNG instead of Math.random().',
    },
  ],
};

export default tseslint.config(
  {
    ignores: ['dist/**', 'coverage/**', 'node_modules/**', 'public/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'tests/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.es2023,
      },
    },
  },
  {
    files: ['src/core/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.es2023,
      },
    },
    rules: boundaryRules,
  },
  {
    files: [
      'tests/fixtures/boundary-violations/**/*.ts',
      'tests/fixtures/boundary-clean/**/*.ts',
    ],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.es2023,
      },
    },
    rules: boundaryRules,
  },
  {
    files: [
      'scripts/**/*.{js,cjs,mjs}',
      'tests/e2e/**/*.mjs',
      '*.config.{js,mjs,ts}',
      'eslint.config.js',
    ],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    files: ['tests/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
);
