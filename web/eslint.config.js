// ESLint flat config (workbench spec, section 4.2: typescript-eslint; section 10.3: no `any`
// without a written reason, no unchecked casts).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      // Generated wasm-pack output: a build artifact, never linted (it is gitignored).
      'src/wasm-pkg/**',
      'playwright-report/**',
      'test-results/**',
      'blob-report/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // SPEC section 10.3: no `any` without a comment saying why. The recommended set warns;
      // this repository makes it an error so the comment requirement is enforced by the gate.
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // Test and e2e files: Playwright/Vitest globals come from their own packages; the rules
    // above still apply.
    files: ['tests/**/*.ts', 'e2e/**/*.ts', 'playwright.config.ts'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    // The Node tooling scripts (`scripts/`): `console` and `process` are defined there; the
    // rest of the recommended rules still apply (the task-C3 exhaustiveness demonstration and
    // its source parser live here).
    files: ['scripts/**/*.mjs', 'scripts/**/*.ts'],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
      },
    },
  },
);
