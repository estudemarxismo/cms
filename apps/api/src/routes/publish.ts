import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  ContentTypeSchema,
  resolveContentRelativePath,
  type IdiomaConteudo,
} from '@estudemarxismo/shared';
import { requireRole } from '../auth/middleware.js';
import { recordAuditLog, type CmsDatabase } from '../db/client.js';
import { drafts } from '../db/schema.js';
import type { GitHubPublisherClient } from '../git/github-app.js';
import { ContentValidationError, serializeContentEntry } from '../git/serializer.js';
import type { SiteRepoService } from '../git/site-repo.js';
import type { AppEnv } from '../types.js';

export interface PublishRouterOptions {
  db: CmsDatabase;
  siteRepo?: SiteRepoService;
  githubClient?: GitHubPublisherClient;
  runAstroCheck?: boolean;
}

export function createPublishRouter(options: PublishRouterOptions) {
  const router = new Hono<AppEnv>();

  router.post('/:id/publish', requireRole('revisor', 'webmaster'), async (c) => {
    if (!options.siteRepo || !options.githubClient) {
      return c.json(
        {
          error: 'PUBLISHER_NOT_CONFIGURED',
          message: 'Motor Git ou GitHub App não configurado no servidor.',
        },
        503,
      );
    }

    const id = c.req.param('id');
    const row = await options.db.select().from(drafts).where(eq(drafts.id, id)).get();
    if (!row || row.deletedAt) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    const parsedType = ContentTypeSchema.safeParse(row.targetType);
    if (!parsedType.success) {
      return c.json(
        {
          error: 'UNSUPPORTED_PUBLISH_TARGET',
          message:
            'Publicação automática via MDX/JSON disponível apenas para coleções editoriais nesta fase.',
        },
        400,
      );
    }

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(row.payloadJson) as Record<string, unknown>;
    } catch {
      return c.json({ error: 'INVALID_DRAFT_PAYLOAD', message: 'Payload JSON corrompido.' }, 400);
    }

    let serialized: ReturnType<typeof serializeContentEntry>;
    try {
      serialized = serializeContentEntry(parsedType.data, payload, row.bodyMdx);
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
    const relativePath = resolveContentRelativePath(parsedType.data, row.slug, idioma);
    const branchName = `editorial/${parsedType.data}-${row.slug}`;
    const actor = c.get('user');

    const { commitSha } = await options.siteRepo.commitAndPushBranch({
      branchName,
      relativePath,
      fileContent: serialized.content,
      commitMessage: `content(${parsedType.data}): publica ${row.slug}`,
      authorName: actor.name,
      authorEmail: actor.email,
      runAstroCheck: options.runAstroCheck ?? false,
    });

    const pr = await options.githubClient.createPullRequest({
      title: `[CMS] ${parsedType.data}: ${row.title}`,
      head: branchName,
      base: options.siteRepo.baseBranch,
      body: [
        `Publicação gerada pelo **Estude Marxismo CMS**.`,
        ``,
        `- **Coleção:** \`${parsedType.data}\``,
        `- **Slug:** \`${row.slug}\``,
        `- **Arquivo:** \`${relativePath}\``,
        `- **Commit:** \`${commitSha.slice(0, 7)}\``,
        `- **Aprovado por:** ${actor.name} (\`${actor.email}\`)`,
      ].join('\n'),
    });

    const now = new Date().toISOString();
    await options.db
      .update(drafts)
      .set({
        status: 'pr_open',
        reviewerId: actor.id,
        lastReviewedAt: now,
        prNumber: pr.number,
        prUrl: pr.url,
        updatedAt: now,
      })
      .where(eq(drafts.id, id))
      .run();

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

    return c.json({
      published: true,
      branchName,
      relativePath,
      commitSha,
      pr,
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
    const row = await options.db.select().from(drafts).where(eq(drafts.id, id)).get();
    if (!row || row.deletedAt || !row.prNumber) {
      return c.json(
        { error: 'PR_NOT_FOUND', message: 'Rascunho sem Pull Request associado.' },
        404,
      );
    }

    const pr = await options.githubClient.getPullRequest(row.prNumber);
    if (pr.merged && row.status !== 'published') {
      const actor = c.get('user');
      await options.db
        .update(drafts)
        .set({ status: 'published', updatedAt: new Date().toISOString() })
        .where(eq(drafts.id, id))
        .run();

      await recordAuditLog(options.db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'draft.pr_merged',
        entityType: 'draft',
        entityId: id,
        metadata: { prNumber: pr.number, prUrl: pr.url },
      });
    }

    return c.json({ pr, status: pr.merged ? 'published' : row.status });
  });

  return router;
}
