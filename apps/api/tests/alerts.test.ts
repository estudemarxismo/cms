/**
 * Fase 4.9 (#59) — alertas operacionais.
 *
 * Cobre o contrato do card:
 *  - `createAlertSink` monta o payload e faz POST best-effort (1 retry, timeout curto);
 *  - **dispara** em 5xx (boundary) e em `astro_check_failed` (publish);
 *  - **não dispara** em 4xx de validação;
 *  - **dedupe** por `code`+`entityId` suprime repetição dentro do cooldown;
 *  - **falha de POST não propaga** nem afeta a resposta HTTP;
 *  - sem `ALERT_WEBHOOK_URL` é no-op silencioso (`enabled=false`).
 */
import { describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { createApp } from '../src/app.js';
import { createAuthMiddleware } from '../src/auth/middleware.js';
import { createDatabase, type DatabaseContext } from '../src/db/client.js';
import { auditLogs } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import { AstroCheckError, type SiteRepoService } from '../src/git/site-repo.js';
import { ContentValidationError } from '../src/git/serializer.js';
import {
  ALERT_SERVICE,
  createAlertSink,
  DEFAULT_ALERT_MIN_INTERVAL_MS,
  resolveAlertMinIntervalMs,
  type AlertEvent,
  type AlertSink,
} from '../src/observability/alert.js';
import { createErrorHandler } from '../src/observability/errors.js';
import { createLogger, type Logger } from '../src/observability/logger.js';
import { createRequestObservability } from '../src/observability/middleware.js';
import type { AppEnv } from '../src/types.js';

const WEBMASTER_EMAIL = 'webmaster@estudemarxismo.test';

type LogLine = Record<string, unknown>;

function createCaptureLogger(level = 'debug'): { logger: Logger; lines: LogLine[] } {
  const lines: LogLine[] = [];
  const logger = createLogger({
    level,
    sink: (line) => lines.push(JSON.parse(line) as LogLine),
  });
  return { logger, lines };
}

function okResponse(): Response {
  return { ok: true, status: 200 } as unknown as Response;
}

function createSpySink(): { sink: AlertSink; notify: ReturnType<typeof vi.fn> } {
  const notify = vi.fn(async (_event: AlertEvent) => {});
  return { sink: { enabled: true, notify }, notify };
}

describe('#59 — resolveAlertMinIntervalMs', () => {
  it('usa o default em vazio/inválido/não-positivo', () => {
    expect(resolveAlertMinIntervalMs(undefined)).toBe(DEFAULT_ALERT_MIN_INTERVAL_MS);
    expect(resolveAlertMinIntervalMs('')).toBe(DEFAULT_ALERT_MIN_INTERVAL_MS);
    expect(resolveAlertMinIntervalMs('  ')).toBe(DEFAULT_ALERT_MIN_INTERVAL_MS);
    expect(resolveAlertMinIntervalMs('abc')).toBe(DEFAULT_ALERT_MIN_INTERVAL_MS);
    expect(resolveAlertMinIntervalMs('0')).toBe(DEFAULT_ALERT_MIN_INTERVAL_MS);
    expect(resolveAlertMinIntervalMs('-1000')).toBe(DEFAULT_ALERT_MIN_INTERVAL_MS);
    expect(resolveAlertMinIntervalMs(Number.NaN)).toBe(DEFAULT_ALERT_MIN_INTERVAL_MS);
  });

  it('respeita valor positivo (string ou número) e arredonda', () => {
    expect(resolveAlertMinIntervalMs('45000')).toBe(45_000);
    expect(resolveAlertMinIntervalMs('  600000 ')).toBe(600_000);
    expect(resolveAlertMinIntervalMs(12_345.9)).toBe(12_345);
  });
});

describe('#59 — createAlertSink (unit)', () => {
  it('sem ALERT_WEBHOOK_URL é no-op silencioso e não faz POST', async () => {
    const { logger } = createCaptureLogger();
    const fetchFn = vi.fn(async () => okResponse());
    const sink = createAlertSink({ logger, fetchFn });

    expect(sink.enabled).toBe(false);
    await expect(sink.notify({ event: 'request.error', code: 'INTERNAL_ERROR' })).resolves.toBeUndefined();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('modo Telegram: POST em {chat_id,text,parse_mode} e payload estruturado renderizado no text', async () => {
    const { logger } = createCaptureLogger();
    const fetchFn = vi.fn(async () => okResponse());
    const sink = createAlertSink({
      url: 'https://api.telegram.org/botTOKEN/sendMessage',
      chatId: '123456',
      logger,
      now: () => new Date('2026-12-16T15:00:00.000Z'),
      fetchFn,
    });

    await sink.notify({
      event: 'publish.astro_check_failed',
      code: 'ASTRO_CHECK_FAILED',
      entityId: 'draft-1',
      summary: 'astro check falhou no rascunho teste',
    });

    expect(sink.enabled).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.telegram.org/botTOKEN/sendMessage');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      chat_id: '123456',
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });
    expect(String(body.text)).toContain('publish.astro_check_failed');
    expect(String(body.text)).toContain('ASTRO_CHECK_FAILED');
    expect(String(body.text)).toContain('draft-1');
  });

  it('modo webhook genérico: payload §2 com service/level/event/code/ts + text', async () => {
    const { logger } = createCaptureLogger();
    const fetchFn = vi.fn(async () => okResponse());
    const sink = createAlertSink({
      url: 'https://example.test/hook',
      logger,
      now: () => new Date('2026-12-16T15:00:00.000Z'),
      fetchFn,
    });

    await sink.notify({
      event: 'request.error',
      code: 'INTERNAL_ERROR',
      reqId: 'req-1',
      entityId: '/api/meta',
      summary: 'GET /api/meta → 500 INTERNAL_ERROR',
    });

    const [, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      service: ALERT_SERVICE,
      level: 'error',
      event: 'request.error',
      code: 'INTERNAL_ERROR',
      reqId: 'req-1',
      entityId: '/api/meta',
      ts: '2026-12-16T15:00:00.000Z',
    });
    expect(typeof body.text).toBe('string');
    expect(body.chat_id).toBeUndefined();
  });

  it('dedupe: suprime repetição do mesmo code+entityId dentro do cooldown e reenvia depois', async () => {
    const { logger, lines } = createCaptureLogger();
    const fetchFn = vi.fn(async () => okResponse());
    let clock = 1_000_000;
    const sink = createAlertSink({
      url: 'https://example.test/hook',
      chatId: '123',
      minIntervalMs: 600_000,
      logger,
      now: () => new Date(clock),
      fetchFn,
    });

    const event: AlertEvent = { event: 'request.error', code: 'INTERNAL_ERROR', entityId: '/api/x' };
    await sink.notify(event);
    await sink.notify(event); // suprimido
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(lines.some((line) => line.msg === 'alert.suppressed')).toBe(true);

    clock += 600_001; // passa o cooldown
    await sink.notify(event);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('dedupe: entityId diferente não é suprimido', async () => {
    const { logger } = createCaptureLogger();
    const fetchFn = vi.fn(async () => okResponse());
    const sink = createAlertSink({
      url: 'https://example.test/hook',
      logger,
      minIntervalMs: 600_000,
      now: () => new Date(1_000_000),
      fetchFn,
    });

    await sink.notify({ event: 'request.error', code: 'INTERNAL_ERROR', entityId: '/api/a' });
    await sink.notify({ event: 'request.error', code: 'INTERNAL_ERROR', entityId: '/api/b' });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('falha de rede no POST: 1 retry, registra delivery_failed e NÃO lança', async () => {
    const { logger, lines } = createCaptureLogger();
    const fetchFn = vi.fn(async () => {
      throw new Error('network down');
    });
    const sink = createAlertSink({ url: 'https://example.test/hook', logger, fetchFn });

    await expect(
      sink.notify({ event: 'request.error', code: 'INTERNAL_ERROR' }),
    ).resolves.toBeUndefined();

    expect(fetchFn).toHaveBeenCalledTimes(2); // tentativa + retry
    expect(lines.some((line) => line.msg === 'alert.delivery_failed')).toBe(true);
  });

  it('resposta não-2xx também faz retry e termina em delivery_failed', async () => {
    const { logger, lines } = createCaptureLogger();
    const fetchFn = vi.fn(async () => ({ ok: false, status: 500 }) as unknown as Response);
    const sink = createAlertSink({ url: 'https://example.test/hook', logger, fetchFn });

    await sink.notify({ event: 'request.error', code: 'INTERNAL_ERROR' });

    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(lines.some((line) => line.msg === 'alert.delivery_failed')).toBe(true);
  });
});

describe('#59 — boundary HTTP (integração)', () => {
  function createThrowingApp(options: {
    ctx: DatabaseContext;
    logger: Logger;
    alert?: AlertSink;
    nodeEnv?: string;
  }) {
    const app = new Hono<AppEnv>();
    app.use('*', createRequestObservability({ logger: options.logger }));
    app.use(
      '/boom',
      createAuthMiddleware({
        db: options.ctx.db,
        nodeEnv: 'development',
        devAuthEmail: WEBMASTER_EMAIL,
      }),
    );
    app.onError(
      createErrorHandler({
        logger: options.logger,
        db: options.ctx.db,
        nodeEnv: options.nodeEnv ?? 'development',
        alert: options.alert,
      }),
    );
    app.get('/boom', () => {
      throw new ContentValidationError({ titulo: ['Campo obrigatório.'] });
    });
    app.get('/kaboom', () => {
      throw new Error('falha interna inesperada');
    });
    return app;
  }

  function createBoundaryContext() {
    return createDatabase(':memory:', {
      initialWebmasterEmail: WEBMASTER_EMAIL,
      initialWebmasterName: 'Webmaster',
    });
  }

  it('dispara alerta em 5xx com event/code/entityId corretos', async () => {
    const ctx = createBoundaryContext();
    const { logger } = createCaptureLogger();
    const { sink, notify } = createSpySink();
    const app = createThrowingApp({ ctx, logger, alert: sink });

    try {
      const res = await app.request('/kaboom');
      expect(res.status).toBe(500);
      expect(notify).toHaveBeenCalledTimes(1);
      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'request.error',
          code: 'INTERNAL_ERROR',
          level: 'error',
          entityId: '/kaboom',
        }),
      );
    } finally {
      ctx.close();
    }
  });

  it('NÃO dispara alerta em 4xx de validação', async () => {
    const ctx = createBoundaryContext();
    const { logger } = createCaptureLogger();
    const { sink, notify } = createSpySink();
    const app = createThrowingApp({ ctx, logger, alert: sink });

    try {
      const res = await app.request('/boom');
      expect(res.status).toBe(400);
      expect(notify).not.toHaveBeenCalled();
    } finally {
      ctx.close();
    }
  });

  it('falha de entrega do alerta não propaga nem altera a resposta 5xx', async () => {
    const ctx = createBoundaryContext();
    const { logger } = createCaptureLogger();
    const fetchFn = vi.fn(async () => {
      throw new Error('telegram inacessível');
    });
    const sink = createAlertSink({ url: 'https://example.test/hook', logger, fetchFn });
    const app = createThrowingApp({ ctx, logger, alert: sink, nodeEnv: 'production' });

    try {
      const res = await app.request('/kaboom');
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({
        error: 'INTERNAL_ERROR',
        message: 'Erro interno inesperado no CMS. Consulte os logs do servidor pelo request id.',
      });
      // Deixa o POST best-effort (fire-and-forget) concluir: nenhuma rejeição solta.
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(fetchFn).toHaveBeenCalled();
    } finally {
      ctx.close();
    }
  });

  it('sem sink injetado o boundary não tenta nenhum POST (regressão de isolação)', async () => {
    const ctx = createBoundaryContext();
    const { logger } = createCaptureLogger();
    const fetchFn = vi.fn(async () => okResponse());
    const sink = createAlertSink({ url: 'https://example.test/hook', logger, fetchFn });

    // O app do boundary usa o sink acima apenas no teste anterior; aqui é ausente.
    const app = createThrowingApp({ ctx, logger });
    try {
      const res = await app.request('/kaboom');
      expect(res.status).toBe(500);
      expect(fetchFn).not.toHaveBeenCalled();
      // (o sink criado acima nunca é chamado)
      expect(sink.enabled).toBe(true);
    } finally {
      ctx.close();
    }
  });
});

describe('#59 — publish (integração)', () => {
  function createFakeSiteRepo(overrides: Partial<Record<string, unknown>> = {}) {
    const service = {
      repoPath: '/tmp/fake-site-repo',
      remoteUrl: 'https://github.com/estudemarxismo/site.git',
      baseBranch: 'main',
      commitAndPushBranch: vi.fn(async (opts: { branchName: string }) => ({
        commitSha: 'f'.repeat(40),
        branchName: opts.branchName,
      })),
      deleteRemoteBranch: vi.fn(async () => true),
      ...overrides,
    } as unknown as SiteRepoService;
    return service;
  }

  async function setupApp(options: { siteRepo?: SiteRepoService; githubClient?: GitHubPublisherClient; alert?: AlertSink }) {
    const { db, close } = createDatabase(':memory:', {
      initialWebmasterEmail: WEBMASTER_EMAIL,
      initialWebmasterName: 'Pedro Webmaster',
    });
    const app = createApp({
      db,
      nodeEnv: 'production',
      verifier: async (token) => ({ email: token, sub: token }),
      siteRepo: options.siteRepo,
      githubClient: options.githubClient,
      alertSink: options.alert,
    });
    const req = (path: string, method = 'GET', body?: unknown) =>
      app.request(path, {
        method,
        headers: {
          'Cf-Access-Jwt-Assertion': WEBMASTER_EMAIL,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

    async function createInReviewGlossario(slug: string): Promise<string> {
      const createRes = await req('/api/drafts', 'POST', {
        targetType: 'glossario',
        slug,
        title: `Verbete ${slug}`,
        payload: {
          termo: `Verbete ${slug}`,
          definicao_curta: 'Definição curta e válida para o grafo de conhecimento do site.',
          categoria_principal: 'economia-politica',
          status: 'publicado',
          licenca: 'CC BY-SA 4.0',
          fonte_nome: 'Redação Estude Marxismo',
          revisao_direitos_autorais: true,
        },
        bodyMdx: 'Corpo do verbete.',
      });
      expect(createRes.status).toBe(201);
      const { draft } = (await createRes.json()) as { draft: { id: string } };
      const submit = await req(`/api/drafts/${draft.id}/status`, 'POST', { status: 'in_review' });
      expect(submit.status).toBe(200);
      return draft.id;
    }

    return { db, close, req, createInReviewGlossario };
  }

  function createGitHubClient(): GitHubPublisherClient {
    return {
      getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
      createPullRequest: vi.fn().mockResolvedValue({
        number: 123,
        url: 'https://github.com/estudemarxismo/site/pull/123',
        state: 'open',
      }),
      getPullRequest: vi.fn(),
    };
  }

  it('astro_check falhado → alerta publish.astro_check_failed com entityId do rascunho', async () => {
    const siteRepo = createFakeSiteRepo({
      commitAndPushBranch: vi.fn(async () => {
        throw new AstroCheckError('error: conteúdo inválido', 120_000);
      }),
    });
    const { sink, notify } = createSpySink();
    const ctx = await setupApp({ siteRepo, githubClient: createGitHubClient(), alert: sink });
    try {
      const id = await ctx.createInReviewGlossario('alerta-astro-quebrado');
      const res = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });
      expect(res.status).toBe(422);
      expect(notify).toHaveBeenCalledTimes(1);
      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'publish.astro_check_failed',
          code: 'ASTRO_CHECK_FAILED',
          entityId: id,
        }),
      );
      // A falha continua auditada como antes.
      const audits = await ctx.db.select().from(auditLogs).all();
      expect(audits.some((row) => row.action === 'draft.astro_check_failed')).toBe(true);
    } finally {
      ctx.close();
    }
  });

  it('PUBLISHER_NOT_CONFIGURED → alerta (e dedupe end-to-end suprime a repetição)', async () => {
    const { logger } = createCaptureLogger();
    const fetchFn = vi.fn(async () => okResponse());
    let clock = 1_000_000;
    const sink = createAlertSink({
      url: 'https://example.test/hook',
      chatId: '123',
      minIntervalMs: 600_000,
      logger,
      now: () => new Date(clock),
      fetchFn,
    });
    // Sem siteRepo/githubClient: o motor está fora de config → 503 + alerta.
    const ctx = await setupApp({ alert: sink });
    try {
      const id = await ctx.createInReviewGlossario('alerta-publisher-off');
      const first = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });
      expect(first.status).toBe(503);
      expect(fetchFn).toHaveBeenCalledTimes(1);

      clock += 1_000; // dentro do cooldown
      const second = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });
      expect(second.status).toBe(503);
      expect(fetchFn).toHaveBeenCalledTimes(1); // deduplicado
    } finally {
      ctx.close();
    }
  });

  it('publish bem-sucedido NÃO dispara alerta', async () => {
    const siteRepo = createFakeSiteRepo();
    const { sink, notify } = createSpySink();
    const ctx = await setupApp({ siteRepo, githubClient: createGitHubClient(), alert: sink });
    try {
      const id = await ctx.createInReviewGlossario('alerta-publish-ok');
      const res = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });
      expect(res.status).toBe(200);
      expect(notify).not.toHaveBeenCalled();
    } finally {
      ctx.close();
    }
  });
});
