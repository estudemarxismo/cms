import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import type { Context } from 'hono';
import {
  ContentTypeSchema,
  PublishDraftInputSchema,
  resolveContentRelativePath,
  type ContentType,
  type IdiomaConteudo,
} from '@estudemarxismo/shared';
import { requireRole } from '../auth/middleware.js';
import { recordAuditLog, withTransaction, type CmsDatabase } from '../db/client.js';
import {
  contentItems,
  contentRevisions,
  editorialReviews,
  mediaAssets,
  publishRequests,
} from '../db/schema.js';
import { generateUuidV7 } from '../db/uuid.js';
import {
  SecretScanningBlockedError,
  type GitHubPublisherClient,
  type PullRequestResult,
} from '../git/github-app.js';
import { PUBLISH_ATTRIBUTION_LINE } from '../git/publish-attribution.js';
import { ContentValidationError, applySiteLifecycleStatus, serializeContentEntry } from '../git/serializer.js';
import {
  AstroCheckError,
  EDITORIAL_BRANCH_PREFIX,
  GitPushError,
  RegistryAuthError,
  type GitPushSubcode,
  type SiteRepoService,
} from '../git/site-repo.js';
import { findDraftRecordById, recordRevisionEvent } from '../services/content-repository.js';
import { canPublishViaPullRequest } from '../services/editorial-workflow.js';
import { validateDraftRecordGraphIntegrity } from '../services/graph-integrity.js';
import type { AlertSink } from '../observability/alert.js';
import {
  describeGitPushError,
  describeSecretScanningBlockedApiError,
} from '../observability/errors.js';
import type { Logger } from '../observability/logger.js';
import { logStage, measureStage } from '../observability/timing.js';
import {
  buildMediaUrlMap,
  generateImageVariants,
  MediaPublishError,
  resolveRevisionMediaForPublish,
  rewriteMediaReferences,
  type MediaVariantFile,
  type PublishableMediaAsset,
} from '../services/media-publish.js';
import { acquirePublishLock } from '../services/publish-lock.js';
import type { AppEnv } from '../types.js';

/** Dependências do router de publicação. */
export interface PublishRouterOptions {
  db: CmsDatabase;
  siteRepo?: SiteRepoService;
  githubClient?: GitHubPublisherClient;
  /** Executa `astro check` no worktree antes do commit. */
  runAstroCheck?: boolean;
  /** Sink de alertas (Fase 4.9 / #59). Ausente → nenhum alerta é emitido. */
  alert?: AlertSink;
  /** Logger estruturado; ausente → o pipeline de mídia fica silencioso. */
  logger?: Logger;
}

/**
 * Prepara as variantes de imagem (`avif`/`webp`) num **staging temporário** do CMS.
 *
 * Isolado do handler por dois motivos: manter a complexidade do fluxo de publish sob o
 * gate (`complexity` ≤ 20 em `routes|services`) e concentrar o ciclo de vida do staging
 * num único lugar. Nunca lança: falha na preparação vira `warn` e o publish segue só
 * com os originais.
 *
 * @param assets Assets de mídia resolvidos para o publish.
 * @param logger Logger raiz da aplicação (o `child` de `media-variants` é derivado aqui).
 * @returns `stagingDir` (a limpar pelo chamador) e as variantes efetivamente geradas.
 */
async function stageImageVariants(
  assets: PublishableMediaAsset[],
  logger?: Logger,
): Promise<{ stagingDir?: string; variants: MediaVariantFile[] }> {
  if (assets.length === 0) return { variants: [] };

  const mediaLogger = logger?.child({ component: 'media-variants' });
  const stagingDir = mkdtempSync(join(tmpdir(), 'estudemarxismo-media-variants-'));
  try {
    const variants = await generateImageVariants(assets, { outputDir: stagingDir, logger: mediaLogger });
    if (variants.length > 0) {
      mediaLogger?.info('media.variants_generated', {
        images: assets.length,
        count: variants.length,
        bytes: variants.reduce((total, variant) => total + variant.bytes, 0),
      });
    }
    return { stagingDir, variants };
  } catch (error) {
    // Falha inesperada do gerador (o não-fatal por asset já é tratado lá dentro):
    // descarta o staging e segue com os originais.
    mediaLogger?.warn('media.variants_staging_failed', {
      reason: error instanceof Error ? error.message : String(error),
    });
    rmSync(stagingDir, { recursive: true, force: true });
    return { variants: [] };
  }
}

/**
 * Arma o auto-merge (squash) do PR recém-aberto/reutilizado pelo publish de conteúdo.
 *
 * Chamado pelo handler **depois** de `commitPublishBookkeeping` devolver `null`
 * (bookkeeping persistido) e antes do `200`: os desfechos 409 (`STALE_DRAFT`) e 500
 * (falha não-stale na transação) retornam antes daqui e nunca deixam PR aberto com
 * auto-merge armado e sem linha em `publish_requests` (achado M1 do parecer do PR #232).
 *
 * **Nunca lança e nunca altera a resposta do publish.** `enableAutoMerge` já é
 * não-fatal por contrato (`{ enabled, reason }`); este helper isola o `try/catch`
 * (um cliente fora do contrato não derruba o publish) e registra
 * `publish.auto_merge_armed` (`info`) ou `publish.auto_merge_failed` (`warn` com o
 * `reason`, que o cliente trunca e nunca traz token).
 *
 * @param options.githubClient Cliente GitHub do publicador.
 * @param options.logger Logger raiz (ausente → silencioso).
 * @param options.prNumber Número do PR (novo ou reutilizado).
 * @param options.draftSlug Slug do rascunho (contexto do log).
 * @returns `true` quando o auto-merge foi armado; `false` em qualquer falha.
 * @example
 * ```ts
 * await armAutoMerge({ githubClient, logger, prNumber: pr.number, draftSlug: 'mais-valia' });
 * ```
 */
async function armAutoMerge(options: {
  githubClient: GitHubPublisherClient;
  logger?: Logger;
  prNumber: number;
  draftSlug: string;
}): Promise<boolean> {
  const { githubClient, logger, prNumber, draftSlug } = options;
  try {
    const result = await githubClient.enableAutoMerge(prNumber, 'SQUASH');
    if (result.enabled) {
      logger?.info('publish.auto_merge_armed', { prNumber, draftSlug, mergeMethod: 'SQUASH' });
      return true;
    }
    logger?.warn('publish.auto_merge_failed', {
      prNumber,
      draftSlug,
      reason: result.reason ?? 'motivo não informado',
    });
    return false;
  } catch (error) {
    logger?.warn('publish.auto_merge_failed', {
      prNumber,
      draftSlug,
      reason: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

/** Registro de rascunho resolvido (conteúdo ou página), não nulo. */
type DraftRecord = NonNullable<Awaited<ReturnType<typeof findDraftRecordById>>>;

/**
 * `true` quando o registro existe e **não** foi soft-deletado.
 *
 * Predicado de tipo: após `if (!isLiveDraftRecord(record)) return 404;` o TypeScript
 * estreita `record` para não-nulo, o que permite o handler seguir sem repetir a
 * checagem. Isolado do handler para manter a complexidade ciclomática sob o gate do
 * lint (≤ 20 em `routes|services`).
 *
 * @param record Registro resolvido por `findDraftRecordById` (ou `null`).
 * @returns `true` quando o rascunho está vivo (existe e não foi excluído).
 */
function isLiveDraftRecord(
  record: Awaited<ReturnType<typeof findDraftRecordById>>,
): record is DraftRecord {
  return record !== null && !record.draft.deletedAt;
}

/**
 * Erro-sentinela do CAS **reavaliado dentro da transação final** do publish
 * (Errata 2 do ADR-0010).
 *
 * A guarda de `resolvePublishVersionGuard` compara a versão com o snapshot lido no
 * **início** do handler (`publish.ts` → `findDraftRecordById`). Entre esse
 * carregamento e a transação de bookkeeping corre `commitAndPushBranch` (segundos de
 * I/O Git) — uma edição concorrente (`PATCH`, CAS ok, ainda permitida em `in_review`)
 * pode comitar v2 nesse intervalo e o publish publicaria o **corpo velho**. Lançar
 * este erro como **1ª instrução** da `withTransaction` final força `ROLLBACK` (nada
 * de bookkeeping) → o handler compensa o push/PR já ocorridos e responde
 * **409 `STALE_DRAFT`**.
 */
class StaleDraftError extends Error {
  /** Versão atual (fresca) da revisão, lida dentro da transação. */
  readonly currentVersion: number;
  /** Quem editou por último (fresco) — mesmo dado do guard de `:425`. */
  readonly lastEditedBy: string | null;
  /** Quando foi a última edição (fresca). */
  readonly lastEditedAt: string | null;

  constructor(info: {
    currentVersion: number;
    lastEditedBy: string | null;
    lastEditedAt: string | null;
  }) {
    super('STALE_DRAFT');
    this.name = 'StaleDraftError';
    this.currentVersion = info.currentVersion;
    this.lastEditedBy = info.lastEditedBy;
    this.lastEditedAt = info.lastEditedAt;
  }
}

/** Resultado do guard de versão do publish: aprovado (com a versão) ou o conflito já pronto. */
type PublishVersionGuard = { ok: true; expectedVersion: number } | { ok: false; response: Response };

/**
 * Guarda de concorrência otimista do publish (ADR-0010a) — avaliação **no carregamento**.
 *
 * O cliente envia a versão da revisão que carregou (`expectedVersion`, validada pelo
 * `PublishDraftInputSchema` do pacote compartilhado — corpo inválido é 400 `VALIDATION_ERROR`
 * antes daqui); se o servidor já está numa versão mais nova, o corpo que a aba tem é
 * **velho** e publicá-lo sobrescreveria a branch com conteúdo obsoleto — staleness de
 * NEGÓCIO, que o `git push --force-with-lease` não detecta (ele compara refs Git, não a
 * revisão).
 *
 * - divergente de `revision.version` → **409 `STALE_DRAFT`** com
 *   `{ currentVersion, lastEditedBy, lastEditedAt }` (o cliente recarrega e republica).
 *
 * **Escopo:** esta é a checagem barata de **entrada**. A edição que comita **durante**
 * o publish (janela do push) é coberta pela revalidação fresca dentro da transação
 * final (`StaleDraftError`). Isolada do handler para manter a complexidade ciclomática
 * do fluxo de publish sob o gate do lint (≤ 20 em `routes|services`).
 *
 * @param c Contexto Hono da requisição (para montar a resposta 409).
 * @param expectedVersion Versão declarada pelo cliente (inteiro > 0, já validado pelo schema).
 * @param revision Revisão carregada do banco (versão + quem/quando editou por último).
 * @returns `{ ok: true, expectedVersion }` quando a versão confere; `{ ok: false, response }` caso contrário.
 */
function resolvePublishVersionGuard(
  c: Context<AppEnv>,
  expectedVersion: number,
  revision: { version: number; lastEditedBy: string | null; lastEditedAt: string | null },
): PublishVersionGuard {
  if (expectedVersion !== revision.version) {
    return {
      ok: false,
      response: c.json(
        {
          error: 'STALE_DRAFT',
          message:
            'Este rascunho foi modificado em outra aba ou por outro colaborador depois que você o carregou. Recarregue a versão antes de publicar.',
          currentVersion: revision.version,
          lastEditedBy: revision.lastEditedBy ?? null,
          lastEditedAt: revision.lastEditedAt ?? null,
        },
        409,
      ),
    };
  }

  return { ok: true, expectedVersion };
}

/** Desfecho de erro do passo de verificação do publish (status HTTP + corpo JSON). */
interface PublishFailureOutcome {
  status: 409 | 422 | 502 | 503;
  body: Record<string, unknown>;
}

/** Contexto compartilhado pelos tradutores de falha do publish (auditoria/alerta). */
interface PublishFailureContext {
  db: CmsDatabase;
  actor: { id: string; email: string };
  draftId: string;
  draftSlug: string;
  branchName: string;
  relativePath: string;
  alert?: AlertSink;
  /** `true` quando a branch já empurrada foi removida do remoto (compensação do `stage: 'pr'`). */
  branchCompensated?: boolean;
}

/**
 * Traduz uma falha classificada de `git push` (`GitPushError`) do publish.
 *
 * - `BRANCH_CONFLICT` → **409 `PUBLISH_BRANCH_CONFLICT`** (branch editorial divergente
 *   — retry ou limpeza; nível `warn`, não é falha do servidor);
 * - `PERMISSION_DENIED` → **502 `PUBLISH_GIT_PUSH_DENIED`** (App sem `Contents:
 *   Read and write` no repo site);
 * - `LEASE_UNAVAILABLE` → **502 `PUBLISH_GIT_PUSH_FAILED`** (não deu para ler o SHA
 *   remoto; abortado sem sobrescrever);
 * - `SECRET_SCANNING_BLOCKED` → **422 `PUBLISH_SECRET_SCANNING_BLOCKED`** (push
 *   protection: conteúdo com cara de segredo) com `bypassUrl` (a URL `unblock-secret`
 *   do GitHub, ou `null`) e o `hint` acionável.
 *
 * Isolado do handler para manter a complexidade ciclomática do fluxo de publish sob o
 * gate do lint (≤ 20 em `routes|services`).
 */
async function resolveGitPushFailure(
  error: GitPushError,
  context: PublishFailureContext,
): Promise<PublishFailureOutcome> {
  const { db, actor, draftId, draftSlug, branchName, relativePath, alert } = context;
  const descriptor = describeGitPushError(error);
  const isConflict = error.subcode === 'BRANCH_CONFLICT';
  const isSecretScanning = error.subcode === 'SECRET_SCANNING_BLOCKED';
  const auditAction: Record<GitPushSubcode, string> = {
    BRANCH_CONFLICT: 'draft.publish_branch_conflict',
    PERMISSION_DENIED: 'draft.publish_push_denied',
    LEASE_UNAVAILABLE: 'draft.publish_push_failed',
    TIMEOUT: 'draft.publish_push_timeout',
    SECRET_SCANNING_BLOCKED: 'draft.publish_secret_scanning_blocked',
  };

  await recordAuditLog(db, {
    actorId: actor.id,
    actorEmail: actor.email,
    action: auditAction[error.subcode],
    entityType: 'draft',
    entityId: draftId,
    metadata: {
      branchName,
      relativePath,
      subcode: error.subcode,
      detail: error.detail?.slice(0, 500) ?? null,
      // P2: `detail` corta em 500 chars (antes da localização no GH013) — o extrato
      // sanitizado (`arquivo:linha`, sem o token da URL) fica num campo próprio.
      ...(isSecretScanning ? { locations: error.locations } : {}),
    },
  });
  // 409 é um conflito acionável (o editor resolve republicando), não um 5xx →
  // nível `warn` para não poluir o canal de alerta com retry normal de operação.
  void alert?.notify({
    event: isSecretScanning ? 'publish.secret_scanning_blocked' : 'publish.push_failed',
    code: descriptor.code,
    level: isConflict ? 'warn' : 'error',
    entityId: draftId,
    summary: `push do branch ${branchName} rejeitado ao publicar o rascunho ${draftSlug}`,
  });

  return {
    status: descriptor.status,
    body: {
      error: descriptor.code,
      message: error.hint,
      ...descriptor.extra,
      ...(isConflict ? { branchName } : {}),
    },
  };
}

/**
 * Compensa a branch editorial já empurrada quando o passo seguinte do publish (abrir o
 * PR) falha por push protection devolvida pela API (`SecretScanningBlockedError`,
 * `stage: 'pr'`).
 *
 * `commitAndPushBranch` roda antes de `createPullRequest`: sem a compensação a branch
 * ficaria órfã no remoto enquanto a mensagem diria que nada foi enviado (S1 do review
 * do PR #180). **Best-effort e não-fatal:** falha do `deleteRemoteBranch` vira `warn` +
 * alerta e o handler responde 422 com a mensagem que diz que a branch **não** foi
 * removida — nunca afirma o que não aconteceu. Roda fora de transação.
 *
 * @param error Erro capturado no `try` do push+PR.
 * @param context Estado do push (`pushedBranch`) e dependências (motor Git, ids, sinks).
 * @returns `true` somente quando a branch foi removida do remoto.
 */
async function compensateBranchAfterPrFailure(
  error: unknown,
  context: {
    pushedBranch: boolean;
    siteRepo: SiteRepoService;
    branchName: string;
    draftId: string;
    draftSlug: string;
    alert?: AlertSink;
    logger?: Logger;
  },
): Promise<boolean> {
  if (!context.pushedBranch || !(error instanceof SecretScanningBlockedError)) return false;
  try {
    const deleted = await context.siteRepo.deleteRemoteBranch(context.branchName);
    if (!deleted) throw new Error('deleteRemoteBranch recusou a branch');
    context.logger?.info('publish.secret_scanning_branch_deleted', {
      draftId: context.draftId,
      branchName: context.branchName,
    });
    return true;
  } catch (failure) {
    context.logger?.warn('publish.secret_scanning_compensation_failed', {
      draftId: context.draftId,
      branchName: context.branchName,
      reason: failure instanceof Error ? failure.message : String(failure),
    });
    void context.alert?.notify({
      event: 'publish.secret_scanning_compensation_failed',
      code: 'PUBLISH_SECRET_SCANNING_COMPENSATION_FAILED',
      level: 'error',
      entityId: context.draftId,
      summary:
        `Falha ao apagar a branch ${context.branchName} do rascunho ${context.draftSlug} após ` +
        'bloqueio de secret scanning na abertura do PR — limpeza manual necessária.',
    });
    return false;
  }
}

/**
 * Traduz a falha do passo de verificação do publish (`npm ci`/`astro check`):
 *
 * - `RegistryAuthError` → **503** `PUBLISH_REGISTRY_AUTH_MISSING` (credencial ausente
 *   **ou recusada** pelo registry é configuração de servidor, não erro de conteúdo) com
 *   o `hint` acionável do PAT;
 * - `AstroCheckError` → **422** `ASTRO_CHECK_FAILED` com `stage` (`install`/`check`)
 *   e o tail real da saída;
 * - `GitPushError` → **409** `PUBLISH_BRANCH_CONFLICT` / **422**
 *   `PUBLISH_SECRET_SCANNING_BLOCKED` / **502** `PUBLISH_GIT_PUSH_*` (push rejeitado
 *   por conflito de branch, push protection ou permissão do App);
 * - `SecretScanningBlockedError` → **422 `PUBLISH_SECRET_SCANNING_BLOCKED`** (push
 *   protection com `secret_scanning` no corpo da API) com `bypassUrl`;
 * - qualquer outra exceção → `null` (o chamador relança e o boundary trata).
 *
 * Isolado do handler para manter a complexidade ciclomática do fluxo de publish sob
 * o gate do lint (≤ 20 em `routes|services`).
 */
async function resolvePublishFailure(
  error: unknown,
  context: PublishFailureContext,
): Promise<PublishFailureOutcome | null> {
  const { db, actor, draftId, draftSlug, branchName, relativePath, alert } = context;

  if (error instanceof GitPushError) {
    return resolveGitPushFailure(error, context);
  }

  if (error instanceof RegistryAuthError) {
    // Credencial do registry npm privado ausente OU recusada: é CONFIGURAÇÃO de
    // servidor, não erro de conteúdo → 503 acionável (auditoria + alerta), nunca o
    // "timeout" genérico nem o 422 de install que mascaravam o 401/403 do npm ci
    // (Fix P0b de 17/12 + follow-up de classificação).
    await recordAuditLog(db, {
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'draft.registry_auth_missing',
      entityType: 'draft',
      entityId: draftId,
      metadata: { branchName, relativePath, detail: error.detail ?? null },
    });
    void alert?.notify({
      event: 'publish.registry_auth_missing',
      code: 'PUBLISH_REGISTRY_AUTH_MISSING',
      level: 'error',
      entityId: draftId,
      summary: `Registry privado sem credencial ao publicar o rascunho ${draftSlug}`,
    });
    return {
      status: 503,
      body: { error: 'PUBLISH_REGISTRY_AUTH_MISSING', message: error.hint },
    };
  }

  if (error instanceof AstroCheckError) {
    // Falha da verificação NÃO altera o status editorial (a transação ainda não
    // rodou): o rascunho permanece em `in_review`/`pr_open` e pode ser reenviado.
    await recordAuditLog(db, {
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'draft.astro_check_failed',
      entityType: 'draft',
      entityId: draftId,
      metadata: { branchName, relativePath, stage: error.stage, timeoutMs: error.timeoutMs },
    });
    // Fase 4.9 (#59): falha do `astro check` hoje é silenciosa para quem opera o
    // CMS → alerta (deduplicado por rascunho). Fora de qualquer transação.
    void alert?.notify({
      event: 'publish.astro_check_failed',
      code: 'ASTRO_CHECK_FAILED',
      level: 'error',
      entityId: draftId,
      summary: `astro check falhou no rascunho ${draftSlug}`,
    });
    // `stage` distingue a falha do `npm ci` (install) da do `astro check` (check)
    // tanto no corpo quanto no log (`site.deps.install_failed`/`check_failed`).
    // Falha de credencial no install NÃO cai aqui: vira RegistryAuthError → 503.
    return {
      status: 422,
      body: {
        error: 'ASTRO_CHECK_FAILED',
        message:
          error.stage === 'install'
            ? 'A instalação das dependências do site (`npm ci`) falhou. Nenhum Pull Request ' +
              'foi aberto. Veja o detalhe do npm em `outputSummary` e tente novamente.'
            : 'O `astro check` falhou no conteúdo a publicar. Nenhum Pull Request foi aberto. ' +
              'Corrija os erros e publique novamente.',
        stage: error.stage,
        outputSummary: error.outputSummary,
      },
    };
  }

  if (error instanceof SecretScanningBlockedError) {
    // Push protection bloqueou a escrita na API (corpo `secret_scanning`): erro de
    // CONTEÚDO (422) — o autor revisa/remove o segredo ou pede o bypass. Auditoria
    // própria + alerta, igual ao bloqueio do `git push`. A mensagem depende da
    // compensação da branch (S1): o bloqueio acontece depois do push.
    const branchCompensated = context.branchCompensated === true;
    const descriptor = describeSecretScanningBlockedApiError(error, { branchCompensated });
    await recordAuditLog(db, {
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'draft.publish_secret_scanning_blocked',
      entityType: 'draft',
      entityId: draftId,
      metadata: {
        branchName,
        relativePath,
        stage: descriptor.extra.stage,
        githubStatus: error.status,
        placeholderIds: error.placeholderIds,
        detail: error.detail?.slice(0, 500) ?? null,
        branchCompensated,
      },
    });
    void alert?.notify({
      event: 'publish.secret_scanning_blocked',
      code: descriptor.code,
      level: 'error',
      entityId: draftId,
      summary: `GitHub bloqueou a escrita do rascunho ${draftSlug} por secret scanning (push protection)`,
    });
    return {
      status: 422,
      body: { error: descriptor.code, message: descriptor.message, ...descriptor.extra },
    };
  }

  return null;
}

/** Contexto da compensação de um publish abortado por staleness (Errata 2 do ADR-0010). */
interface StaleCompensationContext {
  githubClient: GitHubPublisherClient;
  siteRepo: SiteRepoService;
  pr: PullRequestResult;
  branchName: string;
  draftId: string;
  draftSlug: string;
  alert?: AlertSink;
  logger?: Logger;
}

/**
 * Compensa o push/PR de um publish abortado por staleness (Errata 2 do ADR-0010).
 *
 * Quando o CAS reavaliado dentro da transação final detecta uma edição concorrente, o
 * `commitAndPushBranch` e o `createPullRequest` **já ocorreram** com o corpo velho.
 * Esta função desfaz esse par para não deixar conteúdo obsoleto publicável:
 *
 * 1. consulta o PR; se ele **não** foi mesclado, fecha-o (`closePullRequest`);
 * 2. se **não** mesclado, apaga a branch remota empurrada por este publish
 *    (`deleteRemoteBranch`).
 *
 * **PR já mesclado = o merge venceu a corrida:** a decisão aprovada (`t_b01bfbc4` §2.a)
 * manda **não** fechar e **não** apagar nesse caso — a branch é a evidência do conteúdo
 * velho que pode ter entrado e a limpeza é **manual** (alerta
 * `publish.stale_after_merge`). Se `getPullRequest` falhar, o estado do PR é
 * desconhecido e a limpeza segue (branch órfã é pior que limpar); o alerta de falha
 * cobre o operador.
 *
 * **Best-effort e não-fatal:** qualquer falha vira `warn` + alerta e o fluxo segue ao
 * 409 — o handler nunca grava `pr_open` com corpo velho, mesmo se a limpeza falhar.
 * Roda **fora** de qualquer transação (não segura `BEGIN` durante I/O de rede).
 *
 * @param context Cliente GitHub, motor Git, PR/branch deste publish e sinks de observabilidade.
 * @returns Promise resolvida após a tentativa (nunca rejeita).
 */
async function compensateStalePublish(context: StaleCompensationContext): Promise<void> {
  const { githubClient, siteRepo, pr, branchName, draftId, draftSlug, alert, logger } = context;

  // `true` quando o PR do corpo velho já foi **mesclado**: a branch é a EVIDÊNCIA do
  // incidente e a decisão aprovada manda preservá-la (limpeza manual). Desconhecido
  // (falha do `getPullRequest`) → a limpeza best-effort segue.
  let merged = false;

  try {
    const currentPr = await githubClient.getPullRequest(pr.number);
    if (currentPr.merged) {
      merged = true;
      logger?.warn('publish.stale_after_merge', { draftId, prNumber: pr.number });
      void alert?.notify({
        event: 'publish.stale_after_merge',
        code: 'PUBLISH_STALE_AFTER_MERGE',
        level: 'error',
        entityId: draftId,
        summary:
          `PR #${pr.number} do rascunho ${draftSlug} foi mesclado antes de a staleness ser detectada — ` +
          'o conteúdo velho pode ter entrado; a branch NÃO foi apagada. Revise manualmente.',
      });
    } else {
      await githubClient.closePullRequest(pr.number);
      logger?.info('publish.stale_pull_request_closed', { draftId, prNumber: pr.number });
    }
  } catch (error) {
    logger?.warn('publish.stale_close_pr_failed', {
      draftId,
      prNumber: pr.number,
      reason: error instanceof Error ? error.message : String(error),
    });
    void alert?.notify({
      event: 'publish.stale_compensation_failed',
      code: 'PUBLISH_STALE_COMPENSATION_FAILED',
      level: 'error',
      entityId: draftId,
      summary:
        `Falha ao fechar o PR #${pr.number} do rascunho ${draftSlug} após abortar por staleness — ` +
        'limpeza manual necessária.',
    });
  }

  // Merge venceu a corrida: **não** apagar a branch (é a evidência para a revisão
  // manual que o alerta `publish.stale_after_merge` e o runbook pedem).
  if (merged) {
    logger?.info('publish.stale_branch_kept_after_merge', { draftId, branchName });
    return;
  }

  try {
    await siteRepo.deleteRemoteBranch(branchName);
    logger?.info('publish.stale_branch_deleted', { draftId, branchName });
  } catch (error) {
    logger?.warn('publish.stale_delete_branch_failed', {
      draftId,
      branchName,
      reason: error instanceof Error ? error.message : String(error),
    });
    void alert?.notify({
      event: 'publish.stale_compensation_failed',
      code: 'PUBLISH_STALE_COMPENSATION_FAILED',
      level: 'error',
      entityId: draftId,
      summary:
        `Falha ao apagar a branch ${branchName} do rascunho ${draftSlug} após abortar por staleness — ` +
        'limpeza manual necessária.',
    });
  }
}

/**
 * Responde **409 `STALE_DRAFT`** a um publish abortado por staleness, após compensar o
 * push/PR já ocorridos (Errata 2 do ADR-0010). O corpo espelha o guard de entrada de
 * `resolvePublishVersionGuard`, porém com os dados **frescos** lidos na transação.
 *
 * @param c Contexto Hono da requisição.
 * @param error Erro-sentinela lançado dentro da transação (versão/quem/quando frescos).
 * @param context Dependências para a compensação (cliente GitHub, motor Git, PR/branch).
 * @returns A resposta 409 pronta.
 */
async function respondStaleAfterPublish(
  c: Context<AppEnv>,
  error: StaleDraftError,
  context: StaleCompensationContext,
): Promise<Response> {
  await compensateStalePublish(context);
  return c.json(
    {
      error: 'STALE_DRAFT',
      message:
        'Este rascunho foi modificado em outra aba ou por outro colaborador durante a publicação. ' +
        'A publicação foi abortada e nada foi gravado; recarregue a versão antes de publicar.',
      currentVersion: error.currentVersion,
      lastEditedBy: error.lastEditedBy,
      lastEditedAt: error.lastEditedAt,
    },
    409,
  );
}

/** Resultado da preparação do conteúdo do publish: pronto ou a resposta 400 já montada. */
type PreparedPublishContent =
  | {
      ok: true;
      serialized: ReturnType<typeof serializeContentEntry>;
      mediaToPublish: PublishableMediaAsset[];
    }
  | { ok: false; response: Response };

/**
 * Serializa o conteúdo e resolve/reescreve a mídia referenciada, traduzindo os dois
 * erros de **conteúdo** (400) sem tocar no Git/GitHub: `ContentValidationError` →
 * `CONTENT_VALIDATION_ERROR`; `MediaPublishError` → `MEDIA_VALIDATION_ERROR`. Reescreve
 * as referências internas de mídia para a URL pública servida pela Astro. Isolado do
 * handler para manter a complexidade do fluxo de publish sob o gate do lint.
 *
 * @param c Contexto Hono (para montar a resposta 400).
 * @param db Banco do CMS.
 * @param record Registro do rascunho (payload/corpo a serializar).
 * @param contentType Tipo editorial validado.
 * @param id Id da revisão (para resolver a mídia vinculada).
 * @returns Conteúdo serializado + mídia resolvida, ou a resposta 400 pronta.
 */
async function preparePublishContent(
  c: Context<AppEnv>,
  db: CmsDatabase,
  record: DraftRecord,
  contentType: ContentType,
  id: string,
): Promise<PreparedPublishContent> {
  let serialized: ReturnType<typeof serializeContentEntry>;
  try {
    // Fix P0 (17/12): o status do SITE ≠ o status editorial do CMS. O payload do
    // rascunho carrega o `status` cru do editor (tipicamente `rascunho`); serializá-lo
    // verbatim grava `status: rascunho` no frontmatter e a página some do portal (o
    // `content-store` do site só gera rota para `publicado`). Publicar = publicado no
    // site, então forçamos aqui, no ponto único do fluxo de PR, ANTES de serializar.
    serialized = serializeContentEntry(
      contentType,
      applySiteLifecycleStatus(contentType, record.draft.payload),
      record.draft.bodyMdx,
    );
  } catch (error) {
    if (error instanceof ContentValidationError) {
      return {
        ok: false,
        response: c.json(
          {
            error: 'CONTENT_VALIDATION_ERROR',
            message: 'Corrija os erros de validação antes de publicar.',
            fieldErrors: error.fieldErrors,
          },
          400,
        ),
      };
    }
    throw error;
  }

  let mediaToPublish: PublishableMediaAsset[];
  try {
    mediaToPublish = await resolveRevisionMediaForPublish(db, id);
  } catch (error) {
    if (error instanceof MediaPublishError) {
      return {
        ok: false,
        response: c.json(
          { error: 'MEDIA_VALIDATION_ERROR', message: error.message, fieldErrors: error.fieldErrors },
          400,
        ),
      };
    }
    throw error;
  }

  // Reescreve as referências internas `/api/media/files/<filename>` (frontmatter +
  // corpo MDX) para a URL pública servida pela Astro (`/media/<sha256-12>.<ext>`).
  // Sem esta reescrita, o arquivo copiado para `public/media/` ficaria órfão — o
  // site é estático e não possui a rota autenticada `/api/media/files/...`.
  serialized.content = rewriteMediaReferences(serialized.content, buildMediaUrlMap(mediaToPublish));
  return { ok: true, serialized, mediaToPublish };
}

/** Contexto da transação de bookkeeping do publish (Etapa 0.3 #38 + Errata 2 do ADR-0010). */
interface PublishBookkeepingContext {
  c: Context<AppEnv>;
  db: CmsDatabase;
  githubClient: GitHubPublisherClient;
  siteRepo: SiteRepoService;
  alert?: AlertSink;
  logger?: Logger;
  id: string;
  itemId: string;
  fromStatus: string;
  draftSlug: string;
  pr: PullRequestResult;
  relativePath: string;
  branchName: string;
  commitSha: string;
  actor: { id: string; name: string; email: string };
  expectedVersion: number;
  mediaToPublish: PublishableMediaAsset[];
  variantFiles: MediaVariantFile[];
}

/**
 * Grava o bookkeeping do publish em UMA transação (`content_revisions`, `content_items`,
 * mídia, `editorial_reviews`, `publish_requests`, evento e auditoria). A transação cobre
 * **apenas** o banco — as chamadas de rede (`commitAndPushBranch`/`createPullRequest`)
 * ficam FORA do `BEGIN` (nunca segurar transação durante I/O Git/GitHub).
 *
 * **Errata 2 (ADR-0010):** a **1ª instrução** da transação reavalia
 * `content_revisions.version` contra `expectedVersion`. Como `withTransaction` é
 * `BEGIN IMMEDIATE` (fila in-process), qualquer save já comitado — inclusive os que
 * entraram na janela do push — é visto aqui. Versão divergente lança `StaleDraftError`
 * → `ROLLBACK` (nenhum bookkeeping) e a compensação do push/PR é acionada.
 *
 * @param context Banco, PR/branch deste publish, ator, mídia/variantes e observabilidade.
 * @returns `null` quando o bookkeeping foi comitado; a resposta **409 `STALE_DRAFT`** quando a revisão avançou.
 */
async function commitPublishBookkeeping(
  context: PublishBookkeepingContext,
): Promise<Response | null> {
  const {
    c,
    db,
    githubClient,
    siteRepo,
    alert,
    logger,
    id,
    itemId,
    fromStatus,
    draftSlug,
    pr,
    relativePath,
    branchName,
    commitSha,
    actor,
    expectedVersion,
    mediaToPublish,
    variantFiles,
  } = context;
  const now = new Date().toISOString();

  try {
    await withTransaction(db, async () => {
      const fresh = await db
        .select({
          version: contentRevisions.version,
          lastEditedBy: contentRevisions.lastEditedBy,
          lastEditedAt: contentRevisions.lastEditedAt,
        })
        .from(contentRevisions)
        .where(eq(contentRevisions.id, id))
        .get();
      if (!fresh || fresh.version !== expectedVersion) {
        throw new StaleDraftError({
          currentVersion: fresh?.version ?? expectedVersion,
          lastEditedBy: fresh?.lastEditedBy ?? null,
          lastEditedAt: fresh?.lastEditedAt ?? null,
        });
      }

      await db
        .update(contentRevisions)
        .set({ workflowStatus: 'pr_open', updatedAt: now })
        .where(eq(contentRevisions.id, id))
        .run();

      await db
        .update(contentItems)
        .set({ gitRelativePath: relativePath, updatedAt: now })
        .where(eq(contentItems.id, itemId))
        .run();

      // Etapa 0.9 (#44): grava a URL pública resolvida e marca o provedor de
      // armazenamento como `git_public` (asset agora versionado no repo do site).
      for (const asset of mediaToPublish) {
        await db
          .update(mediaAssets)
          .set({ publicUrl: asset.publicUrl, storageProvider: 'git_public', updatedAt: now })
          .where(eq(mediaAssets.id, asset.id))
          .run();
      }

      await db
        .insert(editorialReviews)
        .values({
          id: generateUuidV7(),
          contentRevisionId: id,
          pageRevisionId: null,
          reviewerId: actor.id,
          decision: 'approved',
          summaryNote: `PR #${pr.number} aberto no GitHub.`,
          createdAt: now,
        })
        .run();

      await db
        .insert(publishRequests)
        .values({
          id: generateUuidV7(),
          scope: 'content',
          contentRevisionId: id,
          pageRevisionId: null,
          requestedBy: actor.id,
          branchName,
          commitSha,
          prNumber: pr.number,
          prUrl: pr.url,
          prStatus: 'open',
          ciStatus: 'queued',
          createdAt: now,
          updatedAt: now,
        })
        .run();

      await recordRevisionEvent(db, {
        contentItemId: itemId,
        contentRevisionId: id,
        actorId: actor.id,
        eventType: 'pr_opened',
        fromStatus,
        toStatus: 'pr_open',
        note: `PR #${pr.number}`,
        createdAt: now,
      });

      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'draft.pr_opened',
        entityType: 'draft',
        entityId: id,
        metadata: {
          branchName,
          relativePath,
          commitSha,
          prNumber: pr.number,
          prUrl: pr.url,
        },
      });

      if (mediaToPublish.length > 0) {
        await recordAuditLog(db, {
          actorId: actor.id,
          actorEmail: actor.email,
          action: 'media.published',
          entityType: 'draft',
          entityId: id,
          metadata: {
            count: mediaToPublish.length,
            files: mediaToPublish.map((asset) => asset.publicUrl),
            // Etapa 6 (#47A): variantes avif/webp geradas (dimensões + bytes) para rastreio.
            variants: variantFiles.map((variant) => ({
              publicUrl: variant.publicUrl,
              format: variant.format,
              mimeType: variant.mimeType,
              widthPx: variant.widthPx,
              heightPx: variant.heightPx,
              bytes: variant.bytes,
            })),
            prNumber: pr.number,
          },
        });
      }
    });
    return null;
  } catch (error) {
    // Errata 2 (ADR-0010): a revisão avançou DURANTE o publish (janela do push).
    // Nada de bookkeeping foi comitado (ROLLBACK); o push/PR já ocorridos são
    // compensados best-effort e o cliente recebe 409 STALE_DRAFT com o "quem/quando"
    // FRESCO — nunca se grava `pr_open` com o corpo velho.
    if (error instanceof StaleDraftError) {
      return await respondStaleAfterPublish(c, error, {
        githubClient,
        siteRepo,
        pr,
        branchName,
        draftId: id,
        draftSlug,
        alert,
        logger,
      });
    }
    throw error;
  }
}

/**
 * Router de publicação montado em `/api/drafts` (autenticado; `revisor`/`webmaster`).
 *
 * Rotas: `POST /:id/publish` (serializa + branch + `astro check` + PR) e
 * `POST /:id/sync-pr` (reconcilia o estado do PR já aberto).
 *
 * **Contrato do publish (ADR-0010a):** o corpo é obrigatório —
 * `{ "expectedVersion": <versão da revisão carregada no cliente> }`. Ausente/inválido →
 * **400 `VALIDATION_ERROR`**; divergente da versão atual no servidor →
 * **409 `STALE_DRAFT`** com `{ currentVersion, lastEditedBy, lastEditedAt }` (o cliente
 * recarrega a revisão e republica). Nada é escrito no repositório nesses dois casos.
 *
 * @param options Banco, motor Git do site, cliente GitHub, `astro check` e sink de alertas.
 * @returns Hono router do fluxo de publicação via Pull Request.
 * @example
 * ```http
 * POST /api/drafts/:id/publish → 200 { "published": true, "branchName": "editorial/…", "pr": { "number": 12, "url": "…" } }
 * POST /api/drafts/:id/sync-pr → 200 { "pr": { … }, "status": "published" | "pr_open" }
 * ```
 */
export function createPublishRouter(options: PublishRouterOptions) {
  const router = new Hono<AppEnv>();

  router.post('/:id/publish', requireRole('revisor', 'webmaster'), async (c) => {
    const id = c.req.param('id');
    const record = await findDraftRecordById(options.db, id);
    if (!isLiveDraftRecord(record)) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    // ADR-0010b — single-flight lock por revisão. O CAS do ADR-0010a (dentro do `try`
    // abaixo) detecta a aba OBSOLETA (conteúdo mais velho), mas não o double-click nem duas
    // abas com a MESMA versão: ambas passam o guard e disputam o trecho crítico (status ->
    // push -> PR -> tx — a primeira só grava `pr_open` no fim, então a segunda ainda lê
    // `in_review`). O lock faz o mesmo rascunho rodar UMA vez; o concorrente recebe 409 na
    // hora (sem entrar na fila). Rascunhos diferentes têm chaves diferentes (não se bloqueiam).
    const publishLock = acquirePublishLock(id);
    if (!publishLock.acquired) {
      // Conflito acionável do CLIENTE (double-click/multi-aba), não falha do servidor: sem
      // auditoria nem alerta. A UI informa o início (`startedAt`) e libera o botão quando o
      // primeiro publish termina. Nada é escrito no repositório/GitHub nem no banco.
      return c.json(
        {
          error: 'PUBLISH_IN_PROGRESS',
          message:
            'Já existe uma publicação em andamento para este rascunho. Aguarde ela concluir antes de publicar novamente.',
          startedAt: publishLock.startedAt,
        },
        409,
      );
    }

    // Instrumentação "Opção A": marca o início do publish (após o lock) para emitir a
    // duração total (`publish_total`) ao fim, qualquer que seja o desfecho.
    const publishStart = performance.now();

    try {
      // ADR-0010a — concorrência otimista por revisão (CAS): a checagem vem ANTES de
      // qualquer trabalho de domínio (status/grafo/serialização/Git). É a mais barata
      // (compara dois inteiros) e a mais acionável — o operador precisa recarregar a
      // versão, não "corrigir" erros de domínio que a revisão mais nova já resolveu.
      // O corpo é validado pelo contrato canônico do pacote compartilhado
      // (`PublishDraftInputSchema`) — fonte única, sem parse inline no consumidor — e é
      // lido UMA vez aqui (`expectedVersion` também alimenta a revalidação fresca dentro
      // da transação final — Errata 2 do ADR-0010).
      const raw = await c.req.json().catch(() => null);
      const parsed = PublishDraftInputSchema.safeParse(raw);
      if (!parsed.success) {
        return c.json(
          { error: 'VALIDATION_ERROR', issues: parsed.error.flatten().fieldErrors },
          400,
        );
      }
      const versionGuard = resolvePublishVersionGuard(
        c,
        parsed.data.expectedVersion,
        record.revision,
      );
      if (!versionGuard.ok) return versionGuard.response;
      const publishVersion = versionGuard.expectedVersion;

      const parsedType = ContentTypeSchema.safeParse(record.draft.targetType);
      if (!parsedType.success || record.kind !== 'content') {
        return c.json(
          {
            error: 'UNSUPPORTED_PUBLISH_TARGET',
            message:
              'Publicação automática via MDX/JSON disponível apenas para coleções editoriais nesta fase.',
          },
          400,
        );
      }

      // Issue #39 — máquina de estados: só é possível abrir/atualizar Pull Request a partir de
      // `in_review` (fluxo normal) ou `pr_open` (republicação idempotente do mesmo branch).
      // Qualquer outro status é rejeitado antes de tocar no Git/GitHub (nada é escrito no repositório).
      // A checagem vem antes da de configuração do publicador para que o 409 seja observável
      // mesmo com o motor Git desligado (ver workflow-state-machine.test.ts).
      const statusCheck = canPublishViaPullRequest(record.draft.status);
      if (!statusCheck.allowed) {
        return c.json({ error: 'INVALID_STATUS_TRANSITION', message: statusCheck.reason }, 409);
      }

      // Etapa 0.8 (#43) — Gate do Grafo de Conhecimento. A validação referencial roda
      // ANTES de qualquer escrita no Git/GitHub (branch, worktree, PR). Um draft
      // "válido" no CMS que referencie slug inexistente, aponte `conceitos_chave`
      // para não-glossário, duplique namespace ou crie ciclo de pré-requisitos
      // quebraria o build do site — então rejeitamos com 409 GRAPH_INTEGRITY e a
      // lista de problemas, sem tocar no repositório. A checagem precede a de
      // configuração do publicador para ser observável mesmo com o motor Git desligado.
      const graphReport = await validateDraftRecordGraphIntegrity(options.db, {
        slug: record.draft.slug,
        targetType: parsedType.data,
        payload: record.draft.payload,
      });
      if (!graphReport.ok) {
        return c.json(
          {
            error: 'GRAPH_INTEGRITY',
            message:
              'O Grafo de Conhecimento possui referências inválidas. Corrija os problemas antes de publicar.',
            errors: graphReport.errors,
          },
          409,
        );
      }

      if (!options.siteRepo || !options.githubClient) {
        // Fase 4.9 (#59): motor Git/GitHub fora de config em produção indica env
        // quebrado (não erro do editor) → alerta, deduplicado por rascunho.
        void options.alert?.notify({
          event: 'publish.publisher_not_configured',
          code: 'PUBLISHER_NOT_CONFIGURED',
          level: 'error',
          entityId: id,
          summary: `Motor Git/GitHub não configurado ao publicar o rascunho ${record.draft.slug}`,
        });
        return c.json(
          {
            error: 'PUBLISHER_NOT_CONFIGURED',
            message: 'Motor Git ou GitHub App não configurado no servidor.',
          },
          503,
        );
      }

      const prepared = await preparePublishContent(c, options.db, record, parsedType.data, id);
      if (!prepared.ok) return prepared.response;
      const { serialized, mediaToPublish } = prepared;

      // Locals capturados após o guard de configuração: preservam o estreitamento de
      // tipo (`siteRepo`/`githubClient` não-undefined) dentro dos closures de
      // instrumentação (`measureStage`) — o estreitamento de `options.x` não sobrevive
      // a uma arrow function.
      const siteRepo = options.siteRepo;
      const githubClient = options.githubClient;

      const idioma = (serialized.validated.idioma as IdiomaConteudo | undefined) ?? 'pt-br';
      const relativePath = resolveContentRelativePath(parsedType.data, record.draft.slug, idioma);
      const branchName = `editorial/${parsedType.data}-${record.draft.slug}`;
      const actor = c.get('user');

      // Etapa 0.10 (#45): `astro check` LIGADO por padrão, antes de abrir/atualizar o PR.
      // Só desligamos com `runAstroCheck: false` explícito (env RUN_ASTRO_CHECK=false em dev).
      const runAstroCheck = options.runAstroCheck ?? true;

      // Etapa 6 (#47 parte A) — variantes `avif`/`webp` via `sharp`.
      //
      // Para cada imagem (JPEG/PNG) publicada, geramos as duas variantes **ao lado do
      // original** (`public/media/<sha256-12>.<fmt>`) num staging temporário do CMS, que
      // é copiado ao worktree junto dos originais e descartado no `finally` abaixo. O site
      // passa a renderizar `<picture>` avif → webp → original; o original permanece
      // intocado como fallback. **Não-fatal**: falha do `sharp` num asset (ou `sharp`
      // indisponível) vira `warn` e o publish continua com o original — publish nunca
      // quebra por imagem.
      const { stagingDir: variantStagingDir, variants: variantFiles } = await stageImageVariants(
        mediaToPublish,
        options.logger,
      );

      let commitSha: string;
      let pr: PullRequestResult;
      // `true` depois que `commitAndPushBranch` concluiu: a branch já está no remoto e
      // uma falha classificada no passo do PR precisa compensá-la (S1).
      let pushedBranch = false;
      try {
        ({ commitSha } = await siteRepo.commitAndPushBranch({
          branchName,
          relativePath,
          fileContent: serialized.content,
          commitMessage: `content(${parsedType.data}): publica ${record.draft.slug}`,
          runAstroCheck,
          assets: [
            ...mediaToPublish.map((asset) => ({
              relativePath: asset.publicRelativePath,
              sourcePath: asset.sourcePath,
            })),
            // Variantes geradas: mesmo diretório, mesmo basename, outra extensão.
            ...variantFiles.map((variant) => ({
              relativePath: variant.relativePath,
              sourcePath: variant.sourcePath,
            })),
          ],
        }));
        pushedBranch = true;

        // O PR abre dentro do mesmo `try`: falhas classificadas do PR (ex.: push
        // protection com `secret_scanning` no corpo da API) caem no mesmo contrato do
        // push (`resolvePublishFailure`), sem 500 genérico.
        pr = await measureStage(options.logger, 'pr_create', () =>
          githubClient.createPullRequest({
            title: `[CMS] ${parsedType.data}: ${record.draft.title}`,
            head: branchName,
            base: siteRepo.baseBranch,
            body: [
              `Publicação gerada pelo **Estude Marxismo CMS**.`,
              ``,
              `- **Coleção:** \`${parsedType.data}\``,
              `- **Slug:** \`${record.draft.slug}\``,
              `- **Arquivo:** \`${relativePath}\``,
              `- **Commit:** \`${commitSha.slice(0, 7)}\``,
              PUBLISH_ATTRIBUTION_LINE,
            ].join('\n'),
          }),
        );
      } catch (err) {
        // S1: push concluído + push protection bloqueando o PR (`stage: 'pr'`) → compensa
        // a branch antes de responder (a mensagem não pode dizer que nada foi enviado).
        const branchCompensated = await compensateBranchAfterPrFailure(err, {
          pushedBranch,
          siteRepo,
          branchName,
          draftId: id,
          draftSlug: record.draft.slug,
          alert: options.alert,
          logger: options.logger,
        });
        const failure = await resolvePublishFailure(err, {
          db: options.db,
          actor,
          draftId: id,
          draftSlug: record.draft.slug,
          branchName,
          relativePath,
          alert: options.alert,
          branchCompensated,
        });
        if (!failure) throw err;
        return c.json(failure.body, failure.status);
      } finally {
        // Staging das variantes é descartável: o que importa já está no commit do worktree.
        if (variantStagingDir) {
          rmSync(variantStagingDir, { recursive: true, force: true });
        }
      }

      // Etapa 0.3 (#38) + Errata 2 (ADR-0010): o bookkeeping é gravado em UMA transação
      // (que reavalia a versão como 1ª instrução). `commitPublishBookkeeping` devolve a
      // resposta 409 STALE_DRAFT quando a revisão avançou durante o push (compensando o
      // PR/branch já criados) ou `null` quando o bookkeeping foi comitado.
      const staleResponse = await measureStage(options.logger, 'bookkeeping', () =>
        commitPublishBookkeeping({
          c,
          db: options.db,
          githubClient,
          siteRepo,
          alert: options.alert,
          logger: options.logger,
          id,
          itemId: record.item.id,
          fromStatus: record.draft.status,
          draftSlug: record.draft.slug,
          pr,
          relativePath,
          branchName,
          commitSha,
          actor,
          expectedVersion: publishVersion,
          mediaToPublish,
          variantFiles,
        }),
      );
      if (staleResponse) return staleResponse;

      // Auto-merge (squash) do PR de conteúdo (ADR-0020 §2.6 + Errata / spec
      // `pipeline-conteudo` §7.2, site#107): armado só **depois** de o bookkeeping estar
      // persistido — achado M1 do parecer do PR #232: antes, um 500 não-stale na transação
      // deixava o PR aberto com auto-merge armado e sem linha em `publish_requests`
      // (o webhook não reconciliaria e a linha R do STRIDE — "quem publicou isto?" —
      // deixaria de valer). **Não-fatal:** falha vira `warn` e o publish segue 200
      // (resposta e `prStatus` inalterados).
      await armAutoMerge({
        githubClient,
        logger: options.logger,
        prNumber: pr.number,
        draftSlug: record.draft.slug,
      });

      return c.json({
        published: true,
        branchName,
        relativePath,
        commitSha,
        pr,
        media: mediaToPublish.map((asset) => ({
          id: asset.id,
          publicUrl: asset.publicUrl,
        })),
        // Etapa 6 (#47A): variantes geradas ao lado de cada imagem (o original segue como fallback).
        variants: variantFiles.map((variant) => ({
          format: variant.format,
          mimeType: variant.mimeType,
          publicUrl: variant.publicUrl,
          relativePath: variant.relativePath,
          widthPx: variant.widthPx,
          heightPx: variant.heightPx,
          bytes: variant.bytes,
        })),
      });
    } finally {
      publishLock.release();
      // Duração total do publish (qualquer desfecho) — instrumentação "Opção A".
      logStage(options.logger, 'publish_total', publishStart);
    }
  });

  router.post('/:id/sync-pr', requireRole('revisor', 'webmaster'), async (c) => {
    if (!options.githubClient) {
      return c.json(
        { error: 'PUBLISHER_NOT_CONFIGURED', message: 'GitHub App não configurado.' },
        503,
      );
    }

    const id = c.req.param('id');
    const record = await findDraftRecordById(options.db, id);
    if (!record || record.draft.deletedAt || record.kind !== 'content') {
      return c.json(
        { error: 'PR_NOT_FOUND', message: 'Rascunho sem Pull Request associado.' },
        404,
      );
    }

    const latestPr = await options.db
      .select()
      .from(publishRequests)
      .where(eq(publishRequests.contentRevisionId, id))
      .orderBy(desc(publishRequests.createdAt))
      .get();

    if (!latestPr || !latestPr.prNumber) {
      return c.json(
        { error: 'PR_NOT_FOUND', message: 'Rascunho sem Pull Request associado.' },
        404,
      );
    }

    const pr = await options.githubClient.getPullRequest(latestPr.prNumber);
    const now = new Date().toISOString();

    if (pr.merged && record.draft.status !== 'published') {
      const actor = c.get('user');
      // Etapa 0.3 (#38): transição para `published` + publish_requests + evento +
      // auditoria em UMA transação. `getPullRequest` (rede) já rodou FORA do BEGIN.
      await withTransaction(options.db, async () => {
        await options.db
          .update(contentRevisions)
          .set({ workflowStatus: 'published', updatedAt: now })
          .where(eq(contentRevisions.id, id))
          .run();

        await options.db
          .update(contentItems)
          .set({ publishedRevisionId: id, lifecycleStatus: 'publicado', updatedAt: now })
          .where(eq(contentItems.id, record.item.id))
          .run();

        await options.db
          .update(publishRequests)
          .set({ prStatus: 'merged', ciStatus: 'success', mergedAt: now, updatedAt: now })
          .where(eq(publishRequests.id, latestPr.id))
          .run();

        await recordRevisionEvent(options.db, {
          contentItemId: record.item.id,
          contentRevisionId: id,
          actorId: actor.id,
          eventType: 'published',
          fromStatus: record.draft.status,
          toStatus: 'published',
          note: `PR #${pr.number} mesclado`,
          createdAt: now,
        });

        await recordAuditLog(options.db, {
          actorId: actor.id,
          actorEmail: actor.email,
          action: 'draft.pr_merged',
          entityType: 'draft',
          entityId: id,
          metadata: { prNumber: pr.number, prUrl: pr.url },
        });
      });
    }

    // Etapa 0.10 (#45) — poda `editorial/<slug>` SOMENTE após merge confirmado.
    // Falha na limpeza é logada e não invalida a transição para `published`.
    if (pr.merged && options.siteRepo && latestPr.branchName.startsWith(EDITORIAL_BRANCH_PREFIX)) {
      try {
        await options.siteRepo.deleteRemoteBranch(latestPr.branchName);
      } catch (error) {
        console.warn(
          `[publish] falha ao podar branch ${latestPr.branchName} após merge do PR #${pr.number}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    return c.json({ pr, status: pr.merged ? 'published' : record.draft.status });
  });

  return router;
}

