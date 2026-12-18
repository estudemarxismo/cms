/**
 * Instrumentação de **duração por estágio** do publish ("Opção A", 18/12).
 *
 * ## Por que existe
 * O publish via PR encadeia estágios caros e heterogêneos (worktree, `npm ci`,
 * `astro check`, commit, push, PR, bookkeeping). Sem medir cada estágio não há
 * como provar onde o tempo é gasto nem se uma otimização (ex.: cache de deps)
 * de fato ajudou — "provavelmente minutos" não é evidência.
 *
 * ## Contrato
 * Cada estágio emite **uma linha estruturada** `publish.stage` com `{ stage, ms }`
 * (e campos extras opcionais). O campo `ms` é um inteiro (arredondado) para
 * facilitar agregação em `docker logs`/Loki. O evento é `info` (caminho normal),
 * nunca inclui payload editorial nem PII (respeita as regras do `logger`).
 *
 * `stage` é um rótulo estável e curto: `deps_install`, `astro_check`,
 * `worktree_add`, `git_commit`, `git_push`, `pr_create`, `bookkeeping`,
 * `repo_total`, `publish_total`.
 */
import type { Logger } from './logger.js';

/** Evento de log canônico das durações por estágio do publish. */
export const STAGE_TIMING_EVENT = 'publish.stage';

/**
 * Emite a duração de um estágio (`publish.stage { stage, ms, ...extra }`).
 *
 * Isolado para reuso entre o motor Git (`site-repo.ts`) e a rota de publish,
 * garantindo o **mesmo** formato de linha em todos os estágios.
 *
 * @param logger Logger estruturado (opcional — ausente, nada é emitido).
 * @param stage Rótulo do estágio (`deps_install`, `astro_check`, …).
 * @param startedAt Instante inicial obtido por `performance.now()`.
 * @param extra Campos adicionais (ex.: `{ installed: false }`).
 */
export function logStage(
  logger: Logger | undefined,
  stage: string,
  startedAt: number,
  extra: Record<string, unknown> = {},
): void {
  logger?.info(STAGE_TIMING_EVENT, {
    stage,
    ms: Math.round(performance.now() - startedAt),
    ...extra,
  });
}

/**
 * Executa `fn`, mede a duração e emite `publish.stage { stage, ms, ...extra }`.
 *
 * O log sai em `finally`: uma falha do estágio **também** é cronometrada (útil
 * para diagnosticar timeouts). `describe` deriva campos extras do resultado
 * (ex.: `installed`/`cached` do estágio de deps) — só aplicado em sucesso.
 *
 * @param logger Logger estruturado (opcional).
 * @param stage Rótulo do estágio.
 * @param fn Trabalho a cronometrar.
 * @param describe Deriva campos extras a partir do resultado de `fn`.
 * @returns O resultado de `fn` (a medição não altera o valor nem engole erros).
 * @example
 * ```ts
 * const deps = await measureStage(logger, 'deps_install', () => install(), (r) => ({ installed: r.installed }));
 * ```
 */
export async function measureStage<T>(
  logger: Logger | undefined,
  stage: string,
  fn: () => Promise<T>,
  describe?: (result: T) => Record<string, unknown>,
): Promise<T> {
  const startedAt = performance.now();
  let extra: Record<string, unknown> = {};
  try {
    const result = await fn();
    if (describe) extra = describe(result);
    return result;
  } finally {
    logStage(logger, stage, startedAt, extra);
  }
}
