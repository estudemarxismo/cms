import { and, asc, desc, eq, isNotNull, isNull, ne } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  CreatePageInputSchema,
  TransitionDraftStatusInputSchema,
  UpdatePageInputSchema,
  type EditorialStatus,
  type PageRevisionBlockInput,
} from '@estudemarxismo/shared';
import { resolveHistoryActor } from '../auth/actor-visibility.js';
import { requireRole } from '../auth/middleware.js';
import { recordAuditLog, withTransaction, type CmsDatabase } from '../db/client.js';
import {
  editorialReviews,
  pageRevisionBlocks,
  pageRevisions,
  pages,
  pageTemplates,
  pageTemplateSlots,
  reviewComments,
  revisionEvents,
  users,
} from '../db/schema.js';
import { generateUuidV7 } from '../db/uuid.js';
import { parsePagination } from '../http/pagination.js';
import { mapRevisionEventToHistory, recordRevisionEvent } from '../services/content-repository.js';
import {
  isWorkflowTransitionAllowed,
  labelStatus,
} from '../services/editorial-workflow.js';
import type { AppEnv } from '../types.js';

const OPEN_WORKFLOW_STATUSES = ['draft', 'in_review', 'changes_requested', 'pr_open'] as const;

async function resolvePageTemplate(
  db: CmsDatabase,
  input: { pageTemplateId?: string; pageTemplateCode?: string },
) {
  if (input.pageTemplateId) {
    return db
      .select()
      .from(pageTemplates)
      .where(and(eq(pageTemplates.id, input.pageTemplateId), isNull(pageTemplates.deletedAt)))
      .get();
  }
  if (input.pageTemplateCode) {
    return db
      .select()
      .from(pageTemplates)
      .where(and(eq(pageTemplates.code, input.pageTemplateCode), isNull(pageTemplates.deletedAt)))
      .get();
  }
  return db
    .select()
    .from(pageTemplates)
    .where(and(eq(pageTemplates.isDefault, true), isNull(pageTemplates.deletedAt)))
    .get();
}

/**
 * Substitui os blocos de uma revisão de página (delete-all + insert).
 *
 * Etapa 0.3 (#38): roda em UMA transação. Quando chamado de dentro de create/PATCH
 * (que já abriram a transação do request), PARTICIPA dela em vez de aninhar.
 */
async function persistPageBlocks(
  db: CmsDatabase,
  pageRevisionId: string,
  pageTemplateId: string,
  blocks: PageRevisionBlockInput[],
) {
  return withTransaction(db, () => writePageBlocks(db, pageRevisionId, pageTemplateId, blocks));
}

async function writePageBlocks(
  db: CmsDatabase,
  pageRevisionId: string,
  pageTemplateId: string,
  blocks: PageRevisionBlockInput[],
) {
  await db
    .delete(pageRevisionBlocks)
    .where(eq(pageRevisionBlocks.pageRevisionId, pageRevisionId))
    .run();

  if (blocks.length === 0) return;

  const slots = await db
    .select()
    .from(pageTemplateSlots)
    .where(eq(pageTemplateSlots.pageTemplateId, pageTemplateId))
    .all();
  const slotIdByKey = new Map(slots.map((s) => [s.slotKey, s.id]));
  const validSlotIds = new Set(slots.map((s) => s.id));

  for (let idx = 0; idx < blocks.length; idx++) {
    const b = blocks[idx];
    let resolvedSlotId: string | null = null;
    if (b.templateSlotId && validSlotIds.has(b.templateSlotId)) {
      resolvedSlotId = b.templateSlotId;
    } else if (b.slotKey && slotIdByKey.has(b.slotKey)) {
      resolvedSlotId = slotIdByKey.get(b.slotKey)!;
    }

    await db
      .insert(pageRevisionBlocks)
      .values({
        id: generateUuidV7(),
        pageRevisionId,
        templateSlotId: resolvedSlotId,
        blockKind: b.blockKind,
        title: b.title ?? null,
        bodyMdx: b.bodyMdx,
        mediaAssetId: b.mediaAssetId ?? null,
        ctaLabel: b.ctaLabel ?? null,
        ctaHref: b.ctaHref ?? null,
        configJson: b.config ? JSON.stringify(b.config) : null,
        position: b.position ?? idx,
        isVisible: b.isVisible ?? true,
      })
      .run();
  }
}

async function hydratePageDetail(db: CmsDatabase, pageId: string) {
  const page = await db.select().from(pages).where(eq(pages.id, pageId)).get();
  if (!page) return null;

  const revRows = await db
    .select({ rev: pageRevisions, tpl: pageTemplates })
    .from(pageRevisions)
    .innerJoin(pageTemplates, eq(pageRevisions.pageTemplateId, pageTemplates.id))
    .where(eq(pageRevisions.pageId, pageId))
    .orderBy(desc(pageRevisions.revisionNumber))
    .all();

  const currentRev =
    revRows.find((r) => !r.rev.deletedAt && OPEN_WORKFLOW_STATUSES.includes(r.rev.workflowStatus as (typeof OPEN_WORKFLOW_STATUSES)[number])) ??
    revRows.find((r) => r.rev.id === page.publishedRevisionId) ??
    revRows[0] ??
    null;

  if (!currentRev) return null;

  const [slots, blocks] = await Promise.all([
    db
      .select()
      .from(pageTemplateSlots)
      .where(eq(pageTemplateSlots.pageTemplateId, currentRev.tpl.id))
      .orderBy(asc(pageTemplateSlots.position))
      .all(),
    db
      .select({
        block: pageRevisionBlocks,
        slotKey: pageTemplateSlots.slotKey,
      })
      .from(pageRevisionBlocks)
      .leftJoin(pageTemplateSlots, eq(pageRevisionBlocks.templateSlotId, pageTemplateSlots.id))
      .where(eq(pageRevisionBlocks.pageRevisionId, currentRev.rev.id))
      .orderBy(asc(pageRevisionBlocks.position))
      .all(),
  ]);

  return {
    id: page.id,
    slug: page.slug,
    routePath: page.routePath,
    languageCode: page.languageCode,
    parentPageId: page.parentPageId,
    isSystemPage: Boolean(page.isSystemPage),
    lifecycleStatus: page.lifecycleStatus,
    publishedRevisionId: page.publishedRevisionId,
    deletedAt: page.deletedAt,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
    revision: {
      id: currentRev.rev.id,
      revisionNumber: currentRev.rev.revisionNumber,
      version: currentRev.rev.version,
      workflowStatus: currentRev.rev.workflowStatus,
      title: currentRev.rev.title,
      subtitle: currentRev.rev.subtitle,
      bodyMdx: currentRev.rev.bodyMdx,
      metaTitle: currentRev.rev.metaTitle,
      metaDescription: currentRev.rev.metaDescription,
      ogImageMediaId: currentRev.rev.ogImageMediaId,
      noindex: Boolean(currentRev.rev.noindex),
      templateOptions: currentRev.rev.templateOptionsJson
        ? (JSON.parse(currentRev.rev.templateOptionsJson) as Record<string, unknown>)
        : null,
      createdAt: currentRev.rev.createdAt,
      updatedAt: currentRev.rev.updatedAt,
    },
    template: {
      id: currentRev.tpl.id,
      code: currentRev.tpl.code,
      name: currentRev.tpl.name,
      astroComponentKey: currentRev.tpl.astroComponentKey,
      slots: slots.map((s) => ({
        id: s.id,
        slotKey: s.slotKey,
        label: s.label,
        allowedBlockKind: s.allowedBlockKind,
        isRequired: Boolean(s.isRequired),
        maxBlocks: s.maxBlocks,
        position: s.position,
      })),
    },
    blocks: blocks.map(({ block, slotKey }) => ({
      id: block.id,
      templateSlotId: block.templateSlotId,
      slotKey: slotKey ?? null,
      blockKind: block.blockKind,
      title: block.title,
      bodyMdx: block.bodyMdx,
      mediaAssetId: block.mediaAssetId,
      ctaLabel: block.ctaLabel,
      ctaHref: block.ctaHref,
      config: block.configJson ? (JSON.parse(block.configJson) as Record<string, unknown>) : null,
      position: block.position,
      isVisible: Boolean(block.isVisible),
    })),
  };
}

/**
 * Router de páginas do site montado em `/api/pages` (autenticado; escrita `webmaster`).
 *
 * Rotas: `GET /`, `POST /`, `GET /:id`, `PATCH /:id`, `POST /:id/status`,
 * `GET /:id/history`, `DELETE /:id`, `POST /:id/restore`.
 *
 * @param db Banco do CMS.
 * @returns Hono router de páginas (templates + blocos + revisões).
 * @example
 * ```http
 * GET  /api/pages        → 200 { "pages": [ { "id": "…", "slug": "sobre" } ] }
 * POST /api/pages { … }  → 201 { "page": { … } }
 * ```
 */
export function createPagesRouter(db: CmsDatabase) {
  const router = new Hono<AppEnv>();

  router.get('/', async (c) => {
    const onlyDeleted = c.req.query('onlyDeleted') === 'true';
    const includeDeleted = c.req.query('includeDeleted') === 'true';
    const { limit, offset } = parsePagination(c);

    // Oculta páginas internas /_webmaster/* da listagem pública de páginas do portal
    const base = db.select().from(pages);
    const rows = onlyDeleted
      ? await base.where(isNotNull(pages.deletedAt)).orderBy(desc(pages.updatedAt)).all()
      : includeDeleted
        ? await base.orderBy(asc(pages.routePath)).all()
        : await base.where(isNull(pages.deletedAt)).orderBy(asc(pages.routePath)).all();

    const portalPages = rows.filter((p) => !p.routePath.startsWith('/_webmaster/'));
    const page = portalPages.slice(offset, offset + limit);
    const hydrated = await Promise.all(page.map((p) => hydratePageDetail(db, p.id)));
    return c.json({ pages: hydrated.filter(Boolean) });
  });

  router.post('/', requireRole('webmaster'), async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CreatePageInputSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: 'VALIDATION_ERROR', issues: parsed.error.flatten().fieldErrors },
        400,
      );
    }

    const template = await resolvePageTemplate(db, {
      pageTemplateId: parsed.data.pageTemplateId,
      pageTemplateCode: parsed.data.pageTemplateCode,
    });
    if (!template) {
      return c.json(
        { error: 'PAGE_TEMPLATE_NOT_FOUND', message: 'Template de página não encontrado.' },
        400,
      );
    }

    const routeConflict = await db
      .select({ id: pages.id })
      .from(pages)
      .where(
        and(
          eq(pages.languageCode, parsed.data.languageCode),
          eq(pages.routePath, parsed.data.routePath),
          isNull(pages.deletedAt),
        ),
      )
      .get();
    if (routeConflict) {
      return c.json(
        { error: 'ROUTE_ALREADY_EXISTS', message: 'Já existe uma página ativa com esta rota.' },
        409,
      );
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    const pageId = generateUuidV7();
    const revisionId = generateUuidV7();

    // Etapa 0.3 (#38): pages + page_revisions + blocos + evento + auditoria em UMA transação.
    return await withTransaction(db, async () => {
      await db
        .insert(pages)
        .values({
          id: pageId,
          languageCode: parsed.data.languageCode,
          slug: parsed.data.slug,
          routePath: parsed.data.routePath,
          parentPageId: parsed.data.parentPageId ?? null,
          isSystemPage: parsed.data.isSystemPage,
          lifecycleStatus: 'rascunho',
          createdBy: actor.id,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      await db
        .insert(pageRevisions)
        .values({
          id: revisionId,
          pageId,
          revisionNumber: 1,
          pageTemplateId: template.id,
          templateOptionsJson: parsed.data.templateOptions
            ? JSON.stringify(parsed.data.templateOptions)
            : null,
          workflowStatus: 'draft',
          version: 1,
          title: parsed.data.title,
          subtitle: parsed.data.subtitle ?? null,
          bodyMdx: parsed.data.bodyMdx,
          metaTitle: parsed.data.metaTitle ?? null,
          metaDescription: parsed.data.metaDescription ?? null,
          ogImageMediaId: parsed.data.ogImageMediaId ?? null,
          noindex: parsed.data.noindex,
          createdBy: actor.id,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      await persistPageBlocks(db, revisionId, template.id, parsed.data.blocks);

      await recordRevisionEvent(db, {
        pageId,
        pageRevisionId: revisionId,
        actorId: actor.id,
        eventType: 'created',
        toStatus: 'draft',
        createdAt: now,
      });

      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'page.created',
        entityType: 'page',
        entityId: pageId,
        metadata: {
          routePath: parsed.data.routePath,
          templateCode: template.code,
          revisionId,
        },
      });

      const detail = await hydratePageDetail(db, pageId);
      return c.json({ page: detail }, 201);
    });
  });

  router.get('/:id', async (c) => {
    const id = c.req.param('id');
    const includeDeleted = c.req.query('includeDeleted') === 'true';
    const detail = await hydratePageDetail(db, id);
    if (!detail || (detail.deletedAt && !includeDeleted)) {
      return c.json({ error: 'PAGE_NOT_FOUND', message: 'Página não encontrada.' }, 404);
    }
    return c.json({ page: detail });
  });

  router.patch('/:id', requireRole('webmaster'), async (c) => {
    const id = c.req.param('id');
    const detail = await hydratePageDetail(db, id);
    if (!detail || detail.deletedAt) {
      return c.json({ error: 'PAGE_NOT_FOUND', message: 'Página não encontrada.' }, 404);
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdatePageInputSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: 'VALIDATION_ERROR', issues: parsed.error.flatten().fieldErrors },
        400,
      );
    }

    if (
      parsed.data.expectedVersion !== undefined &&
      parsed.data.expectedVersion !== detail.revision.version
    ) {
      return c.json(
        {
          error: 'VERSION_CONFLICT',
          message: 'Esta página foi modificada em outra sessão. Recarregue antes de salvar.',
          currentVersion: detail.revision.version,
        },
        409,
      );
    }

    const actor = c.get('user');
    const now = new Date().toISOString();

    if (parsed.data.routePath && parsed.data.routePath !== detail.routePath) {
      const conflict = await db
        .select({ id: pages.id })
        .from(pages)
        .where(
          and(
            eq(pages.languageCode, detail.languageCode),
            eq(pages.routePath, parsed.data.routePath),
            ne(pages.id, id),
            isNull(pages.deletedAt),
          ),
        )
        .get();
      if (conflict) {
        return c.json(
          { error: 'ROUTE_ALREADY_EXISTS', message: 'Já existe outra página ativa nesta rota.' },
          409,
        );
      }
    }

    let nextTemplateId = detail.template.id;
    const templateChanged =
      parsed.data.pageTemplateId !== undefined || parsed.data.pageTemplateCode !== undefined;
    if (templateChanged) {
      const resolved = await resolvePageTemplate(db, {
        pageTemplateId: parsed.data.pageTemplateId,
        pageTemplateCode: parsed.data.pageTemplateCode,
      });
      if (!resolved) {
        return c.json(
          { error: 'PAGE_TEMPLATE_NOT_FOUND', message: 'Template de página não encontrado.' },
          400,
        );
      }
      nextTemplateId = resolved.id;
    }

    // Etapa 0.3 (#38): pages + page_revisions + blocos/remap de slots + evento +
    // auditoria em UMA transação.
    return await withTransaction(db, async () => {
      await db
        .update(pages)
        .set({
          slug: parsed.data.slug ?? detail.slug,
          routePath: parsed.data.routePath ?? detail.routePath,
          parentPageId:
            parsed.data.parentPageId !== undefined ? parsed.data.parentPageId : detail.parentPageId,
          updatedAt: now,
        })
        .where(eq(pages.id, id))
        .run();

      await db
        .update(pageRevisions)
        .set({
          pageTemplateId: nextTemplateId,
          templateOptionsJson:
            parsed.data.templateOptions !== undefined
              ? parsed.data.templateOptions
                ? JSON.stringify(parsed.data.templateOptions)
                : null
              : detail.revision.templateOptions
                ? JSON.stringify(detail.revision.templateOptions)
                : null,
          title: parsed.data.title ?? detail.revision.title,
          subtitle:
            parsed.data.subtitle !== undefined ? parsed.data.subtitle : detail.revision.subtitle,
          bodyMdx: parsed.data.bodyMdx ?? detail.revision.bodyMdx,
          metaTitle:
            parsed.data.metaTitle !== undefined ? parsed.data.metaTitle : detail.revision.metaTitle,
          metaDescription:
            parsed.data.metaDescription !== undefined
              ? parsed.data.metaDescription
              : detail.revision.metaDescription,
          ogImageMediaId:
            parsed.data.ogImageMediaId !== undefined
              ? parsed.data.ogImageMediaId
              : detail.revision.ogImageMediaId,
          noindex: parsed.data.noindex ?? detail.revision.noindex,
          version: detail.revision.version + 1,
          lastEditedBy: actor.id,
          lastEditedAt: now,
          updatedAt: now,
        })
        .where(eq(pageRevisions.id, detail.revision.id))
        .run();

      if (parsed.data.blocks !== undefined) {
        await persistPageBlocks(db, detail.revision.id, nextTemplateId, parsed.data.blocks);
      } else if (templateChanged && nextTemplateId !== detail.template.id) {
        // Ao trocar template sem enviar novos blocos, remapeia slots por slotKey e preserva blocos sem slot correspondente como órfãos (template_slot_id = NULL) sem perder conteúdo
        const newSlots = await db
          .select()
          .from(pageTemplateSlots)
          .where(eq(pageTemplateSlots.pageTemplateId, nextTemplateId))
          .all();
        const newSlotIdByKey = new Map(newSlots.map((s) => [s.slotKey, s.id]));
        for (const blk of detail.blocks) {
          const mappedSlotId = blk.slotKey ? (newSlotIdByKey.get(blk.slotKey) ?? null) : null;
          await db
            .update(pageRevisionBlocks)
            .set({ templateSlotId: mappedSlotId })
            .where(eq(pageRevisionBlocks.id, blk.id))
            .run();
        }
      }

      await recordRevisionEvent(db, {
        pageId: id,
        pageRevisionId: detail.revision.id,
        actorId: actor.id,
        eventType: 'edited',
        createdAt: now,
      });

      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'page.updated',
        entityType: 'page',
        entityId: id,
        metadata: { fields: Object.keys(parsed.data), templateChanged },
      });

      return c.json({ page: await hydratePageDetail(db, id) });
    });
  });

  router.post('/:id/status', requireRole('webmaster'), async (c) => {
    const id = c.req.param('id');
    const detail = await hydratePageDetail(db, id);
    if (!detail || detail.deletedAt) {
      return c.json({ error: 'PAGE_NOT_FOUND', message: 'Página não encontrada.' }, 404);
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = TransitionDraftStatusInputSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: 'VALIDATION_ERROR', issues: parsed.error.flatten().fieldErrors },
        400,
      );
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    const nextStatus = parsed.data.status;

    // Issue #39 — mesma máquina de estados de `POST /api/drafts/:id/status`: sem saltos arbitrários.
    const currentStatus = detail.revision.workflowStatus as EditorialStatus;
    if (!isWorkflowTransitionAllowed(currentStatus, nextStatus)) {
      return c.json(
        {
          error: 'INVALID_STATUS_TRANSITION',
          message: `Transição de "${labelStatus(currentStatus)}" para "${labelStatus(nextStatus)}" não permitida.`,
        },
        409,
      );
    }

    // Etapa 0.3 (#38): status + editorial_reviews + comentário + evento em UMA transação.
    return await withTransaction(db, async () => {
      await db
        .update(pageRevisions)
        .set({ workflowStatus: nextStatus, updatedAt: now })
        .where(eq(pageRevisions.id, detail.revision.id))
        .run();

      if (nextStatus === 'published') {
        await db
          .update(pages)
          .set({
            publishedRevisionId: detail.revision.id,
            lifecycleStatus: 'publicado',
            updatedAt: now,
          })
          .where(eq(pages.id, id))
          .run();
      } else if (nextStatus === 'archived') {
        await db
          .update(pages)
          .set({ lifecycleStatus: 'arquivado', updatedAt: now })
          .where(eq(pages.id, id))
          .run();
      }

      if (
        nextStatus === 'changes_requested' ||
        nextStatus === 'published' ||
        nextStatus === 'pr_open'
      ) {
        const reviewId = generateUuidV7();
        await db
          .insert(editorialReviews)
          .values({
            id: reviewId,
            contentRevisionId: null,
            pageRevisionId: detail.revision.id,
            reviewerId: actor.id,
            decision: nextStatus === 'changes_requested' ? 'changes_requested' : 'approved',
            summaryNote: parsed.data.comment ?? '',
            createdAt: now,
          })
          .run();

        if (parsed.data.comment) {
          await db
            .insert(reviewComments)
            .values({
              id: generateUuidV7(),
              contentRevisionId: null,
              pageRevisionId: detail.revision.id,
              reviewId,
              authorId: actor.id,
              body: parsed.data.comment,
              createdAt: now,
              updatedAt: now,
            })
            .run();
        }
      }

      await recordRevisionEvent(db, {
        pageId: id,
        pageRevisionId: detail.revision.id,
        actorId: actor.id,
        eventType:
          nextStatus === 'published'
            ? 'published'
            : nextStatus === 'archived'
              ? 'archived'
              : nextStatus === 'in_review'
                ? 'submitted'
                : nextStatus === 'changes_requested'
                  ? 'changes_requested'
                  : 'restored',
        fromStatus: detail.revision.workflowStatus,
        toStatus: nextStatus,
        note: parsed.data.comment ?? null,
        createdAt: now,
      });

      return c.json({ page: await hydratePageDetail(db, id) });
    });
  });

  router.get('/:id/history', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const detail = await hydratePageDetail(db, id);
    if (!detail) {
      return c.json({ error: 'PAGE_NOT_FOUND', message: 'Página não encontrada.' }, 404);
    }

    const rows = await db
      .select({ event: revisionEvents, actorName: users.name, actorEmail: users.email })
      .from(revisionEvents)
      .leftJoin(users, eq(revisionEvents.actorId, users.id))
      .where(eq(revisionEvents.pageId, id))
      .orderBy(desc(revisionEvents.createdAt))
      .all();

    return c.json({
      page: detail,
      events: rows.map(({ event, actorName, actorEmail }) =>
        mapRevisionEventToHistory(
          event,
          resolveHistoryActor(user.role, { name: actorName, email: actorEmail }),
        ),
      ),
    });
  });

  router.delete('/:id', requireRole('webmaster'), async (c) => {
    const id = c.req.param('id');
    const page = await db.select().from(pages).where(eq(pages.id, id)).get();
    if (!page || page.deletedAt) {
      return c.json({ error: 'PAGE_NOT_FOUND', message: 'Página não encontrada.' }, 404);
    }

    if (page.isSystemPage) {
      return c.json(
        {
          error: 'SYSTEM_PAGE_PROTECTED',
          message: 'Páginas essenciais do sistema não podem ser excluídas.',
        },
        403,
      );
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    // Etapa 0.3 (#38): soft delete + evento + auditoria em UMA transação.
    await withTransaction(db, async () => {
      await db
        .update(pages)
        .set({ deletedAt: now, deletedBy: actor.id, lifecycleStatus: 'excluido', updatedAt: now })
        .where(eq(pages.id, id))
        .run();

      await recordRevisionEvent(db, {
        pageId: id,
        actorId: actor.id,
        eventType: 'soft_deleted',
        createdAt: now,
      });

      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'page.deleted',
        entityType: 'page',
        entityId: id,
        metadata: { routePath: page.routePath, softDelete: true },
      });
    });

    return c.json({ deleted: true, softDeleted: true, id, deletedAt: now });
  });

  router.post('/:id/restore', requireRole('webmaster'), async (c) => {
    const id = c.req.param('id');
    const page = await db.select().from(pages).where(eq(pages.id, id)).get();
    if (!page) {
      return c.json({ error: 'PAGE_NOT_FOUND', message: 'Página não encontrada.' }, 404);
    }
    if (!page.deletedAt) {
      return c.json({ error: 'PAGE_NOT_DELETED', message: 'Esta página não está na lixeira.' }, 400);
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    // Etapa 0.3 (#38): restauração + evento em UMA transação.
    await withTransaction(db, async () => {
      await db
        .update(pages)
        .set({
          deletedAt: null,
          deletedBy: null,
          lifecycleStatus: page.publishedRevisionId ? 'publicado' : 'rascunho',
          updatedAt: now,
        })
        .where(eq(pages.id, id))
        .run();

      await recordRevisionEvent(db, {
        pageId: id,
        actorId: actor.id,
        eventType: 'restored',
        createdAt: now,
      });
    });

    return c.json({ page: await hydratePageDetail(db, id) });
  });

  return router;
}
