/**
 * Fase 4.6 (#56) — healthcheck profundo.
 *
 * O `/api/health` deixou de ser raso porque o `docker-compose.yml` (#46) usa
 * `depends_on: cms: condition: service_healthy`: um health que sempre diz "ok"
 * libera o `cloudflared` mesmo com o SQLite inacessível. Aqui provamos que o
 * endpoint (a) responde 200 só quando os checks críticos passam, (b) responde 503
 * e `status: 'degraded'` quando um deles falha, (c) reporta `repo` sem derrubar o
 * health (o clone é criado sob demanda) e (d) mantém o contrato antigo
 * (`ApiHealthSchema` do `@estudemarxismo/shared`) para o cliente web.
 */
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ApiHealthSchema } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { ALL_MIGRATIONS } from '../src/db/migrations/runner.js';
import type { DeepHealthReport } from '../src/health.js';
import type { SiteRepoService } from '../src/git/site-repo.js';
import { createLogger } from '../src/observability/logger.js';

/** Logger que descarta a saída: os 503 esperados não poluem o relatório de testes. */
const quietLogger = () => createLogger({ sink: () => {} });

function quietApp(options: Parameters<typeof createApp>[0] = {}) {
  return createApp({ logger: quietLogger(), ...options });
}

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function newTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function fetchHealth(app: ReturnType<typeof createApp>) {
  const res = await app.request('/api/health');
  return { res, body: (await res.json()) as DeepHealthReport };
}

/** Coleta toda string de um payload JSON aninhado (varredura de vazamento). */
function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((item) => collectStrings(item, out));
  else if (value && typeof value === 'object') {
    Object.values(value).forEach((item) => collectStrings(item, out));
  }
  return out;
}

/** `siteRepo` só é lido para o check informativo de clone. */
function fakeSiteRepo(repoPath: string): SiteRepoService {
  return { repoPath } as unknown as SiteRepoService;
}

describe('Fase 4.6 (#56) — /api/health profundo', () => {
  it('responde 200 com todos os checks verdes num banco em memória', async () => {
    const app = quietApp();
    const { res, body } = await fetchHealth(app);

    expect(res.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(body.service).toBe('estudemarxismo-cms');
    expect(typeof body.timestamp).toBe('string');

    expect(body.checks.db).toMatchObject({ ok: true, critical: true, engine: 'sqlite' });
    // `:memory:` reporta journal_mode=memory — não é degradação.
    expect(body.checks.wal).toMatchObject({ ok: true, critical: true, inMemory: true });
    expect(body.checks.migrations).toMatchObject({
      ok: true,
      critical: true,
      lastApplied: ALL_MIGRATIONS[ALL_MIGRATIONS.length - 1].version,
      applied: ALL_MIGRATIONS.length,
      expected: ALL_MIGRATIONS.length,
      pending: [],
    });
    // Sem `siteRepo` configurado o check é informativo e não derruba o health.
    expect(body.checks.repo).toMatchObject({ ok: true, critical: false, configured: false });
    // A5 (t_6f88eba1): o endpoint é PÚBLICO — o caminho do clone não sai no payload.
    expect(body.checks.repo).not.toHaveProperty('path');
  });

  it('mantém o contrato antigo (`ApiHealthSchema`) consumido pelo app web', async () => {
    const { res, body } = await fetchHealth(quietApp());

    expect(res.status).toBe(200);
    expect(ApiHealthSchema.parse(body).status).toBe('ok');
  });

  it('responde 503 `degraded` quando o SQLite está inacessível', async () => {
    const ctx = createDatabase(join(newTempDir('cms-health-db-'), 'cms.db'));
    const app = quietApp({ db: ctx.db });
    ctx.close();

    const { res, body } = await fetchHealth(app);

    expect(res.status).toBe(503);
    expect(body.status).toBe('degraded');
    expect(body.checks.db.ok).toBe(false);
    expect(body.checks.db.detail).toBeTruthy();
    expect(body.checks.migrations.ok).toBe(false);
  });

  it('responde 503 `degraded` quando há migração pendente', async () => {
    const ctx = createDatabase(join(newTempDir('cms-health-mig-'), 'cms.db'));
    try {
      // Simula um banco que não recebeu as últimas migrações.
      ctx.sqlite.exec(`DELETE FROM schema_migrations WHERE version IN ('0010', '0011', '0012', '0013', '0014');`);
      const app = quietApp({ db: ctx.db });

      const { res, body } = await fetchHealth(app);

      expect(res.status).toBe(503);
      expect(body.status).toBe('degraded');
      expect(body.checks.db.ok).toBe(true);
      expect(body.checks.migrations).toMatchObject({
        ok: false,
        pending: ['0010', '0011', '0012', '0013', '0014'],
        lastApplied: '0009',
      });
    } finally {
      ctx.close();
    }
  });

  it('responde 503 `degraded` quando o journal_mode não é WAL num banco em arquivo', async () => {
    const ctx = createDatabase(join(newTempDir('cms-health-wal-'), 'cms.db'));
    try {
      ctx.sqlite.exec('PRAGMA journal_mode = delete;');
      const app = quietApp({ db: ctx.db });

      const { res, body } = await fetchHealth(app);

      expect(res.status).toBe(503);
      expect(body.checks.wal).toMatchObject({ ok: false, inMemory: false, journalMode: 'delete' });
    } finally {
      ctx.close();
    }
  });

  it('reporta o clone do site como informativo (não derruba o health)', async () => {
    const repoDir = newTempDir('cms-health-repo-');

    const withoutClone = createDatabase(join(newTempDir('cms-health-repo-db-'), 'cms.db'));
    try {
      const app = quietApp({ db: withoutClone.db, siteRepo: fakeSiteRepo(repoDir) });
      const { res, body } = await fetchHealth(app);

      expect(res.status).toBe(200);
      expect(body.status).toBe('ok');
      expect(body.checks.repo).toMatchObject({
        ok: false,
        critical: false,
        configured: true,
        cloneExists: false,
      });
      // A5 (t_6f88eba1): caminho do clone é layout interno — fora do payload público.
      expect(body.checks.repo).not.toHaveProperty('path');
    } finally {
      withoutClone.close();
    }

    // Com o clone presente o check fica verde.
    mkdirSync(join(repoDir, '.git'), { recursive: true });
    const withClone = createDatabase(join(newTempDir('cms-health-repo-db2-'), 'cms.db'));
    try {
      const app = quietApp({ db: withClone.db, siteRepo: fakeSiteRepo(repoDir) });
      const { res, body } = await fetchHealth(app);

      expect(res.status).toBe(200);
      expect(body.checks.repo).toMatchObject({ ok: true, cloneExists: true });
    } finally {
      withClone.close();
    }
  });

  it('não vaza o caminho interno do clone em campo algum do payload público (A5 · t_6f88eba1)', async () => {
    const repoDir = newTempDir('cms-health-secret-clone-');
    mkdirSync(join(repoDir, '.git'), { recursive: true });
    const ctx = createDatabase(join(newTempDir('cms-health-secret-db-'), 'cms.db'));
    try {
      const app = quietApp({ db: ctx.db, siteRepo: fakeSiteRepo(repoDir) });
      const raw = await app.request('/api/health').then(async (res) => ({
        status: res.status,
        text: await res.text(),
      }));
      const body = JSON.parse(raw.text) as DeepHealthReport;

      expect(raw.status).toBe(200);
      expect(body.checks.repo).not.toHaveProperty('path');
      // Defesa em profundidade: nenhuma string do relatório pode conter o diretório
      // do clone — um campo novo (ex.: `rootPath`) que echoasse o path falha aqui.
      // Compara-se o nome do diretório, não o path inteiro: JSON escapa `\` e a
      // comparação bruta do caminho do Windows daria falso negativo.
      const leaked = collectStrings(body).filter((text) => text.includes(basename(repoDir)));
      expect(leaked).toEqual([]);
      // O diagnóstico operacional útil continua exposto (sem caminho).
      expect(body.checks.repo).toMatchObject({ ok: true, configured: true, cloneExists: true });
    } finally {
      ctx.close();
    }
  });

  it('devolve o `X-Request-Id` também no healthcheck', async () => {
    const res = await quietApp().request('/api/health');
    expect(res.headers.get('X-Request-Id')).toMatch(/^[0-9a-f-]{36}$/);
  });
});
