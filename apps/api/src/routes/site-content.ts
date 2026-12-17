import { Hono } from 'hono';
import { ContentTypeSchema, validateSiteContentPayload } from '@estudemarxismo/shared';
import { requireRole } from '../auth/middleware.js';
import type { CmsDatabase } from '../db/client.js';
import type { SiteRepoService } from '../git/site-repo.js';
import type { Logger } from '../observability/logger.js';
import { syncSiteCatalogToDatabase } from '../services/catalog-sync.js';
import type { AppEnv } from '../types.js';

/** Mensagem do `503` quando o CMS não tem `SiteRepoService` (clone/remoto ausentes). */
const SITE_REPO_NOT_CONFIGURED_MESSAGE = 'Clone do site ausente e remoto não configurado.';

/** Mensagem acionável do `502` quando o clone falha por credencial do GitHub App. */
const SYNC_FAILED_AUTH_MESSAGE =
  'Não foi possível atualizar o clone do site. Verifique credenciais do GitHub App (INSTALLATION_ID/PRIVATE_KEY).';

/** Mensagem genérica do `502` para as demais falhas de sync (rede, disco, git). */
const SYNC_FAILED_MESSAGE =
  'Não foi possível atualizar o clone do site. Tente novamente; se persistir, verifique os logs do servidor pelo request id.';

/**
 * Heurística para identificar falha de **autenticação** no `git clone`/`fetch`
 * do repositório privado, de modo a devolver a mensagem acionável de credenciais
 * do GitHub App em vez da genérica. Cobre a saída real do git com
 * `GIT_TERMINAL_PROMPT=0` (`could not read Username … terminal prompts disabled`)
 * e as mensagens usuais do GitHub (`Authentication failed`, `Bad credentials`).
 */
function isAuthFailure(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /could not read (username|password)|terminal prompts disabled|authentication failed|invalid username or password|bad credentials|401 unauthorized/i.test(
    message,
  );
}

/**
 * Router de conteúdo do site montado em `/api/site` (autenticado).
 *
 * Rotas: `POST /validate/:type`, `POST /sync` (revisor/webmaster),
 * `GET /content/:type`, `GET /content/:type/:slug`.
 *
 * @param siteRepo Motor Git do site (leitura de coleções/sync); ausente → `503`.
 * @param db Banco; quando presente, o `sync` também atualiza o catálogo local.
 * @param logger Logger estruturado; recebe a falha completa do `sync` (com stack e `reqId`).
 * @returns Hono router das rotas de conteúdo do site.
 * @example
 * ```http
 * GET /api/site/content/glossario            → 200 { "items": [ … ], "synced": true }
 * GET /api/site/content/glossario            → 200 { "items": [], "synced": false }  // nunca sincronizado
 * GET /api/site/content/glossario/mais-valia → 200 { "entry": { "slug": "…", "bodyMdx": "…" } }
 * POST /api/site/sync                        → 200 { "synced": true, "headSha": "…" }
 * POST /api/site/sync                        → 502 { "error": "SYNC_FAILED", "message": "…" }
 * ```
 */
export function createSiteContentRouter(
  siteRepo?: SiteRepoService,
  db?: CmsDatabase,
  logger?: Logger,
) {
  const router = new Hono<AppEnv>();

  router.post('/validate/:type', async (c) => {
    const parsedType = ContentTypeSchema.safeParse(c.req.param('type'));
    if (!parsedType.success) {
      return c.json({ error: 'INVALID_CONTENT_TYPE', message: 'Tipo de conteúdo inválido.' }, 400);
    }

    const raw = await c.req.json().catch(() => null);
    const result = validateSiteContentPayload(parsedType.data, raw);
    if (!result.success) {
      return c.json(
        {
          valid: false,
          error: 'CONTENT_VALIDATION_ERROR',
          fieldErrors: result.fieldErrors,
        },
        400,
      );
    }

    return c.json({ valid: true, data: result.data });
  });

  router.post('/sync', requireRole('revisor', 'webmaster'), async (c) => {
    if (!siteRepo) {
      return c.json(
        { error: 'SITE_REPO_NOT_CONFIGURED', message: SITE_REPO_NOT_CONFIGURED_MESSAGE },
        503,
      );
    }

    let syncResult: { headSha: string };
    try {
      syncResult = await siteRepo.sync();
    } catch (error) {
      // Hardening do incidente de 16/12: o sync costumava estourar como um 500
      // cego. Agora é mapeado em 502 com uma mensagem acionável; a stack completa
      // (com o `reqId`) vai só para o log — nunca para o cliente.
      const reqId = c.get('reqId');
      logger?.error('site.sync.failed', {
        reqId,
        detail: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });
      return c.json(
        {
          error: 'SYNC_FAILED',
          message: isAuthFailure(error) ? SYNC_FAILED_AUTH_MESSAGE : SYNC_FAILED_MESSAGE,
        },
        502,
      );
    }

    const actor = c.get('user');
    const catalog = db
      ? await syncSiteCatalogToDatabase(db, siteRepo, actor.id)
      : undefined;
    return c.json({
      synced: true,
      headSha: syncResult.headSha,
      ...(catalog ? { catalog } : {}),
    });
  });

  router.get('/content/:type', (c) => {
    if (!siteRepo) {
      return c.json(
        { error: 'SITE_REPO_NOT_CONFIGURED', message: SITE_REPO_NOT_CONFIGURED_MESSAGE },
        503,
      );
    }

    const parsedType = ContentTypeSchema.safeParse(c.req.param('type'));
    if (!parsedType.success) {
      return c.json({ error: 'INVALID_CONTENT_TYPE', message: 'Tipo de conteúdo inválido.' }, 400);
    }

    // Sem clone (`<repoPath>/.git`) o acervo nunca foi sincronizado: devolve
    // `synced: false` para a UI mostrar o aviso em vez de uma lista vazia muda.
    if (!siteRepo.hasClone()) {
      return c.json({ items: [], synced: false });
    }

    const items = siteRepo.listContent(parsedType.data);
    return c.json({ items, synced: true });
  });

  router.get('/content/:type/:slug', (c) => {
    if (!siteRepo) {
      return c.json(
        { error: 'SITE_REPO_NOT_CONFIGURED', message: SITE_REPO_NOT_CONFIGURED_MESSAGE },
        503,
      );
    }

    const parsedType = ContentTypeSchema.safeParse(c.req.param('type'));
    if (!parsedType.success) {
      return c.json({ error: 'INVALID_CONTENT_TYPE', message: 'Tipo de conteúdo inválido.' }, 400);
    }

    const entry = siteRepo.getContent(parsedType.data, c.req.param('slug'));
    if (!entry) {
      return c.json({ error: 'CONTENT_NOT_FOUND', message: 'Conteúdo não encontrado no site.' }, 404);
    }

    return c.json({ entry });
  });

  return router;
}
