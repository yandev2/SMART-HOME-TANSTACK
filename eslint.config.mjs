import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/build/**',
      '**/.turbo/**',
      '**/.output/**',
      '**/.tanstack/**',
      '**/coverage/**',
      'apps/web/src/routeTree.gen.ts',
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.strict,

  {
    files: ['**/*.{ts,tsx,mts,cts}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'no-console': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSEnumDeclaration',
          message:
            'Classic TypeScript enum is forbidden. Use `as const` objects and string union types.',
        },
        {
          selector: "MemberExpression[object.name='process'][property.name='env']",
          message: 'Direct `process.env` access is forbidden. Import from `@repo/env/server`.',
        },
        {
          selector:
            "MemberExpression[object.type='MetaProperty'][object.meta.name='import'][object.property.name='meta'][property.name='env']",
          message: 'Direct `import.meta.env` access is forbidden. Import from `@repo/env/client`.',
        },
      ],
    },
  },

  // Allow process.env / import.meta.env ONLY inside packages/env
  {
    files: ['packages/env/src/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'TSEnumDeclaration',
          message:
            'Classic TypeScript enum is forbidden. Use `as const` objects and string union types.',
        },
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@repo/*'],
              message:
                '`packages/env` must have zero dependencies on other internal `@repo/*` packages.',
            },
          ],
        },
      ],
    },
  },

  // Allow process.cwd() / loadEnv in Vite & Drizzle configs
  {
    files: ['**/vite.config.ts', '**/drizzle.config.ts'],
    rules: {
      'no-restricted-syntax': 'off',
    },
  },

  // Strict web boundary: web must never import @repo/db or @repo/core directly
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@repo/db', '@repo/db/*', '@repo/core', '@repo/core/*', '@repo/env/server'],
              message:
                '`apps/web` must only communicate via HTTP API and `@repo/contracts` / `@repo/env/client`.',
            },
          ],
        },
      ],
    },
  },
);
