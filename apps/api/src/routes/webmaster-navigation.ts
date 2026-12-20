import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { requireRole } from '../auth/middleware.js';
import { recordAuditLog, withTransaction, type CmsDatabase } from '../db/client.js';
import { navigationItems, navigationMenus, publishRequests } from '../db/schema.js';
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
  buildNavigationTree,
  serializeNavigationModule,
  validateNavigationTree,
  NAVIGATION_BRANCH_PREFIX,
  NAVIGATION_MODULE_PATH,
  type NavigationItemRow,
} from '../services/navigation-serializer.js';
import {
  findArchivedParentViolations,
  selectPublishableStructureRows,
} from '../services/structure-publication.js';
import type { AppEnv } from '../types.js';

/** Código do menu de cabeçalho semeado (`navigation_menus.code` — migração 0002). */
export const DEFAULT_HEADER_MENU_CODE = 'header_main';

/** Dependências do router de publicação estrutural da navegação. */
export interface WebmasterNavigationRouterOptions {
  db: CmsDatabase;
  siteRepo?: SiteRepoService;
  githubClient?: GitHubPublisherClient;
  /** Executa `astro check` no worktree antes do commit; default `true`. */
  runAstroCheck?: boolean;
  logger?: Logger;
}

/** Corpo de `POST /api/webmaster/navigation/publish`. */
interface PublishNavigationInput {
  menuCode: string;
}

/** Lê e normaliza o corpo do publish (sem Zod — contrato simples, ainda não no shared). */
function parsePublishInput(raw: unknown): PublishNavigationInput {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const code = typeof obj.menuCode === 'string' ? obj.menuCode.trim() : '';
  return { menuCode: code || DEFAULT_HEADER_MENU_CODE };
}

/** Mapeia uma linha de `navigation_items` para o subconjunto do serializador. */
function toSerializerRow(row: typeof navigationItems.$inferSelect): NavigationItemRow {
  return {
    id: row.id,
    parentId: row.parentId ?? null,
    itemKind: row.itemKind,
    label: row.label,
    href: row.href ?? null,
    isExternal: Boolean(row.isExternal),
    position: row.position,
    isVisible: Boolean(row.isVisible),
  };
}

/** Desfecho de erro pronto (status HTTP + corpo) de uma falha do publish estrutural. */
interface FailureOutcome {
  status: 409 | 422 | 502 | 503;
  body: Record<string, unknown>;
}

/**
 * Traduz as falhas classificadas do pipeline (`RegistryAuthError`, `AstroCheckError`,
 * `GitPushError`) no contrato HTTP do publish estrutural. Devolve `null` para erros
 * desconhecidos (o boundary central trata como 500).
 */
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
          'A verificação do site (`astro check`) falhou no `navigation.ts` gerado. Nenhum Pull ' +
          'Request foi aberto — revise os links/itens e publique novamente.',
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
 * Router de **publicação estrutural da navegação** (issue #12 / Fase 3.1), montado
 * em `/api/webmaster/navigation`.
 *
 * `POST /publish` (webmaster-only): monta a árvore a partir dos itens visíveis do
 * menu (`header_main` por padrão), valida os links internos contra o registro de
 * rotas do portal, gera `src/data/navigation.ts`, abre o PR via GitHub App
 * (reutilizando `SiteRepoService.commitAndPushBranch`, com `astro check`) e grava
 * `publish_requests` + auditoria marcando os itens publicados como `pr_open` —
 * itens `archived` (fora do acervo) ficam fora do arquivo e do status.
 *
 * @param options Banco, motor Git do site, cliente GitHub, `astro check` e logger.
 * @returns Hono router da publicação estrutural da navegação.
 * @example
 * ```http
 * POST /api/webmaster/navigation/publish { "menuCode": "header_main" }
 *   → 200 { "published": true, "branchName": "editorial/navigation-header_main", "pr": { … } }
 * ```
 */
export function createWebmasterNavigationRouter(options: WebmasterNavigationRouterOptions) {
  const router = new Hono<AppEnv>();

  router.post('/publish', requireRole('webmaster'), async (c: Context<AppEnv>) => {
    const input = parsePublishInput(await c.req.json().catch(() => ({})));

    const menu = await options.db
      .select()
      .from(navigationMenus)
      .where(
        and(eq(navigationMenus.code, input.menuCode), isNull(navigationMenus.deletedAt)),
      )
      .get();
    if (!menu) {
      return c.json(
        { error: 'NAVIGATION_MENU_NOT_FOUND', message: 'Menu de navegação não encontrado.' },
        404,
      );
    }

    const rows = await options.db
      .select()
      .from(navigationItems)
      .where(and(eq(navigationItems.menuId, menu.id), isNull(navigationItems.deletedAt)))
      .orderBy(asc(navigationItems.position), asc(navigationItems.createdAt))
      .all();

    // Achado W4: item arquivado saiu do acervo (ADR-0012 §2.1.1) — não é
    // publicado nem vira `pr_open`; filho ativo de pai arquivado é recusado
    // (o construtor da árvore içaria o órfão para o topo do cabeçalho).
    const archivedViolations = findArchivedParentViolations(rows, { parent: 'item' });
    if (archivedViolations.length > 0) {
      return c.json(
        {
          error: 'NAVIGATION_VALIDATION_ERROR',
          message: 'Corrija os problemas do cabeçalho antes de publicar.',
          errors: archivedViolations,
        },
        400,
      );
    }

    const publishable = selectPublishableStructureRows(rows);
    const tree = buildNavigationTree(publishable.map(toSerializerRow));
    const errors = validateNavigationTree(tree);
    if (errors.length > 0) {
      return c.json(
        {
          error: 'NAVIGATION_VALIDATION_ERROR',
          message: 'Corrija os problemas do cabeçalho antes de publicar.',
          errors,
        },
        400,
      );
    }

    if (!options.siteRepo || !options.githubClient) {
      return c.json(
        { error: 'PUBLISHER_NOT_CONFIGURED', message: 'Motor Git ou GitHub App não configurado no servidor.' },
        503,
      );
    }

    const siteRepo = options.siteRepo;
    const githubClient = options.githubClient;
    const actor = c.get('user');
    const branchName = `${NAVIGATION_BRANCH_PREFIX}${menu.code}`;
    const fileContent = serializeNavigationModule(tree);

    let commitSha: string;
    try {
      ({ commitSha } = await siteRepo.commitAndPushBranch({
        branchName,
        relativePath: NAVIGATION_MODULE_PATH,
        fileContent,
        commitMessage: `feat(site): atualiza cabecalho/menus via CMS (refs estudemarxismo/cms#12)`,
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
      title: `[CMS] Cabeçalho/Menus — ${menu.title}`,
      head: branchName,
      base: siteRepo.baseBranch,
      body: [
        'Alteração estrutural do **cabeçalho/menus** gerada pelo CMS.',
        '',
        `- **Menu:** \`${menu.code}\``,
        `- **Arquivo:** \`${NAVIGATION_MODULE_PATH}\``,
        `- **Commit:** \`${commitSha.slice(0, 7)}\``,
        `- **Aprovado por:** ${actor.name} (\`${actor.email}\`)`,
        '',
        'Revise o preview do cabeçalho no CMS antes do merge.',
      ].join('\n'),
    });

    const now = new Date().toISOString();
    await withTransaction(options.db, async () => {
      await options.db
        .insert(publishRequests)
        .values({
          id: generateUuidV7(),
          scope: 'navigation',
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

      // ADR-0012 §2.1.2: `pr_open` estava reservado na máquina de transições por
      // linha — a publicação estrutural o aplica aqui (o PR JÁ existe no GitHub).
      await options.db
        .update(navigationItems)
        .set({ workflowStatus: 'pr_open', updatedAt: now })
        .where(
          and(
            eq(navigationItems.menuId, menu.id),
            isNull(navigationItems.deletedAt),
            ne(navigationItems.workflowStatus, 'archived'),
          ),
        )
        .run();

      await recordAuditLog(options.db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'webmaster.navigation.pr_opened',
        entityType: 'navigation_menu',
        entityId: menu.id,
        metadata: {
          branchName,
          relativePath: NAVIGATION_MODULE_PATH,
          commitSha,
          prNumber: pr.number,
          prUrl: pr.url,
          archivedExcluded: rows.length - publishable.length,
        },
      });
    });

    return c.json({
      published: true,
      menuCode: menu.code,
      branchName,
      relativePath: NAVIGATION_MODULE_PATH,
      commitSha,
      pr,
    });
  });

  return router;
}
