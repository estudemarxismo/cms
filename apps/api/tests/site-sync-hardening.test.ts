// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { resolveSyncOnBoot, runBootSync, warmSiteDeps } from '../src/boot/sync-on-boot.js';
import { createDatabase } from '../src/db/client.js';
import { SiteRepoService } from '../src/git/site-repo.js';
import { createLogger, type Logger } from '../src/observability/logger.js';
import { TEST_EMAILS } from './factories/index.js';

/** AUTH-OUT: a saída exata do git (com GIT_TERMINAL_PROMPT=0) quando não há token. */
const AUTH_ERROR_MESSAGE =
  "fatal: could not read Username for 'https://github.com': terminal prompts disabled";

/** Logger com sink capturado, para inspecionar as linhas emitidas. */
function capturingLogger(): { logger: Logger; lines: Array<Record<string, unknown>> } {
  const lines: Array<Record<string, unknown>> = [];
  const logger = createLogger({
    level: 'debug',
    sink: (line) => lines.push(JSON.parse(line) as Record<string, unknown>),
  });
  return { logger, lines };
}

/**
 * App de teste com `siteRepo` stubado e autenticação via verificador (token = e-mail),
 * sem tocar a rede. O webmaster inicial é semeado em `:memory:`.
 */
function createSyncApp(siteRepo: unknown, logger: Logger) {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: TEST_EMAILS.webmaster,
    initialWebmasterName: 'Pedro Webmaster',
  });
  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token, sub: token }),
    siteRepo: siteRepo as SiteRepoService,
    logger,
  });
  return { app, close };
}

const request = (app: ReturnType<typeof createSyncApp>['app'], path: string, method = 'GET') =>
  app.request(path, {
    method,
    headers: { 'Cf-Access-Jwt-Assertion': TEST_EMAILS.webmaster },
  });

describe('Hardening do sync do site (incidente 16/12)', () => {
  describe('POST /api/site/sync — erro mapeado em 502', () => {
    it('falha de credencial → 502 SYNC_FAILED com mensagem acionável e SEM vazar a stack', async () => {
      const { logger, lines } = capturingLogger();
      const siteRepo = {
        repoPath: join(tmpdir(), 'cms-unused'),
        sync: vi.fn().mockRejectedValue(new Error(AUTH_ERROR_MESSAGE)),
      };
      const { app, close } = createSyncApp(siteRepo, logger);
      try {
        const res = await request(app, '/api/site/sync', 'POST');
        expect(res.status).toBe(502);
        const body = (await res.json()) as Record<string, unknown>;
        expect(body.error).toBe('SYNC_FAILED');
        expect(String(body.message)).toContain('Verifique credenciais do GitHub App');
        // Nada de stack/detalhe cru do git na resposta.
        expect(body).not.toHaveProperty('stack');
        expect(body).not.toHaveProperty('detail');
        expect(JSON.stringify(body)).not.toContain('terminal prompts disabled');
        // A stack completa vai só para o log, correlacionada pelo reqId.
        const syncLog = lines.find((line) => line.msg === 'site.sync.failed');
        expect(syncLog).toBeDefined();
        expect(syncLog).toHaveProperty('stack');
        expect(typeof (syncLog as { reqId?: unknown }).reqId).toBe('string');
      } finally {
        close();
      }
    });

    it('falha genérica (não-auth) → 502 SYNC_FAILED com a mensagem genérica', async () => {
      const { logger } = capturingLogger();
      const siteRepo = {
        repoPath: join(tmpdir(), 'cms-unused'),
        sync: vi.fn().mockRejectedValue(new Error('boom: disco cheio')),
      };
      const { app, close } = createSyncApp(siteRepo, logger);
      try {
        const res = await request(app, '/api/site/sync', 'POST');
        expect(res.status).toBe(502);
        const body = (await res.json()) as Record<string, unknown>;
        expect(body.error).toBe('SYNC_FAILED');
        expect(String(body.message)).toContain('Tente novamente');
        expect(String(body.message)).not.toContain('credenciais do GitHub App');
      } finally {
        close();
      }
    });
  });

  describe('GET /api/site/content/:type — estado "nunca sincronizado"', () => {
    const created: string[] = [];

    afterEach(() => {
      for (const dir of created.splice(0)) rmSync(dir, { recursive: true, force: true });
    });

    it('sem clone (.git ausente) → 200 { items: [], synced: false }', async () => {
      const repoPath = mkdtempSync(join(tmpdir(), 'cms-noclone-'));
      created.push(repoPath);
      const siteRepo = new SiteRepoService({ repoPath, remoteUrl: 'https://example.invalid/site.git' });
      const { logger } = capturingLogger();
      const { app, close } = createSyncApp(siteRepo, logger);
      try {
        const res = await request(app, '/api/site/content/textos');
        expect(res.status).toBe(200);
        const body = (await res.json()) as { items: unknown[]; synced: boolean };
        expect(body.items).toEqual([]);
        expect(body.synced).toBe(false);
      } finally {
        close();
      }
    });

    it('com clone (.git presente) → 200 { items: [...], synced: true }', async () => {
      const repoPath = mkdtempSync(join(tmpdir(), 'cms-clone-'));
      created.push(repoPath);
      // `hasClone` só checa a existência de `.git`; `listContent` lê os arquivos.
      mkdirSync(join(repoPath, '.git'), { recursive: true });
      const collectionDir = join(repoPath, 'src', 'content', 'textos', 'pt-br');
      mkdirSync(collectionDir, { recursive: true });
      writeFileSync(
        join(collectionDir, 'manifesto.mdx'),
        '---\ntitulo: Manifesto\n---\n\nCorpo.\n',
        'utf-8',
      );

      const siteRepo = new SiteRepoService({ repoPath, remoteUrl: 'https://example.invalid/site.git' });
      const { logger } = capturingLogger();
      const { app, close } = createSyncApp(siteRepo, logger);
      try {
        const res = await request(app, '/api/site/content/textos');
        expect(res.status).toBe(200);
        const body = (await res.json()) as { items: { slug: string }[]; synced: boolean };
        expect(body.synced).toBe(true);
        expect(body.items).toHaveLength(1);
        expect(body.items[0].slug).toBe('manifesto');
      } finally {
        close();
      }
    });
  });

  describe('Boot-sync — decisão e execução best-effort (sem rede)', () => {
    it('resolveSyncOnBoot: liga só com as duas envs e nunca com SYNC_ON_BOOT=false', () => {
      expect(
        resolveSyncOnBoot({
          SITE_REPO_PATH: '/workspace/site',
          SITE_REPO_REMOTE: 'https://github.com/estudemarxismo/site.git',
        }),
      ).toBe(true);
      expect(
        resolveSyncOnBoot({
          SYNC_ON_BOOT: 'false',
          SITE_REPO_PATH: '/workspace/site',
          SITE_REPO_REMOTE: 'https://github.com/estudemarxismo/site.git',
        }),
      ).toBe(false);
      expect(resolveSyncOnBoot({ SITE_REPO_REMOTE: 'https://x/y.git' })).toBe(false);
      expect(resolveSyncOnBoot({ SITE_REPO_PATH: '/workspace/site' })).toBe(false);
      expect(resolveSyncOnBoot({})).toBe(false);
    });

    it('runBootSync: sucesso → logger.info e resultado ok', async () => {
      const { logger, lines } = capturingLogger();
      const sync = vi.fn().mockResolvedValue({ headSha: 'a'.repeat(40) });
      const result = await runBootSync({ siteRepo: { sync }, logger });
      expect(sync).toHaveBeenCalledOnce();
      expect(result).toEqual({ ok: true, headSha: 'a'.repeat(40) });
      expect(lines.some((line) => line.msg === 'site.sync.boot_ok')).toBe(true);
    });

    it('runBootSync: falha → NÃO lança, loga warn com o motivo', async () => {
      const { logger, lines } = capturingLogger();
      const sync = vi.fn().mockRejectedValue(new Error(AUTH_ERROR_MESSAGE));
      const result = await runBootSync({ siteRepo: { sync }, logger });
      expect(result.ok).toBe(false);
      expect(result.reason).toContain('could not read Username');
      const warnLog = lines.find((line) => line.msg === 'site.sync.boot_failed');
      expect(warnLog).toBeDefined();
      expect(warnLog?.level).toBe('warn');
    });
  });

  describe('Warm das deps do site — log honesto (Fix P0b-follow)', () => {
    it('deps em cache (npm ci pulado) → warm_skipped {installed:true, credentialExercised:false} — nunca warm_ok', async () => {
      const { logger, lines } = capturingLogger();
      const ensureRuntimeDeps = vi
        .fn()
        .mockResolvedValue({ installed: true, credentialExercised: false });
      const result = await warmSiteDeps({ siteRepo: { ensureRuntimeDeps }, logger });

      expect(result).toEqual({ ok: true, installed: true, credentialExercised: false });
      const skipped = lines.find((line) => line.msg === 'site.deps.warm_skipped');
      expect(skipped).toBeDefined();
      expect(skipped?.installed).toBe(true);
      expect(skipped?.credentialExercised).toBe(false);
      // O log antigo fingia sucesso do caminho de credencial — não pode aparecer.
      expect(lines.some((line) => line.msg === 'site.deps.warm_ok')).toBe(false);
    });

    it('npm ci rodou (credencial exercida) → warm_ok {installed:true, credentialExercised:true}', async () => {
      const { logger, lines } = capturingLogger();
      const ensureRuntimeDeps = vi
        .fn()
        .mockResolvedValue({ installed: true, credentialExercised: true });
      const result = await warmSiteDeps({ siteRepo: { ensureRuntimeDeps }, logger });

      expect(result).toEqual({ ok: true, installed: true, credentialExercised: true });
      const ok = lines.find((line) => line.msg === 'site.deps.warm_ok');
      expect(ok).toBeDefined();
      expect(ok?.installed).toBe(true);
      expect(ok?.credentialExercised).toBe(true);
      expect(lines.some((line) => line.msg === 'site.deps.warm_skipped')).toBe(false);
    });

    it('falha (ex.: sem credencial no boot) → NÃO lança, loga warn com o motivo', async () => {
      const { logger, lines } = capturingLogger();
      const ensureRuntimeDeps = vi.fn().mockRejectedValue(new Error('sem NODE_AUTH_TOKEN'));
      const result = await warmSiteDeps({ siteRepo: { ensureRuntimeDeps }, logger });

      expect(result.ok).toBe(false);
      expect(result.reason).toContain('NODE_AUTH_TOKEN');
      const warnLog = lines.find((line) => line.msg === 'site.deps.warm_failed');
      expect(warnLog).toBeDefined();
      expect(warnLog?.level).toBe('warn');
    });
  });
});
