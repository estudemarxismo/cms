import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import type { Context } from 'hono';
import {
  ContentTypeSchema,
  resolveContentRelativePath,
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
import type { GitHubPublisherClient } from '../git/github-app.js';
import { ContentValidationError, serializeContentEntry } from '../git/serializer.js';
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
import { describeGitPushError } from '../observability/errors.js';
import type { Logger } from '../observability/logger.js';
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
 * Lê a versão da revisão que o cliente carregou (`expectedVersion`) do corpo do
 * `POST /api/drafts/:id/publish`.
 *
 * **Contrato canônico:** `PublishDraftInputSchema` (`@estudemarxismo/shared`,
 * `estudemarxismo-schemas/src/api-contracts.ts`) — campo **obrigatório** desde o
 * ADR-0010a (concorrência otimista por revisão). Enquanto a versão `1.1.0` do
 * pacote (que traz o schema) não estiver publicada no GitHub Packages e pinada
 * aqui, a rota valida o único campo do contrato inline — a troca pelo
 * `safeParse` do pacote é o card de release (ver `docs/arquitetura-cms.md`
 * § Motor de publicação).
 *
 * @param raw Corpo já desserializado (`null` quando ausente/inválido).
 * @returns A versão (inteiro > 0) ou `null` quando o campo falta/é inválido.
 */
function readExpectedVersion(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = (raw as { expectedVersion?: unknown }).expectedVersion;
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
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
 * Guarda de concorrência otimista do publish (ADR-0010a).
 *
 * O cliente envia a versão da revisão que carregou (`expectedVersion`); se o servidor
 * já está numa versão mais nova, o corpo que a aba tem é **velho** e publicá-lo
 * sobrescreveria a branch com conteúdo obsoleto — staleness de NEGÓCIO, que o
 * `git push --force-with-lease` não detecta (ele compara refs Git, não a revisão).
 *
 * - `expectedVersion` ausente/inválido → **400 `VALIDATION_ERROR`** (campo obrigatório);
 * - divergente de `revision.version` → **409 `STALE_DRAFT`** com
 *   `{ currentVersion, lastEditedBy, lastEditedAt }` (o cliente recarrega e republica).
 *
 * Isolado do handler para manter a complexidade ciclomática do fluxo de publish sob o
 * gate do lint (≤ 20 em `routes|services`), como os demais tradutores de falha.
 *
 * @param c Contexto Hono da requisição (para ler o corpo JSON).
 * @param revision Revisão carregada do banco (versão + quem/quando editou por último).
 * @returns `null` quando a versão confere; a resposta pronta (400/409) caso contrário.
 */
async function resolvePublishVersionGuard(
  c: Context<AppEnv>,
  revision: { version: number; lastEditedBy: string | null; lastEditedAt: string | null },
): Promise<Response | null> {
  const expectedVersion = readExpectedVersion(await c.req.json().catch(() => null));

  if (expectedVersion === null) {
    return c.json(
      {
        error: 'VALIDATION_ERROR',
        message:
          'Informe a versão da revisão carregada (`expectedVersion`) para publicar. Recarregue o rascunho e tente novamente.',
      },
      400,
    );
  }

  if (expectedVersion !== revision.version) {
    return c.json(
      {
        error: 'STALE_DRAFT',
        message:
          'Este rascunho foi modificado em outra aba ou por outro colaborador depois que você o carregou. Recarregue a versão antes de publicar.',
        currentVersion: revision.version,
        lastEditedBy: revision.lastEditedBy ?? null,
        lastEditedAt: revision.lastEditedAt ?? null,
      },
      409,
    );
  }

  return null;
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
}

/**
 * Traduz uma falha classificada de `git push` (`GitPushError`) do publish.
 *
 * - `BRANCH_CONFLICT` → **409 `PUBLISH_BRANCH_CONFLICT`** (branch editorial divergente
 *   — retry ou limpeza; nível `warn`, não é falha do servidor);
 * - `PERMISSION_DENIED` → **502 `PUBLISH_GIT_PUSH_DENIED`** (App sem `Contents:
 *   Read and write` no repo site);
 * - `LEASE_UNAVAILABLE` → **502 `PUBLISH_GIT_PUSH_FAILED`** (não deu para ler o SHA
 *   remoto; abortado sem sobrescrever).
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
  const auditAction: Record<GitPushSubcode, string> = {
    BRANCH_CONFLICT: 'draft.publish_branch_conflict',
    PERMISSION_DENIED: 'draft.publish_push_denied',
    LEASE_UNAVAILABLE: 'draft.publish_push_failed',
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
    },
  });
  // 409 é um conflito acionável (o editor resolve republicando), não um 5xx →
  // nível `warn` para não poluir o canal de alerta com retry normal de operação.
  void alert?.notify({
    event: 'publish.push_failed',
    code: descriptor.code,
    level: isConflict ? 'warn' : 'error',
    entityId: draftId,
    summary: `push do branch ${branchName} rejeitado ao publicar o rascunho ${draftSlug}`,
  });

  return {
    status: descriptor.status === 409 ? 409 : 502,
    body: {
      error: descriptor.code,
      message: error.hint,
      ...descriptor.extra,
      ...(isConflict ? { branchName } : {}),
    },
  };
}

/**
 * Traduz a falha do passo de verificação do publish (`npm ci`/`astro check`):
 *
 * - `RegistryAuthError` → **503** `PUBLISH_REGISTRY_AUTH_MISSING` (credencial ausente
 *   **ou recusada** pelo registry é configuração de servidor, não erro de conteúdo) com
 *   o `hint` acionável do PAT;
 * - `AstroCheckError` → **422** `ASTRO_CHECK_FAILED` com `stage` (`install`/`check`)
 *   e o tail real da saída;
 * - `GitPushError` → **409** `PUBLISH_BRANCH_CONFLICT` / **502** `PUBLISH_GIT_PUSH_*`
 *   (push rejeitado por conflito de branch ou permissão do App);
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

  return null;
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

    try {
      // ADR-0010a — concorrência otimista por revisão (CAS): a checagem vem ANTES de
      // qualquer trabalho de domínio (status/grafo/serialização/Git). É a mais barata
      // (compara dois inteiros) e a mais acionável — o operador precisa recarregar a
      // versão, não "corrigir" erros de domínio que a revisão mais nova já resolveu.
      const versionGuard = await resolvePublishVersionGuard(c, record.revision);
      if (versionGuard) return versionGuard;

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

      let serialized: ReturnType<typeof serializeContentEntry>;
      try {
        serialized = serializeContentEntry(parsedType.data, record.draft.payload, record.draft.bodyMdx);
      } catch (err) {
        if (err instanceof ContentValidationError) {
          return c.json(
            {
              error: 'CONTENT_VALIDATION_ERROR',
              message: 'Corrija os erros de validação antes de publicar.',
              fieldErrors: err.fieldErrors,
            },
            400,
          );
        }
        throw err;
      }

      const idioma = (serialized.validated.idioma as IdiomaConteudo | undefined) ?? 'pt-br';
      const relativePath = resolveContentRelativePath(parsedType.data, record.draft.slug, idioma);
      const branchName = `editorial/${parsedType.data}-${record.draft.slug}`;
      const actor = c.get('user');

      // Etapa 0.9 (#44) — Pipeline de mídia. Resolve os assets referenciados pela
      // revisão (`revision_media`) e valida as pré-condições ANTES de tocar o Git:
      // imagens/GIFs sem `widthPx`/`heightPx` e arquivos ausentes no armazenamento
      // retornam 400 `MEDIA_VALIDATION_ERROR` com `fieldErrors`, sem abrir PR.
      let mediaToPublish: Awaited<ReturnType<typeof resolveRevisionMediaForPublish>>;
      try {
        mediaToPublish = await resolveRevisionMediaForPublish(options.db, id);
      } catch (err) {
        if (err instanceof MediaPublishError) {
          return c.json(
            {
              error: 'MEDIA_VALIDATION_ERROR',
              message: err.message,
              fieldErrors: err.fieldErrors,
            },
            400,
          );
        }
        throw err;
      }

      // Reescreve as referências internas `/api/media/files/<filename>` (frontmatter +
      // corpo MDX) para a URL pública servida pela Astro (`/media/<sha256-12>.<ext>`).
      // Sem esta reescrita, o arquivo copiado para `public/media/` ficaria órfão — o
      // site é estático e não possui a rota autenticada `/api/media/files/...`.
      serialized.content = rewriteMediaReferences(serialized.content, buildMediaUrlMap(mediaToPublish));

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
      try {
        ({ commitSha } = await options.siteRepo.commitAndPushBranch({
          branchName,
          relativePath,
          fileContent: serialized.content,
          commitMessage: `content(${parsedType.data}): publica ${record.draft.slug}`,
          authorName: actor.name,
          authorEmail: actor.email,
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
      } catch (err) {
        const failure = await resolvePublishFailure(err, {
          db: options.db,
          actor,
          draftId: id,
          draftSlug: record.draft.slug,
          branchName,
          relativePath,
          alert: options.alert,
        });
        if (!failure) throw err;
        return c.json(failure.body, failure.status);
      } finally {
        // Staging das variantes é descartável: o que importa já está no commit do worktree.
        if (variantStagingDir) {
          rmSync(variantStagingDir, { recursive: true, force: true });
        }
      }

      const pr = await options.githubClient.createPullRequest({
        title: `[CMS] ${parsedType.data}: ${record.draft.title}`,
        head: branchName,
        base: options.siteRepo.baseBranch,
        body: [
          `Publicação gerada pelo **Estude Marxismo CMS**.`,
          ``,
          `- **Coleção:** \`${parsedType.data}\``,
          `- **Slug:** \`${record.draft.slug}\``,
          `- **Arquivo:** \`${relativePath}\``,
          `- **Commit:** \`${commitSha.slice(0, 7)}\``,
          `- **Aprovado por:** ${actor.name} (\`${actor.email}\`)`,
        ].join('\n'),
      });

      // Etapa 0.3 (#38): a transação cobre APENAS a gravação no banco (revisão, item,
      // editorial_reviews, publish_requests, evento e auditoria). As chamadas de rede
      // acima (`commitAndPushBranch`/`createPullRequest`) ficam FORA do BEGIN — nunca
      // segurar transação durante I/O de rede (Git/GitHub).
      const now = new Date().toISOString();
      await withTransaction(options.db, async () => {
        await options.db
          .update(contentRevisions)
          .set({ workflowStatus: 'pr_open', updatedAt: now })
          .where(eq(contentRevisions.id, id))
          .run();

        await options.db
          .update(contentItems)
          .set({ gitRelativePath: relativePath, updatedAt: now })
          .where(eq(contentItems.id, record.item.id))
          .run();

        // Etapa 0.9 (#44): grava a URL pública resolvida e marca o provedor de
        // armazenamento como `git_public` (asset agora versionado no repo do site).
        for (const asset of mediaToPublish) {
          await options.db
            .update(mediaAssets)
            .set({ publicUrl: asset.publicUrl, storageProvider: 'git_public', updatedAt: now })
            .where(eq(mediaAssets.id, asset.id))
            .run();
        }

        await options.db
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

        await options.db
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

        await recordRevisionEvent(options.db, {
          contentItemId: record.item.id,
          contentRevisionId: id,
          actorId: actor.id,
          eventType: 'pr_opened',
          fromStatus: record.draft.status,
          toStatus: 'pr_open',
          note: `PR #${pr.number}`,
          createdAt: now,
        });

        await recordAuditLog(options.db, {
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
          await recordAuditLog(options.db, {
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

