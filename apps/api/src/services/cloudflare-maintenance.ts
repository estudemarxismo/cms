/**
 * Toggle de manutenção via **Cloudflare Rulesets API** (Issue #30).
 *
 * ## Por que existe
 * O "modo manutenção" do portal precisa ser ligado/desligado pelo webmaster **sem
 * editar a regra no painel da Cloudflare**. A regra vive numa *dynamic redirect rule*
 * (fase `http_request_dynamic_redirect`); o que muda é apenas o campo `enabled`.
 * Este serviço conversa com a Rulesets API (`GET` do *entrypoint* + `PATCH` da regra).
 *
 * ## ⚠️ A Cloudflare **não** faz patch parcial (P0 do #30)
 * `PATCH /zones/{zone}/rulesets/{ruleset}/rules/{rule}` **substitui a definição
 * inteira** da regra: campos omitidos no corpo **são apagados**, não preservados
 * (doc oficial, *Update a rule in a ruleset*: "You must include all the rule fields
 * that you want to be part of the new rule definition"). Enviar só `{ enabled }`
 * zerava `expression`/`action`/`action_parameters` e a CF recusava o body inválido
 * (502 no CMS, regra intacta na borda). Por isso {@link buildRuleUpdatePayload}
 * clona a definição **completa** lida do *entrypoint* e altera apenas `enabled`.
 * `PUT` no ruleset inteiro continua proibido: ele reescreve **todas** as regras da fase.
 *
 * ## Degradação graciosa
 * As credenciais são lidas **em runtime** (nunca no boot): sem
 * `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ZONE_ID` + `CLOUDFLARE_MAINTENANCE_RULE_ID`
 * o serviço reporta `configured: false` e a rota responde `503`, sem derrubar o boot.
 *
 * ## Segurança
 * O token **nunca** sai em log nem em resposta: toda mensagem vinda da Cloudflare
 * passa por {@link redactSecrets} antes de virar erro/exceção.
 */
import type { Logger } from '../observability/logger.js';

/** Base da API pública da Cloudflare (v4). */
const CF_API_BASE = 'https://api.cloudflare.com/client/v4';

/** Timeout de cada chamada à Rulesets API (ms). */
export const CLOUDFLARE_REQUEST_TIMEOUT_MS = 10_000;

/** Nomes das variáveis de ambiente do toggle (runtime-only; nunca no boot). */
export const MAINTENANCE_ENV_KEYS = {
  token: 'CLOUDFLARE_API_TOKEN',
  zoneId: 'CLOUDFLARE_ZONE_ID',
  ruleId: 'CLOUDFLARE_MAINTENANCE_RULE_ID',
} as const;

/** Fonte de ambiente (default: `process.env`); injetável nos testes. */
export type MaintenanceEnv = Record<string, string | undefined>;

/** Configuração resolvida das três credenciais do toggle. */
export interface CloudflareMaintenanceConfig {
  apiToken: string;
  zoneId: string;
  ruleId: string;
}

/** Estado da regra de manutenção lido da Cloudflare. */
export interface MaintenanceState {
  enabled: boolean;
  ruleId: string;
  updatedAt?: string;
}

/** Resultado de uma alternância (inclui transição para a trilha de auditoria). */
export interface MaintenanceToggleResult extends MaintenanceState {
  previousEnabled: boolean;
  changed: boolean;
}

/**
 * Erro de configuração ausente: o toggle não está configurado no ambiente.
 * A rota traduz para `503 MAINTENANCE_NOT_CONFIGURED` com o `hint` acionável.
 */
export class MaintenanceNotConfiguredError extends Error {
  /** Código estável do contrato de erro. */
  readonly code = 'MAINTENANCE_NOT_CONFIGURED' as const;
  /** Passo a passo para o operador configurar as credenciais. */
  readonly hint: string;
  /** Variáveis de ambiente ausentes (sem valores). */
  readonly missing: string[];

  constructor(missing: string[]) {
    super('Toggle de manutenção não configurado neste ambiente.');
    this.name = 'MaintenanceNotConfiguredError';
    this.missing = missing;
    this.hint =
      `Defina ${missing.join(', ')} no ambiente do CMS (runtime-only, sem reiniciar o boot) ` +
      'com um token de API do Cloudflare com permissão de edição de Rulesets para a zona do site.';
  }
}

/**
 * Falha ao conversar com a Cloudflare Rulesets API (rede, timeout ou resposta de
 * erro). A rota traduz para `502 CLOUDFLARE_API_ERROR`; a mensagem já vem com o
 * token redigido.
 */
export class CloudflareApiError extends Error {
  /** Código estável do contrato de erro. */
  readonly code = 'CLOUDFLARE_API_ERROR' as const;
  /** Código numérico devolvido pela Cloudflare (`errors[0].code`), se houver. */
  readonly cfCode: number | null;
  /** Status HTTP da resposta da Cloudflare (`null` em falha de rede/timeout). */
  readonly status: number | null;

  constructor(message: string, options: { cfCode?: number | null; status?: number | null } = {}) {
    super(message);
    this.name = 'CloudflareApiError';
    this.cfCode = options.cfCode ?? null;
    this.status = options.status ?? null;
  }
}

/**
 * Substitui ocorrências de segredos por `***` num texto (mensagens de erro/log).
 * Ignora segredos curtos (< 4 chars) para não mascarar palavras comuns.
 *
 * @param text Texto de origem (mensagem da Cloudflare, linha de log…).
 * @param secrets Valores sensíveis a redigir (ex.: o API token).
 * @returns O texto com cada segredo trocado por `***`.
 */
export function redactSecrets(text: string, secrets: (string | undefined)[]): string {
  let redacted = text;
  for (const secret of secrets) {
    if (secret && secret.length >= 4) {
      redacted = redacted.split(secret).join('***');
    }
  }
  return redacted;
}

/**
 * Lê as três credenciais do toggle do ambiente. Retorna `null` quando qualquer uma
 * estiver ausente (degradação graciosa: a rota responde `configured: false`/`503`).
 *
 * @param env Fonte de ambiente (default `process.env`).
 * @returns Configuração pronta para uso ou `null`.
 */
export function resolveMaintenanceConfig(env: MaintenanceEnv = process.env): CloudflareMaintenanceConfig | null {
  const apiToken = env[MAINTENANCE_ENV_KEYS.token]?.trim();
  const zoneId = env[MAINTENANCE_ENV_KEYS.zoneId]?.trim();
  const ruleId = env[MAINTENANCE_ENV_KEYS.ruleId]?.trim();
  if (!apiToken || !zoneId || !ruleId) return null;
  return { apiToken, zoneId, ruleId };
}

/** Variáveis ausentes (para a mensagem do `503`), na ordem do contrato. */
function missingEnvKeys(env: MaintenanceEnv): string[] {
  return Object.values(MAINTENANCE_ENV_KEYS).filter((key) => !env[key]?.trim());
}

/** Opções de construção do serviço. */
export interface CloudflareMaintenanceServiceOptions {
  /** Fonte de ambiente (default `process.env`); lida a cada chamada (runtime-only). */
  env?: MaintenanceEnv;
  /** Implementação de `fetch` (default `globalThis.fetch`); injetável nos testes. */
  fetchFn?: typeof fetch;
  /** Timeout por chamada (ms); default {@link CLOUDFLARE_REQUEST_TIMEOUT_MS}. */
  timeoutMs?: number;
  /** Logger estruturado (recebe falhas da CF já com o token redigido). */
  logger?: Logger;
}

/**
 * Campos que a Cloudflare **devolve** no `GET` do *entrypoint* mas não aceita no
 * corpo do `PATCH` da regra (`id`/`version`/`last_updated` são read-only; `position`
 * moveria a regra e não é nosso objetivo — o toggle nunca reordena o ruleset).
 */
const NON_WRITABLE_RULE_FIELDS: readonly string[] = ['id', 'version', 'last_updated', 'position'];

/**
 * Monta o corpo do `PATCH` da regra a partir da definição lida do *entrypoint*.
 *
 * **A Cloudflare não faz patch parcial**, então o corpo precisa ser a definição
 * **completa** da regra (`expression`, `action`, `action_parameters`, `description`,
 * `ref`, `logging`…) com apenas `enabled` trocado. A cópia é fiel: nenhum campo é
 * normalizado, renomeado ou omitido — só os read-only são descartados.
 *
 * @param rule Definição da regra como veio do `GET …/entrypoint`.
 * @param enabled Estado desejado (único campo alterado).
 * @returns Corpo pronto para `JSON.stringify` (objeto completo + `enabled`).
 * @throws {CloudflareApiError} se a regra vier sem `expression`/`action` (nunca
 *   reescrever a regra com uma definição incompleta).
 */
export function buildRuleUpdatePayload(
  rule: Record<string, unknown>,
  enabled: boolean,
): Record<string, unknown> {
  const expression = rule.expression;
  const action = rule.action;
  if (typeof expression !== 'string' || expression.trim() === '' || typeof action !== 'string') {
    throw new CloudflareApiError(
      'A regra de manutenção veio do entrypoint sem `expression`/`action`: ' +
        'abortando a escrita para não sobrescrever a regra da Cloudflare com uma definição incompleta.',
      { status: null, cfCode: null },
    );
  }
  const payload: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(rule)) {
    if (NON_WRITABLE_RULE_FIELDS.includes(key)) continue;
    payload[key] = value;
  }
  payload.enabled = enabled;
  return payload;
}

/**
 * Cliente do toggle de manutenção sobre a Cloudflare Rulesets API.
 *
 * @example
 * ```ts
 * const svc = new CloudflareMaintenanceService();
 * svc.isConfigured();               // false sem as 3 envs
 * await svc.getState();             // GET do entrypoint → { enabled, ruleId, updatedAt }
 * await svc.setEnabled(true);       // PATCH da regra completa (só `enabled` muda)
 * ```
 */
export class CloudflareMaintenanceService {
  private readonly env: MaintenanceEnv;
  private readonly fetchFn?: typeof fetch;
  private readonly timeoutMs: number;
  private readonly logger?: Logger;

  constructor(options: CloudflareMaintenanceServiceOptions = {}) {
    this.env = options.env ?? process.env;
    this.fetchFn = options.fetchFn;
    this.timeoutMs = options.timeoutMs ?? CLOUDFLARE_REQUEST_TIMEOUT_MS;
    this.logger = options.logger;
  }

  /** `true` quando as três credenciais do toggle estão presentes no ambiente. */
  isConfigured(): boolean {
    return resolveMaintenanceConfig(this.env) !== null;
  }

  /**
   * Lê o estado REAL da regra de manutenção na Cloudflare (não confia no espelho
   * local em `site_settings`).
   *
   * @returns Estado atual `{ enabled, ruleId, updatedAt }`.
   * @throws {MaintenanceNotConfiguredError} quando as credenciais estão ausentes.
   * @throws {CloudflareApiError} em falha de rede/timeout/resposta de erro da CF.
   */
  async getState(): Promise<MaintenanceState> {
    const config = this.requireConfig();
    const entrypoint = await this.fetchEntrypoint(config);
    const rule = findRule(entrypoint.rules, config.ruleId);
    return {
      enabled: rule.enabled === true,
      ruleId: config.ruleId,
      updatedAt: rule.last_updated ?? entrypoint.last_updated,
    };
  }

  /**
   * Alterna a regra para `enabled` enviando a definição **completa** da regra
   * (`expression`/`action`/`action_parameters` intactos) com apenas `enabled` trocado —
   * a CF **não** faz patch parcial (ver {@link buildRuleUpdatePayload}).
   *
   * Idempotente: quando o estado atual já é o pedido, não dispara o `PATCH` e
   * devolve `changed: false`.
   *
   * @param enabled Estado desejado da regra.
   * @returns Estado novo + transição (`previousEnabled`, `changed`).
   * @throws {MaintenanceNotConfiguredError} sem credenciais.
   * @throws {CloudflareApiError} em falha de rede/timeout/resposta de erro da CF.
   */
  async setEnabled(enabled: boolean): Promise<MaintenanceToggleResult> {
    const config = this.requireConfig();
    const entrypoint = await this.fetchEntrypoint(config);
    const rule = findRule(entrypoint.rules, config.ruleId);
    const previousEnabled = rule.enabled === true;

    if (previousEnabled === enabled) {
      return {
        enabled,
        ruleId: config.ruleId,
        updatedAt: rule.last_updated ?? entrypoint.last_updated,
        previousEnabled,
        changed: false,
      };
    }

    const patched = await this.patchRule(config, entrypoint.rulesetId, rule, enabled);
    return {
      enabled,
      ruleId: config.ruleId,
      updatedAt: patched.last_updated ?? entrypoint.last_updated,
      previousEnabled,
      changed: true,
    };
  }

  private requireConfig(): CloudflareMaintenanceConfig {
    const config = resolveMaintenanceConfig(this.env);
    if (!config) {
      throw new MaintenanceNotConfiguredError(missingEnvKeys(this.env));
    }
    return config;
  }

  private async fetchEntrypoint(config: CloudflareMaintenanceConfig) {
    const path = `/zones/${config.zoneId}/rulesets/phases/http_request_dynamic_redirect/entrypoint`;
    const body = await this.request(config, path, { method: 'GET' });
    const result = asRecord(body.result);
    const rulesetId = typeof result?.id === 'string' ? result.id : null;
    if (!rulesetId) {
      throw new CloudflareApiError(
        'A Cloudflare não devolveu o ruleset de entrada da fase de redirect dinâmico.',
        { status: null, cfCode: null },
      );
    }
    const rules = Array.isArray(result?.rules) ? result.rules.map(asRecord) : [];
    return {
      rulesetId,
      rules: rules.filter((r): r is Record<string, unknown> => r !== null),
      last_updated: typeof result?.last_updated === 'string' ? result.last_updated : undefined,
    };
  }

  private async patchRule(
    config: CloudflareMaintenanceConfig,
    rulesetId: string,
    rule: Record<string, unknown>,
    enabled: boolean,
  ): Promise<{ last_updated?: string }> {
    const path = `/zones/${config.zoneId}/rulesets/${rulesetId}/rules/${config.ruleId}`;
    // Corpo COMPLETO: a CF substitui a definição inteira da regra no `PATCH`
    // ("CF não faz patch parcial"), então mandar só `enabled` apagaria
    // `expression`/`action`/`action_parameters`.
    const body = await this.request(config, path, {
      method: 'PATCH',
      body: JSON.stringify(buildRuleUpdatePayload(rule, enabled)),
    });
    const result = asRecord(body.result);
    return { last_updated: typeof result?.last_updated === 'string' ? result.last_updated : undefined };
  }

  private async request(
    config: CloudflareMaintenanceConfig,
    path: string,
    init: { method: string; body?: string },
  ): Promise<Record<string, unknown>> {
    const secrets = [config.apiToken, config.zoneId, config.ruleId];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const fetchImpl = this.fetchFn ?? globalThis.fetch;

    let response: Response;
    try {
      response = await fetchImpl(`${CF_API_BASE}${path}`, {
        method: init.method,
        headers: {
          Authorization: `Bearer ${config.apiToken}`,
          'Content-Type': 'application/json',
        },
        body: init.body,
        signal: controller.signal,
      });
    } catch (error) {
      throw this.transportError(error, init.method, path, secrets);
    } finally {
      clearTimeout(timer);
    }

    const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    const cfError = firstCfError(body);
    if (!response.ok || body?.success === false || cfError) {
      throw this.apiError(response, cfError, init.method, path, secrets);
    }

    return body ?? {};
  }

  /** Traduz falha de transporte (rede/timeout) em `CloudflareApiError` redigido. */
  private transportError(
    error: unknown,
    method: string,
    path: string,
    secrets: (string | undefined)[],
  ): CloudflareApiError {
    const timedOut = error instanceof Error && error.name === 'AbortError';
    const detail = error instanceof Error ? error.message : String(error);
    const message = redactSecrets(
      timedOut
        ? `A Cloudflare Rulesets API não respondeu em ${this.timeoutMs}ms (timeout).`
        : `Falha de rede ao conversar com a Cloudflare Rulesets API: ${detail}`,
      secrets,
    );
    this.logger?.warn('maintenance.cloudflare_request_failed', {
      method,
      path: sanitizePath(path, secrets),
      reason: timedOut ? 'timeout' : 'network',
    });
    return new CloudflareApiError(message, { status: null, cfCode: null });
  }

  /** Traduz resposta de erro da Cloudflare em `CloudflareApiError` redigido. */
  private apiError(
    response: Response,
    cfError: { code: number | null; message: string } | null,
    method: string,
    path: string,
    secrets: (string | undefined)[],
  ): CloudflareApiError {
    const fallback = response.ok
      ? 'A Cloudflare recusou a operação.'
      : `Cloudflare respondeu HTTP ${response.status}.`;
    const message = redactSecrets(cfError?.message ?? fallback, secrets);
    this.logger?.warn('maintenance.cloudflare_api_error', {
      method,
      path: sanitizePath(path, secrets),
      status: response.status,
      cfCode: cfError?.code ?? null,
      cfMessage: message,
    });
    return new CloudflareApiError(message, { status: response.status, cfCode: cfError?.code ?? null });
  }
}

/** Coage um valor desconhecido a `Record<string, unknown>` (ou `null`). */
function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

/** Caminho sem os segredos interpolados (para log seguro). */
function sanitizePath(path: string, secrets: (string | undefined)[]): string {
  return redactSecrets(path, secrets);
}

/** Localiza a regra de manutenção pelo `id` no array do *entrypoint*. */
function findRule(
  rules: Record<string, unknown>[],
  ruleId: string,
): Record<string, unknown> & { enabled?: boolean; last_updated?: string } {
  const rule = rules.find((candidate) => candidate.id === ruleId);
  if (!rule) {
    throw new CloudflareApiError(
      `Regra de manutenção (${ruleId}) não encontrada no ruleset de entrada da Cloudflare. ` +
        'Confira CLOUDFLARE_MAINTENANCE_RULE_ID.',
      { status: null, cfCode: null },
    );
  }
  return rule as Record<string, unknown> & { enabled?: boolean; last_updated?: string };
}

/** Extrai `errors[0]` (`{code,message}`) do corpo de erro da Cloudflare, se houver. */
function firstCfError(body: Record<string, unknown> | null): { code: number | null; message: string } | null {
  const errors = body?.errors;
  if (!Array.isArray(errors) || errors.length === 0) return null;
  const first = asRecord(errors[0]);
  if (!first) return null;
  return {
    code: typeof first.code === 'number' ? first.code : null,
    message: typeof first.message === 'string' ? first.message : 'Erro retornado pela Cloudflare.',
  };
}
