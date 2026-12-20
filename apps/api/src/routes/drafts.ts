import { and, asc, desc, eq, inArray, isNull, ne } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  CreateDraftInputSchema,
  CreateReviewCommentInputSchema,
  DraftTargetTypeSchema,
  EditorialStatusSchema,
  TransitionDraftStatusInputSchema,
  UpdateDraftInputSchema,
  getAvailableDraftActions,
  isWebmasterTarget,
  type ContentType,
  type DraftHistoryEvent,
  type EditorialStatus,
  type ReviewComment,
  type UserRole,
} from '@estudemarxismo/shared';
import { resolveHistoryActor } from '../auth/actor-visibility.js';
import { recordAuditLog, withTransaction, type CmsDatabase } from '../db/client.js';
import {
  contentItems,
  contentRevisions,
  editorialReviews,
  pageRevisions,
  pages,
  pageTemplates,
  publishRequests,
  reviewComments,
  revisionEvents,
  users,
} from '../db/schema.js';
import { generateUuidV7 } from '../db/uuid.js';
import { parsePagination } from '../http/pagination.js';
import { canEditRevision, canTransitionStatus } from '../services/editorial-workflow.js';
import { validateDraftRecordGraphIntegrity } from '../services/graph-integrity.js';
import {
  findDraftRecordById,
  hydrateContentRevisionsAsDrafts,
  hydrateWebmasterPageRevisionsAsDrafts,
  isContentType,
  listDraftsFiltered,
  mapReviewCommentRow,
  mapRevisionEventToHistory,
  normalizeFonteOrigemCms,
  recordRevisionEvent,
  resolveCategoryIdBySlug,
  resolveContentTemplateId,
  resolveOrCreateSourceId,
  syncContentRevisionChildren,
  type ReviewCommentWithThread,
} from '../services/content-repository.js';
import { buildDraftDiff } from '../services/draft-diff.js';
import type { AppEnv } from '../types.js';

const OPEN_WORKFLOW_STATUSES = ['draft', 'in_review', 'changes_requested', 'pr_open'] as const;

/** Ação de auditoria registrada quando a revisão de direitos autorais é confirmada (Issue #52). */
export const COPYRIGHT_REVIEWED_ACTION = 'draft.copyright_reviewed';

/**
 * Papéis que podem **atestar** a revisão de direitos autorais (Issue #52 / D1 —
 * ADR-0016 §8). O `escritor` declara a proveniência (`fonte_origem`, créditos,
 * `obra_terceiros`), mas não carimba `copyright_reviewed_by` com o próprio nome:
 * a atestação é ato de quem revisa e publica (`revisor`/`webmaster` — ver
 * `publish.ts`, `requireRole('revisor', 'webmaster')`). Sem isso, o autor
 * assinaria a revisão da própria obra e o campo atestaria a si mesmo.
 *
 * @param role Papel do usuário autenticado (`USER_ROLES`).
 * @returns `true` quando o papel pode carimbar a revisão de direitos.
 * @example
 * canAttestCopyrightReview('webmaster'); // true
 * canAttestCopyrightReview('escritor'); // false
 */
export function canAttestCopyrightReview(role: UserRole): boolean {
  return role === 'revisor' || role === 'webmaster';
}

/** Motivo padrão do 403 de atestação de direitos (contrato estável para a UI). */
const COPYRIGHT_REVIEW_FORBIDDEN_MESSAGE =
  'A revisão de direitos autorais só pode ser confirmada por revisor ou webmaster. ' +
  'Deixe o campo desmarcado: quem revisa o rascunho confirma os direitos antes da publicação.';

/**
 * Calcula os campos auditáveis da revisão de direitos autorais a partir do payload
 * (Issue #52). O **responsável** e a **data** são gravados na transição
 * `false → true` e **preservados** em reconfirmações (auditoria imutável); ao
 * desmarcar a revisão, ambos são limpos.
 *
 * @param payload Payload mesclado do rascunho (ou `undefined` quando não há payload).
 * @param previous Estado atual dos campos de revisão na revisão.
 * @param actorId Id de quem está salvando.
 * @param now Timestamp ISO do save.
 * @returns Campos a persistir + se houve transição para "revisado".
 */
export function resolveCopyrightAuditFields(params: {
  payload: Record<string, unknown> | undefined;
  previous: {
    copyrightReviewed: boolean;
    copyrightReviewedBy: string | null;
    copyrightReviewedAt: string | null;
  };
  actorId: string;
  now: string;
}): {
  copyrightReviewed: boolean;
  copyrightReviewedBy: string | null;
  copyrightReviewedAt: string | null;
  transitionedToReviewed: boolean;
} {
  const { payload, previous, actorId, now } = params;
  const reviewed = payload
    ? payload.revisao_direitos_autorais === true
    : previous.copyrightReviewed;

  if (!reviewed) {
    return {
      copyrightReviewed: false,
      copyrightReviewedBy: null,
      copyrightReviewedAt: null,
      transitionedToReviewed: false,
    };
  }

  const transitionedToReviewed = !previous.copyrightReviewed;
  return {
    copyrightReviewed: true,
    copyrightReviewedBy: previous.copyrightReviewedBy ?? actorId,
    copyrightReviewedAt: previous.copyrightReviewedAt ?? now,
    transitionedToReviewed,
  };
}

/**
 * Status "**ativos**" da tela "Meus Rascunhos": rascunhos ainda no estúdio,
 * antes de revisão/publicação. NÃO inclui `published` (acervo espelhado do site,
 * criado por `syncSiteCatalogToDatabase`) nem `archived`/`pr_open`. É o filtro
 * default de `GET /api/drafts` quando nenhum `status` é informado.
 */
const ACTIVE_DRAFT_STATUSES = ['draft', 'in_review', 'changes_requested'] as const;

// Transação serializada de `revision_number` (Etapa 0.5 / Issue #40) agora usa o
// helper compartilhado `withTransaction` (Etapa 0.3 / Issue #38), que generaliza
// o padrão `BEGIN IMMEDIATE … COMMIT/ROLLBACK` + fila in-process para TODOS os
// fluxos multi-escrita. Ver `apps/api/src/db/client.ts`.

async function fetchRevisionComments(
  db: CmsDatabase,
  kind: 'content' | 'page',
  revisionId: string,
): Promise<ReviewCommentWithThread[]> {
  const rows = await db
    .select({
      comment: reviewComments,
      authorName: users.name,
    })
    .from(reviewComments)
    .leftJoin(users, eq(reviewComments.authorId, users.id))
    .where(
      and(
        kind === 'content'
          ? eq(reviewComments.contentRevisionId, revisionId)
          : eq(reviewComments.pageRevisionId, revisionId),
        isNull(reviewComments.deletedAt),
      ),
    )
    .orderBy(asc(reviewComments.createdAt))
    .all();

  // Issue #15: resolve o nome de quem resolveu cada comentário (um SELECT em lote).
  const resolverIds = [...new Set(rows.map((r) => r.comment.resolvedBy).filter((id): id is string => Boolean(id)))];
  const resolverNames = new Map<string, string>();
  if (resolverIds.length > 0) {
    const resolverRows = await db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(inArray(users.id, resolverIds))
      .all();
    for (const u of resolverRows) resolverNames.set(u.id, u.name);
  }

  return rows.map((entry) =>
    mapReviewCommentRow(
      entry.comment,
      revisionId,
      entry.authorName,
      entry.comment.resolvedBy ? (resolverNames.get(entry.comment.resolvedBy) ?? null) : null,
    ),
  );
}

// Máquina de estados editorial centralizada em `services/editorial-workflow.ts` (Issue #39).
/**
 * Router de rascunhos montado em `/api/drafts` (autenticado).
 *
 * Rotas: `GET /`, `POST /`, `GET /:id`, `GET /:id/history`, `GET /:id/diff`,
 * `POST /:id/validate-graph`, `PATCH /:id`, `POST /:id/status`, `DELETE /:id`,
 * `POST /:id/restore`, `POST /:id/comments`, `POST /:id/comments/:commentId/resolve`.
 * A máquina de estados editorial vive em `services/editorial-workflow.ts`.
 *
 * @param db Banco do CMS.
 * @returns Hono router de CRUD/estado/histórico de rascunhos.
 * @example
 * ```http
 * GET  /api/drafts?status=rascunho     → 200 { "drafts": [ { "id": "…", "status": "rascunho" } ] }
 * POST /api/drafts { "targetType":"…" } → 201 { "draft": { … } }
 * ```
 */
export function createDraftsRouter(db: CmsDatabase) {
  const router = new Hono<AppEnv>();

  router.get('/', async (c) => {
    const user = c.get('user');
    const statusParam = c.req.query('status');
    const targetTypeParam = c.req.query('targetType');
    const mineParam = c.req.query('mine');
    const includeDeletedParam = c.req.query('includeDeleted');
    const onlyDeletedParam = c.req.query('onlyDeleted');

    const includeDeleted = includeDeletedParam === 'true';
    const onlyDeleted = onlyDeletedParam === 'true';

    let status: EditorialStatus | undefined;
    // `all` é o rótulo "Todos os ativos" da UI: tratado como AUSÊNCIA de status
    // (nunca como um valor inválido), caindo no filtro default de status ativos.
    if (statusParam && statusParam !== 'all') {
      const parsedStatus = EditorialStatusSchema.safeParse(statusParam);
      if (!parsedStatus.success) {
        return c.json({ error: 'INVALID_FILTER', message: 'Status inválido.' }, 400);
      }
      status = parsedStatus.data;
    }

    let targetType: ReturnType<typeof DraftTargetTypeSchema.parse> | undefined;
    if (targetTypeParam) {
      const parsedType = DraftTargetTypeSchema.safeParse(targetTypeParam);
      if (!parsedType.success) {
        return c.json({ error: 'INVALID_FILTER', message: 'Tipo de conteúdo inválido.' }, 400);
      }
      targetType = parsedType.data;
    }

    // Semântica "ativos" (fix "Meus Rascunhos lista acervo publicado"): sem um
    // `status` explícito (ou com `all`), a listagem devolve APENAS rascunhos
    // ativos — `draft`/`in_review`/`changes_requested` — e jamais os espelhos
    // `published` do acervo. `published`/`archived` só aparecem com filtro
    // explícito (`?status=published` etc.). As visões de lixeira
    // (`onlyDeleted`/`includeDeleted`) listam tudo, ignorando este default.
    const statuses: readonly EditorialStatus[] | undefined =
      status || onlyDeleted || includeDeleted ? undefined : ACTIVE_DRAFT_STATUSES;

    const drafts = await listDraftsFiltered(
      db,
      {
        authorId: user.role === 'escritor' || mineParam === 'true' ? user.id : undefined,
        status,
        statuses,
        targetType,
        onlyDeleted,
        includeDeleted,
      },
      parsePagination(c),
    );

    return c.json({ drafts });
  });

  /* eslint-disable-next-line complexity -- legado (complexidade 21 > 20): refatoração pendente (#71). */
  router.post('/', async (c) => {
    const user = c.get('user');
    const raw = await c.req.json().catch(() => null);
    const parsed = CreateDraftInputSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: 'VALIDATION_ERROR', issues: parsed.error.flatten().fieldErrors },
        400,
      );
    }

    if (isWebmasterTarget(parsed.data.targetType) && user.role !== 'webmaster') {
      return c.json(
        {
          error: 'FORBIDDEN_WEBMASTER_TARGET',
          message: 'Apenas webmasters podem criar rascunhos de estrutura do site.',
        },
        403,
      );
    }

    const now = new Date().toISOString();
    const payload = parsed.data.payload;

    // Issue #52 / D1 (ADR-0016 §8) — o carimbo de revisão de direitos nasce com
    // o papel de publicação. `escritor` pode declarar a origem/créditos, mas não
    // atestar a revisão em nome próprio (auto-declaração sem segundo revisor).
    if (payload.revisao_direitos_autorais === true && !canAttestCopyrightReview(user.role)) {
      return c.json(
        { error: 'FORBIDDEN_COPYRIGHT_REVIEW', message: COPYRIGHT_REVIEW_FORBIDDEN_MESSAGE },
        403,
      );
    }

    if (isContentType(parsed.data.targetType)) {
      const contentType: ContentType = parsed.data.targetType;
      const languageCode =
        payload.idioma === 'es' || payload.idioma === 'en' ? (payload.idioma as string) : 'pt-br';

      const requestedTemplateCode =
        parsed.data.templateCode ??
        (typeof payload.template === 'string' && payload.template.trim()
          ? payload.template.trim()
          : undefined);
      let contentTemplateId: string | null = null;
      if (requestedTemplateCode) {
        contentTemplateId = await resolveContentTemplateId(db, contentType, requestedTemplateCode);
        if (!contentTemplateId) {
          return c.json(
            {
              error: 'INVALID_TEMPLATE',
              message: `Template "${requestedTemplateCode}" não existe ou não é compatível com "${contentType}".`,
            },
            400,
          );
        }
      }

      // Busca ou cria a identidade canônica em content_items
      const item = await db
        .select()
        .from(contentItems)
        .where(
          and(
            eq(contentItems.contentType, contentType),
            eq(contentItems.languageCode, languageCode),
            eq(contentItems.slug, parsed.data.slug),
            isNull(contentItems.deletedAt),
          ),
        )
        .get();

      const requestedLifecycle =
        payload.status === 'rascunho' ||
        payload.status === 'publicado' ||
        payload.status === 'arquivado' ||
        payload.status === 'excluido'
          ? (payload.status as string)
          : 'rascunho';

      if (item) {
        // Garante Decisão #1: no máximo 1 revisão ativa aberta por conteúdo.
        // Validação somente-leitura, feita ANTES do BEGIN para um 409 não abrir transação.
        const openRev = await db
          .select({ id: contentRevisions.id, workflowStatus: contentRevisions.workflowStatus })
          .from(contentRevisions)
          .where(
            and(
              eq(contentRevisions.contentItemId, item.id),
              inArray(contentRevisions.workflowStatus, [...OPEN_WORKFLOW_STATUSES]),
              isNull(contentRevisions.deletedAt),
            ),
          )
          .get();

        if (openRev) {
          return c.json(
            {
              error: 'REVISION_ALREADY_OPEN',
              message:
                'Já existe um rascunho/revisão em andamento para este conteúdo. Continue editando a revisão aberta.',
              existingRevisionId: openRev.id,
            },
            409,
          );
        }
      }

      // Etapa 0.3 (#38): TODAS as escritas do request — content_item (se novo),
      // content_revision, filhos 4FN, evento de revisão e auditoria — em UMA
      // transação `BEGIN IMMEDIATE`. Se qualquer passo falhar, ROLLBACK total.
      return await withTransaction(db, async () => {
        let targetItem = item;
        if (!targetItem) {
          // Issue #40: criação idempotente (ON CONFLICT DO NOTHING cobre o índice
          // único parcial uq_content_items_active_slug) + releitura.
          const itemId = generateUuidV7();
          await db
            .insert(contentItems)
            .values({
              id: itemId,
              contentType,
              languageCode,
              slug: parsed.data.slug,
              lifecycleStatus: requestedLifecycle,
              createdBy: user.id,
              createdAt: now,
              updatedAt: now,
            })
            .onConflictDoNothing()
            .run();
          targetItem = (await db
            .select()
            .from(contentItems)
            .where(
              and(
                eq(contentItems.contentType, contentType),
                eq(contentItems.languageCode, languageCode),
                eq(contentItems.slug, parsed.data.slug),
                isNull(contentItems.deletedAt),
              ),
            )
            .get())!;
        }

        const categoryId = await resolveCategoryIdBySlug(
          db,
          payload.categoria_principal ?? payload.categoria,
        );
        const licenseCode =
          payload.licenca === 'Dominio Publico' || payload.licenca === 'CC BY-SA 4.0'
            ? (payload.licenca as string)
            : 'CC BY-SA 4.0';
        const fonteOrigem = normalizeFonteOrigemCms(payload.fonte_origem);
        const sourceId = await resolveOrCreateSourceId(db, payload.fonte_nome, now, fonteOrigem);
        const summary =
          typeof payload.resumo === 'string'
            ? payload.resumo
            : typeof payload.definicao_curta === 'string'
              ? payload.definicao_curta
              : '';

        const revisionId = generateUuidV7();
        // Issue #40: leitura de MAX(revision_number) + INSERT da revisão no MESMO
        // `BEGIN IMMEDIATE` (serializado pela fila do helper) para impedir a race
        // de concorrência (`UNIQUE constraint failed` em content_revisions).
        const existingRevs = await db
          .select({ revisionNumber: contentRevisions.revisionNumber })
          .from(contentRevisions)
          .where(eq(contentRevisions.contentItemId, targetItem.id))
          .all();
        const nextRevNumber =
          existingRevs.reduce((max, r) => Math.max(max, r.revisionNumber), 0) + 1;
        await db
          .insert(contentRevisions)
          .values({
            id: revisionId,
            contentItemId: targetItem.id,
            revisionNumber: nextRevNumber,
            baseRevisionId: targetItem.publishedRevisionId ?? null,
            contentTemplateId,
            workflowStatus: 'draft',
            version: 1,
            title: parsed.data.title,
            summary,
            bodyMdx: parsed.data.bodyMdx,
            categoryId,
            licenseCode,
            sourceId,
            sourceUrl: typeof payload.fonte_url === 'string' ? payload.fonte_url : null,
            copyrightReviewed: payload.revisao_direitos_autorais === true,
            fonteOrigem,
            obraTerceiros: payload.obra_terceiros === true,
            copyrightReviewedBy: payload.revisao_direitos_autorais === true ? user.id : null,
            copyrightReviewedAt: payload.revisao_direitos_autorais === true ? now : null,
            createdBy: user.id,
            createdAt: now,
            updatedAt: now,
          })
          .run();

        await syncContentRevisionChildren(db, {
          revisionId,
          contentType,
          languageCode,
          payload,
          bodyMdx: parsed.data.bodyMdx,
          actorId: user.id,
          now,
        });

        await recordRevisionEvent(db, {
          contentItemId: targetItem.id,
          contentRevisionId: revisionId,
          actorId: user.id,
          eventType: 'created',
          toStatus: 'draft',
          createdAt: now,
        });

        await recordAuditLog(db, {
          actorId: user.id,
          actorEmail: user.email,
          action: 'draft.created',
          entityType: 'draft',
          entityId: revisionId,
          metadata: {
            targetType: contentType,
            slug: parsed.data.slug,
            contentItemId: targetItem.id,
            revisionNumber: nextRevNumber,
          },
        });

        // Issue #52: registra a revisão de direitos autorais (responsável + data) na criação.
        if (payload.revisao_direitos_autorais === true) {
          await recordAuditLog(db, {
            actorId: user.id,
            actorEmail: user.email,
            action: COPYRIGHT_REVIEWED_ACTION,
            entityType: 'draft',
            entityId: revisionId,
            metadata: { reviewedBy: user.id, reviewedAt: now },
          });
        }

        const hydrated = await hydrateContentRevisionsAsDrafts(db, [revisionId]);
        return c.json({ draft: hydrated.get(revisionId)! }, 201);
      });
    }

    // Alvo Webmaster (header, footer, navigation, categories, faq) -> pages + page_revisions (webmaster-config)
    const wmTpl = await db
      .select({ id: pageTemplates.id })
      .from(pageTemplates)
      .where(and(eq(pageTemplates.code, 'webmaster-config'), isNull(pageTemplates.deletedAt)))
      .get();
    if (!wmTpl) {
      return c.json(
        { error: 'TEMPLATE_MISSING', message: 'Template webmaster-config não encontrado.' },
        500,
      );
    }

    const routePath = `/_webmaster/${parsed.data.targetType}/${parsed.data.slug}`;
    const page = await db
      .select()
      .from(pages)
      .where(and(eq(pages.languageCode, 'pt-br'), eq(pages.routePath, routePath), isNull(pages.deletedAt)))
      .get();

    if (page) {
      const openRev = await db
        .select({ id: pageRevisions.id })
        .from(pageRevisions)
        .where(
          and(
            eq(pageRevisions.pageId, page.id),
            inArray(pageRevisions.workflowStatus, [...OPEN_WORKFLOW_STATUSES]),
            isNull(pageRevisions.deletedAt),
          ),
        )
        .get();
      if (openRev) {
        return c.json(
          {
            error: 'REVISION_ALREADY_OPEN',
            message: 'Já existe uma revisão estrutural aberta para este alvo.',
            existingRevisionId: openRev.id,
          },
          409,
        );
      }
    }

    // Etapa 0.3 (#38): escritas da página webmaster (pages + page_revisions +
    // evento + auditoria) em UMA transação.
    return await withTransaction(db, async () => {
      let targetPage = page;
      if (!targetPage) {
        // Issue #40: criação idempotente (índice único parcial uq_pages_active_route) + releitura.
        const pageId = generateUuidV7();
        await db
          .insert(pages)
          .values({
            id: pageId,
            languageCode: 'pt-br',
            slug: parsed.data.slug,
            routePath,
            isSystemPage: true,
            lifecycleStatus: 'rascunho',
            createdBy: user.id,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing()
          .run();
        targetPage = (await db
          .select()
          .from(pages)
          .where(
            and(
              eq(pages.languageCode, 'pt-br'),
              eq(pages.routePath, routePath),
              isNull(pages.deletedAt),
            ),
          )
          .get())!;
      }

      const revisionId = generateUuidV7();
      // Issue #40: MAX(revision_number) + INSERT da revisão de página no MESMO
      // `BEGIN IMMEDIATE` (serializado pela fila do helper).
      const existingRevs = await db
        .select({ revisionNumber: pageRevisions.revisionNumber })
        .from(pageRevisions)
        .where(eq(pageRevisions.pageId, targetPage.id))
        .all();
      const nextRevNumber = existingRevs.reduce((max, r) => Math.max(max, r.revisionNumber), 0) + 1;
      await db
        .insert(pageRevisions)
        .values({
          id: revisionId,
          pageId: targetPage.id,
          revisionNumber: nextRevNumber,
          baseRevisionId: targetPage.publishedRevisionId ?? null,
          pageTemplateId: wmTpl.id,
          templateOptionsJson: JSON.stringify({
            webmasterArea: parsed.data.targetType,
            payload,
          }),
          workflowStatus: 'draft',
          version: 1,
          title: parsed.data.title,
          bodyMdx: parsed.data.bodyMdx,
          createdBy: user.id,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      await recordRevisionEvent(db, {
        pageId: targetPage.id,
        pageRevisionId: revisionId,
        actorId: user.id,
        eventType: 'created',
        toStatus: 'draft',
        createdAt: now,
      });

      await recordAuditLog(db, {
        actorId: user.id,
        actorEmail: user.email,
        action: 'draft.created',
        entityType: 'draft',
        entityId: revisionId,
        metadata: {
          targetType: parsed.data.targetType,
          slug: parsed.data.slug,
          pageId: targetPage.id,
        },
      });

      const hydrated = await hydrateWebmasterPageRevisionsAsDrafts(db, [revisionId]);
      return c.json({ draft: hydrated.get(revisionId)! }, 201);
    });
  });

  router.get('/:id', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const includeDeleted = c.req.query('includeDeleted') === 'true';
    const record = await findDraftRecordById(db, id);

    if (!record || (record.draft.deletedAt && !includeDeleted)) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    if (user.role === 'escritor' && record.draft.authorId !== user.id) {
      return c.json({ error: 'FORBIDDEN_DRAFT', message: 'Acesso negado a este rascunho.' }, 403);
    }

    const comments = await fetchRevisionComments(db, record.kind, id);
    const latestComment = comments.length > 0 ? comments[comments.length - 1] : null;

    return c.json({
      draft: { ...record.draft, latestReviewComment: latestComment },
      comments,
    });
  });

  router.get('/:id/history', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const record = await findDraftRecordById(db, id);

    if (!record) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    if (user.role === 'escritor' && record.draft.authorId !== user.id) {
      return c.json({ error: 'FORBIDDEN_DRAFT', message: 'Acesso negado a este rascunho.' }, 403);
    }

    const eventRows = await db
      .select({
        event: revisionEvents,
        actorName: users.name,
        actorEmail: users.email,
      })
      .from(revisionEvents)
      .leftJoin(users, eq(revisionEvents.actorId, users.id))
      .where(
        record.kind === 'content'
          ? eq(revisionEvents.contentRevisionId, id)
          : eq(revisionEvents.pageRevisionId, id),
      )
      .orderBy(desc(revisionEvents.createdAt))
      .all();

    const events: DraftHistoryEvent[] = eventRows.map(({ event, actorName, actorEmail }) =>
      mapRevisionEventToHistory(
        event,
        resolveHistoryActor(user.role, { name: actorName, email: actorEmail }),
      ),
    );

    return c.json({
      draft: record.draft,
      events,
    });
  });

  // Etapa 0.8 (#43) — validação referencial do Grafo de Conhecimento para o editor.
  // Somente leitura: não grava nada, apenas devolve o mesmo relatório que o gate do
  // `/publish` usa, permitindo à UI mostrar os erros antes da publicação.
  router.post('/:id/validate-graph', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const record = await findDraftRecordById(db, id);

    if (!record || record.draft.deletedAt) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    if (user.role === 'escritor' && record.draft.authorId !== user.id) {
      return c.json({ error: 'FORBIDDEN_DRAFT', message: 'Acesso negado a este rascunho.' }, 403);
    }

    if (record.kind !== 'content' || !isContentType(record.draft.targetType)) {
      return c.json(
        {
          error: 'UNSUPPORTED_VALIDATION_TARGET',
          message:
            'A validação do Grafo de Conhecimento se aplica apenas às coleções editoriais.',
        },
        400,
      );
    }

    const report = await validateDraftRecordGraphIntegrity(db, {
      slug: record.draft.slug,
      targetType: record.draft.targetType,
      payload: record.draft.payload,
    });

    return c.json(report);
  });

  /* eslint-disable-next-line complexity -- legado (complexidade 23 > 20): refatoração pendente (#71). */
  router.patch('/:id', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const record = await findDraftRecordById(db, id);

    if (!record || record.draft.deletedAt) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    const current = record.draft;

    if (isWebmasterTarget(current.targetType) && user.role !== 'webmaster') {
      return c.json(
        {
          error: 'FORBIDDEN_WEBMASTER_TARGET',
          message: 'Apenas webmasters podem editar configurações estruturais do site.',
        },
        403,
      );
    }

    // Issue #39 — revisão somente-leitura: aplica-se a TODOS os papéis (inclusive revisor/webmaster).
    // Em `published`/`pr_open` o conteúdo já está no repositório do site; editar o banco o faria
    // divergir do arquivo versionado, então mudanças exigem uma NOVA revisão.
    const editCheck = canEditRevision(current.status);
    if (!editCheck.allowed) {
      return c.json({ error: 'REVISION_LOCKED', message: editCheck.reason }, 409);
    }

    if (user.role === 'escritor') {
      if (current.authorId !== user.id) {
        return c.json(
          { error: 'FORBIDDEN_DRAFT', message: 'Escritores só podem editar os próprios rascunhos.' },
          403,
        );
      }
      if (current.status !== 'draft' && current.status !== 'changes_requested') {
        return c.json(
          {
            error: 'DRAFT_LOCKED',
            message:
              'Este rascunho está em revisão ou já foi publicado e não pode ser editado pelo autor.',
          },
          409,
        );
      }
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateDraftInputSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: 'VALIDATION_ERROR', issues: parsed.error.flatten().fieldErrors },
        400,
      );
    }

    // Optimistic locking
    if (
      parsed.data.expectedVersion !== undefined &&
      parsed.data.expectedVersion !== record.revision.version
    ) {
      return c.json(
        {
          error: 'VERSION_CONFLICT',
          message:
            'Este rascunho foi modificado em outra aba ou por outro colaborador. Recarregue antes de salvar.',
          currentVersion: record.revision.version,
        },
        409,
      );
    }

    const now = new Date().toISOString();

    if (record.kind === 'content') {
      const contentType = record.item.contentType as ContentType;
      const mergedPayload = parsed.data.payload ?? current.payload;
      const nextBodyMdx = parsed.data.bodyMdx ?? record.revision.bodyMdx;
      const nextTitle = parsed.data.title ?? record.revision.title;

      // Issue #52 / D1 (ADR-0016 §8) — guarda de papel na TRANSIÇÃO
      // `false → true` do carimbo de direitos. Um `escritor` continua podendo
      // salvar um rascunho já atestado por revisor/webmaster (o carimbo é
      // preservado — B12), mas não pode criar a atestação em nome próprio.
      if (
        mergedPayload.revisao_direitos_autorais === true &&
        !record.revision.copyrightReviewed &&
        !canAttestCopyrightReview(user.role)
      ) {
        return c.json(
          { error: 'FORBIDDEN_COPYRIGHT_REVIEW', message: COPYRIGHT_REVIEW_FORBIDDEN_MESSAGE },
          403,
        );
      }

      // Etapa 0.3 (#38) — validações SOMENTE-LEITURA (slug em conflito, template
      // incompatível) acontecem ANTES do BEGIN para que um 4xx não deixe escrita
      // parcial. Observação: antes desta etapa a validação de template rodava
      // DEPOIS do UPDATE de slug, então um template inválido deixava o slug já
      // alterado; agora ambas as checagens precedem qualquer escrita.
      if (parsed.data.slug && parsed.data.slug !== record.item.slug) {
        const conflict = await db
          .select({ id: contentItems.id })
          .from(contentItems)
          .where(
            and(
              eq(contentItems.contentType, contentType),
              eq(contentItems.languageCode, record.item.languageCode),
              eq(contentItems.slug, parsed.data.slug),
              ne(contentItems.id, record.item.id),
              isNull(contentItems.deletedAt),
            ),
          )
          .get();
        if (conflict) {
          return c.json(
            { error: 'SLUG_ALREADY_EXISTS', message: 'Já existe outro conteúdo ativo com este slug.' },
            409,
          );
        }
      }

      let nextTemplateId = record.revision.contentTemplateId;
      if (parsed.data.templateCode !== undefined) {
        if (parsed.data.templateCode === null) {
          nextTemplateId = null;
        } else {
          const resolved = await resolveContentTemplateId(db, contentType, parsed.data.templateCode);
          if (!resolved) {
            return c.json(
              {
                error: 'INVALID_TEMPLATE',
                message: `Template "${parsed.data.templateCode}" incompatível com "${contentType}".`,
              },
              400,
            );
          }
          nextTemplateId = resolved;
        }
      }

      // Etapa 0.3 (#38): todas as escritas do PATCH (content_item, content_revision,
      // filhos 4FN, evento de revisão e auditoria) em UMA transação.
      /* eslint-disable-next-line complexity -- legado (complexidade 22 > 20): refatoração pendente (#71). */
      return await withTransaction(db, async () => {
        // Errata 2 (ADR-0010) — CAS e status revalidados DENTRO da transação (simetria
        // com a revalidação do publish). A revisão pode ter virado `pr_open`/`published`
        // (publish concorrente) ou avançado de versão (outro save) entre a leitura do
        // início do handler (`:648`/`:669`) e aqui. Sem esta checagem, a ordem P→S
        // gravaria conteúdo novo numa revisão já somente-leitura → CMS ≠ branch.
        const freshRevision = await db
          .select({
            version: contentRevisions.version,
            workflowStatus: contentRevisions.workflowStatus,
          })
          .from(contentRevisions)
          .where(eq(contentRevisions.id, id))
          .get();
        if (!freshRevision) {
          return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
        }
        const freshEditCheck = canEditRevision(freshRevision.workflowStatus as EditorialStatus);
        if (!freshEditCheck.allowed) {
          // Sem bump nem efeito: a revisão já saiu do CMS (publish concorrente venceu).
          return c.json({ error: 'REVISION_LOCKED', message: freshEditCheck.reason }, 409);
        }
        if (
          parsed.data.expectedVersion !== undefined &&
          parsed.data.expectedVersion !== freshRevision.version
        ) {
          return c.json(
            {
              error: 'VERSION_CONFLICT',
              message:
                'Este rascunho foi modificado em outra aba ou por outro colaborador. Recarregue antes de salvar.',
              currentVersion: freshRevision.version,
            },
            409,
          );
        }

        if (parsed.data.slug && parsed.data.slug !== record.item.slug) {
          await db
            .update(contentItems)
            .set({ slug: parsed.data.slug, updatedAt: now })
            .where(eq(contentItems.id, record.item.id))
            .run();
        }

        if (
          parsed.data.payload &&
          (mergedPayload.status === 'rascunho' ||
            mergedPayload.status === 'publicado' ||
            mergedPayload.status === 'arquivado' ||
            mergedPayload.status === 'excluido')
        ) {
          await db
            .update(contentItems)
            .set({ lifecycleStatus: mergedPayload.status, updatedAt: now })
            .where(eq(contentItems.id, record.item.id))
            .run();
        }

        const categoryId = parsed.data.payload
          ? await resolveCategoryIdBySlug(
              db,
              mergedPayload.categoria_principal ?? mergedPayload.categoria,
            )
          : record.revision.categoryId;
        const licenseCode = parsed.data.payload
          ? mergedPayload.licenca === 'Dominio Publico' || mergedPayload.licenca === 'CC BY-SA 4.0'
            ? (mergedPayload.licenca as string)
            : record.revision.licenseCode
          : record.revision.licenseCode;
        const sourceId = parsed.data.payload
          ? await resolveOrCreateSourceId(
              db,
              mergedPayload.fonte_nome,
              now,
              mergedPayload.fonte_origem,
            )
          : record.revision.sourceId;
        const summary = parsed.data.payload
          ? typeof mergedPayload.resumo === 'string'
            ? mergedPayload.resumo
            : typeof mergedPayload.definicao_curta === 'string'
              ? mergedPayload.definicao_curta
              : record.revision.summary
          : record.revision.summary;

        // Issue #52: campos auditáveis de origem e revisão de direitos autorais.
        const copyrightAudit = parsed.data.payload
          ? resolveCopyrightAuditFields({
              payload: mergedPayload,
              previous: {
                copyrightReviewed: record.revision.copyrightReviewed,
                copyrightReviewedBy: record.revision.copyrightReviewedBy,
                copyrightReviewedAt: record.revision.copyrightReviewedAt,
              },
              actorId: user.id,
              now,
            })
          : {
              copyrightReviewed: record.revision.copyrightReviewed,
              copyrightReviewedBy: record.revision.copyrightReviewedBy,
              copyrightReviewedAt: record.revision.copyrightReviewedAt,
              transitionedToReviewed: false,
            };

        await db
          .update(contentRevisions)
          .set({
            title: nextTitle,
            summary,
            bodyMdx: nextBodyMdx,
            categoryId,
            licenseCode,
            sourceId,
            sourceUrl: parsed.data.payload
              ? typeof mergedPayload.fonte_url === 'string'
                ? mergedPayload.fonte_url
                : null
              : record.revision.sourceUrl,
            copyrightReviewed: copyrightAudit.copyrightReviewed,
            fonteOrigem: parsed.data.payload
              ? normalizeFonteOrigemCms(mergedPayload.fonte_origem)
              : record.revision.fonteOrigem,
            obraTerceiros: parsed.data.payload
              ? mergedPayload.obra_terceiros === true
              : record.revision.obraTerceiros,
            copyrightReviewedBy: copyrightAudit.copyrightReviewedBy,
            copyrightReviewedAt: copyrightAudit.copyrightReviewedAt,
            contentTemplateId: nextTemplateId,
            version: freshRevision.version + 1,
            lastEditedBy: user.id,
            lastEditedAt: now,
            updatedAt: now,
          })
          .where(eq(contentRevisions.id, id))
          .run();

        if (parsed.data.payload !== undefined || parsed.data.bodyMdx !== undefined) {
          await syncContentRevisionChildren(db, {
            revisionId: id,
            contentType,
            languageCode: record.item.languageCode,
            payload: mergedPayload,
            bodyMdx: nextBodyMdx,
            actorId: user.id,
            now,
          });
        }

        await recordRevisionEvent(db, {
          contentItemId: record.item.id,
          contentRevisionId: id,
          actorId: user.id,
          eventType: 'edited',
          createdAt: now,
        });

        await recordAuditLog(db, {
          actorId: user.id,
          actorEmail: user.email,
          action: 'draft.updated',
          entityType: 'draft',
          entityId: id,
          metadata: { fields: Object.keys(parsed.data), version: freshRevision.version + 1 },
        });

        // Issue #52: auditoria da revisão de direitos autorais (transição false → true).
        if (copyrightAudit.transitionedToReviewed) {
          await recordAuditLog(db, {
            actorId: user.id,
            actorEmail: user.email,
            action: COPYRIGHT_REVIEWED_ACTION,
            entityType: 'draft',
            entityId: id,
            metadata: {
              reviewedBy: copyrightAudit.copyrightReviewedBy,
              reviewedAt: copyrightAudit.copyrightReviewedAt,
              version: freshRevision.version + 1,
            },
          });
        }

        const hydrated = await hydrateContentRevisionsAsDrafts(db, [id]);
        return c.json({ draft: hydrated.get(id)! });
      });
    }

    // Page revision (webmaster)
    // Etapa 0.3 (#38): escritas da revisão de página (pages + page_revisions +
    // evento + auditoria) em UMA transação.
    return await withTransaction(db, async () => {
      if (parsed.data.slug && parsed.data.slug !== record.page.slug) {
        const nextRoute = `/_webmaster/${current.targetType}/${parsed.data.slug}`;
        await db
          .update(pages)
          .set({ slug: parsed.data.slug, routePath: nextRoute, updatedAt: now })
          .where(eq(pages.id, record.page.id))
          .run();
      }

      const nextOptions =
        parsed.data.payload !== undefined
          ? JSON.stringify({ webmasterArea: current.targetType, payload: parsed.data.payload })
          : record.revision.templateOptionsJson;

      await db
        .update(pageRevisions)
        .set({
          title: parsed.data.title ?? record.revision.title,
          bodyMdx: parsed.data.bodyMdx ?? record.revision.bodyMdx,
          templateOptionsJson: nextOptions,
          version: record.revision.version + 1,
          lastEditedBy: user.id,
          lastEditedAt: now,
          updatedAt: now,
        })
        .where(eq(pageRevisions.id, id))
        .run();

      await recordRevisionEvent(db, {
        pageId: record.page.id,
        pageRevisionId: id,
        actorId: user.id,
        eventType: 'edited',
        createdAt: now,
      });

      await recordAuditLog(db, {
        actorId: user.id,
        actorEmail: user.email,
        action: 'draft.updated',
        entityType: 'draft',
        entityId: id,
        metadata: { fields: Object.keys(parsed.data), version: record.revision.version + 1 },
      });

      const hydrated = await hydrateWebmasterPageRevisionsAsDrafts(db, [id]);
      return c.json({ draft: hydrated.get(id)! });
    });
  });

  router.post('/:id/status', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const record = await findDraftRecordById(db, id);

    if (!record || record.draft.deletedAt) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = TransitionDraftStatusInputSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: 'VALIDATION_ERROR', issues: parsed.error.flatten().fieldErrors },
        400,
      );
    }

    const current = record.draft;
    const check = canTransitionStatus(user, current, parsed.data.status);
    if (!check.allowed) {
      return c.json({ error: 'FORBIDDEN_TRANSITION', message: check.reason }, 403);
    }

    const now = new Date().toISOString();
    const nextStatus = parsed.data.status;
    const isReviewDecision =
      nextStatus === 'changes_requested' || nextStatus === 'pr_open' || nextStatus === 'published';

    // Se restaurando de 'archived' -> 'draft', garante 1 revisão aberta por item
    if (current.status === 'archived' && nextStatus === 'draft') {
      const otherOpen =
        record.kind === 'content'
          ? await db
              .select({ id: contentRevisions.id })
              .from(contentRevisions)
              .where(
                and(
                  eq(contentRevisions.contentItemId, record.item.id),
                  ne(contentRevisions.id, id),
                  inArray(contentRevisions.workflowStatus, [...OPEN_WORKFLOW_STATUSES]),
                  isNull(contentRevisions.deletedAt),
                ),
              )
              .get()
          : await db
              .select({ id: pageRevisions.id })
              .from(pageRevisions)
              .where(
                and(
                  eq(pageRevisions.pageId, record.page.id),
                  ne(pageRevisions.id, id),
                  inArray(pageRevisions.workflowStatus, [...OPEN_WORKFLOW_STATUSES]),
                  isNull(pageRevisions.deletedAt),
                ),
              )
              .get();

      if (otherOpen) {
        return c.json(
          {
            error: 'REVISION_ALREADY_OPEN',
            message: 'Já existe outra revisão aberta para este conteúdo.',
            existingRevisionId: otherOpen.id,
          },
          409,
        );
      }
    }

    // Etapa 0.3 (#38): transição de status + editorial_reviews + publish_requests +
    // comentário + evento de revisão + auditoria em UMA transação. Nenhum efeito
    // externo (rede/Git) ocorre neste fluxo.
    /* eslint-disable-next-line complexity -- legado (complexidade 37 > 20): refatoração pendente (#71). */
    return await withTransaction(db, async () => {
      if (record.kind === 'content') {
        await db
          .update(contentRevisions)
          .set({ workflowStatus: nextStatus, updatedAt: now })
          .where(eq(contentRevisions.id, id))
          .run();

        if (nextStatus === 'published') {
          await db
            .update(contentItems)
            .set({ publishedRevisionId: id, lifecycleStatus: 'publicado', updatedAt: now })
            .where(eq(contentItems.id, record.item.id))
            .run();
        } else if (nextStatus === 'archived') {
          await db
            .update(contentItems)
            .set({ lifecycleStatus: 'arquivado', updatedAt: now })
            .where(eq(contentItems.id, record.item.id))
            .run();
        }
      } else {
        await db
          .update(pageRevisions)
          .set({ workflowStatus: nextStatus, updatedAt: now })
          .where(eq(pageRevisions.id, id))
          .run();

        if (nextStatus === 'published') {
          await db
            .update(pages)
            .set({ publishedRevisionId: id, lifecycleStatus: 'publicado', updatedAt: now })
            .where(eq(pages.id, record.page.id))
            .run();
        } else if (nextStatus === 'archived') {
          await db
            .update(pages)
            .set({ lifecycleStatus: 'arquivado', updatedAt: now })
            .where(eq(pages.id, record.page.id))
            .run();
        }
      }

      // Registra decisão formal em editorial_reviews (Arc FK exclusivo)
      let reviewId: string | null = null;
      if (isReviewDecision) {
        reviewId = generateUuidV7();
        await db
          .insert(editorialReviews)
          .values({
            id: reviewId,
            contentRevisionId: record.kind === 'content' ? id : null,
            pageRevisionId: record.kind === 'page' ? id : null,
            reviewerId: user.id,
            decision: nextStatus === 'changes_requested' ? 'changes_requested' : 'approved',
            summaryNote: parsed.data.comment ?? '',
            createdAt: now,
          })
          .run();
      }

      // Registra PR em publish_requests quando informado na transição
      if (parsed.data.prNumber || parsed.data.prUrl) {
        await db
          .insert(publishRequests)
          .values({
            id: generateUuidV7(),
            scope: record.kind === 'content' ? 'content' : 'page',
            contentRevisionId: record.kind === 'content' ? id : null,
            pageRevisionId: record.kind === 'page' ? id : null,
            requestedBy: user.id,
            branchName: `editorial/${current.targetType}-${current.slug}`,
            prNumber: parsed.data.prNumber ?? null,
            prUrl: parsed.data.prUrl ?? null,
            prStatus: nextStatus === 'published' ? 'merged' : 'open',
            ciStatus: 'unknown',
            mergedAt: nextStatus === 'published' ? now : null,
            createdAt: now,
            updatedAt: now,
          })
          .run();
      }

      let createdComment: ReviewComment | null = null;
      if (parsed.data.comment) {
        const commentId = generateUuidV7();
        await db
          .insert(reviewComments)
          .values({
            id: commentId,
            contentRevisionId: record.kind === 'content' ? id : null,
            pageRevisionId: record.kind === 'page' ? id : null,
            reviewId,
            authorId: user.id,
            body: parsed.data.comment,
            createdAt: now,
            updatedAt: now,
          })
          .run();

        createdComment = {
          id: commentId,
          draftId: id,
          authorId: user.id,
          authorName: user.name,
          body: parsed.data.comment,
          createdAt: now,
        };
      }

      const eventType =
        nextStatus === 'in_review'
          ? 'submitted'
          : nextStatus === 'changes_requested'
            ? 'changes_requested'
            : nextStatus === 'published'
              ? 'approved'
              : nextStatus === 'pr_open'
                ? 'pr_opened'
                : nextStatus === 'archived'
                  ? 'archived'
                  : 'restored';

      await recordRevisionEvent(db, {
        contentItemId: record.kind === 'content' ? record.item.id : null,
        pageId: record.kind === 'page' ? record.page.id : null,
        contentRevisionId: record.kind === 'content' ? id : null,
        pageRevisionId: record.kind === 'page' ? id : null,
        actorId: user.id,
        eventType,
        fromStatus: current.status,
        toStatus: nextStatus,
        note: parsed.data.comment ?? null,
        createdAt: now,
      });

      await recordAuditLog(db, {
        actorId: user.id,
        actorEmail: user.email,
        action: 'draft.status_changed',
        entityType: 'draft',
        entityId: id,
        metadata: {
          from: current.status,
          to: nextStatus,
          hasComment: Boolean(parsed.data.comment),
          ...(parsed.data.comment ? { comment: parsed.data.comment } : {}),
          ...(parsed.data.prNumber ? { prNumber: parsed.data.prNumber } : {}),
          ...(parsed.data.prUrl ? { prUrl: parsed.data.prUrl } : {}),
        },
      });

      const refreshed = (await findDraftRecordById(db, id))!.draft;
      return c.json({
        draft: refreshed,
        ...(createdComment ? { comment: createdComment } : {}),
      });
    });
  });

  router.delete('/:id', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const record = await findDraftRecordById(db, id);

    if (!record || record.draft.deletedAt) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    const current = record.draft;
    const actions = getAvailableDraftActions(user, current);
    if (!actions.canDelete) {
      return c.json(
        {
          error: 'FORBIDDEN_DELETE',
          message:
            'Este item não pode ser excluído no status atual ou com seu papel. Arquive-o primeiro, se aplicável.',
        },
        403,
      );
    }

    // Soft Delete obrigatório: registro nunca é removido fisicamente.
    // Etapa 0.3 (#38): soft delete + evento + auditoria em UMA transação.
    const now = new Date().toISOString();
    await withTransaction(db, async () => {
      if (record.kind === 'content') {
        await db
          .update(contentRevisions)
          .set({ deletedAt: now, deletedBy: user.id, updatedAt: now })
          .where(eq(contentRevisions.id, id))
          .run();
      } else {
        await db
          .update(pageRevisions)
          .set({ deletedAt: now, deletedBy: user.id, updatedAt: now })
          .where(eq(pageRevisions.id, id))
          .run();
      }

      await recordRevisionEvent(db, {
        contentItemId: record.kind === 'content' ? record.item.id : null,
        pageId: record.kind === 'page' ? record.page.id : null,
        contentRevisionId: record.kind === 'content' ? id : null,
        pageRevisionId: record.kind === 'page' ? id : null,
        actorId: user.id,
        eventType: 'soft_deleted',
        fromStatus: current.status,
        createdAt: now,
      });

      await recordAuditLog(db, {
        actorId: user.id,
        actorEmail: user.email,
        action: 'draft.deleted',
        entityType: 'draft',
        entityId: id,
        metadata: {
          targetType: current.targetType,
          slug: current.slug,
          previousStatus: current.status,
          softDelete: true,
          deletedAt: now,
        },
      });
    });

    return c.json({ deleted: true, softDeleted: true, id, deletedAt: now });
  });

  router.post('/:id/restore', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const record = await findDraftRecordById(db, id);

    if (!record) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    if (!record.draft.deletedAt) {
      return c.json(
        { error: 'DRAFT_NOT_DELETED', message: 'Este rascunho não está na lixeira.' },
        400,
      );
    }

    const current = record.draft;
    const actions = getAvailableDraftActions(user, current);
    if (!actions.canRestoreDeleted) {
      return c.json(
        { error: 'FORBIDDEN_RESTORE', message: 'Sem permissão para restaurar este rascunho.' },
        403,
      );
    }

    // Etapa 0.3 (#38): restauração + evento + auditoria em UMA transação.
    const now = new Date().toISOString();
    await withTransaction(db, async () => {
      if (record.kind === 'content') {
        await db
          .update(contentRevisions)
          .set({ deletedAt: null, deletedBy: null, updatedAt: now })
          .where(eq(contentRevisions.id, id))
          .run();
      } else {
        await db
          .update(pageRevisions)
          .set({ deletedAt: null, deletedBy: null, updatedAt: now })
          .where(eq(pageRevisions.id, id))
          .run();
      }

      await recordRevisionEvent(db, {
        contentItemId: record.kind === 'content' ? record.item.id : null,
        pageId: record.kind === 'page' ? record.page.id : null,
        contentRevisionId: record.kind === 'content' ? id : null,
        pageRevisionId: record.kind === 'page' ? id : null,
        actorId: user.id,
        eventType: 'restored',
        toStatus: current.status,
        createdAt: now,
      });

      await recordAuditLog(db, {
        actorId: user.id,
        actorEmail: user.email,
        action: 'draft.restored',
        entityType: 'draft',
        entityId: id,
        metadata: {
          targetType: current.targetType,
          slug: current.slug,
          status: current.status,
        },
      });
    });

    const restored = (await findDraftRecordById(db, id))!.draft;
    return c.json({ draft: restored });
  });

  router.post('/:id/comments', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const record = await findDraftRecordById(db, id);

    if (!record || record.draft.deletedAt) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    if (user.role === 'escritor' && record.draft.authorId !== user.id) {
      return c.json({ error: 'FORBIDDEN_DRAFT', message: 'Acesso negado a este rascunho.' }, 403);
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = CreateReviewCommentInputSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: 'VALIDATION_ERROR', issues: parsed.error.flatten().fieldErrors },
        400,
      );
    }

    // Issue #15: `parentCommentId`/`fieldPath` (thread/anchor) são validados aqui,
    // inline, enquanto o pin de `@estudemarxismo/shared` publicado ainda não traz os
    // campos no `CreateReviewCommentInputSchema` (adição em [Unreleased]; trocar pela
    // validação do schema do pacote no follow-up da release).
    const rawRecord = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const parentCommentId =
      typeof rawRecord.parentCommentId === 'string' && rawRecord.parentCommentId.trim()
        ? rawRecord.parentCommentId.trim()
        : undefined;
    const fieldPath =
      typeof rawRecord.fieldPath === 'string' && rawRecord.fieldPath.trim()
        ? rawRecord.fieldPath.trim().slice(0, 200)
        : undefined;

    const commentId = generateUuidV7();
    const now = new Date().toISOString();

    // Issue #15: se for resposta, o comentário-pai precisa existir e pertencer ao
    // MESMO rascunho (thread intra-rascunho; validação antes de qualquer escrita).
    if (parentCommentId) {
      const parent = await db
        .select({ id: reviewComments.id })
        .from(reviewComments)
        .where(
          and(
            eq(reviewComments.id, parentCommentId),
            record.kind === 'content'
              ? eq(reviewComments.contentRevisionId, id)
              : eq(reviewComments.pageRevisionId, id),
            isNull(reviewComments.deletedAt),
          ),
        )
        .get();
      if (!parent) {
        return c.json(
          {
            error: 'INVALID_PARENT_COMMENT',
            message: 'O comentário-pai não existe neste rascunho.',
          },
          400,
        );
      }
    }

    // Etapa 0.3 (#38): comentário + evento de revisão + auditoria em UMA transação.
    await withTransaction(db, async () => {
      await db
        .insert(reviewComments)
        .values({
          id: commentId,
          contentRevisionId: record.kind === 'content' ? id : null,
          pageRevisionId: record.kind === 'page' ? id : null,
          parentCommentId: parentCommentId ?? null,
          fieldPath: fieldPath ?? null,
          authorId: user.id,
          body: parsed.data.body,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      await recordRevisionEvent(db, {
        contentItemId: record.kind === 'content' ? record.item.id : null,
        pageId: record.kind === 'page' ? record.page.id : null,
        contentRevisionId: record.kind === 'content' ? id : null,
        pageRevisionId: record.kind === 'page' ? id : null,
        actorId: user.id,
        eventType: 'commented',
        note: parsed.data.body,
        createdAt: now,
      });

      await recordAuditLog(db, {
        actorId: user.id,
        actorEmail: user.email,
        action: 'review_comment.created',
        entityType: 'draft',
        entityId: id,
        metadata: {
          commentId,
          ...(parentCommentId ? { parentCommentId } : {}),
          ...(fieldPath ? { fieldPath } : {}),
        },
      });
    });

    const created = (await db
      .select()
      .from(reviewComments)
      .where(eq(reviewComments.id, commentId))
      .get())!;
    return c.json({ comment: mapReviewCommentRow(created, id, user.name) }, 201);
  });

  // Issue #15 — resolve (fecha) um comentário da thread interna do rascunho.
  // Revisor/webmaster resolvem qualquer comentário; o autor resolve os do próprio
  // rascunho. Idempotente: resolver um comentário já resolvido não altera nada.
  router.post('/:id/comments/:commentId/resolve', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const commentId = c.req.param('commentId');
    const record = await findDraftRecordById(db, id);

    if (!record || record.draft.deletedAt) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    const canResolve =
      user.role === 'revisor' || user.role === 'webmaster' || record.draft.authorId === user.id;
    if (!canResolve) {
      return c.json(
        {
          error: 'FORBIDDEN_COMMENT_RESOLVE',
          message: 'Sem permissão para resolver comentários deste rascunho.',
        },
        403,
      );
    }

    const existing = await db
      .select()
      .from(reviewComments)
      .where(
        and(
          eq(reviewComments.id, commentId),
          record.kind === 'content'
            ? eq(reviewComments.contentRevisionId, id)
            : eq(reviewComments.pageRevisionId, id),
          isNull(reviewComments.deletedAt),
        ),
      )
      .get();
    if (!existing) {
      return c.json(
        { error: 'COMMENT_NOT_FOUND', message: 'Comentário não encontrado neste rascunho.' },
        404,
      );
    }

    // Idempotência: já resolvido → devolve o estado atual sem nova auditoria.
    if (existing.resolvedAt) {
      return c.json({ comment: mapReviewCommentRow(existing, id, user.name, user.name) });
    }

    const now = new Date().toISOString();
    await withTransaction(db, async () => {
      await db
        .update(reviewComments)
        .set({ resolvedAt: now, resolvedBy: user.id, updatedAt: now })
        .where(eq(reviewComments.id, commentId))
        .run();

      await recordAuditLog(db, {
        actorId: user.id,
        actorEmail: user.email,
        action: 'review_comment.resolved',
        entityType: 'draft',
        entityId: id,
        metadata: { commentId },
      });
    });

    const updated = (await db
      .select()
      .from(reviewComments)
      .where(eq(reviewComments.id, commentId))
      .get())!;
    return c.json({ comment: mapReviewCommentRow(updated, id, user.name, user.name) });
  });

  // Issue #15 — diff campo-a-campo + texto do rascunho × versão publicada (`main`).
  // Usado pela aba "Comparação" da tela de revisão. Somente leitura.
  router.get('/:id/diff', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const record = await findDraftRecordById(db, id);

    if (!record || record.draft.deletedAt) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    if (user.role === 'escritor' && record.draft.authorId !== user.id) {
      return c.json({ error: 'FORBIDDEN_DRAFT', message: 'Acesso negado a este rascunho.' }, 403);
    }

    const diff = await buildDraftDiff(db, id);
    if (!diff) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    return c.json(diff);
  });

  return router;
}
