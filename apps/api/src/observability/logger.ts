/**
 * Log estruturado em JSON (Fase 4.6 / issue #56).
 *
 * ## Por que existe
 * Antes desta etapa a API só tinha `console.log`/`console.warn` soltos: sem nível
 * configurável, sem `request id` para correlacionar uma linha de log com a resposta
 * HTTP e sem garantia de que nada sensível (corpo de requisição, e-mail) vazasse.
 *
 * ## Contrato
 * Cada linha é **um único objeto JSON** (uma linha por evento — facilita `docker logs`
 * e agregadores tipo Loki/CloudWatch), sempre com `ts`, `level` e `msg` e, quando
 * aplicável, o contexto do request (`reqId`, `method`, `path`, `status`, `durationMs`,
 * `userId`).
 *
 * ## Regras de PII (inegociáveis)
 * - O logger **nunca** recebe corpo de requisição/resposta nem payload editorial.
 * - E-mail só entra mascarado (`maskEmail`), e apenas no handler de erro do boundary.
 * - O `path` logado é sempre o **pathname** (sem query string), porque filtros como
 *   `?email=` carregariam PII para dentro do log.
 */

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export function isLogLevel(value: string): value is LogLevel {
  return (LOG_LEVELS as readonly string[]).includes(value);
}

/**
 * Resolve o nível a partir de `LOG_LEVEL`. Valor ausente ou inválido cai no
 * `fallback` (`info`) em vez de derrubar o boot por causa de um typo na env.
 */
export function resolveLogLevel(raw: string | undefined, fallback: LogLevel = 'info'): LogLevel {
  const normalized = raw?.trim().toLowerCase() ?? '';
  return isLogLevel(normalized) ? normalized : fallback;
}

/**
 * Mascara um e-mail para uso em log (LGPD): `pedro@dominio.com` → `p***@dominio.com`.
 * O domínio é preservado (útil para diagnóstico); o local-part vira `*`.
 */
export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at <= 0) return '***';
  return `${email.slice(0, 1)}***${email.slice(at)}`;
}

export type LogSink = (line: string, level: LogLevel) => void;

export interface LogContext {
  [key: string]: unknown;
}

export interface Logger {
  readonly level: LogLevel;
  child(context: LogContext): Logger;
  debug(message: string, context?: LogContext): void;
  info(message: string, context?: LogContext): void;
  warn(message: string, context?: LogContext): void;
  error(message: string, context?: LogContext): void;
}

export interface CreateLoggerOptions {
  /** Valor cru de `LOG_LEVEL` (default `info`). */
  level?: string;
  /** Destino das linhas já serializadas. Injetável para testes. */
  sink?: LogSink;
  /** Contexto aplicado a todas as linhas (ex.: `{ service: 'cms-api' }`). */
  base?: LogContext;
  /** Relógio injetável (testes determinísticos). */
  now?: () => Date;
}

/** `debug`/`info` → stdout; `warn`/`error` → stderr (convenção 12-factor). */
function defaultSink(line: string, level: LogLevel): void {
  const stream = level === 'warn' || level === 'error' ? process.stderr : process.stdout;
  stream.write(`${line}\n`);
}

export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const level = resolveLogLevel(options.level);
  const sink = options.sink ?? defaultSink;
  const now = options.now ?? (() => new Date());

  function build(base: LogContext): Logger {
    const emit = (entryLevel: LogLevel, message: string, context?: LogContext): void => {
      if (LEVEL_WEIGHT[entryLevel] < LEVEL_WEIGHT[level]) return;
      // `JSON.stringify` escapa quebras de linha/quotes do contexto: nada de log injection.
      sink(
        JSON.stringify({
          ts: now().toISOString(),
          level: entryLevel,
          msg: message,
          ...base,
          ...context,
        }),
        entryLevel,
      );
    };

    return {
      level,
      child: (context) => build({ ...base, ...context }),
      debug: (message, context) => emit('debug', message, context),
      info: (message, context) => emit('info', message, context),
      warn: (message, context) => emit('warn', message, context),
      error: (message, context) => emit('error', message, context),
    };
  }

  return build(options.base ?? {});
}
