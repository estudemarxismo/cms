import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { createCloudflareAccessVerifier } from './auth/cloudflare-access.js';
import { resolveSyncOnBoot, runBootSync, warmSiteDeps } from './boot/sync-on-boot.js';
import { enforceProductionBoot, isE2EMockGithubActive } from './config/boot-guard.js';
import { createDatabase } from './db/client.js';
import { createE2EMockGitHubClient } from './git/e2e-mock-github.js';
import { createGitHubAppClient, createPackagesTokenProvider } from './git/github-app.js';
import { SiteRepoService, resolveAstroCheckTimeoutMs, resolveSiteDepsCacheDir } from './git/site-repo.js';
import { createAlertSink, resolveAlertMinIntervalMs } from './observability/alert.js';
import { createLogger } from './observability/logger.js';

const apiPackageDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const invokeCwd = process.env.INIT_CWD?.trim() || process.cwd();

function resolveRuntimePath(rawPath: string): string {
  if (rawPath === ':memory:') return ':memory:';
  if (isAbsolute(rawPath)) return resolve(rawPath);
  const fromInvokeCwd = resolve(invokeCwd, rawPath);
  const fromApiDir = resolve(apiPackageDir, rawPath);
  if (existsSync(fromInvokeCwd)) return fromInvokeCwd;
  if (existsSync(fromApiDir)) return fromApiDir;
  return fromInvokeCwd;
}

const port = Number(process.env.PORT ?? 3000);
const nodeEnv = process.env.NODE_ENV ?? 'development';
// Log estruturado (Fase 4.6 / #56): JSON em stdout/stderr, nível via `LOG_LEVEL`.
const logger = createLogger({ level: process.env.LOG_LEVEL });
const rawDbPath =
  process.env.DATABASE_PATH?.trim() ||
  (nodeEnv === 'production' ? '/data/cms.db' : join(apiPackageDir, 'data', 'cms-dev.db'));
const resolvedDbPath = resolveRuntimePath(rawDbPath);
const mediaDir = process.env.MEDIA_STORAGE_DIR?.trim()
  ? resolveRuntimePath(process.env.MEDIA_STORAGE_DIR.trim())
  : resolvedDbPath === ':memory:'
    ? join(apiPackageDir, 'data', 'uploads')
    : join(dirname(resolvedDbPath), 'uploads');
const siteRepoPath = process.env.SITE_REPO_PATH?.trim()
  ? resolveRuntimePath(process.env.SITE_REPO_PATH.trim())
  : '/workspace/site';
const siteRepoRemote =
  process.env.SITE_REPO_REMOTE ?? 'https://github.com/estudemarxismo/site.git';
const teamDomain = process.env.CF_ACCESS_TEAM_DOMAIN?.trim();
const aud = process.env.CF_ACCESS_AUD?.trim();
const githubAppId = process.env.GITHUB_APP_ID?.trim();
const githubInstallationId = process.env.GITHUB_APP_INSTALLATION_ID?.trim();
const githubPrivateKeyBase64 = process.env.GITHUB_APP_PRIVATE_KEY_BASE64?.trim();

// Guard de boot (issue #46): não subir produção com o login dev habilitado.
// Guard de boot (issue #53): nem com o stub de GitHub do E2E ligado.
enforceProductionBoot({
  nodeEnv,
  devAuthEmail: process.env.DEV_AUTH_EMAIL,
  e2eMockGithub: process.env.E2E_MOCK_GITHUB,
});

const { db, migrationResult } = createDatabase(resolvedDbPath, {
  initialWebmasterEmail: process.env.INITIAL_WEBMASTER_EMAIL,
});

const verifier =
  teamDomain && aud ? createCloudflareAccessVerifier({ teamDomain, aud }) : undefined;

// Issue #53 (E2E): com `E2E_MOCK_GITHUB=1` o cliente do GitHub App é substituído
// por um stub sem rede. O guard de boot acima já recusa esse modo em produção.
const e2eMockGithub = isE2EMockGithubActive(process.env.E2E_MOCK_GITHUB);

// Repositório do site onde o publicador abre PRs (fonte ÚNICA do escopo): o cliente
// do GitHub App e o webhook (achado A4) leem daqui — nada de `owner/repo` duplicado.
const githubOwner = 'estudemarxismo';
const githubRepo = 'site';
const githubRepository = `${githubOwner}/${githubRepo}`;

const githubClient = e2eMockGithub
  ? createE2EMockGitHubClient()
  : githubAppId && githubInstallationId && githubPrivateKeyBase64
    ? createGitHubAppClient({
        appId: githubAppId,
        installationId: githubInstallationId,
        privateKeyBase64: githubPrivateKeyBase64,
        owner: githubOwner,
        repo: githubRepo,
      })
    : undefined;

if (e2eMockGithub) {
  logger.warn('e2e_mock_github.enabled', {
    detail: 'GitHub App substituído por stub (nenhum PR real será aberto).',
  });
}

const siteRepo = new SiteRepoService({
  repoPath: siteRepoPath,
  remoteUrl: siteRepoRemote,
  getAuthToken: githubClient ? () => githubClient.getInstallationToken() : undefined,
  // Fix P0b de 17/12 (+ follow-up de classificação): o `npm ci` do clone do site
  // instala o pacote privado `@estudemarxismo/shared` (GitHub Packages) e precisa de
  // `NODE_AUTH_TOKEN`. O `SiteRepoService` prioriza `process.env.NODE_AUTH_TOKEN` (PAT
  // classic com `read:packages` — o ÚNICO caminho aceito pelo npm). O provider abaixo
  // minta um token do App com `packages: read` como tentativa: o GitHub Packages npm
  // recusa installation tokens (403), e essa falha é classificada como credencial →
  // 503 acionável com o hint do PAT. O token do App continua valendo para a API do
  // GitHub (clone/PR).
  registryTokenProvider:
    githubAppId && githubInstallationId && githubPrivateKeyBase64
      ? createPackagesTokenProvider({
          appId: githubAppId,
          installationId: githubInstallationId,
          privateKeyBase64: githubPrivateKeyBase64,
        })
      : undefined,
  logger: logger.child({ component: 'site-repo' }),
  astroCheckTimeoutMs: resolveAstroCheckTimeoutMs(),
  // Cache de deps do site keyed pelo hash do `package-lock.json`, fora do clone
  // (default: irmão do clone). Aponte `SITE_DEPS_CACHE_DIR` para um volume
  // persistente no container (ex.: `/data/site-deps`).
  siteDepsCacheDir: resolveSiteDepsCacheDir(siteRepoPath),
});

// Etapa 0.10 (#45)/Fix 17-12: `astro check` LIGADO por padrão. Desligado apenas
// com RUN_ASTRO_CHECK=false (ex.: ambiente sem a toolchain do site).
const runAstroCheckEnabled = process.env.RUN_ASTRO_CHECK !== 'false';

// Boot-sync best-effort (hardening do incidente de 16/12): com o clone persistente
// (volume `site_repo`) o catálogo já nasce sincronizado após um deploy. Roda em
// background — o bind da porta não espera por ele — e uma falha (ex.: credenciais
// do GitHub App ausentes) apenas loga `warn`; o servidor sobe normal e a UI mostra
// o estado "nunca sincronizado". Desligue com `SYNC_ON_BOOT=false`.
if (
  resolveSyncOnBoot({
    SYNC_ON_BOOT: process.env.SYNC_ON_BOOT,
    SITE_REPO_PATH: process.env.SITE_REPO_PATH,
    SITE_REPO_REMOTE: process.env.SITE_REPO_REMOTE,
  })
) {
  void runBootSync({ siteRepo, logger: logger.child({ component: 'site-sync' }) }).then((result) => {
    // Fix 17-12: após sincronizar o clone, pré-instala as deps do site em background
    // para que o primeiro publish não pague o `npm ci` inteiro dentro do HTTP.
    if (result.ok && runAstroCheckEnabled) {
      void warmSiteDeps({ siteRepo, logger: logger.child({ component: 'site-deps' }) });
    }
  });
} else {
  logger.info('site.sync.boot_skipped', {
    syncOnBoot: process.env.SYNC_ON_BOOT ?? null,
    hasRepoPath: Boolean(process.env.SITE_REPO_PATH?.trim()),
    hasRemote: Boolean(process.env.SITE_REPO_REMOTE?.trim()),
  });
}

// Fase 4.9 (#59) — egress de alertas. Sem `ALERT_WEBHOOK_URL` o sink é no-op
// silencioso (o CMS funciona normalmente); com ele, 5xx / astro_check / env
// quebrado passam a notificar o canal do dono (Telegram via bot, ou webhook).
const alertSink = createAlertSink({
  url: process.env.ALERT_WEBHOOK_URL,
  chatId: process.env.ALERT_TELEGRAM_CHAT_ID,
  minIntervalMs: resolveAlertMinIntervalMs(process.env.ALERT_MIN_INTERVAL_MS),
  logger: logger.child({ component: 'alert' }),
});

const app = createApp({
  db,
  verifier,
  nodeEnv,
  devAuthEmail: process.env.DEV_AUTH_EMAIL,
  siteRepo,
  githubClient,
  githubRepository,
  // Etapa 0.10 (#45): `astro check` LIGADO por padrão. Desligue explicitamente com
  // RUN_ASTRO_CHECK=false (ex.: ambiente de desenvolvimento sem toolchain do site).
  runAstroCheck: runAstroCheckEnabled,
  githubWebhookSecret: process.env.GITHUB_WEBHOOK_SECRET,
  mediaDir,
  logger,
  alertSink,
});

serve({ fetch: app.fetch, port }, (info) => {
  logger.info('server.listening', { url: `http://0.0.0.0:${info.port}`, nodeEnv });
  logger.info('database.ready', {
    path: resolvedDbPath,
    migratedFromLegacy: migrationResult.migratedFromLegacy,
    appliedMigrations: migrationResult.appliedVersions,
  });
  logger.info('alert.channel', {
    enabled: alertSink.enabled,
    channel: alertSink.enabled
      ? process.env.ALERT_TELEGRAM_CHAT_ID?.trim()
        ? 'telegram'
        : 'webhook'
      : 'disabled',
  });
});
