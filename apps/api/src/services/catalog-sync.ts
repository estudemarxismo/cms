import { and, eq, isNull } from 'drizzle-orm';
import { CONTENT_TYPES, type ContentType } from '@estudemarxismo/shared';
import { withTransaction, type CmsDatabase } from '../db/client.js';
import { contentItems, contentRevisions } from '../db/schema.js';
import { generateUuidV7 } from '../db/uuid.js';
import type { SiteRepoService } from '../git/site-repo.js';
import {
  normalizeFonteOrigemCms,
  resolveCategoryIdBySlug,
  resolveOrCreateSourceId,
  syncContentRevisionChildren,
} from './content-repository.js';

/** Resumo de uma sincronização do acervo do site (`POST /api/site/sync`). */
export interface CatalogSyncSummary {
  /** Total de itens sincronizados no lote. */
  syncedItems: number;
  /** Contagem de itens por tipo de conteúdo. */
  byType: Record<ContentType, number>;
}

/**
 * Sincroniza de forma idempotente o acervo publicado em `estudemarxismo/site`
 * para o catálogo relacional 4FN no SQLite (`content_items` + `content_revisions` published +
 * autores, contribuidores, fontes, subtipos e arestas do Grafo do Conhecimento).
 *
 * Etapa 0.3 (#38) — granularidade da transação: **por lote** (toda a sincronização
 * em um único `BEGIN IMMEDIATE … COMMIT`), e não por item. Motivo: o Passo 2
 * (`syncContentRevisionChildren`) resolve arestas do Grafo e etapas de trilha que
 * podem referenciar `content_items` criados no Passo 1; uma transação por item
 * deixaria stubs intermediários visíveis se um item posterior falhasse. Como a
 * operação é idempotente (`ON CONFLICT DO NOTHING` + releitura) e re-executável,
 * o tudo-ou-nada é seguro: em falha, nada muda e a próxima execução refaz.
 *
 * Todo o I/O de leitura do repositório (`listContent`/`getContent`, disco) acontece
 * ANTES do `BEGIN` — nunca segurar a transação durante I/O.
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

  // Passo 0 (fora da transação): leitura completa do acervo no clone local.
  interface SourceEntry {
    type: ContentType;
    fullEntry: NonNullable<ReturnType<SiteRepoService['getContent']>>;
  }

  const sourceEntries: SourceEntry[] = [];
  for (const type of CONTENT_TYPES) {
    const summaries = siteRepo.listContent(type);
    for (const summary of summaries) {
      const fullEntry = siteRepo.getContent(type, summary.slug);
      if (!fullEntry) continue;
      sourceEntries.push({ type, fullEntry });
    }
  }

  // Passos 1 e 2 (dentro de UMA transação): upsert de content_items/content_revisions
  // e sincronização dos filhos 4FN (autores, contribuidores, subtipos, arestas do Grafo).
  return withTransaction(db, async () => {
    const pending: PendingEntry[] = [];

    for (const { type, fullEntry } of sourceEntries) {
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
      const fonteOrigem = normalizeFonteOrigemCms(data.fonte_origem);
      const sourceId = await resolveOrCreateSourceId(db, data.fonte_nome, now, fonteOrigem);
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
            fonteOrigem,
            obraTerceiros: data.obra_terceiros === true,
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
            fonteOrigem,
            obraTerceiros: data.obra_terceiros === true,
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

    // Passo 2: sincroniza filhos 4FN (autores, contribuidores, subtipos e arestas do Grafo)
    // Agora que todos os content_items já existem, as FKs de relações e etapas resolvem sem stubs.
    // `syncContentRevisionChildren` PARTICIPA desta transação (não aninha).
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
  });
}
