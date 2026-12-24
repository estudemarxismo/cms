/**
 * Error boundary central do Hono (Fase 4.6 / issue #56).
 *
 * ## Achado da auditoria que originou este arquivo
 * Sem `app.onError`, o handler default do Hono devolve `500 Internal Server Error`
 * em texto puro: o cliente não recebe `code` algum e **nada é registrado** — nem
 * log estruturado, nem `audit_logs`. Uma exceção que escapasse do `try` de uma
 * rota (ex.: `ContentValidationError` vindo da serialização de conteúdo) viraria
 * um 500 mudo e não auditável.
 *
 * ## O que o boundary garante
 * 1. **Toda** exceção que chega aqui gera uma linha JSON com o `reqId` do request.
 * 2. Erros conhecidos são mapeados para o status correto **com `code`** (o
 *    `ContentValidationError` fora de `try` vira `400 CONTENT_VALIDATION_ERROR`,
 *    não mais 500).
 * 3. Falhas de servidor (5xx) devolvem mensagem genérica e **sem stack** em
 *    produção; fora de produção o `detail`/`stack` vão na resposta para depurar.
 *    A stack continua indo **para o log** em qualquer ambiente.
 * 4. A exceção é registrada em `audit_logs` (`system.unhandled_error`) — com o
 *    ator quando a request estava autenticada, ou `system` quando anônima.
 *    A gravação é *best-effort*: se o banco estiver indisponível (justamente o
 *    motivo mais comum de um 5xx), o log ainda é emitido e o cliente recebe JSON.
 */
import type { ErrorHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { User } from '@estudemarxismo/shared';
import { isTransactionActive, recordAuditLog, type CmsDatabase } from '../db/client.js';
import { SecretScanningBlockedError } from '../git/github-app.js';
import {
  SECRET_SCANNING_BLOCKED_PR_COMPENSATED_HINT,
  SECRET_SCANNING_BLOCKED_PR_HINT,
} from '../git/push-protection.js';
import { AstroCheckError, GitPushError, RegistryAuthError } from '../git/site-repo.js';
import { ContentValidationError } from '../git/serializer.js';
import { MediaPublishError } from '../services/media-publish.js';
import type { AppEnv } from '../types.js';
import type { AlertSink } from './alert.js';
import { maskEmail, type Logger } from './logger.js';
import { REQUEST_ID_HEADER, resolveRequestId } from './request-id.js';

/**
 * Sentinela para `audit_logs.actor_email_snapshot` (coluna `NOT NULL`) quando a
 * exceção aconteceu numa request anônima — ex.: webhook do GitHub.
 */
export const SYSTEM_ACTOR_EMAIL = 'system';

/** Ação registrada em `audit_logs` para toda exceção que chega ao boundary. */
export const UNHANDLED_ERROR_ACTION = 'system.unhandled_error';

/** Erro já traduzido para o contrato `{ error, message, …extra }` da API. */
export interface ErrorDescriptor {
  /** Status HTTP a devolver (400/422 para erros conhecidos, 500 para o resto). */
  status: ContentfulStatusCode;
  /** Código estável do erro (ex.: `CONTENT_VALIDATION_ERROR`). */
  code: string;
  /** Mensagem pronta para o cliente (sem stack em produção). */
  message: string;
  /** Campos extras mesclados no corpo (ex.: `fieldErrors`). */
  extra: Record<string, unknown>;
}

/**
 * Traduz uma exceção para o contrato de erro da API (`{ error, message, …extra }`),
 * reaproveitando as mensagens já usadas pelas rotas — o cliente não percebe
 * diferença entre um erro tratado na rota e um capturado pelo boundary.
 */
export function describeError(error: unknown): ErrorDescriptor {
  if (error instanceof ContentValidationError) {
    return {
      status: 400,
      code: 'CONTENT_VALIDATION_ERROR',
      message: 'Corrija os erros de validação antes de publicar.',
      extra: { fieldErrors: error.fieldErrors },
    };
  }

  if (error instanceof MediaPublishError) {
    return {
      status: 400,
      code: 'MEDIA_VALIDATION_ERROR',
      message: error.message,
      extra: { fieldErrors: error.fieldErrors },
    };
  }

  if (error instanceof RegistryAuthError) {
    // Credencial do registry privado ausente: configuração de servidor → 503 com
    // mensagem acionável (nunca um 500 mudo nem o "timeout" genérico do bug 17/12).
    return {
      status: 503,
      code: 'PUBLISH_REGISTRY_AUTH_MISSING',
      message: error.hint,
      extra: {},
    };
  }

  if (error instanceof AstroCheckError) {
    return {
      status: 422,
      code: 'ASTRO_CHECK_FAILED',
      message:
        error.stage === 'install'
          ? 'A instalação das dependências do site (`npm ci`) falhou. Nenhum Pull Request foi ' +
            'aberto. Veja o detalhe do npm em `outputSummary` e tente novamente.'
          : 'O `astro check` falhou no conteúdo a publicar. Nenhum Pull Request foi aberto. ' +
            'Corrija os erros e publique novamente.',
      extra: { stage: error.stage, outputSummary: error.outputSummary },
    };
  }

  if (error instanceof GitPushError) {
    // `git push` do publish rejeitado: permissão do App (502), branch divergente
    // (409) ou push protection (422). Nunca um 500 "Erro interno inesperado".
    return describeGitPushError(error);
  }

  if (error instanceof SecretScanningBlockedError) {
    // Corpo `secret_scanning` vindo da API do GitHub: mesmo erro tipado do push
    // protection (422 acionável), com `stage: 'pr'`.
    return describeSecretScanningBlockedApiError(error);
  }

  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    message: 'Erro interno inesperado no CMS. Consulte os logs do servidor pelo request id.',
    extra: {},
  };
}

/**
 * Traduz uma falha de push (`GitPushError`) para o contrato de erro da API.
 *
 * - `BRANCH_CONFLICT` → **409 `PUBLISH_BRANCH_CONFLICT`** (branch editorial divergente,
 *   acionável: retry/limpeza — não é falha do servidor);
 * - `PERMISSION_DENIED` → **502 `PUBLISH_GIT_PUSH_DENIED`** (App sem `Contents:
 *   Read and write` no repo site);
 * - `LEASE_UNAVAILABLE` → **502 `PUBLISH_GIT_PUSH_FAILED`** (não deu para ler o SHA
 *   remoto; abortado sem sobrescrever);
 * - `TIMEOUT` → **502 `PUBLISH_GIT_PUSH_FAILED`** (um comando Git do publish excedeu
 *   `GIT_TIMEOUT_MS`; o processo foi encerrado e a fila do clone liberada);
 * - `SECRET_SCANNING_BLOCKED` → **422 `PUBLISH_SECRET_SCANNING_BLOCKED`** (push
 *   protection do GitHub: o conteúdo tem cara de segredo) com `bypassUrl` (a URL
 *   `unblock-secret` devolvida pelo GitHub, ou `null`) e o `hint` acionável.
 *
 * Exportada porque a rota de publish monta o mesmo corpo/status ao auditar e alertar
 * (`resolveGitPushFailure`) — um único ponto de verdade do contrato HTTP.
 *
 * @param error Falha de push já classificada.
 * @returns Descritor `{ status, code, message, extra }` do contrato da API, com o
 *   status restrito aos códigos possíveis do push (`409`/`422`/`502`).
 */
export function describeGitPushError(
  error: GitPushError,
): ErrorDescriptor & { status: 409 | 422 | 502 } {
  if (error.subcode === 'SECRET_SCANNING_BLOCKED') {
    return {
      status: 422,
      code: 'PUBLISH_SECRET_SCANNING_BLOCKED',
      message: error.hint,
      extra: { stage: 'push', subcode: error.subcode, bypassUrl: error.bypassUrl },
    };
  }
  if (error.subcode === 'BRANCH_CONFLICT') {
    return {
      status: 409,
      code: 'PUBLISH_BRANCH_CONFLICT',
      message: error.hint,
      extra: { stage: 'push', subcode: error.subcode },
    };
  }
  return {
    status: 502,
    code:
      error.subcode === 'PERMISSION_DENIED' ? 'PUBLISH_GIT_PUSH_DENIED' : 'PUBLISH_GIT_PUSH_FAILED',
    message: error.hint,
    extra: { stage: 'push', subcode: error.subcode },
  };
}

/**
 * Traduz um bloqueio de push protection da **API** do GitHub
 * (`SecretScanningBlockedError`, corpo com `secret_scanning`) para o contrato
 * `{ error, message, …extra }`: **422 `PUBLISH_SECRET_SCANNING_BLOCKED`** com
 * `bypassUrl` (quando o corpo trouxe; senão `null`) e a instrução acionável.
 *
 * A mensagem é **por stage** (S1 do review do PR #180): este bloqueio acontece depois
 * de `commitAndPushBranch`, então a branch editorial já foi enviada ao repositório —
 * a mensagem **não** diz que nada foi enviado. Com `branchCompensated: true` (o CMS
 * removeu a branch via `deleteRemoteBranch`) afirma a remoção; sem isso, manda remover
 * a branch manualmente.
 *
 * Reutilizada pela rota de publish (`resolvePublishFailure`) para auditar/alertar
 * com o mesmo corpo — um único ponto de verdade do contrato HTTP.
 *
 * @param error Bloqueio tipado vindo do cliente GitHub.
 * @param options.branchCompensated `true` quando a branch já empurrada foi removida do remoto.
 * @returns Descritor `{ status, code, message, extra }` do contrato da API.
 * @example
 * ```ts
 * describeSecretScanningBlockedApiError(new SecretScanningBlockedError({ status: 422 }));
 * // { status: 422, code: 'PUBLISH_SECRET_SCANNING_BLOCKED', message: …, extra: { stage: 'pr', … } }
 * ```
 */
export function describeSecretScanningBlockedApiError(
  error: SecretScanningBlockedError,
  options: { branchCompensated?: boolean } = {},
): ErrorDescriptor {
  return {
    status: 422,
    code: 'PUBLISH_SECRET_SCANNING_BLOCKED',
    message: options.branchCompensated
      ? SECRET_SCANNING_BLOCKED_PR_COMPENSATED_HINT
      : SECRET_SCANNING_BLOCKED_PR_HINT,
    extra: {
      stage: 'pr',
      subcode: 'SECRET_SCANNING_BLOCKED',
      bypassUrl: error.bypassUrl,
    },
  };
}

/** Dependências do error boundary central (`createErrorHandler`). */
export interface ErrorBoundaryOptions {
  /** Logger estruturado; recebe `request.error*` com o `reqId`. */
  logger: Logger;
  /** Banco para registrar o erro em `audit_logs` (best-effort). */
  db?: CmsDatabase;
  /** Ambiente (`production` esconde `detail`/`stack` da resposta). */
  nodeEnv?: string;
  /**
   * Sink de alertas (Fase 4.9 / #59). Injetado pelo `app.ts`; quando ausente
   * (testes, ambientes sem credencial) o boundary segue apenas logando.
   */
  alert?: AlertSink;
}

/**
 * Cria o handler de erro global (`app.onError`): loga com `reqId`, audita em
 * `audit_logs` (best-effort), emite alerta em 5xx e devolve o JSON de erro.
 *
 * @param options Logger, banco, ambiente e sink de alertas.
 * @returns ErrorHandler Hono que preserva `HTTPException` e mapeia o resto via `describeError`.
 * @example
 * ```ts
 * app.onError(createErrorHandler({ logger, db, nodeEnv: 'production', alert: sink }));
 * ```
 */
export function createErrorHandler(options: ErrorBoundaryOptions): ErrorHandler<AppEnv> {
  const { logger, db, alert } = options;
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const isProduction = nodeEnv === 'production';

  return async (err, c) => {
    // O middleware de observabilidade já setou o reqId; o fallback cobre o caso
    // (patológico) de a exceção nascer antes dele.
    const reqId = c.get('reqId') ?? resolveRequestId(c.req.header(REQUEST_ID_HEADER));
    c.header(REQUEST_ID_HEADER, reqId);

    const method = c.req.method;
    const path = c.req.path;
    const user = c.get('user') as User | undefined;

    // `HTTPException` (404/405 do roteador, ou um `c.json(..., status)` que o Hono
    // embrulha): preserva a resposta nativa para não alterar contratos existentes.
    if (err instanceof HTTPException) {
      logger.warn('request.error.http_exception', {
        reqId,
        method,
        path,
        status: err.status,
        error: err.name,
        ...(user ? { userId: user.id } : {}),
      });
      return err.getResponse();
    }

    const descriptor = describeError(err);
    const isServerFault = descriptor.status >= 500;

    logger[isServerFault ? 'error' : 'warn']('request.error', {
      reqId,
      method,
      path,
      status: descriptor.status,
      code: descriptor.code,
      error: err.name,
      ...(user ? { userId: user.id, actorEmail: maskEmail(user.email) } : {}),
      ...(isServerFault ? { detail: err.message, stack: err.stack } : {}),
    });

    await recordBoundaryAudit({ db, logger, reqId, method, path, descriptor, err, user });

    // Fase 4.9 (#59): um 5xx é o sinal mais forte de falha real do servidor →
    // alerta no canal do dono. Best-effort (o sink nunca lança e o `void` não
    // atrasa a resposta); dedupe por `code`+path evita enxurrada em loop de erro.
    if (isServerFault && alert) {
      void alert.notify({
        event: 'request.error',
        code: descriptor.code,
        level: 'error',
        reqId,
        entityId: path,
        summary: `${method} ${path} → ${descriptor.status} ${descriptor.code}`,
      });
    }

    const body: Record<string, unknown> = {
      error: descriptor.code,
      message: descriptor.message,
      ...descriptor.extra,
    };
    if (isServerFault && !isProduction) {
      body.detail = err.message;
      body.stack = err.stack;
    }

    return c.json(body, descriptor.status);
  };
}

async function recordBoundaryAudit(args: {
  db?: CmsDatabase;
  logger: Logger;
  reqId: string;
  method: string;
  path: string;
  descriptor: ErrorDescriptor;
  err: Error;
  user?: User;
}): Promise<void> {
  const { db, logger, reqId, descriptor, err, user } = args;
  if (!db) return;

  // Uma transação ambiente seria desfeita pelo `withTransaction` que está
  // propagando o erro — registrar aqui produziria uma linha que nunca commita.
  if (isTransactionActive()) {
    logger.warn('request.error.audit_skipped', { reqId, reason: 'transaction_active' });
    return;
  }

  try {
    await recordAuditLog(db, {
      actorId: user?.id ?? null,
      actorEmail: user?.email ?? SYSTEM_ACTOR_EMAIL,
      action: UNHANDLED_ERROR_ACTION,
      entityType: 'request',
      entityId: reqId,
      metadata: {
        reqId,
        method: args.method,
        path: args.path,
        status: descriptor.status,
        code: descriptor.code,
        error: err.name,
      },
    });
  } catch (auditError) {
    // Best-effort: o motivo mais provável de um 5xx é o próprio banco fora do ar.
    logger.error('request.error.audit_failed', {
      reqId,
      error: auditError instanceof Error ? auditError.name : 'unknown',
    });
  }
}
