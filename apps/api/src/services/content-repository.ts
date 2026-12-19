import { and, asc, desc, eq, inArray, isNotNull, isNull, type SQL } from 'drizzle-orm';
import {
  CONTENT_TYPES,
  FONTES_ORIGEM,
  formatAuthorsList,
  isMiaSource,
  parseAuthorsFromPayload,
  type ContentType,
  type Draft,
  type DraftHistoryEvent,
  type DraftHistoryEventKind,
  type DraftTargetType,
  type EditorialStatus,
  type FonteOrigem,
  type ReviewComment,
} from '@estudemarxismo/shared';
import { withTransaction, type CmsDatabase } from '../db/client.js';
import { DEFAULT_LIMIT, type Pagination } from '../http/pagination.js';
import {
  authors,
  categories,
  contentItems,
  contentRevisions,
  contentTemplates,
  contributors,
  editorialReviews,
  mediaAssets,
  pageRevisions,
  pages,
  pageTemplates,
  publishRequests,
  reviewComments,
  revisionAuthors,
  revisionContributors,
  revisionEvents,
  revisionExternalResources,
  revisionGlossaryDetails,
  revisionMedia,
  revisionRelations,
  revisionStudyDiagrams,
  revisionStudyVideos,
  revisionTextDetails,
  revisionTimelineDetails,
  revisionTrackDetails,
  revisionTrackSteps,
  sources,
  trackQuizOptions,
  trackStepQuizzes,
  users,
  type ReviewCommentRow,
} from '../db/schema.js';
import { generateUuidV7 } from '../db/uuid.js';

/**
 * Normaliza o `fonte_origem` cru do payload para o enum canônico de
 * `@estudemarxismo/shared` (`FONTES_ORIGEM` — **fonte única**, Issue #52).
 *
 * Helper fino sobre o enum do pacote: não duplica a lista nem define um tipo
 * local — o contrato vive em `estudemarxismo/schemas`.
 *
 * @param raw Valor cru vindo do editor (string ou ausente).
 * @returns A origem válida ou `null` quando ausente/inválida (conteúdo legado).
 */
export function normalizeFonteOrigemCms(raw: unknown): FonteOrigem | null {
  return typeof raw === 'string' && (FONTES_ORIGEM as readonly string[]).includes(raw)
    ? (raw as FonteOrigem)
    : null;
}

/**
 * Gera um slug estável a partir de texto livre (sem acentos, minúsculo, hífens).
 *
 * @param raw Texto de entrada.
 * @param fallback Valor usado quando o slug fica vazio; default `'item'`.
 * @returns Slug normalizado (máx. 80 caracteres).
 */
export function slugifyIdentifier(raw: string, fallback = 'item'): string {
  const slug = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return slug || fallback;
}

/**
 * Type guard que confirma se `value` é um `ContentType` válido.
 *
 * @param value Valor a checar.
 * @returns `true` quando `value` é um tipo de conteúdo conhecido.
 */
export function isContentType(value: string): value is ContentType {
  return (CONTENT_TYPES as readonly string[]).includes(value);
}

/**
 * Resolve o id de uma categoria pelo slug, caindo na categoria padrão
 * `materialismo-historico` quando o slug é vazio/inexistente.
 *
 * @param db Banco do CMS.
 * @param rawSlug Slug (de valor desconhecido) vindo do payload.
 * @returns Id da categoria resolvida.
 * @throws Error quando nem a categoria padrão existe no banco.
 */
export async function resolveCategoryIdBySlug(db: CmsDatabase, rawSlug: unknown): Promise<string> {
  const candidate =
    typeof rawSlug === 'string' && rawSlug.trim() ? rawSlug.trim() : 'materialismo-historico';
  const found = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.slug, candidate), isNull(categories.deletedAt)))
    .get();
  if (found) return found.id;

  const fallback = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.slug, 'materialismo-historico'), isNull(categories.deletedAt)))
    .get();
  if (!fallback) {
    throw new Error('Categoria padrão materialismo-historico não encontrada no banco.');
  }
  return fallback.id;
}

/**
 * Resolve-or-create idempotente e livre de race (Etapa 0.5 / Issue #40).
 *
 * Padrão: `INSERT … ON CONFLICT DO NOTHING` + `SELECT` de reconciliação, em vez
 * do antigo SELECT→INSERT que sob concorrência gerava `UNIQUE constraint failed`.
 *
 * Nota sobre o índice único parcial (`WHERE deleted_at IS NULL`): a sintaxe do
 * SQLite aceita alvo parcial (`ON CONFLICT(slug) WHERE deleted_at IS NULL DO NOTHING`),
 * mas o drizzle-orm 0.45 gera a cláusula fora de ordem (`… DO NOTHING WHERE …`),
 * que é SQL inválido (`near "where": syntax error` — verificado empiricamente).
 * Solução adotada: `ON CONFLICT DO NOTHING` sem alvo, que abrange TODOS os
 * índices únicos da tabela — inclusive os parciais. A idempotência é garantida
 * pela releitura logo em seguida.
 */
export async function resolveOrCreateSourceId(
  db: CmsDatabase,
  rawName: unknown,
  now: string,
  rawFonteOrigem?: unknown,
): Promise<string> {
  const name =
    typeof rawName === 'string' && rawName.trim().length >= 2
      ? rawName.trim()
      : 'Redação Estude Marxismo';
  // Issue #52: a origem declarada (`fonte_origem`) manda; a heurística por regex
  // (`isMiaSource`) só permanece para conteúdo legado (sem o campo). Isso corrige o
  // falso-positivo em que um nome autoral que apenas CITA o MIA era classificado
  // como acervo MIA.
  const origem = normalizeFonteOrigemCms(rawFonteOrigem);
  const ehMia = origem === 'mia' || (origem === null && isMiaSource(name));
  const slug = ehMia ? 'mia' : slugifyIdentifier(name, 'editorial-proprio');

  const existing = await db
    .select({ id: sources.id })
    .from(sources)
    .where(and(eq(sources.slug, slug), isNull(sources.deletedAt)))
    .get();
  if (existing) return existing.id;

  const id = generateUuidV7();
  await db
    .insert(sources)
    .values({
      id,
      slug,
      name,
      baseUrl: ehMia ? 'https://www.marxists.org/' : null,
      requiresEntryUrl: ehMia,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .run();

  const resolved = await db
    .select({ id: sources.id })
    .from(sources)
    .where(and(eq(sources.slug, slug), isNull(sources.deletedAt)))
    .get();
  if (!resolved) {
    throw new Error(`Falha ao resolver a fonte "${slug}" (slug ativo não encontrado).`);
  }
  return resolved.id;
}

/**
 * Resolve-or-create idempotente de autor pelo slug (à prova de corrida:
 * `ON CONFLICT DO NOTHING` + releitura).
 *
 * @param db Banco do CMS.
 * @param author Nome e slug do autor.
 * @param now Timestamp ISO a gravar.
 * @returns Id do autor (existente ou recém-criado).
 * @throws Error quando o slug ativo não é encontrado após a inserção.
 */
export async function resolveOrCreateAuthorId(
  db: CmsDatabase,
  author: { nome: string; slug: string },
  now: string,
): Promise<string> {
  const slug = slugifyIdentifier(author.slug || author.nome, 'autor');
  const existing = await db
    .select({ id: authors.id })
    .from(authors)
    .where(and(eq(authors.slug, slug), isNull(authors.deletedAt)))
    .get();
  if (existing) return existing.id;

  const id = generateUuidV7();
  await db
    .insert(authors)
    .values({
      id,
      slug,
      name: author.nome.trim(),
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .run();

  const resolved = await db
    .select({ id: authors.id })
    .from(authors)
    .where(and(eq(authors.slug, slug), isNull(authors.deletedAt)))
    .get();
  if (!resolved) {
    throw new Error(`Falha ao resolver o autor "${slug}" (slug ativo não encontrado).`);
  }
  return resolved.id;
}

/**
 * Resolve-or-create idempotente de colaborador pelo nome (slug derivado).
 *
 * @param db Banco do CMS.
 * @param rawName Nome do colaborador.
 * @param now Timestamp ISO a gravar.
 * @returns Id do colaborador (existente ou recém-criado).
 * @throws Error quando o slug ativo não é encontrado após a inserção.
 */
export async function resolveOrCreateContributorId(
  db: CmsDatabase,
  rawName: string,
  now: string,
): Promise<string> {
  const name = rawName.trim();
  const slug = slugifyIdentifier(name, 'colaborador');
  const existing = await db
    .select({ id: contributors.id })
    .from(contributors)
    .where(and(eq(contributors.slug, slug), isNull(contributors.deletedAt)))
    .get();
  if (existing) return existing.id;

  const id = generateUuidV7();
  await db
    .insert(contributors)
    .values({
      id,
      slug,
      name,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .run();

  const resolved = await db
    .select({ id: contributors.id })
    .from(contributors)
    .where(and(eq(contributors.slug, slug), isNull(contributors.deletedAt)))
    .get();
  if (!resolved) {
    throw new Error(`Falha ao resolver o colaborador "${slug}" (slug ativo não encontrado).`);
  }
  return resolved.id;
}

/**
 * Resolve o id de um template de conteúdo pelo código, restrito ao tipo.
 *
 * @param db Banco do CMS.
 * @param contentType Tipo ao qual o template pertence.
 * @param templateCode Código do template (ou `null` para "sem template").
 * @returns Id do template ativo, ou `null` quando nulo/vazio/inexistente.
 */
export async function resolveContentTemplateId(
  db: CmsDatabase,
  contentType: ContentType,
  templateCode?: string | null,
): Promise<string | null> {
  if (templateCode === null) return null;
  if (typeof templateCode === 'string' && templateCode.trim()) {
    const found = await db
      .select({ id: contentTemplates.id })
      .from(contentTemplates)
      .where(
        and(
          eq(contentTemplates.code, templateCode.trim()),
          eq(contentTemplates.contentType, contentType),
          isNull(contentTemplates.deletedAt),
        ),
      )
      .get();
    return found?.id ?? null;
  }
  return null;
}

/**
 * Resolve-or-create idempotente do item-alvo de uma aresta do Grafo do
 * Conhecimento: tenta o tipo preferido, depois qualquer tipo no mesmo idioma, e
 * cria um stub `rascunho` se nada existir.
 *
 * @param db Banco do CMS.
 * @param targetSlug Slug do item-alvo.
 * @param preferredType Tipo preferido do alvo.
 * @param languageCode Idioma do item.
 * @param actorId Autor do stub (quando criado).
 * @param now Timestamp ISO a gravar.
 * @returns Id do `content_items` alvo.
 * @throws Error quando o alvo não é resolvido após a reconciliação.
 */
export async function resolveOrCreateTargetContentItem(
  db: CmsDatabase,
  targetSlug: string,
  preferredType: ContentType,
  languageCode: string,
  actorId: string,
  now: string,
): Promise<string> {
  const cleanSlug = targetSlug.trim();
  const sameType = await db
    .select({ id: contentItems.id })
    .from(contentItems)
    .where(
      and(
        eq(contentItems.contentType, preferredType),
        eq(contentItems.languageCode, languageCode),
        eq(contentItems.slug, cleanSlug),
        isNull(contentItems.deletedAt),
      ),
    )
    .get();
  if (sameType) return sameType.id;

  const anyType = await db
    .select({ id: contentItems.id })
    .from(contentItems)
    .where(
      and(
        eq(contentItems.languageCode, languageCode),
        eq(contentItems.slug, cleanSlug),
        isNull(contentItems.deletedAt),
      ),
    )
    .get();
  if (anyType) return anyType.id;

  // Stub idempotente: `ON CONFLICT DO NOTHING` cobre o índice único parcial
  // `uq_content_items_active_slug (content_type, language_code, slug) WHERE deleted_at IS NULL`.
  const id = generateUuidV7();
  await db
    .insert(contentItems)
    .values({
      id,
      contentType: preferredType,
      languageCode,
      slug: cleanSlug,
      lifecycleStatus: 'rascunho',
      createdBy: actorId,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .run();

  // Reconciliação: mesmo tipo primeiro, depois qualquer tipo no mesmo idioma.
  const resolved =
    (await db
      .select({ id: contentItems.id })
      .from(contentItems)
      .where(
        and(
          eq(contentItems.contentType, preferredType),
          eq(contentItems.languageCode, languageCode),
          eq(contentItems.slug, cleanSlug),
          isNull(contentItems.deletedAt),
        ),
      )
      .get()) ??
    (await db
      .select({ id: contentItems.id })
      .from(contentItems)
      .where(
        and(
          eq(contentItems.languageCode, languageCode),
          eq(contentItems.slug, cleanSlug),
          isNull(contentItems.deletedAt),
        ),
      )
      .get());
  if (!resolved) {
    throw new Error(`Falha ao resolver o content_item alvo "${cleanSlug}" (stub não encontrado).`);
  }
  return resolved.id;
}

function extractMediaFilenames(bodyMdx: string, audioUrl?: string | null): string[] {
  const found = new Set<string>();
  const re = /\/api\/media\/files\/([a-zA-Z0-9._%-]+)/g;
  for (const text of [bodyMdx, audioUrl ?? '']) {
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
      try {
        found.add(decodeURIComponent(match[1]));
      } catch {
        found.add(match[1]);
      }
    }
  }
  return [...found];
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim());
}

/**
 * Sincroniza as tabelas-filhas 4FN de uma revisão (autores, contribuidores, arestas
 * do Grafo do Conhecimento, mídias e especializações 1:1).
 *
 * Etapa 0.3 (#38): as escritas rodam em UMA transação. Quando já existe transação
 * ambiente (POST/PATCH de draft, `syncSiteCatalogToDatabase`), o helper PARTICIPA
 * dela em vez de abrir um novo `BEGIN` — é exatamente o "não aninhar" exigido para
 * esta função.
 */
export async function syncContentRevisionChildren(
  db: CmsDatabase,
  params: {
    revisionId: string;
    contentType: ContentType;
    languageCode: string;
    payload: Record<string, unknown>;
    bodyMdx: string;
    actorId: string;
    now: string;
  },
): Promise<void> {
  return withTransaction(db, () => writeContentRevisionChildren(db, params));
}

/* eslint-disable-next-line complexity -- legado (complexidade 141 > 20): refatoração pendente (#71). */
async function writeContentRevisionChildren(
  db: CmsDatabase,
  params: {
    revisionId: string;
    contentType: ContentType;
    languageCode: string;
    payload: Record<string, unknown>;
    bodyMdx: string;
    actorId: string;
    now: string;
  },
): Promise<void> {
  const { revisionId, contentType, languageCode, payload, bodyMdx, actorId, now } = params;

  // 1. Autores (4FN)
  await db.delete(revisionAuthors).where(eq(revisionAuthors.revisionId, revisionId)).run();
  const parsedAuthors = parseAuthorsFromPayload(payload);
  const seenAuthorIds = new Set<string>();
  let authorPos = 0;
  for (const author of parsedAuthors) {
    const authorId = await resolveOrCreateAuthorId(db, author, now);
    if (seenAuthorIds.has(authorId)) continue;
    seenAuthorIds.add(authorId);
    await db
      .insert(revisionAuthors)
      .values({ revisionId, authorId, position: authorPos++ })
      .run();
  }

  // 2. Contribuidores (tradutores, transcritores MIA e narrador — 4FN)
  await db
    .delete(revisionContributors)
    .where(eq(revisionContributors.revisionId, revisionId))
    .run();

  const roleLists: Array<{
    role: 'translator' | 'mia_transcriber' | 'narrator';
    names: string[];
  }> = [
    { role: 'translator', names: normalizeStringArray(payload.tradutores) },
    { role: 'mia_transcriber', names: normalizeStringArray(payload.transcritores_mia) },
    {
      role: 'narrator',
      names:
        typeof payload.audio_narrador === 'string' && payload.audio_narrador.trim()
          ? [payload.audio_narrador.trim()]
          : [],
    },
  ];
  for (const group of roleLists) {
    const seen = new Set<string>();
    let pos = 0;
    for (const name of group.names) {
      const contributorId = await resolveOrCreateContributorId(db, name, now);
      if (seen.has(contributorId)) continue;
      seen.add(contributorId);
      await db
        .insert(revisionContributors)
        .values({ revisionId, contributorId, contributionRole: group.role, position: pos++ })
        .run();
    }
  }

  // 3. Grafo do Conhecimento (revision_relations — 4FN)
  await db.delete(revisionRelations).where(eq(revisionRelations.sourceRevisionId, revisionId)).run();
  const relationGroups: Array<{
    relationType: 'prerequisite' | 'next_topic' | 'key_concept' | 'related';
    slugs: string[];
    preferredTargetType: ContentType;
  }> = [
    {
      relationType: 'prerequisite',
      slugs: normalizeStringArray(payload.pre_requisitos),
      preferredTargetType: 'textos',
    },
    {
      relationType: 'next_topic',
      slugs:
        typeof payload.proximo_topico === 'string' && payload.proximo_topico.trim()
          ? [payload.proximo_topico.trim()]
          : [],
      preferredTargetType: contentType,
    },
    {
      relationType: 'key_concept',
      slugs: normalizeStringArray(payload.conceitos_chave),
      preferredTargetType: 'glossario',
    },
    {
      relationType: 'related',
      slugs: normalizeStringArray(payload.relacionados),
      preferredTargetType: 'textos',
    },
  ];

  for (const group of relationGroups) {
    const seenTargets = new Set<string>();
    let pos = 0;
    for (const targetSlug of group.slugs) {
      const targetItemId = await resolveOrCreateTargetContentItem(
        db,
        targetSlug,
        group.preferredTargetType,
        languageCode,
        actorId,
        now,
      );
      if (seenTargets.has(targetItemId)) continue;
      seenTargets.add(targetItemId);
      await db
        .insert(revisionRelations)
        .values({
          sourceRevisionId: revisionId,
          targetContentItemId: targetItemId,
          relationType: group.relationType,
          position: pos++,
        })
        .run();
    }
  }

  // 4. Mídias vinculadas automaticamente (revision_media — 4FN)
  await db.delete(revisionMedia).where(eq(revisionMedia.revisionId, revisionId)).run();
  const audioUrl = typeof payload.audio_url === 'string' ? payload.audio_url.trim() : null;
  const referencedFilenames = extractMediaFilenames(bodyMdx, audioUrl);
  let audioMediaId: string | null = null;
  if (referencedFilenames.length > 0) {
    const matchingMedia = await db
      .select({ id: mediaAssets.id, filename: mediaAssets.filename })
      .from(mediaAssets)
      .where(and(inArray(mediaAssets.filename, referencedFilenames), isNull(mediaAssets.deletedAt)))
      .all();
    let mediaPos = 0;
    for (const asset of matchingMedia) {
      const isAudioRef = Boolean(audioUrl && audioUrl.includes(asset.filename));
      if (isAudioRef && !audioMediaId) {
        audioMediaId = asset.id;
      }
      await db
        .insert(revisionMedia)
        .values({
          revisionId,
          mediaAssetId: asset.id,
          usageRole: isAudioRef ? 'audio_narration' : 'inline_mdx',
          position: mediaPos++,
        })
        .run();
    }
  }

  // 5. Especialização 1:1 (Class Table Inheritance)
  if (contentType === 'textos' || contentType === 'analises') {
    const rawYear = Number(payload.ano);
    const publicationYear =
      Number.isInteger(rawYear) && rawYear >= 1700 && rawYear <= 2100 ? rawYear : 1848;
    const rawLevel = payload.nivel_leitura ?? payload.nivel;
    const readingLevel =
      rawLevel === 'iniciante' || rawLevel === 'intermediario' || rawLevel === 'avancado'
        ? rawLevel
        : 'iniciante';
    const rawTime = Number(payload.tempo_leitura_min);
    const readingTimeMin = Number.isInteger(rawTime) && rawTime > 0 ? rawTime : 10;
    const analysisKind =
      contentType === 'analises'
        ? payload.tipo === 'guia' ||
          payload.tipo === 'dossie' ||
          payload.tipo === 'biografia' ||
          payload.tipo === 'ensaio'
          ? (payload.tipo as string)
          : 'ensaio'
        : null;

    const existingDetails = await db
      .select({ revisionId: revisionTextDetails.revisionId })
      .from(revisionTextDetails)
      .where(eq(revisionTextDetails.revisionId, revisionId))
      .get();

    const detailValues = {
      analysisKind,
      shortTitle:
        typeof payload.titulo_curto === 'string' && payload.titulo_curto.trim()
          ? payload.titulo_curto.trim()
          : null,
      publicationYear,
      readingLevel,
      readingTimeMin,
      audioMediaId,
      audioExternalUrl: audioUrl && !audioMediaId ? audioUrl : audioUrl,
      audioDurationLabel:
        typeof payload.audio_duracao === 'string' && payload.audio_duracao.trim()
          ? payload.audio_duracao.trim()
          : null,
      highlightInTimeline: payload.destacar_na_timeline === true,
    };

    if (existingDetails) {
      await db
        .update(revisionTextDetails)
        .set(detailValues)
        .where(eq(revisionTextDetails.revisionId, revisionId))
        .run();
    } else {
      await db
        .insert(revisionTextDetails)
        .values({ revisionId, ...detailValues })
        .run();
    }

    // Recursos externos, diagramas e vídeos (somente se presentes em textos)
    await db
      .delete(revisionExternalResources)
      .where(eq(revisionExternalResources.revisionId, revisionId))
      .run();
    if (Array.isArray(payload.recursos_externos)) {
      let pos = 0;
      for (const rawItem of payload.recursos_externos) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const item = rawItem as Record<string, unknown>;
        const kind =
          item.kind === 'Podcast' || item.kind === 'Aula' || item.kind === 'Acervo'
            ? item.kind
            : null;
        if (
          !kind ||
          typeof item.title !== 'string' ||
          typeof item.source !== 'string' ||
          typeof item.description !== 'string' ||
          typeof item.href !== 'string'
        ) {
          continue;
        }
        await db
          .insert(revisionExternalResources)
          .values({
            id: generateUuidV7(),
            revisionId,
            resourceKind: kind,
            title: item.title,
            sourceName: item.source,
            description: item.description,
            href: item.href,
            durationLabel: typeof item.duration === 'string' ? item.duration : null,
            position: pos++,
          })
          .run();
      }
    }

    await db
      .delete(revisionStudyDiagrams)
      .where(eq(revisionStudyDiagrams.revisionId, revisionId))
      .run();
    if (Array.isArray(payload.diagramas)) {
      let pos = 0;
      for (const rawDiag of payload.diagramas) {
        if (!rawDiag || typeof rawDiag !== 'object') continue;
        const diag = rawDiag as Record<string, unknown>;
        if (
          typeof diag.id !== 'string' ||
          typeof diag.titulo !== 'string' ||
          (diag.tipo !== 'dmd' && diag.tipo !== 'jornada')
        ) {
          continue;
        }
        await db
          .insert(revisionStudyDiagrams)
          .values({
            id: generateUuidV7(),
            revisionId,
            diagramSlug: diag.id,
            title: diag.titulo,
            diagramKind: diag.tipo,
            position: pos++,
          })
          .run();
      }
    }

    await db
      .delete(revisionStudyVideos)
      .where(eq(revisionStudyVideos.revisionId, revisionId))
      .run();
    if (payload.video && typeof payload.video === 'object') {
      const vid = payload.video as Record<string, unknown>;
      if (
        typeof vid.id === 'string' &&
        typeof vid.youtubeId === 'string' &&
        typeof vid.titulo === 'string' &&
        typeof vid.palestrante === 'string' &&
        typeof vid.duracao === 'string' &&
        typeof vid.resumo === 'string'
      ) {
        await db
          .insert(revisionStudyVideos)
          .values({
            id: generateUuidV7(),
            revisionId,
            videoSlug: vid.id,
            provider: 'youtube',
            externalVideoId: vid.youtubeId,
            title: vid.titulo,
            speakerName: vid.palestrante,
            durationLabel: vid.duracao,
            summary: vid.resumo,
            position: 0,
          })
          .run();
      }
    }
  } else if (contentType === 'glossario') {
    const shortDefinition =
      typeof payload.definicao_curta === 'string'
        ? payload.definicao_curta
        : typeof payload.resumo === 'string'
          ? payload.resumo
          : '';
    const readingLevel =
      payload.nivel_leitura === 'intermediario' || payload.nivel_leitura === 'avancado'
        ? payload.nivel_leitura
        : 'iniciante';
    const rawTime = Number(payload.tempo_leitura_min);
    const readingTimeMin = Number.isInteger(rawTime) && rawTime > 0 ? rawTime : 3;

    const existing = await db
      .select({ revisionId: revisionGlossaryDetails.revisionId })
      .from(revisionGlossaryDetails)
      .where(eq(revisionGlossaryDetails.revisionId, revisionId))
      .get();
    if (existing) {
      await db
        .update(revisionGlossaryDetails)
        .set({ shortDefinition, readingLevel, readingTimeMin })
        .where(eq(revisionGlossaryDetails.revisionId, revisionId))
        .run();
    } else {
      await db
        .insert(revisionGlossaryDetails)
        .values({ revisionId, shortDefinition, readingLevel, readingTimeMin })
        .run();
    }
  } else if (contentType === 'trilhas') {
    const profileCode =
      payload.perfil === 'total-iniciante' ||
      payload.perfil === 'pouco-tempo' ||
      payload.perfil === 'intermediario' ||
      payload.perfil === 'avancado'
        ? payload.perfil
        : 'total-iniciante';
    const suggestedPace =
      typeof payload.ritmo_sugerido === 'string' && payload.ritmo_sugerido.trim()
        ? payload.ritmo_sugerido.trim()
        : '15 min/dia';
    const rawTotal = Number(payload.tempo_total_min);
    const totalTimeMin = Number.isInteger(rawTotal) && rawTotal > 0 ? rawTotal : 30;

    const existing = await db
      .select({ revisionId: revisionTrackDetails.revisionId })
      .from(revisionTrackDetails)
      .where(eq(revisionTrackDetails.revisionId, revisionId))
      .get();
    if (existing) {
      await db
        .update(revisionTrackDetails)
        .set({ profileCode, suggestedPace, totalTimeMin })
        .where(eq(revisionTrackDetails.revisionId, revisionId))
        .run();
    } else {
      await db
        .insert(revisionTrackDetails)
        .values({ revisionId, profileCode, suggestedPace, totalTimeMin })
        .run();
    }

    // Limpa etapas antigas bottom-up (respeitando ON DELETE RESTRICT)
    const oldSteps = await db
      .select({ id: revisionTrackSteps.id })
      .from(revisionTrackSteps)
      .where(eq(revisionTrackSteps.revisionId, revisionId))
      .all();
    if (oldSteps.length > 0) {
      const oldStepIds = oldSteps.map((s) => s.id);
      const oldQuizzes = await db
        .select({ id: trackStepQuizzes.id })
        .from(trackStepQuizzes)
        .where(inArray(trackStepQuizzes.trackStepId, oldStepIds))
        .all();
      if (oldQuizzes.length > 0) {
        await db
          .delete(trackQuizOptions)
          .where(inArray(trackQuizOptions.quizId, oldQuizzes.map((q) => q.id)))
          .run();
        await db
          .delete(trackStepQuizzes)
          .where(inArray(trackStepQuizzes.trackStepId, oldStepIds))
          .run();
      }
      await db.delete(revisionTrackSteps).where(eq(revisionTrackSteps.revisionId, revisionId)).run();
    }

    if (Array.isArray(payload.etapas)) {
      let fallbackOrder = 1;
      for (const rawStep of payload.etapas) {
        if (!rawStep || typeof rawStep !== 'object') continue;
        const step = rawStep as Record<string, unknown>;
        if (typeof step.ref !== 'string' || !step.ref.trim()) continue;
        const stepOrder =
          typeof step.ordem === 'number' && Number.isInteger(step.ordem) && step.ordem > 0
            ? step.ordem
            : fallbackOrder;
        fallbackOrder = Math.max(fallbackOrder + 1, stepOrder + 1);

        const targetItemId = await resolveOrCreateTargetContentItem(
          db,
          step.ref,
          'textos',
          languageCode,
          actorId,
          now,
        );
        const stepId = generateUuidV7();
        await db
          .insert(revisionTrackSteps)
          .values({
            id: stepId,
            revisionId,
            stepOrder,
            title: typeof step.titulo === 'string' && step.titulo.trim() ? step.titulo.trim() : step.ref,
            targetContentItemId: targetItemId,
            estimatedTimeMin:
              typeof step.tempo_min === 'number' && step.tempo_min > 0 ? Math.trunc(step.tempo_min) : 10,
            objective:
              typeof step.objetivo === 'string' && step.objetivo.trim()
                ? step.objetivo.trim()
                : 'Leitura orientada da etapa.',
            reflectionQuestion:
              typeof step.pergunta_reflexao === 'string' && step.pergunta_reflexao.trim()
                ? step.pergunta_reflexao.trim()
                : null,
          })
          .run();

        if (step.quiz && typeof step.quiz === 'object') {
          const quiz = step.quiz as Record<string, unknown>;
          const options = normalizeStringArray(quiz.opcoes);
          if (
            typeof quiz.pergunta === 'string' &&
            typeof quiz.explicacao === 'string' &&
            options.length >= 2
          ) {
            const quizId = generateUuidV7();
            await db
              .insert(trackStepQuizzes)
              .values({
                id: quizId,
                trackStepId: stepId,
                position: 1,
                question: quiz.pergunta,
                explanation: quiz.explicacao,
              })
              .run();

            const correctIdx =
              typeof quiz.resposta_correta === 'number' &&
              quiz.resposta_correta >= 0 &&
              quiz.resposta_correta < options.length
                ? Math.trunc(quiz.resposta_correta)
                : 0;

            for (let idx = 0; idx < options.length; idx++) {
              await db
                .insert(trackQuizOptions)
                .values({
                  id: generateUuidV7(),
                  quizId,
                  optionOrder: idx,
                  optionText: options[idx],
                  isCorrect: idx === correctIdx,
                })
                .run();
            }
          }
        }
      }
    }
  } else if (contentType === 'timeline') {
    const rawStart = Number(payload.ano);
    const startYear =
      Number.isInteger(rawStart) && rawStart >= 1700 && rawStart <= 2100 ? rawStart : 1848;
    const rawEnd = payload.ano_fim !== undefined ? Number(payload.ano_fim) : NaN;
    const endYear =
      Number.isInteger(rawEnd) && rawEnd >= startYear && rawEnd <= 2100 ? rawEnd : null;
    const temporalTrack = payload.trilha_temporal === 'historico' ? 'historico' : 'teorico';
    const isotype =
      payload.explorador_isotype && typeof payload.explorador_isotype === 'object'
        ? (payload.explorador_isotype as Record<string, unknown>)
        : null;
    const isotypeVariant =
      isotype &&
      (isotype.variant === 'workday' ||
        isotype.variant === 'polarity' ||
        isotype.variant === 'sequence')
        ? (isotype.variant as string)
        : null;
    const isotypeConfigJson = isotypeVariant && isotype ? JSON.stringify(isotype) : null;

    const existing = await db
      .select({ revisionId: revisionTimelineDetails.revisionId })
      .from(revisionTimelineDetails)
      .where(eq(revisionTimelineDetails.revisionId, revisionId))
      .get();

    const tlValues = {
      startYear,
      endYear,
      shortTitle: typeof payload.titulo_curto === 'string' ? payload.titulo_curto : null,
      subtitle: typeof payload.subtitulo === 'string' ? payload.subtitulo : null,
      publicationPlace: typeof payload.local_publicacao === 'string' ? payload.local_publicacao : null,
      featuredConcept: typeof payload.conceito_destaque === 'string' ? payload.conceito_destaque : null,
      impactSummary: typeof payload.impacto === 'string' ? payload.impacto : null,
      temporalTrack,
      isotypeVariant,
      isotypeConfigJson,
    };

    if (existing) {
      await db
        .update(revisionTimelineDetails)
        .set(tlValues)
        .where(eq(revisionTimelineDetails.revisionId, revisionId))
        .run();
    } else {
      await db
        .insert(revisionTimelineDetails)
        .values({ revisionId, ...tlValues })
        .run();
    }
  }
}

/**
 * Registra um evento no histórico editorial (`revision_events`).
 *
 * @param db Banco do CMS.
 * @param params Item/revisão afetados, ator, tipo do evento e status de/para.
 * @returns Promise resolvida após o `INSERT`.
 */
export async function recordRevisionEvent(
  db: CmsDatabase,
  params: {
    contentItemId?: string | null;
    pageId?: string | null;
    contentRevisionId?: string | null;
    pageRevisionId?: string | null;
    actorId: string;
    eventType:
      | 'created'
      | 'edited'
      | 'submitted'
      | 'changes_requested'
      | 'approved'
      | 'pr_opened'
      | 'published'
      | 'archived'
      | 'soft_deleted'
      | 'restored'
      | 'commented';
    fromStatus?: string | null;
    toStatus?: string | null;
    note?: string | null;
    createdAt?: string;
  },
): Promise<void> {
  await db
    .insert(revisionEvents)
    .values({
      id: generateUuidV7(),
      contentItemId: params.contentItemId ?? null,
      pageId: params.pageId ?? null,
      contentRevisionId: params.contentRevisionId ?? null,
      pageRevisionId: params.pageRevisionId ?? null,
      actorId: params.actorId,
      eventType: params.eventType,
      fromStatus: params.fromStatus ?? null,
      toStatus: params.toStatus ?? null,
      note: params.note ?? null,
      createdAt: params.createdAt ?? new Date().toISOString(),
    })
    .run();
}

/**
 * Converte uma linha de `revision_events` no evento de histórico do rascunho
 * (`DraftHistoryEvent`), resolvendo rótulo/kind/ação pelo tipo do evento.
 *
 * @param row Linha do evento.
 * @param actor Ator resolvido (nome/e-mail) ou `null`.
 * @returns Evento de histórico pronto para a UI.
 */
export function mapRevisionEventToHistory(
  row: {
    id: string;
    eventType: string;
    actorId: string;
    fromStatus: string | null;
    toStatus: string | null;
    note: string | null;
    createdAt: string;
  },
  actor: { name: string; email: string } | null,
): DraftHistoryEvent {
  const kindMap: Record<string, { kind: DraftHistoryEventKind; label: string; action: string }> = {
    created: { kind: 'created', label: 'Rascunho criado', action: 'draft.created' },
    edited: { kind: 'edited', label: 'Conteúdo editado', action: 'draft.updated' },
    submitted: { kind: 'submitted', label: 'Enviado para revisão', action: 'draft.status_changed' },
    changes_requested: {
      kind: 'rejected',
      label: 'Ajustes solicitados pela revisão',
      action: 'draft.status_changed',
    },
    approved: { kind: 'approved', label: 'Aprovado para publicação', action: 'draft.status_changed' },
    pr_opened: {
      kind: 'pr_opened',
      label: 'Pull Request aberto no GitHub',
      action: 'draft.pr_opened',
    },
    published: {
      kind: 'pr_merged',
      label: 'Publicado no site via Pull Request',
      action: 'draft.pr_merged',
    },
    archived: { kind: 'archived', label: 'Arquivado', action: 'draft.status_changed' },
    soft_deleted: {
      kind: 'deleted',
      label: 'Movido para a lixeira (Soft Delete)',
      action: 'draft.deleted',
    },
    restored: {
      kind: row.fromStatus === 'archived' ? 'restored' : 'restored_deleted',
      label:
        row.fromStatus === 'archived'
          ? 'Restaurado para rascunho'
          : 'Restaurado da lixeira',
      action: row.fromStatus === 'archived' ? 'draft.status_changed' : 'draft.restored',
    },
    commented: {
      kind: 'comment',
      label: 'Comentário de revisão registrado',
      action: 'review_comment.created',
    },
  };

  const info = kindMap[row.eventType] ?? {
    kind: 'other' as DraftHistoryEventKind,
    label: row.eventType,
    action: row.eventType,
  };

  return {
    id: row.id,
    kind: info.kind,
    action: info.action,
    label: info.label,
    actorId: row.actorId,
    actorName: actor?.name ?? actor?.email ?? row.actorId,
    actorEmail: actor?.email ?? '',
    comment: row.note,
    fromStatus: (row.fromStatus as EditorialStatus | null) ?? null,
    toStatus: (row.toStatus as EditorialStatus | null) ?? null,
    metadata: {},
    createdAt: row.createdAt,
  };
}

/**
 * `Draft` hidratado acrescido dos campos de auditoria da revisão de direitos
 * autorais (Issue #52). Espelha `copyrightReviewed*` do `DraftSchema` de
 * `@estudemarxismo/shared` — o pin publicado ainda não os traz; trocar por
 * `Draft` do pacote quando a versão com os campos for publicada e o pin
 * bumpado (card de release + follow-up).
 */
type DraftWithCopyrightAudit = Draft & {
  copyrightReviewedBy: string | null;
  copyrightReviewedByName: string | null;
  copyrightReviewedAt: string | null;
};

/**
 * `Draft` hidratado acrescido do **status do PR/CI** da última publicação como
 * Pull Request (Issue #15). Espelha `prStatus`/`ciStatus` do `DraftSchema` de
 * `@estudemarxismo/shared` — o pin publicado ainda não os traz; trocar por
 * `Draft` do pacote quando a versão com os campos for publicada e o pin bumpado
 * (card de release + follow-up, mesmo padrão de `copyrightReviewed*`).
 */
type DraftWithPrIntel = DraftWithCopyrightAudit & {
  prStatus: string | null;
  ciStatus: string | null;
};

/**
 * `ReviewComment` hidratado com **thread/anchor** e **estado de resolução**
 * (Issue #15). Espelha os campos equivalentes do `ReviewCommentSchema` de
 * `@estudemarxismo/shared` enquanto o pin publicado não os traz (mesmo padrão de
 * tipo local + pendência de release).
 */
export type ReviewCommentWithThread = ReviewComment & {
  parentCommentId: string | null;
  fieldPath: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
  resolvedByName: string | null;
};

/**
 * Mapeia uma linha de `review_comments` para o contrato `ReviewComment`
 * (Issue #15: inclui thread/anchor e quem/quando resolveu).
 *
 * @param row Linha de `review_comments`.
 * @param draftId Id da revisão (rascunho) à qual o comentário pertence.
 * @param authorName Nome do autor (resolvido), quando disponível.
 * @param resolvedByName Nome de quem resolveu (resolvido), quando resolvido.
 * @returns Comentário no contrato de resposta da API.
 */
export function mapReviewCommentRow(
  row: ReviewCommentRow,
  draftId: string,
  authorName?: string | null,
  resolvedByName?: string | null,
): ReviewCommentWithThread {
  return {
    id: row.id,
    draftId,
    authorId: row.authorId,
    ...(authorName ? { authorName } : {}),
    body: row.body,
    parentCommentId: row.parentCommentId ?? null,
    fieldPath: row.fieldPath ?? null,
    createdAt: row.createdAt,
    resolvedAt: row.resolvedAt ?? null,
    resolvedBy: row.resolvedBy ?? null,
    resolvedByName: resolvedByName ?? null,
  };
}

/**
 * Hidrata revisões de conteúdo em objetos `Draft` completos (payload, autores,
 * revisão mais recente, PR e último comentário), em lote.
 *
 * @param db Banco do CMS.
 * @param revisionIds Ids de `content_revisions`.
 * @returns Mapa `revisionId → Draft` (vazio para lista vazia).
 */
/* eslint-disable-next-line complexity -- legado (complexidade 137 > 20): refatoração pendente (#71). */
export async function hydrateContentRevisionsAsDrafts(
  db: CmsDatabase,
  revisionIds: string[],
): Promise<Map<string, Draft>> {
  const result = new Map<string, Draft>();
  if (revisionIds.length === 0) return result;

  const revRows = await db
    .select({
      rev: contentRevisions,
      item: contentItems,
      categorySlug: categories.slug,
      sourceName: sources.name,
      templateCode: contentTemplates.code,
    })
    .from(contentRevisions)
    .innerJoin(contentItems, eq(contentRevisions.contentItemId, contentItems.id))
    .innerJoin(categories, eq(contentRevisions.categoryId, categories.id))
    .innerJoin(sources, eq(contentRevisions.sourceId, sources.id))
    .leftJoin(contentTemplates, eq(contentRevisions.contentTemplateId, contentTemplates.id))
    .where(inArray(contentRevisions.id, revisionIds))
    .all();

  if (revRows.length === 0) return result;

  const [
    revAuthorRows,
    revContribRows,
    revRelRows,
    textDetailRows,
    extResRows,
    diagramRows,
    videoRows,
    glossaryDetailRows,
    trackDetailRows,
    trackStepRows,
    timelineDetailRows,
    reviewRows,
    commentRows,
    prRows,
  ] = await Promise.all([
    db
      .select({
        revisionId: revisionAuthors.revisionId,
        position: revisionAuthors.position,
        name: authors.name,
        slug: authors.slug,
      })
      .from(revisionAuthors)
      .innerJoin(authors, eq(revisionAuthors.authorId, authors.id))
      .where(inArray(revisionAuthors.revisionId, revisionIds))
      .orderBy(asc(revisionAuthors.position))
      .all(),
    db
      .select({
        revisionId: revisionContributors.revisionId,
        role: revisionContributors.contributionRole,
        position: revisionContributors.position,
        name: contributors.name,
      })
      .from(revisionContributors)
      .innerJoin(contributors, eq(revisionContributors.contributorId, contributors.id))
      .where(inArray(revisionContributors.revisionId, revisionIds))
      .orderBy(asc(revisionContributors.position))
      .all(),
    db
      .select({
        revisionId: revisionRelations.sourceRevisionId,
        relationType: revisionRelations.relationType,
        position: revisionRelations.position,
        targetSlug: contentItems.slug,
      })
      .from(revisionRelations)
      .innerJoin(contentItems, eq(revisionRelations.targetContentItemId, contentItems.id))
      .where(inArray(revisionRelations.sourceRevisionId, revisionIds))
      .orderBy(asc(revisionRelations.position))
      .all(),
    db
      .select()
      .from(revisionTextDetails)
      .where(inArray(revisionTextDetails.revisionId, revisionIds))
      .all(),
    db
      .select()
      .from(revisionExternalResources)
      .where(inArray(revisionExternalResources.revisionId, revisionIds))
      .orderBy(asc(revisionExternalResources.position))
      .all(),
    db
      .select()
      .from(revisionStudyDiagrams)
      .where(inArray(revisionStudyDiagrams.revisionId, revisionIds))
      .orderBy(asc(revisionStudyDiagrams.position))
      .all(),
    db
      .select()
      .from(revisionStudyVideos)
      .where(inArray(revisionStudyVideos.revisionId, revisionIds))
      .orderBy(asc(revisionStudyVideos.position))
      .all(),
    db
      .select()
      .from(revisionGlossaryDetails)
      .where(inArray(revisionGlossaryDetails.revisionId, revisionIds))
      .all(),
    db
      .select()
      .from(revisionTrackDetails)
      .where(inArray(revisionTrackDetails.revisionId, revisionIds))
      .all(),
    db
      .select({
        step: revisionTrackSteps,
        targetSlug: contentItems.slug,
      })
      .from(revisionTrackSteps)
      .innerJoin(contentItems, eq(revisionTrackSteps.targetContentItemId, contentItems.id))
      .where(inArray(revisionTrackSteps.revisionId, revisionIds))
      .orderBy(asc(revisionTrackSteps.stepOrder))
      .all(),
    db
      .select()
      .from(revisionTimelineDetails)
      .where(inArray(revisionTimelineDetails.revisionId, revisionIds))
      .all(),
    db
      .select()
      .from(editorialReviews)
      .where(and(inArray(editorialReviews.contentRevisionId, revisionIds), isNull(editorialReviews.deletedAt)))
      .orderBy(desc(editorialReviews.createdAt))
      .all(),
    db
      .select({
        comment: reviewComments,
        authorName: users.name,
      })
      .from(reviewComments)
      .leftJoin(users, eq(reviewComments.authorId, users.id))
      .where(and(inArray(reviewComments.contentRevisionId, revisionIds), isNull(reviewComments.deletedAt)))
      .orderBy(desc(reviewComments.createdAt))
      .all(),
    db
      .select()
      .from(publishRequests)
      .where(inArray(publishRequests.contentRevisionId, revisionIds))
      .orderBy(desc(publishRequests.createdAt))
      .all(),
  ]);

  // Quizzes das etapas de trilha (se houver)
  const stepIds = trackStepRows.map((entry) => entry.step.id);
  const quizRows =
    stepIds.length > 0
      ? await db
          .select()
          .from(trackStepQuizzes)
          .where(inArray(trackStepQuizzes.trackStepId, stepIds))
          .orderBy(asc(trackStepQuizzes.position))
          .all()
      : [];
  const quizIds = quizRows.map((q) => q.id);
  const optionRows =
    quizIds.length > 0
      ? await db
          .select()
          .from(trackQuizOptions)
          .where(inArray(trackQuizOptions.quizId, quizIds))
          .orderBy(asc(trackQuizOptions.optionOrder))
          .all()
      : [];

  // Resolve nomes de usuários (criador, último editor, último revisor, revisor de direitos)
  const userIds = new Set<string>();
  for (const row of revRows) {
    userIds.add(row.rev.createdBy);
    if (row.rev.lastEditedBy) userIds.add(row.rev.lastEditedBy);
    if (row.rev.copyrightReviewedBy) userIds.add(row.rev.copyrightReviewedBy);
  }
  for (const r of reviewRows) {
    userIds.add(r.reviewerId);
  }
  // Issue #15: quem resolveu cada comentário (para `resolvedByName`).
  for (const c of commentRows) {
    if (c.comment.resolvedBy) userIds.add(c.comment.resolvedBy);
  }
  const userNameMap = new Map<string, string>();
  if (userIds.size > 0) {
    const userRows = await db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(inArray(users.id, [...userIds]))
      .all();
    for (const u of userRows) userNameMap.set(u.id, u.name);
  }

  // Agrupamentos por revisionId
  const authorsByRev = new Map<string, { nome: string; slug: string }[]>();
  for (const row of revAuthorRows) {
    const list = authorsByRev.get(row.revisionId) ?? [];
    list.push({ nome: row.name, slug: row.slug });
    authorsByRev.set(row.revisionId, list);
  }

  const contribsByRev = new Map<
    string,
    { translator: string[]; mia_transcriber: string[]; narrator: string[] }
  >();
  for (const row of revContribRows) {
    const bucket = contribsByRev.get(row.revisionId) ?? {
      translator: [],
      mia_transcriber: [],
      narrator: [],
    };
    if (row.role === 'translator' || row.role === 'mia_transcriber' || row.role === 'narrator') {
      bucket[row.role].push(row.name);
    }
    contribsByRev.set(row.revisionId, bucket);
  }

  const relsByRev = new Map<
    string,
    { prerequisite: string[]; next_topic?: string; key_concept: string[]; related: string[] }
  >();
  for (const row of revRelRows) {
    const bucket = relsByRev.get(row.revisionId) ?? {
      prerequisite: [],
      key_concept: [],
      related: [],
    };
    if (row.relationType === 'next_topic') bucket.next_topic = row.targetSlug;
    else if (row.relationType === 'prerequisite') bucket.prerequisite.push(row.targetSlug);
    else if (row.relationType === 'key_concept') bucket.key_concept.push(row.targetSlug);
    else if (row.relationType === 'related') bucket.related.push(row.targetSlug);
    relsByRev.set(row.revisionId, bucket);
  }

  const textDetailByRev = new Map(textDetailRows.map((r) => [r.revisionId, r]));
  const glossaryDetailByRev = new Map(glossaryDetailRows.map((r) => [r.revisionId, r]));
  const trackDetailByRev = new Map(trackDetailRows.map((r) => [r.revisionId, r]));
  const timelineDetailByRev = new Map(timelineDetailRows.map((r) => [r.revisionId, r]));

  const extResByRev = new Map<string, typeof extResRows>();
  for (const r of extResRows) {
    const list = extResByRev.get(r.revisionId) ?? [];
    list.push(r);
    extResByRev.set(r.revisionId, list);
  }
  const diagramsByRev = new Map<string, typeof diagramRows>();
  for (const r of diagramRows) {
    const list = diagramsByRev.get(r.revisionId) ?? [];
    list.push(r);
    diagramsByRev.set(r.revisionId, list);
  }
  const videosByRev = new Map<string, typeof videoRows>();
  for (const r of videoRows) {
    const list = videosByRev.get(r.revisionId) ?? [];
    list.push(r);
    videosByRev.set(r.revisionId, list);
  }

  const optionsByQuiz = new Map<string, typeof optionRows>();
  for (const opt of optionRows) {
    const list = optionsByQuiz.get(opt.quizId) ?? [];
    list.push(opt);
    optionsByQuiz.set(opt.quizId, list);
  }
  const quizByStep = new Map<string, (typeof quizRows)[number]>();
  for (const q of quizRows) {
    if (!quizByStep.has(q.trackStepId)) quizByStep.set(q.trackStepId, q);
  }
  const stepsByRev = new Map<string, typeof trackStepRows>();
  for (const s of trackStepRows) {
    const list = stepsByRev.get(s.step.revisionId) ?? [];
    list.push(s);
    stepsByRev.set(s.step.revisionId, list);
  }

  const latestReviewByRev = new Map<string, (typeof reviewRows)[number]>();
  for (const r of reviewRows) {
    if (r.contentRevisionId && !latestReviewByRev.has(r.contentRevisionId)) {
      latestReviewByRev.set(r.contentRevisionId, r);
    }
  }
  const latestCommentByRev = new Map<string, ReviewCommentWithThread>();
  for (const c of commentRows) {
    if (c.comment.contentRevisionId && !latestCommentByRev.has(c.comment.contentRevisionId)) {
      latestCommentByRev.set(
        c.comment.contentRevisionId,
        mapReviewCommentRow(
          c.comment,
          c.comment.contentRevisionId,
          c.authorName,
          c.comment.resolvedBy ? (userNameMap.get(c.comment.resolvedBy) ?? null) : null,
        ),
      );
    }
  }
  const latestPrByRev = new Map<string, (typeof prRows)[number]>();
  for (const p of prRows) {
    if (p.contentRevisionId && !latestPrByRev.has(p.contentRevisionId)) {
      latestPrByRev.set(p.contentRevisionId, p);
    }
  }

  for (const { rev, item, categorySlug, sourceName, templateCode } of revRows) {
    const contentType = item.contentType as ContentType;
    const revAuthors = authorsByRev.get(rev.id) ?? [];
    const revContribs = contribsByRev.get(rev.id) ?? {
      translator: [],
      mia_transcriber: [],
      narrator: [],
    };
    const revRels = relsByRev.get(rev.id) ?? {
      prerequisite: [],
      key_concept: [],
      related: [],
    };

    const payload: Record<string, unknown> = {
      idioma: item.languageCode,
      categoria_principal: categorySlug,
      status: item.lifecycleStatus,
      licenca: rev.licenseCode,
      fonte_nome: sourceName,
      ...(rev.fonteOrigem ? { fonte_origem: rev.fonteOrigem } : {}),
      ...(rev.obraTerceiros ? { obra_terceiros: true } : {}),
      ...(rev.sourceUrl ? { fonte_url: rev.sourceUrl } : {}),
      tradutores: revContribs.translator,
      transcritores_mia: revContribs.mia_transcriber,
      revisao_direitos_autorais: Boolean(rev.copyrightReviewed),
      ...(templateCode ? { template: templateCode } : {}),
      ...(item.deletedAt ? { deleted_at: item.deletedAt } : {}),
    };

    if (contentType === 'textos' || contentType === 'analises') {
      const td = textDetailByRev.get(rev.id);
      payload.titulo = rev.title;
      if (td?.shortTitle) payload.titulo_curto = td.shortTitle;
      payload.resumo = rev.summary;
      if (revAuthors.length > 0) {
        payload.autores = revAuthors;
        payload.autor = formatAuthorsList(revAuthors);
        payload.autor_slug = revAuthors[0].slug;
      }
      if (contentType === 'analises') {
        payload.tipo = td?.analysisKind ?? 'ensaio';
      }
      payload.ano = td?.publicationYear ?? 1848;
      payload.nivel_leitura = td?.readingLevel ?? 'iniciante';
      payload.tempo_leitura_min = td?.readingTimeMin ?? 10;
      if (td?.audioExternalUrl) payload.audio_url = td.audioExternalUrl;
      if (revContribs.narrator[0]) payload.audio_narrador = revContribs.narrator[0];
      if (td?.audioDurationLabel) payload.audio_duracao = td.audioDurationLabel;
      if (td?.highlightInTimeline) payload.destacar_na_timeline = true;
      payload.pre_requisitos = revRels.prerequisite;
      if (revRels.next_topic) payload.proximo_topico = revRels.next_topic;
      payload.conceitos_chave = revRels.key_concept;
      payload.relacionados = revRels.related;

      if (contentType === 'textos') {
        const diagrams = diagramsByRev.get(rev.id) ?? [];
        payload.diagramas = diagrams.map((d) => ({
          id: d.diagramSlug,
          titulo: d.title,
          tipo: d.diagramKind,
        }));
        const vids = videosByRev.get(rev.id) ?? [];
        if (vids[0]) {
          payload.video = {
            id: vids[0].videoSlug,
            youtubeId: vids[0].externalVideoId,
            titulo: vids[0].title,
            palestrante: vids[0].speakerName,
            duracao: vids[0].durationLabel,
            resumo: vids[0].summary,
          };
        }
        const extResources = extResByRev.get(rev.id) ?? [];
        payload.recursos_externos = extResources.map((r) => ({
          kind: r.resourceKind,
          title: r.title,
          source: r.sourceName,
          description: r.description,
          href: r.href,
          ...(r.durationLabel ? { duration: r.durationLabel } : {}),
        }));
      }
    } else if (contentType === 'glossario') {
      const gd = glossaryDetailByRev.get(rev.id);
      payload.termo = rev.title;
      payload.definicao_curta = gd?.shortDefinition ?? rev.summary;
      payload.nivel_leitura = gd?.readingLevel ?? 'iniciante';
      payload.tempo_leitura_min = gd?.readingTimeMin ?? 3;
      payload.pre_requisitos = revRels.prerequisite;
      if (revRels.next_topic) payload.proximo_topico = revRels.next_topic;
      payload.conceitos_chave = revRels.key_concept;
      payload.relacionados = revRels.related;
    } else if (contentType === 'trilhas') {
      const tr = trackDetailByRev.get(rev.id);
      payload.titulo = rev.title;
      payload.resumo = rev.summary;
      payload.perfil = tr?.profileCode ?? 'total-iniciante';
      payload.ritmo_sugerido = tr?.suggestedPace ?? '15 min/dia';
      payload.tempo_total_min = tr?.totalTimeMin ?? 30;
      payload.pre_requisitos = revRels.prerequisite;
      const steps = stepsByRev.get(rev.id) ?? [];
      payload.etapas = steps.map(({ step, targetSlug }) => {
        const quiz = quizByStep.get(step.id);
        const opts = quiz ? (optionsByQuiz.get(quiz.id) ?? []) : [];
        const correctIdx = opts.findIndex((o) => Boolean(o.isCorrect));
        return {
          ordem: step.stepOrder,
          titulo: step.title,
          ref: targetSlug,
          tempo_min: step.estimatedTimeMin,
          objetivo: step.objective,
          ...(step.reflectionQuestion ? { pergunta_reflexao: step.reflectionQuestion } : {}),
          ...(quiz && opts.length >= 2
            ? {
                quiz: {
                  pergunta: quiz.question,
                  opcoes: opts.map((o) => o.optionText),
                  resposta_correta: correctIdx >= 0 ? correctIdx : 0,
                  explicacao: quiz.explanation,
                },
              }
            : {}),
        };
      });
    } else if (contentType === 'timeline') {
      const tl = timelineDetailByRev.get(rev.id);
      payload.ano = tl?.startYear ?? 1848;
      if (tl?.endYear) payload.ano_fim = tl.endYear;
      payload.titulo = rev.title;
      if (tl?.shortTitle) payload.titulo_curto = tl.shortTitle;
      if (tl?.subtitle) payload.subtitulo = tl.subtitle;
      if (tl?.publicationPlace) payload.local_publicacao = tl.publicationPlace;
      if (tl?.featuredConcept) payload.conceito_destaque = tl.featuredConcept;
      if (tl?.impactSummary) payload.impacto = tl.impactSummary;
      payload.trilha_temporal = tl?.temporalTrack ?? 'teorico';
      payload.resumo = rev.summary;
      payload.conceitos_chave = revRels.key_concept;
      payload.relacionados = revRels.related;
      if (tl?.isotypeConfigJson) {
        try {
          payload.explorador_isotype = JSON.parse(tl.isotypeConfigJson);
        } catch {
          // ignora JSON malformado
        }
      }
    }

    const latestReview = latestReviewByRev.get(rev.id) ?? null;
    const latestPr = latestPrByRev.get(rev.id) ?? null;
    const mappedStatus: EditorialStatus =
      rev.workflowStatus === 'superseded'
        ? 'archived'
        : (rev.workflowStatus as EditorialStatus);

    const draft: DraftWithPrIntel = {
      id: rev.id,
      contentItemId: item.id,
      pageId: null,
      revisionNumber: rev.revisionNumber,
      version: rev.version,
      contentTemplateId: rev.contentTemplateId,
      contentTemplateCode: templateCode ?? null,
      targetType: contentType,
      slug: item.slug,
      title: rev.title,
      payload,
      bodyMdx: rev.bodyMdx,
      status: mappedStatus,
      authorId: rev.createdBy,
      authorName: userNameMap.get(rev.createdBy) ?? null,
      lastEditorId: rev.lastEditedBy ?? null,
      lastEditorName: rev.lastEditedBy ? (userNameMap.get(rev.lastEditedBy) ?? null) : null,
      lastEditedAt: rev.lastEditedAt ?? null,
      reviewerId: latestReview?.reviewerId ?? null,
      reviewerName: latestReview ? (userNameMap.get(latestReview.reviewerId) ?? null) : null,
      lastReviewedAt: latestReview?.createdAt ?? null,
      // Auditoria da revisão de direitos autorais (Issue #52): responsável + data.
      copyrightReviewedBy: rev.copyrightReviewedBy ?? null,
      copyrightReviewedByName: rev.copyrightReviewedBy
        ? (userNameMap.get(rev.copyrightReviewedBy) ?? null)
        : null,
      copyrightReviewedAt: rev.copyrightReviewedAt ?? null,
      prNumber: latestPr?.prNumber ?? null,
      prUrl: latestPr?.prUrl ?? null,
      // Issue #15: status do PR e do CI (última publicação como PR) para o card.
      prStatus: latestPr?.prStatus ?? null,
      ciStatus: latestPr?.ciStatus ?? null,
      latestReviewComment: latestCommentByRev.get(rev.id) ?? null,
      deletedAt: rev.deletedAt ?? null,
      deletedBy: rev.deletedBy ?? null,
      createdAt: rev.createdAt,
      updatedAt: rev.updatedAt,
    };
    result.set(rev.id, draft);
  }

  return result;
}

/**
 * Hidrata revisões de páginas do webmaster em objetos `Draft` completos
 * (template, payload, autores, revisão mais recente, PR e último comentário).
 *
 * @param db Banco do CMS.
 * @param revisionIds Ids de `page_revisions`.
 * @returns Mapa `revisionId → Draft` (vazio para lista vazia).
 */
/* eslint-disable-next-line complexity -- legado (complexidade 45 > 20): refatoração pendente (#71). */
export async function hydrateWebmasterPageRevisionsAsDrafts(
  db: CmsDatabase,
  revisionIds: string[],
): Promise<Map<string, Draft>> {
  const result = new Map<string, Draft>();
  if (revisionIds.length === 0) return result;

  const rows = await db
    .select({
      rev: pageRevisions,
      page: pages,
      tplCode: pageTemplates.code,
    })
    .from(pageRevisions)
    .innerJoin(pages, eq(pageRevisions.pageId, pages.id))
    .innerJoin(pageTemplates, eq(pageRevisions.pageTemplateId, pageTemplates.id))
    .where(inArray(pageRevisions.id, revisionIds))
    .all();

  if (rows.length === 0) return result;

  const [reviewRows, commentRows, prRows] = await Promise.all([
    db
      .select()
      .from(editorialReviews)
      .where(and(inArray(editorialReviews.pageRevisionId, revisionIds), isNull(editorialReviews.deletedAt)))
      .orderBy(desc(editorialReviews.createdAt))
      .all(),
    db
      .select({ comment: reviewComments, authorName: users.name })
      .from(reviewComments)
      .leftJoin(users, eq(reviewComments.authorId, users.id))
      .where(and(inArray(reviewComments.pageRevisionId, revisionIds), isNull(reviewComments.deletedAt)))
      .orderBy(desc(reviewComments.createdAt))
      .all(),
    db
      .select()
      .from(publishRequests)
      .where(inArray(publishRequests.pageRevisionId, revisionIds))
      .orderBy(desc(publishRequests.createdAt))
      .all(),
  ]);

  const userIds = new Set<string>();
  for (const r of rows) {
    userIds.add(r.rev.createdBy);
    if (r.rev.lastEditedBy) userIds.add(r.rev.lastEditedBy);
  }
  for (const rv of reviewRows) userIds.add(rv.reviewerId);

  const userNameMap = new Map<string, string>();
  if (userIds.size > 0) {
    const userRows = await db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(inArray(users.id, [...userIds]))
      .all();
    for (const u of userRows) userNameMap.set(u.id, u.name);
  }

  const latestReviewByRev = new Map<string, (typeof reviewRows)[number]>();
  for (const r of reviewRows) {
    if (r.pageRevisionId && !latestReviewByRev.has(r.pageRevisionId)) {
      latestReviewByRev.set(r.pageRevisionId, r);
    }
  }
  const latestCommentByRev = new Map<string, ReviewComment>();
  for (const c of commentRows) {
    if (c.comment.pageRevisionId && !latestCommentByRev.has(c.comment.pageRevisionId)) {
      latestCommentByRev.set(c.comment.pageRevisionId, {
        id: c.comment.id,
        draftId: c.comment.pageRevisionId,
        authorId: c.comment.authorId,
        ...(c.authorName ? { authorName: c.authorName } : {}),
        body: c.comment.body,
        createdAt: c.comment.createdAt,
      });
    }
  }
  const latestPrByRev = new Map<string, (typeof prRows)[number]>();
  for (const p of prRows) {
    if (p.pageRevisionId && !latestPrByRev.has(p.pageRevisionId)) {
      latestPrByRev.set(p.pageRevisionId, p);
    }
  }

  for (const { rev, page, tplCode } of rows) {
    let targetType: DraftTargetType = 'header';
    let payload: Record<string, unknown> = {};
    if (rev.templateOptionsJson) {
      try {
        const parsed = JSON.parse(rev.templateOptionsJson) as {
          webmasterArea?: DraftTargetType;
          payload?: Record<string, unknown>;
        };
        if (parsed.webmasterArea) targetType = parsed.webmasterArea;
        if (parsed.payload && typeof parsed.payload === 'object') payload = parsed.payload;
      } catch {
        payload = {};
      }
    }

    const latestReview = latestReviewByRev.get(rev.id) ?? null;
    const latestPr = latestPrByRev.get(rev.id) ?? null;
    const mappedStatus: EditorialStatus =
      rev.workflowStatus === 'superseded'
        ? 'archived'
        : (rev.workflowStatus as EditorialStatus);

    const draft: DraftWithPrIntel = {
      id: rev.id,
      contentItemId: null,
      pageId: page.id,
      revisionNumber: rev.revisionNumber,
      version: rev.version,
      pageTemplateId: rev.pageTemplateId,
      pageTemplateCode: tplCode,
      targetType,
      slug: page.slug,
      title: rev.title,
      payload,
      bodyMdx: rev.bodyMdx,
      status: mappedStatus,
      authorId: rev.createdBy,
      authorName: userNameMap.get(rev.createdBy) ?? null,
      lastEditorId: rev.lastEditedBy ?? null,
      lastEditorName: rev.lastEditedBy ? (userNameMap.get(rev.lastEditedBy) ?? null) : null,
      lastEditedAt: rev.lastEditedAt ?? null,
      reviewerId: latestReview?.reviewerId ?? null,
      reviewerName: latestReview ? (userNameMap.get(latestReview.reviewerId) ?? null) : null,
      lastReviewedAt: latestReview?.createdAt ?? null,
      // Revisões de página (estrutura do site) não têm auditoria de direitos autorais.
      copyrightReviewedBy: null,
      copyrightReviewedByName: null,
      copyrightReviewedAt: null,
      prNumber: latestPr?.prNumber ?? null,
      prUrl: latestPr?.prUrl ?? null,
      // Issue #15: status do PR e do CI (última publicação como PR) para o card.
      prStatus: latestPr?.prStatus ?? null,
      ciStatus: latestPr?.ciStatus ?? null,
      latestReviewComment: latestCommentByRev.get(rev.id) ?? null,
      deletedAt: rev.deletedAt ?? null,
      deletedBy: rev.deletedBy ?? null,
      createdAt: rev.createdAt,
      updatedAt: rev.updatedAt,
    };
    result.set(rev.id, draft);
  }

  return result;
}

/** Rascunho resolvido apontando para sua origem: revisão de conteúdo ou de página. */
export type ResolvedDraftRecord =
  | {
      kind: 'content';
      revision: typeof contentRevisions.$inferSelect;
      item: typeof contentItems.$inferSelect;
      draft: Draft;
    }
  | {
      kind: 'page';
      revision: typeof pageRevisions.$inferSelect;
      page: typeof pages.$inferSelect;
      draft: Draft;
    };

/**
 * Localiza um rascunho pelo id da revisão, testando a origem conteúdo e a de
 * página do webmaster.
 *
 * @param db Banco do CMS.
 * @param id Id da revisão.
 * @returns Registro resolvido (`kind: 'content' | 'page'`) ou `null`.
 */
export async function findDraftRecordById(
  db: CmsDatabase,
  id: string,
): Promise<ResolvedDraftRecord | null> {
  const contentRow = await db
    .select({ revision: contentRevisions, item: contentItems })
    .from(contentRevisions)
    .innerJoin(contentItems, eq(contentRevisions.contentItemId, contentItems.id))
    .where(eq(contentRevisions.id, id))
    .get();

  if (contentRow) {
    const hydrated = await hydrateContentRevisionsAsDrafts(db, [id]);
    const draft = hydrated.get(id);
    if (draft) {
      return { kind: 'content', revision: contentRow.revision, item: contentRow.item, draft };
    }
  }

  const pageRow = await db
    .select({ revision: pageRevisions, page: pages })
    .from(pageRevisions)
    .innerJoin(pages, eq(pageRevisions.pageId, pages.id))
    .where(eq(pageRevisions.id, id))
    .get();

  if (pageRow) {
    const hydrated = await hydrateWebmasterPageRevisionsAsDrafts(db, [id]);
    const draft = hydrated.get(id);
    if (draft) {
      return { kind: 'page', revision: pageRow.revision, page: pageRow.page, draft };
    }
  }

  return null;
}

/**
 * Item de rascunho **enxuto** para as LISTAGENS (Issue #70 / Fase 6): idêntico a
 * `Draft`, porém **sem `bodyMdx`** — o corpo MDX (potencialmente grande) só é
 * servido no detalhe (`GET /api/drafts/:id`). Reduz o payload das listas sem
 * alterar os demais campos consumidos pela UI (título, status, autor, `payload`).
 */
export type DraftListItem = Omit<Draft, 'bodyMdx'>;

/**
 * Lista rascunhos aplicando filtros (autor, status, tipo, lixeira) e paginação,
 * combinando as revisões de conteúdo e as páginas do webmaster.
 *
 * A paginação (`limit`/`offset`) é aplicada **antes** da hidratação: no máximo
 * `offset + limit` ids são buscados em cada origem, para não hidratar a base
 * inteira. O item retornado é `DraftListItem` (sem `bodyMdx`).
 *
 * @param db Banco do CMS.
 * @param filters Filtros de listagem.
 * @param pagination `limit`/`offset` normalizados (default `100`/`0`).
 * @returns `DraftListItem[]`, do mais recente ao mais antigo por `updatedAt`.
 */
/* eslint-disable-next-line complexity -- legado (complexidade 23 > 20): refatoração pendente (#71). */
export async function listDraftsFiltered(
  db: CmsDatabase,
  filters: {
    authorId?: string;
    /** Filtra por um único `workflow_status` (filtro explícito `?status=`). */
    status?: EditorialStatus;
    /**
     * Filtra por um conjunto de `workflow_status` (ex.: os status ATIVOS da tela
     * "Meus Rascunhos"). Tem precedência sobre `status` quando ambos vêm preenchidos.
     */
    statuses?: readonly EditorialStatus[];
    targetType?: DraftTargetType;
    onlyDeleted?: boolean;
    includeDeleted?: boolean;
  },
  pagination: Pagination = { limit: DEFAULT_LIMIT, offset: 0 },
): Promise<DraftListItem[]> {
  const results: DraftListItem[] = [];
  const windowSize = pagination.offset + pagination.limit;

  const shouldQueryContent = !filters.targetType || isContentType(filters.targetType);
  const shouldQueryWebmasterPages = !filters.targetType || !isContentType(filters.targetType);

  if (shouldQueryContent) {
    const conds: SQL[] = [];
    if (filters.onlyDeleted) conds.push(isNotNull(contentRevisions.deletedAt));
    else if (!filters.includeDeleted) conds.push(isNull(contentRevisions.deletedAt));
    if (filters.authorId) conds.push(eq(contentRevisions.createdBy, filters.authorId));
    if (filters.statuses && filters.statuses.length > 0) {
      conds.push(inArray(contentRevisions.workflowStatus, [...filters.statuses]));
    } else if (filters.status) {
      conds.push(eq(contentRevisions.workflowStatus, filters.status));
    }
    if (filters.targetType && isContentType(filters.targetType)) {
      conds.push(eq(contentItems.contentType, filters.targetType));
    }

    const base = db
      .select({ id: contentRevisions.id })
      .from(contentRevisions)
      .innerJoin(contentItems, eq(contentRevisions.contentItemId, contentItems.id));

    const ids = (
      conds.length > 0
        ? await base
            .where(and(...conds))
            .orderBy(desc(contentRevisions.updatedAt))
            .limit(windowSize)
            .all()
        : await base.orderBy(desc(contentRevisions.updatedAt)).limit(windowSize).all()
    ).map((r) => r.id);

    const hydrated = await hydrateContentRevisionsAsDrafts(db, ids);
    for (const id of ids) {
      const item = hydrated.get(id);
      if (item) results.push(stripDraftBody(item));
    }
  }

  if (shouldQueryWebmasterPages) {
    const wmTpl = await db
      .select({ id: pageTemplates.id })
      .from(pageTemplates)
      .where(and(eq(pageTemplates.code, 'webmaster-config'), isNull(pageTemplates.deletedAt)))
      .get();

    if (wmTpl) {
      const conds: SQL[] = [eq(pageRevisions.pageTemplateId, wmTpl.id)];
      if (filters.onlyDeleted) conds.push(isNotNull(pageRevisions.deletedAt));
      else if (!filters.includeDeleted) conds.push(isNull(pageRevisions.deletedAt));
      if (filters.authorId) conds.push(eq(pageRevisions.createdBy, filters.authorId));
      if (filters.statuses && filters.statuses.length > 0) {
        conds.push(inArray(pageRevisions.workflowStatus, [...filters.statuses]));
      } else if (filters.status) {
        conds.push(eq(pageRevisions.workflowStatus, filters.status));
      }

      const ids = (
        await db
          .select({ id: pageRevisions.id })
          .from(pageRevisions)
          .where(and(...conds))
          .orderBy(desc(pageRevisions.updatedAt))
          .limit(windowSize)
          .all()
      ).map((r) => r.id);

      const hydrated = await hydrateWebmasterPageRevisionsAsDrafts(db, ids);
      for (const id of ids) {
        const item = hydrated.get(id);
        if (!item) continue;
        if (filters.targetType && item.targetType !== filters.targetType) continue;
        results.push(stripDraftBody(item));
      }
    }
  }

  return results
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(pagination.offset, pagination.offset + pagination.limit);
}

/** Remove `bodyMdx` de um `Draft` hidratado, devolvendo o item enxuto de listagem. */
function stripDraftBody(draft: Draft): DraftListItem {
  const { bodyMdx: _bodyMdx, ...rest } = draft;
  void _bodyMdx;
  return rest;
}
