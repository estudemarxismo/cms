/**
 * Endpoint **público** do estado do modo manutenção (follow-up do Issue #30).
 *
 * ## Por que existe
 * A página `/manutencao` do portal (`estudemarxismo.com.br`) é **estática** (Cloudflare
 * Workers Static Assets): ela não tem como saber se a regra de manutenção da Cloudflare
 * está ligada ou desligada. Sem esse dado, um visitante com o link salvo ficaria preso
 * na tela de manutenção mesmo depois de o site voltar ao ar. Este router expõe **um
 * booleano** para que o script da página (`@fe`) redirecione para `/` apenas quando o
 * site **não** estiver em manutenção.
 *
 * ## Contrato (`GET /api/maintenance/state`, sem autenticação)
 * | Situação | Resposta (sempre `200`) |
 * | :--- | :--- |
 * | envs `CLOUDFLARE_*` presentes, regra lida com sucesso | `{ enabled: true\|false, configured: true }` |
 * | envs ausentes (toggle não configurado neste ambiente) | `{ enabled: null, configured: false }` |
 * | envs presentes, Cloudflare inacessível/recusou | `{ enabled: null, configured: true, error: 'cf_unreachable' }` |
 *
 * `Cache-Control: public, max-age=15` — absorve picos de acessos e mantém o redirect
 * sensível ao toggle (não cachear mais que isso). O único dado exposto é o booleano:
 * **nunca** vão para a resposta o token, o `zone_id` nem o `rule_id`.
 *
 * ## CORS
 * O consumidor é o portal público (`estudemarxismo.com.br`), **cross-origin** para o CMS
 * (`central.estudemarxismo.com.br`): sem `Access-Control-Allow-Origin` o navegador
 * bloquearia a leitura da resposta e o redirect nunca aconteceria. Como o GET é anônimo,
 * sem credenciais/cookies e devolve um booleano público, `*` é seguro. É um *simple
 * request* (GET + `Accept`), então não há preflight `OPTIONS`.
 *
 * ## Observabilidade
 * A rota é cacheada e barata: uma falha da Cloudflare **não** é erro de operação (é um
 * estado previsto, fail-open) e vira uma linha **`debug`** — nada de spam em `warn`/`error`.
 */
import { Hono } from 'hono';
import type { Logger } from '../observability/logger.js';
import {
  CloudflareApiError,
  CloudflareMaintenanceService,
  MaintenanceNotConfiguredError,
} from '../services/cloudflare-maintenance.js';
import type { AppEnv } from '../types.js';

/** Caminho público do endpoint (usado nos testes e na documentação). */
export const MAINTENANCE_STATE_ENDPOINT_PATH = '/api/maintenance/state';

/**
 * `Cache-Control` do endpoint: 15 s. Curto de propósito — o estado precisa acompanhar o
 * toggle (a regra na Cloudflare muda em ~1 s), mas absorve picos de acessos simultâneos.
 */
export const MAINTENANCE_STATE_CACHE_CONTROL = 'public, max-age=15';

/**
 * Payload público. `enabled === null` significa "estado desconhecido" (não configurado
 * ou Cloudflare inacessível) — o cliente decide ficar na página (fail-open).
 */
export interface MaintenanceStatePayload {
  /** Regra de manutenção ligada? `null` quando o estado não pôde ser lido. */
  enabled: boolean | null;
  /** As envs `CLOUDFLARE_*` do toggle existem neste ambiente? */
  configured: boolean;
  /** Presente apenas quando `configured: true` e a Cloudflare não pôde ser lida. */
  error?: 'cf_unreachable';
}

/** Dependências do router público de manutenção. */
export interface MaintenanceStateRouterOptions {
  /** Logger estruturado (a falha da CF vira uma linha `debug`). */
  logger?: Logger;
  /** Serviço injetável (testes); default: sem logger para não duplicar aviso. */
  maintenanceService?: CloudflareMaintenanceService;
}

/**
 * Lê o estado do toggle traduzindo falhas previstas em payload (nunca em `4xx/5xx`).
 *
 * @param service Serviço do toggle (lê o estado real na Cloudflare).
 * @param logger Logger opcional; a falha da CF é registrada em `debug`.
 * @returns Payload público conforme a tabela do módulo.
 * @throws Repassa exceções **inesperadas** (bug) para o error boundary central → `500`.
 */
async function readMaintenanceState(
  service: CloudflareMaintenanceService,
  logger?: Logger,
): Promise<MaintenanceStatePayload> {
  if (!service.isConfigured()) return { enabled: null, configured: false };
  try {
    const state = await service.getState();
    return { enabled: state.enabled, configured: true };
  } catch (error) {
    // Envs sumiram entre o `isConfigured()` e a leitura → trata como não configurado.
    if (error instanceof MaintenanceNotConfiguredError) {
      return { enabled: null, configured: false };
    }
    // Fail-open: a CF não respondeu ou recusou. Não é erro de operação → `debug`.
    if (error instanceof CloudflareApiError) {
      logger?.debug('maintenance.state_unreachable', { reason: 'cf_unreachable' });
      return { enabled: null, configured: true, error: 'cf_unreachable' };
    }
    throw error;
  }
}

/**
 * Router público montado em `/api/maintenance` (issue #30-follow).
 *
 * @param options Logger e serviço injetáveis (default: cliente real da CF, **sem** logger).
 * @returns Hono router com `GET /state`.
 * @example
 * ```http
 * GET /api/maintenance/state → 200 { "enabled": false, "configured": true }
 * GET /api/maintenance/state → 200 { "enabled": null, "configured": false }        # sem envs
 * GET /api/maintenance/state → 200 { "enabled": null, "configured": true, "error": "cf_unreachable" }
 * ```
 */
export function createMaintenanceStateRouter(options: MaintenanceStateRouterOptions = {}) {
  const router = new Hono<AppEnv>();
  // Sem logger no serviço: a falha da CF é um estado previsto desta rota cacheada e não
  // pode virar `warn` a cada request (spam). O diagnóstico sai em `debug` abaixo.
  const service = options.maintenanceService ?? new CloudflareMaintenanceService();

  router.get('/state', async (c) => {
    c.header('Cache-Control', MAINTENANCE_STATE_CACHE_CONTROL);
    // Cross-origin a partir do portal público; GET anônimo e sem credenciais → `*` seguro.
    c.header('Access-Control-Allow-Origin', '*');
    const payload = await readMaintenanceState(service, options.logger);
    return c.json(payload);
  });

  return router;
}
