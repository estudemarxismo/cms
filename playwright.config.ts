/**
 * Configuração Playwright E2E do CMS (Issue #53).
 *
 * Sobe DOIS servidores:
 *  1. API  (`apps/api`, tsx) na porta 3000, em modo dev com `DEV_AUTH_EMAIL`,
 *     banco SQLite descartável, motor Git apontando para um bare repo LOCAL e
 *     `E2E_MOCK_GITHUB=1` (stub do GitHub App — nenhum PR real);
 *  2. Web  (`apps/web`, Vite) na porta 5173, que faz proxy de `/api` para a API.
 *
 * A preparação é feita por `e2e/global-setup.ts`. Nenhum dado pessoal real e
 * nenhuma credencial do GitHub participam da execução.
 */
import { defineConfig, devices } from '@playwright/test';
import { API_PORT, WEB_BASE_URL, WEB_PORT, e2eApiEnv } from './e2e/paths';

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.ts$/,
  // O fluxo editorial é sequencial e compartilha estado (rascunho → revisão → PR).
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  outputDir: 'test-results',
  use: {
    baseURL: WEB_BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    navigationTimeout: 60_000,
    actionTimeout: 20_000,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      // 1) recria o ambiente descartável (banco, bare repo local, clone do site)
      // 2) sobe a API com `tsx` direto (sem `watch`)
      command: 'npx tsx e2e/prepare-env.ts && npx tsx apps/api/src/index.ts',
      url: `http://localhost:${API_PORT}/api/health`,
      timeout: 180_000,
      reuseExistingServer: false,
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...(process.env as Record<string, string>), ...e2eApiEnv() },
    },
    {
      command: `npm run dev --workspace @estudemarxismo/web -- --port ${WEB_PORT} --strictPort`,
      url: WEB_BASE_URL,
      timeout: 180_000,
      reuseExistingServer: false,
      stdout: 'pipe',
      stderr: 'pipe',
    },
  ],
});
