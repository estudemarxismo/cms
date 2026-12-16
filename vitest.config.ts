import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['apps/**/tests/**/*.test.{ts,tsx}'],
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
  },
});
