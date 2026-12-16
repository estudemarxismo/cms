import { Hono } from 'hono';
import { ContentTypeSchema, validateSiteContentPayload } from '@estudemarxismo/shared';
import { requireRole } from '../auth/middleware.js';
import type { CmsDatabase } from '../db/client.js';
import type { SiteRepoService } from '../git/site-repo.js';
import { syncSiteCatalogToDatabase } from '../services/catalog-sync.js';
import type { AppEnv } from '../types.js';

/**
 * Router de conteúdo do site montado em `/api/site` (autenticado).
 *
 * Rotas: `POST /validate/:type`, `POST /sync` (revisor/webmaster),
 * `GET /content/:type`, `GET /content/:type/:slug`.
 *
 * @param siteRepo Motor Git do site (leitura de coleções/sync); ausente → `503`.
 * @param db Banco; quando presente, o `sync` também atualiza o catálogo local.
 * @returns Hono router das rotas de conteúdo do site.
 * @example
 * ```http
 * GET /api/site/content/glossario            → 200 { "items": [ { "slug": "mais-valia", "title": "…" } ] }
 * GET /api/site/content/glossario/mais-valia → 200 { "entry": { "slug": "…", "bodyMdx": "…" } }
 * POST /api/site/sync                        → 200 { "synced": true, "headSha": "…" }
 * ```
 */
export function createSiteContentRouter(siteRepo?: SiteRepoService, db?: CmsDatabase) {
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
        { error: 'SITE_REPO_NOT_CONFIGURED', message: 'Repositório local do site não configurado.' },
        503,
      );
    }

    const result = await siteRepo.sync();
    const actor = c.get('user');
    const catalog = db ? await syncSiteCatalogToDatabase(db, siteRepo, actor.id) : undefined;
    return c.json({ synced: true, headSha: result.headSha, ...(catalog ? { catalog } : {}) });
  });

  router.get('/content/:type', (c) => {
    if (!siteRepo) {
      return c.json(
        { error: 'SITE_REPO_NOT_CONFIGURED', message: 'Repositório local do site não configurado.' },
        503,
      );
    }

    const parsedType = ContentTypeSchema.safeParse(c.req.param('type'));
    if (!parsedType.success) {
      return c.json({ error: 'INVALID_CONTENT_TYPE', message: 'Tipo de conteúdo inválido.' }, 400);
    }

    const items = siteRepo.listContent(parsedType.data);
    return c.json({ items });
  });

  router.get('/content/:type/:slug', (c) => {
    if (!siteRepo) {
      return c.json(
        { error: 'SITE_REPO_NOT_CONFIGURED', message: 'Repositório local do site não configurado.' },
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
