import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['apps/**/tests/**/*.test.{ts,tsx}'],
    // Defaults do Testing Library (1000 ms) estouram sob o paralelismo default
    // quando o caso depende de chunk lazy (`findBy*`/`waitFor`). O setup eleva o
    // `asyncUtilTimeout` para 5 s em ambiente jsdom; falha real continua falhando.
    setupFiles: ['apps/web/tests/setup.ts'],
    // Orçamento de tempo: sob a suíte completa (22 arquivos em paralelo) os casos
    // que fazem I/O pesado (worktree/commit/clone Git no publish, render do
    // Estúdio Modular) passam isolados em <5s, mas cruzam o default de 5000ms
    // sob carga — e o cleanup de temp do Windows então colhe EPERM em cascata.
    // 15s (~3x de headroom) mantém o sinal de regressão real sem os flakes de
    // ambiente. Casos individuais ainda podem apertar com `it(..., timeout)`.
    testTimeout: 15_000,
    // Fase 4.6 (#56): a API passou a emitir uma linha JSON por request. No suite
    // completo isso somava ~220 linhas de ruído sobre ~30 de resultado. O default
    // `error` mantém visíveis as falhas de servidor (e os testes que querem
    // inspecionar o log injetam o próprio `sink`); para ver tudo:
    //   LOG_LEVEL=debug npm test
    env: { LOG_LEVEL: process.env.LOG_LEVEL ?? 'error' },
    coverage: {
      // Issue #55 (Fase 4.5): coverage gate. Provider v8 (nativo do Vitest,
      // mesma major da suíte — `@vitest/coverage-v8` pinado em 4.1.12), com
      // `text-summary` no log e `lcov` para o artifact da CI.
      provider: 'v8',
      reporter: ['text-summary', 'lcov'],
      reportsDirectory: 'coverage',
      // Cobertura só do código de produção (apps/*/src); os testes vivem em
      // `apps/*/tests` e ficam fora do include por construção. Nada de `dist/`.
      include: ['apps/*/src/**/*.{ts,tsx}'],
      exclude: [
        'apps/*/src/**/*.d.ts',
        'apps/*/src/**/*.test.{ts,tsx}',
        // Stub exclusivo do E2E (nunca roda em produção): mock explícito, fora.
        'apps/api/src/git/e2e-mock-github.ts',
      ],
      // Thresholds no nível MEDIDO arredondado para baixo (metodologia da issue
      // #55): o gate nasce verde e passa a travar regressão a partir do baseline
      // real. Números medidos em 16/12/2026 (sem thresholds, include apps/*/src):
      //   statements 72.77% · branches 61.97% · functions 66.95% · lines 75.25%
      // → floor: statements 72 · branches 61 · functions 66 · lines 75.
      // Documentado em `docs/arquitetura-cms.md` (§ Política de cobertura, #55).
      thresholds: {
        statements: 72,
        branches: 61,
        functions: 66,
        lines: 75,
      },
    },
  },
});
