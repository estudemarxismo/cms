/**
 * Middleware de observabilidade por request (Fase 4.6 / issue #56).
 *
 * Responsabilidades:
 * 1. Resolver/propagar o `X-Request-Id` (aceita o entrante se válido, senão gera)
 *    e devolvê-lo no header da resposta — o cliente/proxy consegue correlacionar.
 * 2. Emitir **uma** linha JSON por request concluído, com `ts`, `level`, `reqId`,
 *    `method`, `path`, `status`, `durationMs` e, quando houver, `userId`/`error`.
 *
 * ## Como a linha de erro é capturada
 * O `compose` do Hono envolve o `await next()` de cada middleware num `try/catch`
 * que, ao capturar, chama o `onError` global e **devolve a resposta dele** ao
 * middleware. Ou seja: quando um handler lança, o `await next()` deste middleware
 * retorna normalmente com a resposta de erro, e `c.error` traz a exceção. Por isso
 * o log é emitido depois do `next()`, com o status final e o nome do erro.
 *
 * Registrado como **primeiro** middleware do app (`app.use('*', …)`): em Hono a
 * ordem de execução é a de registro, então precisa vir antes de qualquer rota.
 */
import type { MiddlewareHandler } from 'hono';
import type { User } from '@estudemarxismo/shared';
import type { AppEnv } from '../types.js';
import type { LogLevel, Logger } from './logger.js';
import { REQUEST_ID_HEADER, resolveRequestId } from './request-id.js';

/** Healthcheck do compose bate a cada 30s — ver `requestLogLevel`. */
export const HEALTH_PATH = '/api/health';

/**
 * 5xx → `error`; 4xx → `warn`; o resto → `info`.
 * Exceção deliberada: `GET /api/health` bem-sucedido é logado em `debug`, para que
 * o probe do Docker (a cada 30s, ~2.9k linhas/dia) não domine o stream `info`.
 * Com `LOG_LEVEL=debug` ele volta a aparecer.
 */
export function requestLogLevel(status: number, path: string): LogLevel {
  if (status >= 500) return 'error';
  if (status >= 400) return 'warn';
  if (path === HEALTH_PATH) return 'debug';
  return 'info';
}

/** Dependências do middleware de observabilidade por request. */
export interface RequestObservabilityOptions {
  /** Logger que recebe a linha `request` de cada resposta. */
  logger: Logger;
  /** Relógio monotônico injetável (testes). Default: `performance.now`. */
  now?: () => number;
}

/**
 * Cria o middleware que propaga o `X-Request-Id` e emite uma linha JSON por
 * request concluído (com status, duração e `userId` quando autenticado).
 *
 * @param options Logger e relógio injetáveis.
 * @returns Middleware Hono; deve ser registrado como o **primeiro** do app.
 */
export function createRequestObservability(
  options: RequestObservabilityOptions,
): MiddlewareHandler<AppEnv> {
  const now = options.now ?? (() => performance.now());

  return async (c, next) => {
    const reqId = resolveRequestId(c.req.header(REQUEST_ID_HEADER));
    c.set('reqId', reqId);
    c.header(REQUEST_ID_HEADER, reqId);

    const startedAt = now();
    await next();

    const status = c.res.status;
    // `c.req.path` é só o pathname: a query string nunca entra no log (PII).
    const path = c.req.path;
    const user = c.get('user') as User | undefined;
    const caught: unknown = c.error;

    options.logger[requestLogLevel(status, path)]('request', {
      reqId,
      method: c.req.method,
      path,
      status,
      durationMs: Math.round(now() - startedAt),
      ...(user ? { userId: user.id } : {}),
      ...(caught instanceof Error ? { error: caught.name } : {}),
    });
  };
}
