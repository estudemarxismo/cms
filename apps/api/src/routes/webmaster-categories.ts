import { isNull } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { requireRole } from '../auth/middleware.js';
import { recordAuditLog, withTransaction, type CmsDatabase } from '../db/client.js';
import { categories, contentRevisions, publishRequests } from '../db/schema.js';
import { generateUuidV7 } from '../db/uuid.js';
import type { GitHubPublisherClient, PullRequestResult } from '../git/github-app.js';
import { approvalTraceLine, PUBLISH_COMMIT_IDENTITY } from '../git/publish-identity.js';
import {
  AstroCheckError,
  GitPushError,
  RegistryAuthError,
  type SiteRepoService,
} from '../git/site-repo.js';
import { describeGitPushError } from '../observability/errors.js';
import type { Logger } from '../observability/logger.js';
import {
  buildCategoryMetaStructure,
  serializeCategoryMetaModule,
  validateCategoryMetaStructure,
  CATEGORY_META_BRANCH_PREFIX,
  CATEGORY_META_MODULE_PATH,
  type CategoryRow,
} from '../services/category-meta-serializer.js';
import type { AppEnv } from '../types.js';

/** Dependências do router de publicação estrutural das categorias. */
export interface WebmasterCategoriesRouterOptions {
  db: CmsDatabase;
  siteRepo?: SiteRepoService;
  githubClient?: GitHubPublisherClient;
  /** Executa `astro check` no worktree antes do commit; default `true`. */
  runAstroCheck?: boolean;
  logger?: Logger;
}

/** Sufixo de branch editorial das categorias. */
export const CATEGORY_META_BRANCH_SLUG = 'atlas';

/** Mapeia uma linha de `categories` para o subconjunto do serializador. */
function toCategoryRow(row: typeof categories.$inferSelect): CategoryRow {
  return {
    id: row.id,
    slug: row.slug,
    code: row.code,
    title: row.title,
    shortTitle: row.shortTitle,
    cssToken: row.cssToken,
    description: row.description,
    position: row.position,
    deletedAt: row.deletedAt ?? null,
  };
}

/** Desfecho de erro pronto (status HTTP + corpo) de uma falha do publish. */
interface FailureOutcome {
  status: 409 | 422 | 502 | 503;
  body: Record<string, unknown>;
}

/** Traduz as falhas classificadas do pipeline no contrato HTTP do publish. */
function resolveFailure(error: unknown): FailureOutcome | null {
  if (error instanceof RegistryAuthError) {
    return { status: 503, body: { error: 'PUBLISH_REGISTRY_AUTH_MISSING', message: error.hint } };
  }
  if (error instanceof AstroCheckError) {
    return {
      status: 422,
      body: {
        error: 'ASTRO_CHECK_FAILED',
        message:
          'A verificação do site (`astro check`) falhou no `category-meta.ts` gerado. Nenhum Pull ' +
          'Request foi aberto — revise os metadados das categorias e publique novamente.',
        stage: error.stage,
        outputSummary: error.outputSummary,
      },
    };
  }
  if (error instanceof GitPushError) {
    const descriptor = describeGitPushError(error);
    return {
      status: descriptor.status === 409 ? 409 : 502,
      body: { error: descriptor.code, message: error.hint, ...descriptor.extra },
    };
  }
  return null;
}

/**
 * Router de **publicação estrutural das categorias** (issue #14 / Fase 3.3),
 * montado em `/api/webmaster/categories`.
 *
 * `POST /publish` (webmaster-only): monta os metadados a partir de `categories`
 * (não arquivadas, ordenadas por `position`), faz a **validação cruzada com o
 * acervo** (nenhum slug referenciado por conteúdo ativo pode desaparecer) além
 * das regras de campo/unicidade/token, gera `src/data/category-meta.ts`, abre o
 * PR via GitHub App (reutilizando `SiteRepoService.commitAndPushBranch`, com
 * `astro check`) e grava `publish_requests` (`scope = 'categories'`) + auditoria.
 *
 * @param options Banco, motor Git do site, cliente GitHub, `astro check` e logger.
 * @returns Hono router da publicação estrutural das categorias.
 * @example
 * ```http
 * POST /api/webmaster/categories/publish {}
 *   → 200 { "published": true, "branchName": "editorial/categories-atlas", "pr": { … } }
 * ```
 */
export function createWebmasterCategoriesRouter(options: WebmasterCategoriesRouterOptions) {
  const router = new Hono<AppEnv>();

  router.post('/publish', requireRole('webmaster'), async (c: Context<AppEnv>) => {
    // Inclui as linhas arquivadas (deletedAt != null) para resolver os slugs das
    // referências do acervo — um slug em uso que foi arquivado precisa barrar o
    // publish, não sumir silenciosamente.
    const categoryRows = await options.db.select().from(categories).all();
    const referencedIds = await options.db
      .selectDistinct({ categoryId: contentRevisions.categoryId })
      .from(contentRevisions)
      .where(isNull(contentRevisions.deletedAt))
      .all();

    const slugById = new Map(categoryRows.map((row) => [row.id, row.slug]));
    const referencedSlugs = referencedIds
      .map((row) => slugById.get(row.categoryId))
      .filter((slug): slug is string => Boolean(slug));

    const structure = buildCategoryMetaStructure(categoryRows.map(toCategoryRow));
    const errors = validateCategoryMetaStructure(structure, referencedSlugs);
    if (errors.length > 0) {
      return c.json(
        {
          error: 'CATEGORY_META_VALIDATION_ERROR',
          message: 'Corrija os problemas das categorias antes de publicar.',
          errors,
        },
        400,
      );
    }

    if (!options.siteRepo || !options.githubClient) {
      return c.json(
        {
          error: 'PUBLISHER_NOT_CONFIGURED',
          message: 'Motor Git ou GitHub App não configurado no servidor.',
        },
        503,
      );
    }

    const siteRepo = options.siteRepo;
    const githubClient = options.githubClient;
    const actor = c.get('user');
    const branchName = `${CATEGORY_META_BRANCH_PREFIX}${CATEGORY_META_BRANCH_SLUG}`;
    const fileContent = serializeCategoryMetaModule(structure);

    let commitSha: string;
    try {
      ({ commitSha } = await siteRepo.commitAndPushBranch({
        branchName,
        relativePath: CATEGORY_META_MODULE_PATH,
        fileContent,
        commitMessage: `feat(site): atualiza metadados de categoria via CMS (refs estudemarxismo/cms#14)`,
        authorName: PUBLISH_COMMIT_IDENTITY.name,
        authorEmail: PUBLISH_COMMIT_IDENTITY.email,
        runAstroCheck: options.runAstroCheck ?? true,
      }));
    } catch (error) {
      const failure = resolveFailure(error);
      if (!failure) throw error;
      return c.json(failure.body, failure.status);
    }

    const pr: PullRequestResult = await githubClient.createPullRequest({
      title: '[CMS] Categorias do Atlas — metadados',
      head: branchName,
      base: siteRepo.baseBranch,
      body: [
        'Alteração estrutural dos **metadados de categoria** gerada pelo CMS.',
        '',
        `- **Arquivo:** \`${CATEGORY_META_MODULE_PATH}\``,
        `- **Categorias:** ${structure.length}`,
        `- **Commit:** \`${commitSha.slice(0, 7)}\``,
        approvalTraceLine('webmaster.categories.pr_opened'),
        '',
        'Validação cruzada com o acervo aplicada: nenhum slug em uso foi removido.',
      ].join('\n'),
    });

    const now = new Date().toISOString();
    await withTransaction(options.db, async () => {
      await options.db
        .insert(publishRequests)
        .values({
          id: generateUuidV7(),
          scope: 'categories',
          contentRevisionId: null,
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

      await recordAuditLog(options.db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'webmaster.categories.pr_opened',
        entityType: 'category',
        entityId: CATEGORY_META_BRANCH_SLUG,
        metadata: {
          branchName,
          relativePath: CATEGORY_META_MODULE_PATH,
          commitSha,
          prNumber: pr.number,
          prUrl: pr.url,
          categories: structure.length,
        },
      });
    });

    return c.json({
      published: true,
      branchName,
      relativePath: CATEGORY_META_MODULE_PATH,
      commitSha,
      pr,
    });
  });

  return router;
}
