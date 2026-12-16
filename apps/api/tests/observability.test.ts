/**
 * Fase 4.6 (#56) — observabilidade: log estruturado, request-id e error boundary.
 *
 * Cobre o contrato que o card pede:
 *  - `X-Request-Id` aceito quando válido, gerado quando ausente/inválido, sempre ecoado;
 *  - uma linha JSON por request com `{ts, level, reqId, method, path, status, durationMs, userId?, error?}`;
 *  - nível configurável por `LOG_LEVEL` (default `info`);
 *  - **sem PII**: nada de corpo de request, e a query string nunca entra no log;
 *  - boundary: exceção fora de `try` → JSON com `code` (não mais 500 em texto puro),
 *    log com `reqId`, registro em `audit_logs` e stack ausente da resposta em produção.
 */
import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { createApp } from '../src/app.js';
import { createAuthMiddleware } from '../src/auth/middleware.js';
import { createDatabase, type DatabaseContext } from '../src/db/client.js';
import { auditLogs } from '../src/db/schema.js';
import { ContentValidationError } from '../src/git/serializer.js';
import {
  createErrorHandler,
  SYSTEM_ACTOR_EMAIL,
  UNHANDLED_ERROR_ACTION,
} from '../src/observability/errors.js';
import {
  createLogger,
  maskEmail,
  resolveLogLevel,
  type Logger,
} from '../src/observability/logger.js';
import { createRequestObservability } from '../src/observability/middleware.js';
import { REQUEST_ID_HEADER, resolveRequestId } from '../src/observability/request-id.js';
import type { AppEnv } from '../src/types.js';

const WEBMASTER_EMAIL = 'webmaster@estudemarxismo.com.br';

type LogLine = Record<string, unknown>;

function createCaptureLogger(level: string = 'debug'): { logger: Logger; lines: LogLine[] } {
  const lines: LogLine[] = [];
  const logger = createLogger({
    level,
    sink: (line) => {
      lines.push(JSON.parse(line) as LogLine);
    },
  });
  return { logger, lines };
}

function requestLines(lines: LogLine[]): LogLine[] {
  return lines.filter((line) => line.msg === 'request');
}

/** App mínimo com o boundary real: permite lançar de dentro de uma rota. */
function createThrowingApp(options: {
  ctx: DatabaseContext;
  logger: Logger;
  nodeEnv?: string;
  authenticated?: boolean;
}) {
  const app = new Hono<AppEnv>();
  app.use('*', createRequestObservability({ logger: options.logger }));

  if (options.authenticated) {
    app.use(
      '/boom',
      createAuthMiddleware({
        db: options.ctx.db,
        nodeEnv: 'development',
        devAuthEmail: WEBMASTER_EMAIL,
      }),
    );
  }

  app.onError(
    createErrorHandler({ logger: options.logger, db: options.ctx.db, nodeEnv: options.nodeEnv }),
  );

  app.get('/boom', () => {
    throw new ContentValidationError({ titulo: ['Campo obrigatório.'] });
  });
  app.get('/kaboom', () => {
    throw new Error('falha interna inesperada');
  });

  return app;
}

describe('Fase 4.6 (#56) — logger estruturado', () => {
  it('resolve LOG_LEVEL com default `info` e ignora valor inválido', () => {
    expect(resolveLogLevel(undefined)).toBe('info');
    expect(resolveLogLevel('')).toBe('info');
    expect(resolveLogLevel('  WARN ')).toBe('warn');
    expect(resolveLogLevel('debug')).toBe('debug');
    expect(resolveLogLevel('verboso')).toBe('info');
  });

  it('emite uma linha JSON por evento, filtrando pelo nível configurado', () => {
    const { logger, lines } = createCaptureLogger('warn');

    logger.debug('nao.deve.aparecer');
    logger.info('nao.deve.aparecer');
    logger.warn('aparece', { reqId: 'req-1' });
    logger.error('aparece tambem');

    expect(lines).toHaveLength(2);
    expect(lines.map((line) => line.level)).toEqual(['warn', 'error']);
    expect(lines[0]).toMatchObject({ level: 'warn', msg: 'aparece', reqId: 'req-1' });
    expect(typeof lines[0].ts).toBe('string');
  });

  it('mascara e-mail (PII) preservando o domínio', () => {
    expect(maskEmail('pedro@estudemarxismo.com.br')).toBe('p***@estudemarxismo.com.br');
    expect(maskEmail('sem-arroba')).toBe('***');
  });

  it('escapa quebras de linha do contexto (sem log injection)', () => {
    const { logger, lines } = createCaptureLogger('debug');
    logger.info('linha.unica', { detail: 'a\nb' });

    expect(lines).toHaveLength(1);
    expect(lines[0].detail).toBe('a\nb');
  });
});

describe('Fase 4.6 (#56) — request id', () => {
  it('gera UUID v7 quando o header está ausente ou é inválido', () => {
    const generated = resolveRequestId(undefined);
    expect(generated).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

    expect(resolveRequestId('curto')).toMatch(/^[0-9a-f-]{36}$/);
    expect(resolveRequestId('com espaco aqui')).toMatch(/^[0-9a-f-]{36}$/);
    expect(resolveRequestId('req\ninjecao')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('aceita o id entrante quando é seguro', () => {
    expect(resolveRequestId('req-abc-12345678')).toBe('req-abc-12345678');
    expect(resolveRequestId('  0af7651916cd43dd8448eb211c80319c  ')).toBe(
      '0af7651916cd43dd8448eb211c80319c',
    );
  });

  it('propaga o id entrante no header da resposta e no log', async () => {
    const { logger, lines } = createCaptureLogger();
    const app = createApp({ logger });

    const res = await app.request('/api/meta', {
      headers: { [REQUEST_ID_HEADER]: 'req-e2e-00000001' },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get(REQUEST_ID_HEADER)).toBe('req-e2e-00000001');
    expect(requestLines(lines)[0]).toMatchObject({ reqId: 'req-e2e-00000001', path: '/api/meta' });
  });

  it('gera e ecoa o id quando a request não traz header', async () => {
    const { logger, lines } = createCaptureLogger();
    const app = createApp({ logger });

    const res = await app.request('/api/meta');
    const headerId = res.headers.get(REQUEST_ID_HEADER);

    expect(headerId).toBeTruthy();
    expect(requestLines(lines)[0].reqId).toBe(headerId);
  });
});

describe('Fase 4.6 (#56) — linha de log por request', () => {
  it('registra o contrato completo do request e nunca o corpo ou a query (PII)', async () => {
    const { logger, lines } = createCaptureLogger();
    const app = createApp({ logger });

    await app.request('/api/auth/dev-login?email=pedro@estudemarxismo.com.br', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'pedro@estudemarxismo.com.br' }),
    });

    const [line] = requestLines(lines);
    expect(line).toMatchObject({
      level: 'warn', // dev-login desabilitado sem DEV_AUTH_EMAIL → 404
      reqId: expect.any(String),
      method: 'POST',
      path: '/api/auth/dev-login',
      status: 404,
      durationMs: expect.any(Number),
    });
    expect(Object.keys(line)).not.toContain('body');
    expect(Object.keys(line)).not.toContain('query');
    // Nem a query string nem o corpo (com o e-mail) podem vazar para o log.
    expect(JSON.stringify(line)).not.toContain('pedro@');
  });

  it('classifica 5xx como error, 4xx como warn e 2xx como info', async () => {
    const { logger, lines } = createCaptureLogger();
    const app = createApp({ logger });

    await app.request('/api/meta'); // 200
    await app.request('/api/me'); // 401 — sem token
    await app.request('/api/auth/dev-login', { method: 'POST' }); // 404 — dev-login desligado

    expect(requestLines(lines).map((line) => [line.status, line.level])).toEqual([
      [200, 'info'],
      [401, 'warn'],
      [404, 'warn'],
    ]);
  });

  it('loga o healthcheck em `debug` para não inundar o stream `info`', async () => {
    const capture = createCaptureLogger();
    const app = createApp({ logger: capture.logger });

    const res = await app.request('/api/health');

    expect(res.status).toBe(200);
    const [line] = requestLines(capture.lines);
    expect(line).toMatchObject({ level: 'debug', path: '/api/health', status: 200 });

    // Com o default (`info`) o probe do compose a cada 30s fica fora do log.
    const defaultLevel = createCaptureLogger('info');
    const appDefault = createApp({ logger: defaultLevel.logger });
    await appDefault.request('/api/health');
    expect(requestLines(defaultLevel.lines)).toHaveLength(0);
  });
});

describe('Fase 4.6 (#56) — error boundary', () => {
  function createBoundaryContext() {
    const ctx = createDatabase(':memory:', {
      initialWebmasterEmail: WEBMASTER_EMAIL,
      initialWebmasterName: 'Webmaster',
    });
    return ctx;
  }

  it('mapeia exceção fora de `try` para JSON com code (não mais 500 em texto puro)', async () => {
    const ctx = createBoundaryContext();
    const { logger, lines } = createCaptureLogger();
    const app = createThrowingApp({ ctx, logger, nodeEnv: 'development', authenticated: true });

    try {
      const res = await app.request('/boom');
      const body = (await res.json()) as Record<string, unknown>;

      expect(res.status).toBe(400);
      expect(res.headers.get('content-type')).toContain('application/json');
      expect(body).toMatchObject({
        error: 'CONTENT_VALIDATION_ERROR',
        message: 'Corrija os erros de validação antes de publicar.',
        fieldErrors: { titulo: ['Campo obrigatório.'] },
      });

      const [line] = requestLines(lines);
      expect(line).toMatchObject({
        reqId: res.headers.get(REQUEST_ID_HEADER),
        method: 'GET',
        path: '/boom',
        status: 400,
        level: 'warn',
        error: 'ContentValidationError',
      });

      // A linha do boundary carrega o `code` e o ator mascarado — nunca o e-mail cru.
      const errorLine = lines.find((entry) => entry.msg === 'request.error');
      expect(errorLine).toMatchObject({
        reqId: res.headers.get(REQUEST_ID_HEADER),
        path: '/boom',
        status: 400,
        level: 'warn',
        code: 'CONTENT_VALIDATION_ERROR',
        error: 'ContentValidationError',
      });
      expect(errorLine?.actorEmail).toBe('w***@estudemarxismo.com.br');
      expect(JSON.stringify(lines)).not.toContain(`"${WEBMASTER_EMAIL}"`);
    } finally {
      ctx.close();
    }
  });

  it('registra a exceção em `audit_logs` com o ator autenticado', async () => {
    const ctx = createBoundaryContext();
    const { logger } = createCaptureLogger();
    const app = createThrowingApp({ ctx, logger, nodeEnv: 'development', authenticated: true });

    try {
      const res = await app.request('/boom');
      const reqId = res.headers.get(REQUEST_ID_HEADER);

      const audits = await ctx.db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.action, UNHANDLED_ERROR_ACTION))
        .all();

      expect(audits).toHaveLength(1);
      expect(audits[0].entityId).toBe(reqId);
      expect(audits[0].entityType).toBe('request');
      expect(audits[0].actorEmailSnapshot).toBe(WEBMASTER_EMAIL);
      expect(JSON.parse(audits[0].metadataJson)).toMatchObject({
        reqId,
        method: 'GET',
        path: '/boom',
        status: 400,
        code: 'CONTENT_VALIDATION_ERROR',
        error: 'ContentValidationError',
      });
    } finally {
      ctx.close();
    }
  });

  it('usa o ator `system` quando a request é anônima', async () => {
    const ctx = createBoundaryContext();
    const { logger } = createCaptureLogger();
    const app = createThrowingApp({ ctx, logger, nodeEnv: 'development' });

    try {
      await app.request('/boom');
      const audits = await ctx.db.select().from(auditLogs).all();
      const boundaryAudit = audits.find((row) => row.action === UNHANDLED_ERROR_ACTION);

      expect(boundaryAudit?.actorId).toBeNull();
      expect(boundaryAudit?.actorEmailSnapshot).toBe(SYSTEM_ACTOR_EMAIL);
    } finally {
      ctx.close();
    }
  });

  it('em produção devolve 5xx genérico sem stack; em dev inclui detail/stack', async () => {
    const prodCtx = createBoundaryContext();
    const devCtx = createBoundaryContext();
    try {
      const prod = createThrowingApp({
        ctx: prodCtx,
        logger: createCaptureLogger().logger,
        nodeEnv: 'production',
      });
      const prodRes = await prod.request('/kaboom');
      const prodBody = (await prodRes.json()) as Record<string, unknown>;
      expect(prodRes.status).toBe(500);
      expect(prodBody).toEqual({
        error: 'INTERNAL_ERROR',
        message: 'Erro interno inesperado no CMS. Consulte os logs do servidor pelo request id.',
      });

      const devCapture = createCaptureLogger();
      const dev = createThrowingApp({
        ctx: devCtx,
        logger: devCapture.logger,
        nodeEnv: 'development',
      });
      const devRes = await dev.request('/kaboom');
      const devBody = (await devRes.json()) as Record<string, unknown>;
      expect(devRes.status).toBe(500);
      expect(devBody.detail).toBe('falha interna inesperada');
      expect(String(devBody.stack)).toContain('falha interna inesperada');

      // A stack continua indo para o LOG mesmo em produção.
      const prodCapture = createCaptureLogger();
      const prod2 = createThrowingApp({
        ctx: createBoundaryContext(),
        logger: prodCapture.logger,
        nodeEnv: 'production',
      });
      await prod2.request('/kaboom');
      const errorLine = prodCapture.lines.find((line) => line.msg === 'request.error');
      expect(errorLine).toMatchObject({ level: 'error', status: 500, error: 'Error' });
      expect(String(errorLine?.stack)).toContain('falha interna inesperada');
    } finally {
      prodCtx.close();
      devCtx.close();
    }
  });

  it('o app real tem o boundary ligado: 500 do banco vira JSON, não texto do Hono', async () => {
    const ctx = createDatabase(':memory:');
    const { logger, lines } = createCaptureLogger();
    const app = createApp({ db: ctx.db, nodeEnv: 'production', logger });
    ctx.close(); // banco indisponível → qualquer rota com SQL estoura

    const res = await app.request('/api/meta');

    expect(res.status).toBe(500);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({
      error: 'INTERNAL_ERROR',
      message: 'Erro interno inesperado no CMS. Consulte os logs do servidor pelo request id.',
    });
    expect(requestLines(lines)[0]).toMatchObject({ status: 500, level: 'error', path: '/api/meta' });
    // O banco está fora: a falha ao auditar é registrada, mas não derruba a resposta.
    expect(lines.some((line) => line.msg === 'request.error.audit_failed')).toBe(true);
  });
});
