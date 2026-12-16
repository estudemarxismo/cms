import { desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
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
import { AstroCheckError, EDITORIAL_BRANCH_PREFIX, type SiteRepoService } from '../git/site-repo.js';
import { findDraftRecordById, recordRevisionEvent } from '../services/content-repository.js';
import { canPublishViaPullRequest } from '../services/editorial-workflow.js';
import { validateDraftRecordGraphIntegrity } from '../services/graph-integrity.js';
import type { AlertSink } from '../observability/alert.js';
import {
  buildMediaUrlMap,
  MediaPublishError,
  resolveRevisionMediaForPublish,
  rewriteMediaReferences,
} from '../services/media-publish.js';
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
}

/**
 * Router de publicação montado em `/api/drafts` (autenticado; `revisor`/`webmaster`).
 *
 * Rotas: `POST /:id/publish` (serializa + branch + `astro check` + PR) e
 * `POST /:id/sync-pr` (reconcilia o estado do PR já aberto).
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
    if (!record || record.draft.deletedAt) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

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
        assets: mediaToPublish.map((asset) => ({
          relativePath: asset.publicRelativePath,
          sourcePath: asset.sourcePath,
        })),
      }));
    } catch (err) {
      if (err instanceof AstroCheckError) {
        // Falha do check NÃO altera o status editorial (a transação ainda não rodou):
        // o rascunho permanece em `in_review`/`pr_open` e pode ser corrigido e reenviado.
        await recordAuditLog(options.db, {
          actorId: actor.id,
          actorEmail: actor.email,
          action: 'draft.astro_check_failed',
          entityType: 'draft',
          entityId: id,
          metadata: { branchName, relativePath, timeoutMs: err.timeoutMs },
        });
        // Fase 4.9 (#59): falha do `astro check` hoje é silenciosa para quem opera
        // o CMS → alerta (deduplicado por rascunho). Fora de qualquer transação.
        void options.alert?.notify({
          event: 'publish.astro_check_failed',
          code: 'ASTRO_CHECK_FAILED',
          level: 'error',
          entityId: id,
          summary: `astro check falhou no rascunho ${record.draft.slug}`,
        });
        return c.json(
          {
            error: 'ASTRO_CHECK_FAILED',
            message:
              'O `astro check` falhou no conteúdo a publicar. Nenhum Pull Request foi aberto. ' +
              'Corrija os erros e publique novamente.',
            outputSummary: err.outputSummary,
          },
          422,
        );
      }
      throw err;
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
    });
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

