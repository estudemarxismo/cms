import { and, asc, isNull, ne } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { requireRole } from '../auth/middleware.js';
import { recordAuditLog, withTransaction, type CmsDatabase } from '../db/client.js';
import { faqGroups, faqItems, publishRequests } from '../db/schema.js';
import { generateUuidV7 } from '../db/uuid.js';
import type { GitHubPublisherClient, PullRequestResult } from '../git/github-app.js';
import {
  AstroCheckError,
  GitPushError,
  RegistryAuthError,
  type SiteRepoService,
} from '../git/site-repo.js';
import { describeGitPushError } from '../observability/errors.js';
import type { Logger } from '../observability/logger.js';
import {
  buildFaqStructure,
  serializeFaqModule,
  validateFaqStructure,
  FAQ_BRANCH_PREFIX,
  FAQ_MODULE_PATH,
  type FaqGroupRow,
  type FaqItemRow,
} from '../services/faq-serializer.js';
import {
  findArchivedParentViolations,
  selectPublishableStructureRows,
} from '../services/structure-publication.js';
import type { AppEnv } from '../types.js';

/** Dependências do router de publicação estrutural do FAQ. */
export interface WebmasterFaqRouterOptions {
  db: CmsDatabase;
  siteRepo?: SiteRepoService;
  githubClient?: GitHubPublisherClient;
  /** Executa `astro check` no worktree antes do commit; default `true`. */
  runAstroCheck?: boolean;
  logger?: Logger;
}

/** Sufixo de branch editorial do FAQ (não há menu canônico como no rodapé). */
export const FAQ_BRANCH_SLUG = 'pagina';

/** Mapeia uma linha de `faq_groups` para o subconjunto do serializador. */
function toGroupRow(row: typeof faqGroups.$inferSelect): FaqGroupRow {
  return {
    id: row.id,
    slug: row.slug,
    eyebrow: row.eyebrow,
    title: row.title,
    position: row.position,
  };
}

/** Mapeia uma linha de `faq_items` para o subconjunto do serializador. */
function toItemRow(row: typeof faqItems.$inferSelect): FaqItemRow {
  return {
    id: row.id,
    groupId: row.groupId,
    question: row.question,
    answer: row.answer,
    linkLabel: row.linkLabel ?? null,
    linkHref: row.linkHref ?? null,
    position: row.position,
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
          'A verificação do site (`astro check`) falhou no `faq.ts` gerado. Nenhum Pull Request ' +
          'foi aberto — revise as perguntas/respostas e publique novamente.',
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
 * Router de **publicação estrutural do FAQ** (issue #14 / Fase 3.3), montado em
 * `/api/webmaster/faq`.
 *
 * `POST /publish` (webmaster-only): monta os grupos a partir dos itens visíveis
 * de `faq_groups`/`faq_items`, valida (títulos, perguntas/respostas, links
 * internos contra o registro de rotas do portal), gera `src/data/faq.ts`, abre o
 * PR via GitHub App (reutilizando `SiteRepoService.commitAndPushBranch`, com
 * `astro check`) e grava `publish_requests` (`scope = 'faq'`) + auditoria,
 * marcando grupos e perguntas publicados como `pr_open` — os `archived`
 * (fora do acervo) ficam fora do arquivo e do status.
 *
 * @param options Banco, motor Git do site, cliente GitHub, `astro check` e logger.
 * @returns Hono router da publicação estrutural do FAQ.
 * @example
 * ```http
 * POST /api/webmaster/faq/publish {}
 *   → 200 { "published": true, "branchName": "editorial/faq-pagina", "pr": { … } }
 * ```
 */
export function createWebmasterFaqRouter(options: WebmasterFaqRouterOptions) {
  const router = new Hono<AppEnv>();

  router.post('/publish', requireRole('webmaster'), async (c: Context<AppEnv>) => {
    const groups = await options.db
      .select()
      .from(faqGroups)
      .where(isNull(faqGroups.deletedAt))
      .orderBy(asc(faqGroups.position), asc(faqGroups.slug))
      .all();
    const items = await options.db
      .select()
      .from(faqItems)
      .where(isNull(faqItems.deletedAt))
      .orderBy(asc(faqItems.position), asc(faqItems.createdAt))
      .all();

    // Achado W4: grupo/pergunta arquivados saíram do acervo (ADR-0012 §2.1.1) —
    // não vão para o `faq.ts` nem viram `pr_open`. Pergunta ativa em grupo
    // arquivado é recusada (o grupo sumiria e a pergunta iria junto, calada).
    const archivedViolations = findArchivedParentViolations(
      [
        ...groups.map((group) => ({
          id: group.id,
          parentId: null,
          label: group.title,
          workflowStatus: group.workflowStatus,
        })),
        ...items.map((item) => ({
          id: item.id,
          parentId: item.groupId,
          label: item.question,
          workflowStatus: item.workflowStatus,
        })),
      ],
      { parent: 'grupo' },
    );
    if (archivedViolations.length > 0) {
      return c.json(
        {
          error: 'FAQ_VALIDATION_ERROR',
          message: 'Corrija os problemas do FAQ antes de publicar.',
          errors: archivedViolations,
        },
        400,
      );
    }

    const publishableGroups = selectPublishableStructureRows(groups);
    const publishableItems = selectPublishableStructureRows(items);
    const structure = buildFaqStructure(
      publishableGroups.map(toGroupRow),
      publishableItems.map(toItemRow),
    );
    const errors = validateFaqStructure(structure);
    if (errors.length > 0) {
      return c.json(
        {
          error: 'FAQ_VALIDATION_ERROR',
          message: 'Corrija os problemas do FAQ antes de publicar.',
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
    const branchName = `${FAQ_BRANCH_PREFIX}${FAQ_BRANCH_SLUG}`;
    const fileContent = serializeFaqModule(structure);

    let commitSha: string;
    try {
      ({ commitSha } = await siteRepo.commitAndPushBranch({
        branchName,
        relativePath: FAQ_MODULE_PATH,
        fileContent,
        commitMessage: `feat(site): atualiza FAQ via CMS (refs estudemarxismo/cms#14)`,
        authorName: actor.name,
        authorEmail: actor.email,
        runAstroCheck: options.runAstroCheck ?? true,
      }));
    } catch (error) {
      const failure = resolveFailure(error);
      if (!failure) throw error;
      return c.json(failure.body, failure.status);
    }

    const pr: PullRequestResult = await githubClient.createPullRequest({
      title: '[CMS] FAQ — perguntas frequentes',
      head: branchName,
      base: siteRepo.baseBranch,
      body: [
        'Alteração estrutural do **FAQ** gerada pelo CMS.',
        '',
        `- **Arquivo:** \`${FAQ_MODULE_PATH}\``,
        `- **Grupos:** ${structure.length}`,
        `- **Perguntas:** ${structure.reduce((total, group) => total + group.items.length, 0)}`,
        `- **Commit:** \`${commitSha.slice(0, 7)}\``,
        `- **Aprovado por:** ${actor.name} (\`${actor.email}\`)`,
        '',
        'Revise o preview do FAQ no CMS antes do merge.',
      ].join('\n'),
    });

    const now = new Date().toISOString();
    await withTransaction(options.db, async () => {
      await options.db
        .insert(publishRequests)
        .values({
          id: generateUuidV7(),
          scope: 'faq',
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

      // ADR-0012 §2.1.2: a publicação estrutural aplica `pr_open` (o PR já existe).
      await options.db
        .update(faqGroups)
        .set({ workflowStatus: 'pr_open', updatedAt: now })
        .where(and(isNull(faqGroups.deletedAt), ne(faqGroups.workflowStatus, 'archived')))
        .run();
      await options.db
        .update(faqItems)
        .set({ workflowStatus: 'pr_open', updatedAt: now })
        .where(and(isNull(faqItems.deletedAt), ne(faqItems.workflowStatus, 'archived')))
        .run();

      await recordAuditLog(options.db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'webmaster.faq.pr_opened',
        entityType: 'faq_group',
        entityId: FAQ_BRANCH_SLUG,
        metadata: {
          branchName,
          relativePath: FAQ_MODULE_PATH,
          commitSha,
          prNumber: pr.number,
          prUrl: pr.url,
          groups: structure.length,
          archivedExcluded: {
            groups: groups.length - publishableGroups.length,
            items: items.length - publishableItems.length,
          },
        },
      });
    });

    return c.json({
      published: true,
      branchName,
      relativePath: FAQ_MODULE_PATH,
      commitSha,
      pr,
    });
  });

  return router;
}
