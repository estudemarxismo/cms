import { and, eq, isNull } from 'drizzle-orm';
import { CONTENT_TYPES, type ContentType } from '@estudemarxismo/shared';
import type { CmsDatabase } from '../db/client.js';
import { contentItems, contentRevisions } from '../db/schema.js';
import { generateUuidV7 } from '../db/uuid.js';
import type { SiteRepoService } from '../git/site-repo.js';
import {
  resolveCategoryIdBySlug,
  resolveOrCreateSourceId,
  syncContentRevisionChildren,
} from './content-repository.js';

export interface CatalogSyncSummary {
  syncedItems: number;
  byType: Record<ContentType, number>;
}

/**
 * Sincroniza de forma idempotente o acervo publicado em `estudemarxismo/site`
 * para o catálogo relacional 4FN no SQLite (`content_items` + `content_revisions` published +
 * autores, contribuidores, fontes, subtipos e arestas do Grafo do Conhecimento).
 */
export async function syncSiteCatalogToDatabase(
  db: CmsDatabase,
  siteRepo: SiteRepoService,
  actorId: string,
): Promise<CatalogSyncSummary> {
  const now = new Date().toISOString();
  const byType: Record<ContentType, number> = {
    textos: 0,
    analises: 0,
    glossario: 0,
    trilhas: 0,
    timeline: 0,
  };

  interface PendingEntry {
    type: ContentType;
    slug: string;
    languageCode: string;
    title: string;
    relativePath: string;
    data: Record<string, unknown>;
    bodyMdx: string;
    revisionId: string;
  }

  const pending: PendingEntry[] = [];

  // Passo 1: Upsert de content_items e content_revisions (published) para todas as 5 coleções
  for (const type of CONTENT_TYPES) {
    const summaries = siteRepo.listContent(type);
    for (const summary of summaries) {
      const fullEntry = siteRepo.getContent(type, summary.slug);
      if (!fullEntry) continue;

      const data = fullEntry.data;
      const languageCode =
        data.idioma === 'es' || data.idioma === 'en' ? (data.idioma as string) : 'pt-br';
      const lifecycleStatus =
        data.status === 'rascunho' ||
        data.status === 'publicado' ||
        data.status === 'arquivado' ||
        data.status === 'excluido'
          ? (data.status as string)
          : 'publicado';

      let item = await db
        .select()
        .from(contentItems)
        .where(
          and(
            eq(contentItems.contentType, type),
            eq(contentItems.languageCode, languageCode),
            eq(contentItems.slug, fullEntry.slug),
            isNull(contentItems.deletedAt),
          ),
        )
        .get();

      if (!item) {
        const itemId = generateUuidV7();
        await db
          .insert(contentItems)
          .values({
            id: itemId,
            contentType: type,
            languageCode,
            slug: fullEntry.slug,
            lifecycleStatus,
            gitRelativePath: fullEntry.relativePath,
            createdBy: actorId,
            createdAt: now,
            updatedAt: now,
          })
          .run();
        item = (await db.select().from(contentItems).where(eq(contentItems.id, itemId)).get())!;
      }

      const categoryId = await resolveCategoryIdBySlug(db, data.categoria_principal);
      const licenseCode =
        data.licenca === 'Dominio Publico' || data.licenca === 'CC BY-SA 4.0'
          ? (data.licenca as string)
          : 'CC BY-SA 4.0';
      const sourceId = await resolveOrCreateSourceId(db, data.fonte_nome, now);
      const summaryText =
        typeof data.resumo === 'string'
          ? data.resumo
          : typeof data.definicao_curta === 'string'
            ? data.definicao_curta
            : '';

      let revisionId = item.publishedRevisionId;
      if (revisionId) {
        await db
          .update(contentRevisions)
          .set({
            title: fullEntry.title,
            summary: summaryText,
            bodyMdx: fullEntry.bodyMdx,
            categoryId,
            licenseCode,
            sourceId,
            sourceUrl: typeof data.fonte_url === 'string' ? data.fonte_url : null,
            copyrightReviewed: data.revisao_direitos_autorais === true,
            updatedAt: now,
          })
          .where(eq(contentRevisions.id, revisionId))
          .run();
      } else {
        const existingRevs = await db
          .select({ revisionNumber: contentRevisions.revisionNumber })
          .from(contentRevisions)
          .where(eq(contentRevisions.contentItemId, item.id))
          .all();
        const nextRevNumber =
          existingRevs.reduce((max, r) => Math.max(max, r.revisionNumber), 0) + 1;

        revisionId = generateUuidV7();
        await db
          .insert(contentRevisions)
          .values({
            id: revisionId,
            contentItemId: item.id,
            revisionNumber: nextRevNumber,
            workflowStatus: 'published',
            version: 1,
            title: fullEntry.title,
            summary: summaryText,
            bodyMdx: fullEntry.bodyMdx,
            categoryId,
            licenseCode,
            sourceId,
            sourceUrl: typeof data.fonte_url === 'string' ? data.fonte_url : null,
            copyrightReviewed: data.revisao_direitos_autorais === true,
            createdBy: actorId,
            createdAt: now,
            updatedAt: now,
          })
          .run();

        await db
          .update(contentItems)
          .set({
            publishedRevisionId: revisionId,
            lifecycleStatus,
            gitRelativePath: fullEntry.relativePath,
            updatedAt: now,
          })
          .where(eq(contentItems.id, item.id))
          .run();
      }

      pending.push({
        type,
        slug: fullEntry.slug,
        languageCode,
        title: fullEntry.title,
        relativePath: fullEntry.relativePath,
        data,
        bodyMdx: fullEntry.bodyMdx,
        revisionId,
      });
      byType[type] += 1;
    }
  }

  // Passo 2: Sincroniza filhos 4FN (autores, contribuidores, subtipos e arestas do Grafo)
  // Agora que todos os content_items já existem, as FKs de relações e etapas resolvem sem stubs.
  for (const entry of pending) {
    await syncContentRevisionChildren(db, {
      revisionId: entry.revisionId,
      contentType: entry.type,
      languageCode: entry.languageCode,
      payload: entry.data,
      bodyMdx: entry.bodyMdx,
      actorId,
      now,
    });
  }

  return {
    syncedItems: pending.length,
    byType,
  };
}
