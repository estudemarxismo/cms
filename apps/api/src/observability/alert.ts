/**
 * Egress de alertas operacionais (Fase 4.9 / issue #59).
 *
 * ## Por que existe
 * O CMS já produz sinais fortes de falha real — 5xx no boundary (#56), falha do
 * `astro check` antes do PR, motor Git/GitHub fora de config — mas todos ficavam
 * *silenciosos*: só viravam linha de log/`audit_logs` que alguém precisaria ir
 * olhar. Este módulo é o **único ponto de saída** que transforma esses sinais em
 * uma mensagem no canal do dono (bot de Telegram, via `ALERT_WEBHOOK_URL`).
 *
 * ## Contrato (inegociável)
 * - **Best-effort**: `notify()` **nunca lança** e **nunca** bloqueia o fluxo
 *   chamador. O POST roda com timeout curto + **1 retry**; falha vira
 *   `logger.error('alert.delivery_failed')` e nada mais.
 * - **Dedupe**: eventos com o mesmo `code`+`entityId` são suprimidos dentro de
 *   uma janela de cooldown (`ALERT_MIN_INTERVAL_MS`, default 10 min) para não
 *   inundar o canal em um loop de erro. A chave é reservada **antes** do POST,
 *   então requisições concorrentes do mesmo sinal também são deduplicadas.
 * - **No-op silencioso sem credenciais**: sem `ALERT_WEBHOOK_URL` o sink nasce
 *   desabilitado e `notify()` retorna imediatamente — o sistema funciona normal.
 * - **Sem PII**: o payload só carrega `code`/`reqId`/`entityId`/`summary`/`url`
 *   e metadados operacionais — nunca corpo de requisição nem conteúdo editorial.
 *
 * ## Transporte
 * - Com `chatId` (Telegram): `POST` no `url` com `{ chat_id, text, parse_mode,
 *   disable_web_page_preview }` — o `text` é renderizado (HTML) a partir do payload.
 * - Sem `chatId` (webhook genérico): `POST` do payload estruturado acrescido de
 *   um campo `text` já renderizado, para funcionar tanto com o bot quanto com um
 *   coletor genérico (e com o `curl` do step de CI, que envia `{"text":"…"}`).
 */
import type { Logger } from './logger.js';

/** Identifica a origem no payload — o mesmo valor consumido pelo canal/runbook. */
export const ALERT_SERVICE = 'estudemarxismo-cms';

/** Cooldown default do dedupe por `code`+`entityId` (10 min). */
export const DEFAULT_ALERT_MIN_INTERVAL_MS = 600_000;

/** Timeout curto do POST — nunca segurar o chamador por mais que isso. */
export const DEFAULT_ALERT_TIMEOUT_MS = 5_000;

/** Severidade do alerta operacional (`error` para 5xx, `warn` para degradação). */
export type AlertLevel = 'error' | 'warn';

/** Evento operacional normalizado que vira uma mensagem no canal de alerta. */
export interface AlertEvent {
  /** Ex.: `request.error`, `publish.astro_check_failed`. */
  event: string;
  /** Código estável usado como chave de dedupe (ex.: `INTERNAL_ERROR`). */
  code: string;
  level?: AlertLevel;
  /** Request id correlacionável com o log estruturado. */
  reqId?: string;
  /** Id da entidade afetada (draft, etc.) — nunca conteúdo editorial. */
  entityId?: string;
  /** Resumo curto, sem PII. */
  summary?: string;
  /** Link de apoio (ex.: PR no GitHub). */
  url?: string;
}

/**
 * Canal de alertas operacionais. Best-effort: `notify` **nunca** rejeita e
 * **nunca** bloqueia o chamador (ver contrato no cabeçalho do arquivo).
 */
export interface AlertSink {
  /** `false` quando não há `url` configurada (sink no-op). */
  readonly enabled: boolean;
  /** Dispara o alerta. Sempre resolve; nunca rejeita. */
  notify(event: AlertEvent): Promise<void>;
}

/** Opções de construção do sink de alertas (`createAlertSink`). */
export interface CreateAlertSinkOptions {
  /** `ALERT_WEBHOOK_URL` (Bot API do Telegram ou webhook genérico). Ausente → no-op. */
  url?: string;
  /** `ALERT_TELEGRAM_CHAT_ID` presente liga o modo Telegram (chat_id + text). */
  chatId?: string;
  /** `ALERT_MIN_INTERVAL_MS` já resolvido (use `resolveAlertMinIntervalMs`). */
  minIntervalMs?: number;
  logger: Logger;
  /** Relógio injetável (testes determinísticos). */
  now?: () => Date;
  /** `fetch` injetável (testes); default: `fetch` global do Node 24. */
  fetchFn?: typeof fetch;
  /** Timeout do POST por tentativa. */
  timeoutMs?: number;
}

/**
 * Resolve `ALERT_MIN_INTERVAL_MS`: inteiro positivo; vazio/inválido/não-positivo
 * cai no default (cooldown de 10 min) em vez de derrubar o boot por typo de env.
 */
export function resolveAlertMinIntervalMs(raw: string | number | undefined): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_ALERT_MIN_INTERVAL_MS;
  }
  const parsed = Number.parseInt((raw ?? '').trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_ALERT_MIN_INTERVAL_MS;
}

/** Escapa o mínimo de HTML exigido pelo `parse_mode: HTML` do Telegram. */
function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

/** Monta o payload estruturado (§2 do brief) — sem campos `undefined`. */
function buildPayload(event: AlertEvent, ts: string): Record<string, unknown> {
  return {
    service: ALERT_SERVICE,
    level: event.level ?? 'error',
    event: event.event,
    code: event.code,
    ...(event.reqId ? { reqId: event.reqId } : {}),
    ...(event.entityId ? { entityId: event.entityId } : {}),
    ...(event.summary ? { summary: event.summary } : {}),
    ...(event.url ? { url: event.url } : {}),
    ts,
  };
}

/** Renderiza o `text` legível (Telegram HTML) a partir do payload. */
function renderText(payload: Record<string, unknown>): string {
  const lines = [
    `🚨 <b>${escapeHtml(String(payload.event))}</b>`,
    `serviço: ${escapeHtml(String(payload.service))}`,
    `código: ${escapeHtml(String(payload.code))}`,
  ];
  if (payload.summary) lines.push(escapeHtml(String(payload.summary)));
  if (payload.entityId) lines.push(`entidade: ${escapeHtml(String(payload.entityId))}`);
  if (payload.reqId) lines.push(`reqId: ${escapeHtml(String(payload.reqId))}`);
  if (payload.url) lines.push(escapeHtml(String(payload.url)));
  lines.push(`ts: ${escapeHtml(String(payload.ts))}`);
  return lines.join('\n');
}

/**
 * Cria o sink de alertas a partir das credenciais de env. Sem `url` nasce
 * desabilitado (no-op silencioso); com `chatId` fala em modo Telegram.
 *
 * @param options URL/chatId, logger e injeções de relógio/`fetch`/timeout.
 * @returns `AlertSink` com `enabled` indicando se há canal configurado.
 * @example
 * ```ts
 * const sink = createAlertSink({ url: process.env.ALERT_WEBHOOK_URL, logger });
 * await sink.notify({ event: 'request.error', code: 'INTERNAL_ERROR', level: 'error' });
 * ```
 */
export function createAlertSink(options: CreateAlertSinkOptions): AlertSink {
  const logger = options.logger;
  const url = options.url?.trim();
  const chatId = options.chatId?.trim();
  const now = options.now ?? (() => new Date());
  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_ALERT_TIMEOUT_MS;
  const minIntervalMs = options.minIntervalMs ?? DEFAULT_ALERT_MIN_INTERVAL_MS;

  // Sem URL não há para onde emitir: sink desabilitado, `notify` é no-op silencioso.
  if (!url) {
    return {
      enabled: false,
      notify: async () => {},
    };
  }

  const lastSent = new Map<string, number>();
  const endpoint: string = url;

  async function post(body: Record<string, unknown>): Promise<boolean> {
    // 1 tentativa + 1 retry. Timeout curto por tentativa; nunca lança para fora.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetchFn(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        if (res.ok) return true;
        logger.warn('alert.delivery_rejected', {
          status: res.status,
          attempt: attempt + 1,
        });
      } catch (error) {
        logger.warn('alert.delivery_error', {
          attempt: attempt + 1,
          error: error instanceof Error ? error.name : 'unknown',
        });
      } finally {
        clearTimeout(timer);
      }
    }
    return false;
  }

  return {
    enabled: true,
    async notify(event: AlertEvent): Promise<void> {
      try {
        const key = `${event.code}::${event.entityId ?? ''}`;
        const timestamp = now().getTime();
        const previous = lastSent.get(key);
        if (previous !== undefined && timestamp - previous < minIntervalMs) {
          logger.debug('alert.suppressed', {
            code: event.code,
            entityId: event.entityId,
            sinceMs: timestamp - previous,
            minIntervalMs,
          });
          return;
        }
        // Reserva a chave ANTES do POST: dois sinais concorrentes não duplicam.
        lastSent.set(key, timestamp);

        const payload = buildPayload(event, now().toISOString());
        const text = renderText(payload);
        const body: Record<string, unknown> = chatId
          ? {
              chat_id: chatId,
              text,
              parse_mode: 'HTML',
              disable_web_page_preview: true,
            }
          : { ...payload, text };

        const delivered = await post(body);
        if (delivered) {
          logger.info('alert.sent', {
            event: event.event,
            code: event.code,
            entityId: event.entityId,
            channel: chatId ? 'telegram' : 'webhook',
          });
        } else {
          logger.error('alert.delivery_failed', {
            event: event.event,
            code: event.code,
            entityId: event.entityId,
          });
        }
      } catch (error) {
        // Blindagem final: nenhum caminho de `notify` pode derrubar o chamador.
        logger.error('alert.delivery_failed', {
          event: event.event,
          code: event.code,
          error: error instanceof Error ? error.name : 'unknown',
        });
      }
    },
  };
}
