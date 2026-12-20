import { and, asc, eq, inArray, isNull, ne } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { requireRole } from '../auth/middleware.js';
import { recordAuditLog, withTransaction, type CmsDatabase } from '../db/client.js';
import { navigationItems, navigationMenus, publishRequests, siteSettings } from '../db/schema.js';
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
  buildFooterStructure,
  serializeFooterModule,
  validateFooterStructure,
  FOOTER_BRANCH_PREFIX,
  FOOTER_MENU_CODE,
  FOOTER_MODULE_PATH,
  FOOTER_SETTING_KEYS,
  type FooterItemRow,
  type FooterTexts,
} from '../services/footer-serializer.js';
import { validateStructureHierarchy } from '../services/structure-hierarchy.js';
import type { AppEnv } from '../types.js';

/** Dependências do router de publicação estrutural do rodapé. */
export interface WebmasterFooterRouterOptions {
  db: CmsDatabase;
  siteRepo?: SiteRepoService;
  githubClient?: GitHubPublisherClient;
  /** Executa `astro check` no worktree antes do commit; default `true`. */
  runAstroCheck?: boolean;
  logger?: Logger;
}

/** Mapeia uma linha de `navigation_items` para o subconjunto do serializador. */
function toSerializerRow(row: typeof navigationItems.$inferSelect): FooterItemRow {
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

/** Desfecho de erro pronto (status HTTP + corpo) de uma falha do publish. */
interface FailureOutcome {
  status: 409 | 422 | 502 | 503;
  body: Record<string, unknown>;
}

/**
 * Traduz as falhas classificadas do pipeline (`RegistryAuthError`, `AstroCheckError`,
 * `GitPushError`) no contrato HTTP do publish estrutural.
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
          'A verificação do site (`astro check`) falhou no `footer.ts` gerado. Nenhum Pull ' +
          'Request foi aberto — revise as colunas/links/textos e publique novamente.',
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
 * Router de **publicação estrutural do rodapé** (issue #13 / Fase 3.2), montado em
 * `/api/webmaster/footer`.
 *
 * `POST /publish` (webmaster-only): monta as colunas a partir dos itens visíveis do
 * menu `footer_columns`, combina os textos de `site_settings`, valida (títulos,
 * links internos contra o registro de rotas do portal e textos obrigatórios), gera
 * `src/data/footer.ts`, abre o PR via GitHub App (reutilizando
 * `SiteRepoService.commitAndPushBranch`, com `astro check`) e grava
 * `publish_requests` (`scope = 'footer'`) + auditoria, marcando os itens como
 * `pr_open`.
 *
 * @param options Banco, motor Git do site, cliente GitHub, `astro check` e logger.
 * @returns Hono router da publicação estrutural do rodapé.
 * @example
 * ```http
 * POST /api/webmaster/footer/publish {}
 *   → 200 { "published": true, "branchName": "editorial/footer-footer_columns", "pr": { … } }
 * ```
 */
export function createWebmasterFooterRouter(options: WebmasterFooterRouterOptions) {
  const router = new Hono<AppEnv>();

  router.post('/publish', requireRole('webmaster'), async (c: Context<AppEnv>) => {
    const menu = await options.db
      .select()
      .from(navigationMenus)
      .where(and(eq(navigationMenus.code, FOOTER_MENU_CODE), isNull(navigationMenus.deletedAt)))
      .get();
    if (!menu) {
      return c.json(
        { error: 'FOOTER_MENU_NOT_FOUND', message: 'Menu de rodapé não encontrado.' },
        404,
      );
    }

    const rows = await options.db
      .select()
      .from(navigationItems)
      .where(and(eq(navigationItems.menuId, menu.id), isNull(navigationItems.deletedAt)))
      .orderBy(asc(navigationItems.position), asc(navigationItems.createdAt))
      .all();

    const keys = Object.values(FOOTER_SETTING_KEYS);
    // `site_settings` não tem soft-delete: `archived` é o estado terminal — uma
    // configuração arquivada equivale a ausente (não publica o valor antigo).
    const settingRows = await options.db
      .select()
      .from(siteSettings)
      .where(and(inArray(siteSettings.key, keys), ne(siteSettings.workflowStatus, 'archived')))
      .all();
    const byKey = new Map(settingRows.map((row) => [row.key, row.valueText]));

    const texts = {} as FooterTexts;
    const missing: string[] = [];
    (Object.keys(FOOTER_SETTING_KEYS) as (keyof FooterTexts)[]).forEach((field) => {
      const key = FOOTER_SETTING_KEYS[field];
      const value = byKey.get(key);
      if (value === undefined) {
        missing.push(key);
        texts[field] = '';
        return;
      }
      texts[field] = value;
    });

    if (missing.length > 0) {
      return c.json(
        {
          error: 'FOOTER_SETTINGS_MISSING',
          message: 'Há textos do rodapé sem configuração no CMS.',
          missing,
        },
        400,
      );
    }

    const structureRows = rows.map(toSerializerRow);
    // Defesa em profundidade: linha corrompida (legada ou escrita direto no banco)
    // não pode sumir do `footer.ts` em silêncio — o serializer descarta o filho
    // quando o pai não é uma coluna de topo.
    const hierarchyErrors = validateStructureHierarchy(structureRows, {
      parentMustBeTopLevel: true,
    });
    if (hierarchyErrors.length > 0) {
      return c.json(
        {
          error: 'FOOTER_VALIDATION_ERROR',
          message: 'Corrija os problemas do rodapé antes de publicar.',
          errors: hierarchyErrors,
        },
        400,
      );
    }

    const structure = buildFooterStructure(structureRows, texts);
    const errors = validateFooterStructure(structure);
    if (errors.length > 0) {
      return c.json(
        {
          error: 'FOOTER_VALIDATION_ERROR',
          message: 'Corrija os problemas do rodapé antes de publicar.',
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
    const branchName = `${FOOTER_BRANCH_PREFIX}${menu.code}`;
    const fileContent = serializeFooterModule(structure);

    let commitSha: string;
    try {
      ({ commitSha } = await siteRepo.commitAndPushBranch({
        branchName,
        relativePath: FOOTER_MODULE_PATH,
        fileContent,
        commitMessage: `feat(site): atualiza rodape via CMS (refs estudemarxismo/cms#13)`,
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
      title: `[CMS] Rodapé — ${menu.title}`,
      head: branchName,
      base: siteRepo.baseBranch,
      body: [
        'Alteração estrutural do **rodapé** gerada pelo CMS.',
        '',
        `- **Menu:** \`${menu.code}\``,
        `- **Arquivo:** \`${FOOTER_MODULE_PATH}\``,
        `- **Colunas:** ${structure.groups.length}`,
        `- **Commit:** \`${commitSha.slice(0, 7)}\``,
        approvalTraceLine('webmaster.footer.pr_opened'),
        '',
        'Revise o preview do rodapé no CMS antes do merge.',
      ].join('\n'),
    });

    const now = new Date().toISOString();
    await withTransaction(options.db, async () => {
      await options.db
        .insert(publishRequests)
        .values({
          id: generateUuidV7(),
          scope: 'footer',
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
        .where(and(eq(navigationItems.menuId, menu.id), isNull(navigationItems.deletedAt)))
        .run();

      await recordAuditLog(options.db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'webmaster.footer.pr_opened',
        entityType: 'navigation_menu',
        entityId: menu.id,
        metadata: {
          branchName,
          relativePath: FOOTER_MODULE_PATH,
          commitSha,
          prNumber: pr.number,
          prUrl: pr.url,
        },
      });
    });

    return c.json({
      published: true,
      menuCode: menu.code,
      branchName,
      relativePath: FOOTER_MODULE_PATH,
      commitSha,
      pr,
    });
  });

  return router;
}
