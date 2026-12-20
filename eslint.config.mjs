import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      'coverage/**',
      // Issue #72 (Fase 6): artefatos do Stryker (cópia sandbox + relatórios).
      '.stryker-tmp/**',
      'reports/**',
      // Metodologia v2 (D9): HTML/JS gerados pelo TypeDoc (`npm run docs:build`).
      // Artefato de documentação, não código-fonte — nunca entra no lint.
      'docs/api/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // Complexidade ciclomática (Issue #71 / Fase 6) — gate INCREMENTAL:
      // `warn` global (não quebra o CI; sinaliza onde refatorar) e `error` nos
      // arquivos críticos (rotas e services da API) num limite mais alto, para
      // travar regressão sem exigir refatoração imediata. Regra core `complexity`
      // (sem plugin novo, sem dependência extra).
      complexity: ['warn', 15],
    },
  },
  {
    // Arquivos críticos (superfície HTTP + regras de domínio): teto em `error`.
    files: ['apps/api/src/routes/**/*.ts', 'apps/api/src/services/**/*.ts'],
    rules: {
      complexity: ['error', 20],
    },
  },
);
