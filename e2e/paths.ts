/**
 * Caminhos e credenciais sintéticas do ambiente E2E (Issue #53).
 *
 * REGRA DE OURO (LGPD): nada aqui é dado pessoal real. Todos os colaboradores
 * do ambiente de teste são fictícios e o banco é recriado a cada execução.
 */
import { resolve } from 'node:path';

const repoRoot = process.cwd();

/** Raiz dos artefatos efêmeros do E2E (gitignored). Recriada pelo globalSetup. */
export const E2E_ROOT = resolve(repoRoot, 'e2e', '.artifacts');

/** SQLite do CMS usado pelos testes (separado de `apps/api/data/cms-dev.db`). */
export const E2E_DB_PATH = resolve(E2E_ROOT, 'cms-e2e.db');

/** Diretório de mídia dedicado (nenhum upload no fluxo atual, mas o boot exige um). */
export const E2E_MEDIA_DIR = resolve(E2E_ROOT, 'uploads');

/** Clone local do "site" usado pelo SiteRepoService (equivalente a /workspace/site). */
export const E2E_SITE_REPO_PATH = resolve(E2E_ROOT, 'site-clone');

/** Repositório bare que faz o papel de `origin` (nunca é github.com). */
export const E2E_SITE_REMOTE_PATH = resolve(E2E_ROOT, 'site-remote.git');

/** Repositório-semente (conteúdo mínimo do site) antes de virar o bare remoto. */
export const E2E_SITE_SEED_PATH = resolve(E2E_ROOT, 'site-seed');

export const API_PORT = 3000;
export const WEB_PORT = 5173;
export const WEB_BASE_URL = `http://localhost:${WEB_PORT}`;

/** Segredo HMAC sintético do webhook do GitHub (só existe neste ambiente). */
export const E2E_WEBHOOK_SECRET = 'e2e-webhook-secret-not-a-real-github-secret';

/**
 * Colaboradores fictícios. O webmaster é semeado no boot
 * (`INITIAL_WEBMASTER_EMAIL`); escritor e revisor são criados via API no setup.
 */
export const E2E_WEBMASTER = {
  email: 'qa.webmaster@estudemarxismo.test',
  name: 'QA Webmaster E2E',
} as const;

export const E2E_WRITER = {
  email: 'qa.escritor@estudemarxismo.test',
  name: 'QA Escritor E2E',
  role: 'escritor',
} as const;

export const E2E_REVIEWER = {
  email: 'qa.revisor@estudemarxismo.test',
  name: 'QA Revisor E2E',
  role: 'revisor',
} as const;

/** Ambiente da API quando sobe em modo E2E (nenhuma variável aponta para o GitHub). */
export function e2eApiEnv(): Record<string, string> {
  return {
    NODE_ENV: 'development',
    PORT: String(API_PORT),
    // Login dev habilitado (liberado só fora de produção pelo boot-guard).
    DEV_AUTH_EMAIL: E2E_WEBMASTER.email,
    INITIAL_WEBMASTER_EMAIL: E2E_WEBMASTER.email,
    DATABASE_PATH: E2E_DB_PATH,
    MEDIA_STORAGE_DIR: E2E_MEDIA_DIR,
    SITE_REPO_PATH: E2E_SITE_REPO_PATH,
    // Remoto = repositório bare local descartável (nunca github.com).
    SITE_REPO_REMOTE: E2E_SITE_REMOTE_PATH,
    // Sem toolchain do Astro neste ambiente: o gate é outro (build/lint na CI).
    RUN_ASTRO_CHECK: 'false',
    // Stub do GitHub App (nenhum PR real é aberto).
    E2E_MOCK_GITHUB: '1',
    GITHUB_WEBHOOK_SECRET: E2E_WEBHOOK_SECRET,
  };
}
