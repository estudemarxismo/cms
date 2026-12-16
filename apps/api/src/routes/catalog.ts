import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  ContentTypeSchema,
  CreateAuthorInputSchema,
  CreateCategoryInputSchema,
  UpdateAuthorInputSchema,
  UpdateCategoryInputSchema,
  type CatalogAuthor,
  type CatalogCategory,
  type ContentTemplate,
  type PageBlockKind,
  type PageTemplate,
} from '@estudemarxismo/shared';
import { requireRole } from '../auth/middleware.js';
import { recordAuditLog, type CmsDatabase } from '../db/client.js';
import {
  authors,
  categories,
  contentRevisions,
  contentTemplates,
  contributors,
  pageTemplates,
  pageTemplateSlots,
  sources,
  type AuthorRow,
  type CategoryRow,
} from '../db/schema.js';
import { generateUuidV7 } from '../db/uuid.js';
import { parsePagination } from '../http/pagination.js';
import type { AppEnv } from '../types.js';

function mapCategory(row: CategoryRow): CatalogCategory {
  return {
    id: row.id,
    slug: row.slug,
    code: row.code,
    title: row.title,
    shortTitle: row.shortTitle,
    cssToken: row.cssToken,
    colorHex: row.colorHex,
    description: row.description,
    position: row.position,
    deletedAt: row.deletedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapAuthor(row: AuthorRow): CatalogAuthor {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    bioSummary: row.bioSummary ?? null,
    birthYear: row.birthYear ?? null,
    deathYear: row.deathYear ?? null,
    profileContentItemId: row.profileContentItemId ?? null,
    deletedAt: row.deletedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Router de catálogo montado em `/api/catalog` (autenticado; escrita só `webmaster`/`revisor`).
 *
 * Rotas: `GET/POST/PATCH/DELETE /categories`, `GET/POST/PATCH /authors`,
 * `GET /contributors`, `GET /sources`, `GET /templates`.
 *
 * @param db Banco do CMS.
 * @returns Hono router do catálogo (categorias, autores, contribuidores, fontes, templates).
 * @example
 * ```http
 * GET /api/catalog/categories → 200 { "categories": [ { "slug": "marxismo", "title": "…" } ] }
 * POST /api/catalog/categories { "slug":"…" } → 201 { "category": { … } }
 * ```
 */
export function createCatalogRouter(db: CmsDatabase) {
  const router = new Hono<AppEnv>();

  // ---------------------------------------------------------------------------
  // Categorias (Issue #14: proteção contra exclusão de slug em uso)
  // ---------------------------------------------------------------------------
  router.get('/categories', async (c) => {
    const includeDeleted = c.req.query('includeDeleted') === 'true';
    const { limit, offset } = parsePagination(c);
    const base = db.select().from(categories);
    const rows = includeDeleted
      ? await base
          .orderBy(asc(categories.position), asc(categories.code))
          .limit(limit)
          .offset(offset)
          .all()
      : await base
          .where(isNull(categories.deletedAt))
          .orderBy(asc(categories.position), asc(categories.code))
          .limit(limit)
          .offset(offset)
          .all();
    return c.json({ categories: rows.map(mapCategory) });
  });

  router.post('/categories', requireRole('webmaster'), async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CreateCategoryInputSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: 'VALIDATION_ERROR', issues: parsed.error.flatten().fieldErrors },
        400,
      );
    }

    const conflict = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.slug, parsed.data.slug), isNull(categories.deletedAt)))
      .get();
    if (conflict) {
      return c.json(
        { error: 'CATEGORY_ALREADY_EXISTS', message: 'Já existe uma categoria ativa com este slug.' },
        409,
      );
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    const id = generateUuidV7();
    await db
      .insert(categories)
      .values({
        id,
        slug: parsed.data.slug,
        code: parsed.data.code,
        title: parsed.data.title,
        shortTitle: parsed.data.shortTitle,
        cssToken: parsed.data.cssToken,
        colorHex: parsed.data.colorHex,
        description: parsed.data.description,
        position: parsed.data.position,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    await recordAuditLog(db, {
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'category.created',
      entityType: 'category',
      entityId: id,
      metadata: { slug: parsed.data.slug, title: parsed.data.title },
    });

    const created = (await db.select().from(categories).where(eq(categories.id, id)).get())!;
    return c.json({ category: mapCategory(created) }, 201);
  });

  router.patch('/categories/:id', requireRole('webmaster'), async (c) => {
    const id = c.req.param('id');
    const existing = await db.select().from(categories).where(eq(categories.id, id)).get();
    if (!existing || existing.deletedAt) {
      return c.json({ error: 'CATEGORY_NOT_FOUND', message: 'Categoria não encontrada.' }, 404);
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateCategoryInputSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: 'VALIDATION_ERROR', issues: parsed.error.flatten().fieldErrors },
        400,
      );
    }

    if (parsed.data.slug && parsed.data.slug !== existing.slug) {
      const conflict = await db
        .select({ id: categories.id })
        .from(categories)
        .where(
          and(
            eq(categories.slug, parsed.data.slug),
            ne(categories.id, id),
            isNull(categories.deletedAt),
          ),
        )
        .get();
      if (conflict) {
        return c.json(
          { error: 'CATEGORY_ALREADY_EXISTS', message: 'Já existe uma categoria com este slug.' },
          409,
        );
      }
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    await db
      .update(categories)
      .set({
        slug: parsed.data.slug ?? existing.slug,
        code: parsed.data.code ?? existing.code,
        title: parsed.data.title ?? existing.title,
        shortTitle: parsed.data.shortTitle ?? existing.shortTitle,
        cssToken: parsed.data.cssToken ?? existing.cssToken,
        colorHex: parsed.data.colorHex ?? existing.colorHex,
        description: parsed.data.description ?? existing.description,
        position: parsed.data.position ?? existing.position,
        updatedAt: now,
      })
      .where(eq(categories.id, id))
      .run();

    await recordAuditLog(db, {
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'category.updated',
      entityType: 'category',
      entityId: id,
      metadata: parsed.data,
    });

    const updated = (await db.select().from(categories).where(eq(categories.id, id)).get())!;
    return c.json({ category: mapCategory(updated) });
  });

  router.delete('/categories/:id', requireRole('webmaster'), async (c) => {
    const id = c.req.param('id');
    const existing = await db.select().from(categories).where(eq(categories.id, id)).get();
    if (!existing || existing.deletedAt) {
      return c.json({ error: 'CATEGORY_NOT_FOUND', message: 'Categoria não encontrada.' }, 404);
    }

    // Proteção de integridade (Issue #14): impede arquivar/soft-deletar categoria referenciada por revisões ativas
    const inUse = await db
      .select({ id: contentRevisions.id })
      .from(contentRevisions)
      .where(and(eq(contentRevisions.categoryId, id), isNull(contentRevisions.deletedAt)))
      .get();
    if (inUse) {
      return c.json(
        {
          error: 'CATEGORY_IN_USE',
          message:
            'Esta categoria está referenciada por conteúdos ativos no acervo. Migre os conteúdos antes de excluí-la.',
        },
        409,
      );
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    await db
      .update(categories)
      .set({ deletedAt: now, deletedBy: actor.id, updatedAt: now })
      .where(eq(categories.id, id))
      .run();

    await recordAuditLog(db, {
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'category.deleted',
      entityType: 'category',
      entityId: id,
      metadata: { slug: existing.slug, softDelete: true },
    });

    return c.json({ deleted: true, softDeleted: true, id, deletedAt: now });
  });

  // ---------------------------------------------------------------------------
  // Autores Canônicos (Issue #27)
  // ---------------------------------------------------------------------------
  router.get('/authors', async (c) => {
    const includeDeleted = c.req.query('includeDeleted') === 'true';
    const { limit, offset } = parsePagination(c);
    const base = db.select().from(authors);
    const rows = includeDeleted
      ? await base.orderBy(asc(authors.name)).limit(limit).offset(offset).all()
      : await base
          .where(isNull(authors.deletedAt))
          .orderBy(asc(authors.name))
          .limit(limit)
          .offset(offset)
          .all();
    return c.json({ authors: rows.map(mapAuthor) });
  });

  router.post('/authors', requireRole('revisor', 'webmaster'), async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CreateAuthorInputSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: 'VALIDATION_ERROR', issues: parsed.error.flatten().fieldErrors },
        400,
      );
    }

    const conflict = await db
      .select({ id: authors.id })
      .from(authors)
      .where(and(eq(authors.slug, parsed.data.slug), isNull(authors.deletedAt)))
      .get();
    if (conflict) {
      return c.json(
        { error: 'AUTHOR_ALREADY_EXISTS', message: 'Já existe um autor ativo com este slug.' },
        409,
      );
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    const id = generateUuidV7();
    await db
      .insert(authors)
      .values({
        id,
        slug: parsed.data.slug,
        name: parsed.data.name,
        bioSummary: parsed.data.bioSummary ?? null,
        birthYear: parsed.data.birthYear ?? null,
        deathYear: parsed.data.deathYear ?? null,
        profileContentItemId: parsed.data.profileContentItemId ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    await recordAuditLog(db, {
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'author.created',
      entityType: 'author',
      entityId: id,
      metadata: { slug: parsed.data.slug, name: parsed.data.name },
    });

    const created = (await db.select().from(authors).where(eq(authors.id, id)).get())!;
    return c.json({ author: mapAuthor(created) }, 201);
  });

  router.patch('/authors/:id', requireRole('revisor', 'webmaster'), async (c) => {
    const id = c.req.param('id');
    const existing = await db.select().from(authors).where(eq(authors.id, id)).get();
    if (!existing || existing.deletedAt) {
      return c.json({ error: 'AUTHOR_NOT_FOUND', message: 'Autor não encontrado.' }, 404);
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateAuthorInputSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: 'VALIDATION_ERROR', issues: parsed.error.flatten().fieldErrors },
        400,
      );
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    await db
      .update(authors)
      .set({
        slug: parsed.data.slug ?? existing.slug,
        name: parsed.data.name ?? existing.name,
        bioSummary:
          parsed.data.bioSummary !== undefined ? parsed.data.bioSummary : existing.bioSummary,
        birthYear: parsed.data.birthYear !== undefined ? parsed.data.birthYear : existing.birthYear,
        deathYear: parsed.data.deathYear !== undefined ? parsed.data.deathYear : existing.deathYear,
        profileContentItemId:
          parsed.data.profileContentItemId !== undefined
            ? parsed.data.profileContentItemId
            : existing.profileContentItemId,
        updatedAt: now,
      })
      .where(eq(authors.id, id))
      .run();

    await recordAuditLog(db, {
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'author.updated',
      entityType: 'author',
      entityId: id,
      metadata: parsed.data,
    });

    const updated = (await db.select().from(authors).where(eq(authors.id, id)).get())!;
    return c.json({ author: mapAuthor(updated) });
  });

  // ---------------------------------------------------------------------------
  // Contribuidores & Fontes
  // ---------------------------------------------------------------------------
  router.get('/contributors', async (c) => {
    const { limit, offset } = parsePagination(c);
    const rows = await db
      .select()
      .from(contributors)
      .where(isNull(contributors.deletedAt))
      .orderBy(asc(contributors.name))
      .limit(limit)
      .offset(offset)
      .all();
    return c.json({ contributors: rows });
  });

  router.get('/sources', async (c) => {
    const { limit, offset } = parsePagination(c);
    const rows = await db
      .select()
      .from(sources)
      .where(isNull(sources.deletedAt))
      .orderBy(asc(sources.name))
      .limit(limit)
      .offset(offset)
      .all();
    return c.json({ sources: rows });
  });

  // ---------------------------------------------------------------------------
  // Templates (Content Templates + Page Templates com Slots)
  // ---------------------------------------------------------------------------
  router.get('/templates', async (c) => {
    const contentTypeParam = c.req.query('contentType');
    const includeInternal = c.req.query('includeInternal') === 'true';
    const { limit, offset } = parsePagination(c);

    let contentTplRows = await db
      .select()
      .from(contentTemplates)
      .where(and(eq(contentTemplates.isActive, true), isNull(contentTemplates.deletedAt)))
      .orderBy(asc(contentTemplates.contentType), asc(contentTemplates.name))
      .limit(limit)
      .offset(offset)
      .all();

    if (contentTypeParam) {
      const parsedType = ContentTypeSchema.safeParse(contentTypeParam);
      if (!parsedType.success) {
        return c.json({ error: 'INVALID_FILTER', message: 'Tipo de conteúdo inválido.' }, 400);
      }
      contentTplRows = contentTplRows.filter((row) => row.contentType === parsedType.data);
    }

    const pageTplRows = await db
      .select()
      .from(pageTemplates)
      .where(and(eq(pageTemplates.isActive, true), isNull(pageTemplates.deletedAt)))
      .orderBy(asc(pageTemplates.name))
      .limit(limit)
      .offset(offset)
      .all();

    const filteredPageTpls = includeInternal
      ? pageTplRows
      : pageTplRows.filter((row) => row.code !== 'webmaster-config');

    const allSlots = await db
      .select()
      .from(pageTemplateSlots)
      .orderBy(asc(pageTemplateSlots.position))
      .all();

    const slotsByTpl = new Map<string, typeof allSlots>();
    for (const slot of allSlots) {
      const list = slotsByTpl.get(slot.pageTemplateId) ?? [];
      list.push(slot);
      slotsByTpl.set(slot.pageTemplateId, list);
    }

    const formattedContentTemplates: ContentTemplate[] = contentTplRows.map((row) => ({
      id: row.id,
      code: row.code,
      contentType: row.contentType as ContentTemplate['contentType'],
      name: row.name,
      description: row.description,
      astroComponentKey: row.astroComponentKey,
      previewThumbnailMediaId: row.previewThumbnailMediaId ?? null,
      optionsSchema: row.optionsSchemaJson
        ? (JSON.parse(row.optionsSchemaJson) as Record<string, unknown>)
        : null,
      isDefault: Boolean(row.isDefault),
      isActive: Boolean(row.isActive),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));

    const formattedPageTemplates: PageTemplate[] = filteredPageTpls.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      description: row.description,
      astroComponentKey: row.astroComponentKey,
      previewThumbnailMediaId: row.previewThumbnailMediaId ?? null,
      optionsSchema: row.optionsSchemaJson
        ? (JSON.parse(row.optionsSchemaJson) as Record<string, unknown>)
        : null,
      isDefault: Boolean(row.isDefault),
      isActive: Boolean(row.isActive),
      slots: (slotsByTpl.get(row.id) ?? []).map((slot) => ({
        id: slot.id,
        pageTemplateId: slot.pageTemplateId,
        slotKey: slot.slotKey,
        label: slot.label,
        allowedBlockKind: slot.allowedBlockKind as PageBlockKind,
        isRequired: Boolean(slot.isRequired),
        maxBlocks: slot.maxBlocks ?? null,
        position: slot.position,
      })),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));

    return c.json({
      contentTemplates: formattedContentTemplates,
      pageTemplates: formattedPageTemplates,
    });
  });

  return router;
}
