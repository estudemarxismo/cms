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

/** Resultado (best-effort) da pré-instalação das deps do site no boot. */
export interface BootDepsWarmupResult {
  /** `true` quando o aquecimento concluiu (instalou ou já estava pronto). */
  ok: boolean;
  /**
   * `true` quando as deps do site estão prontas no clone após o aquecimento. É
   * `true` tanto quando o `npm ci` rodou agora quanto quando as deps já existiam
   * (cache) — por isso **não** significa "a credencial do registry funciona".
   */
  installed?: boolean;
  /**
   * `true` quando o `npm ci` rodou **agora** — isto é, quando a credencial do
   * registry foi de fato exercida. `false` quando o passo foi pulado (deps em cache):
   * o warm-up é um no-op e **não** prova que o registry autentica (o publish
   * seguinte é que vai exercer a credencial).
   */
  credentialExercised?: boolean;
  /** Motivo da falha (só quando `!ok`). */
  reason?: string;
}

/**
 * Pré-instala (best-effort) as dependências do site no clone persistente.
 *
 * Motivo: o `astro check` do publish precisa de `node_modules` no clone. Sem o
 * aquecimento de boot, o **primeiro publish** após um clone limpo pagaria o `npm
 * ci` inteiro dentro da requisição HTTP — risco de estourar o timeout do proxy
 * (Cloudflare ~100s / 524). Aqui a instalação começa no boot, em background,
 * então o publish encontra as deps prontas (cache). NUNCA lança: falha vira
 * `logger.warn` e o publish reinstala sob demanda.
 *
 * **Log honesto (Fix P0b-follow):** quando as deps já existiam, o `npm ci` (e
 * portanto a credencial do registry) **não** roda — em vez de um `warm_ok` que
 * sugeria sucesso do caminho de credencial, emitimos `site.deps.warm_skipped`
 * com `{ installed: true, credentialExercised: false }`. `site.deps.warm_ok`
 * fica reservado ao caso em que o `npm ci` realmente rodou.
 *
 * @param options Motor Git do site (só `ensureRuntimeDeps` é usado) e logger.
 * @returns Resultado com `ok` e, conforme o caso, `installed`/`credentialExercised` ou `reason`.
 */
export async function warmSiteDeps(options: {
  siteRepo: Pick<SiteRepoService, 'ensureRuntimeDeps'>;
  logger: Logger;
}): Promise<BootDepsWarmupResult> {
  try {
    const { credentialExercised } = await options.siteRepo.ensureRuntimeDeps();
    if (!credentialExercised) {
      // Deps já no clone (cache): o `npm ci` foi pulado e a credencial NÃO foi exercida.
      // Não fingir `warm_ok` — o publish seguinte é quem exercita o registry.
      options.logger.info('site.deps.warm_skipped', { installed: true, credentialExercised: false });
      return { ok: true, installed: true, credentialExercised: false };
    }
    options.logger.info('site.deps.warm_ok', { installed: true, credentialExercised: true });
    return { ok: true, installed: true, credentialExercised: true };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    options.logger.warn('site.deps.warm_failed', { reason });
    return { ok: false, reason };
  }
}
