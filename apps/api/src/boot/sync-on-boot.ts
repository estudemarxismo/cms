/**
 * Boot-sync *best-effort* do clone de `estudemarxismo/site` (hardening do incidente
 * de 16/12: o catálogo nascia vazio até alguém apertar "Sincronizar").
 *
 * ## Por que existe
 * Em produção o container do CMS sobe sem o clone do site; até este módulo, o
 * acervo publicado só aparecia depois de um `POST /api/site/sync` manual. Com o
 * volume persistente (`site_repo` no `docker-compose.yml`) o clone sobrevive a
 * deploys, mas um deploy limpo (ou a primeira subida) ainda precisava do clique
 * humano. Aqui a sincronização roda no boot, em background: o **bind da porta
 * nunca é bloqueado** e qualquer falha (ex.: credenciais do GitHub App ausentes)
 * vira um `logger.warn` — o servidor sobe normalmente e a UI mostra o estado
 * "nunca sincronizado".
 *
 * ## Desligar
 * `SYNC_ON_BOOT=false` desativa. Sem `SITE_REPO_PATH`/`SITE_REPO_REMOTE`
 * configurados o sync também não roda (nada a clonar).
 */
import type { SiteRepoService } from '../git/site-repo.js';
import type { Logger } from '../observability/logger.js';

/** Variáveis de ambiente relevantes para decidir/rodar o sync de boot. */
export interface SyncOnBootEnv {
  /** `false` (case-insensitive) desliga o sync de boot. */
  SYNC_ON_BOOT?: string;
  /** Caminho local do clone; precisa estar definido para o sync rodar. */
  SITE_REPO_PATH?: string;
  /** URL do remoto; precisa estar definida para o sync rodar. */
  SITE_REPO_REMOTE?: string;
}

/**
 * Decide se o sync de boot deve rodar.
 *
 * @param env Variáveis cruas (`process.env`) — apenas as chaves relevantes.
 * @returns `false` quando `SYNC_ON_BOOT=false` ou quando falta o caminho/remoto; `true` caso contrário.
 */
export function resolveSyncOnBoot(env: SyncOnBootEnv): boolean {
  if (env.SYNC_ON_BOOT?.trim().toLowerCase() === 'false') return false;
  return Boolean(env.SITE_REPO_PATH?.trim() && env.SITE_REPO_REMOTE?.trim());
}

/** Resultado (best-effort) de uma tentativa de sync de boot. */
export interface BootSyncResult {
  /** `true` quando o sync concluiu; `false` em qualquer falha. */
  ok: boolean;
  /** SHA do HEAD sincronizado (só quando `ok`). */
  headSha?: string;
  /** Motivo da falha (só quando `!ok`) — a mensagem do erro, para o log. */
  reason?: string;
}

/**
 * Executa `siteRepo.sync()` no boot de forma **best-effort**: NUNCA lança.
 * Sucesso → `logger.info`; falha → `logger.warn` com o motivo. O servidor sobe
 * em qualquer um dos casos (o `void` no chamador garante que o bind da porta não
 * espera por este sync).
 *
 * @param options Motor Git do site (só `sync` é usado) e logger.
 * @returns Resultado com `ok` e, conforme o caso, `headSha` ou `reason`.
 * @example
 * ```ts
 * void runBootSync({ siteRepo, logger: logger.child({ component: 'site-sync' }) });
 * ```
 */
export async function runBootSync(options: {
  siteRepo: Pick<SiteRepoService, 'sync'>;
  logger: Logger;
}): Promise<BootSyncResult> {
  try {
    const { headSha } = await options.siteRepo.sync();
    options.logger.info('site.sync.boot_ok', { headSha });
    return { ok: true, headSha };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    options.logger.warn('site.sync.boot_failed', { reason });
    return { ok: false, reason };
  }
}
