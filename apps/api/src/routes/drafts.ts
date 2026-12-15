import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNotNull, isNull, type SQL } from 'drizzle-orm';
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
  type Draft,
  type DraftHistoryEvent,
  type DraftHistoryEventKind,
  type DraftTargetType,
  type EditorialStatus,
  type ReviewComment,
  type User,
} from '@estudemarxismo/shared';
import { recordAuditLog, type CmsDatabase } from '../db/client.js';
import {
  auditLogs,
  drafts,
  reviewComments,
  users,
  type AuditLogRow,
  type DraftRow,
  type ReviewCommentRow,
} from '../db/schema.js';
import type { AppEnv } from '../types.js';

function mapDraftRow(
  row: DraftRow,
  latestReviewComment: ReviewComment | null = null,
  userNames: Map<string, string> = new Map(),
): Draft {
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(row.payloadJson) as Record<string, unknown>;
  } catch {
    payload = {};
  }

  return {
    id: row.id,
    targetType: row.targetType as DraftTargetType,
    slug: row.slug,
    title: row.title,
    payload,
    bodyMdx: row.bodyMdx,
    status: row.status as EditorialStatus,
    authorId: row.authorId,
    authorName: userNames.get(row.authorId) ?? null,
    lastEditorId: row.lastEditedBy ?? null,
    lastEditorName: row.lastEditedBy ? (userNames.get(row.lastEditedBy) ?? null) : null,
    lastEditedAt: row.lastEditedAt ?? null,
    reviewerId: row.reviewerId,
    reviewerName: row.reviewerId ? (userNames.get(row.reviewerId) ?? null) : null,
    lastReviewedAt: row.lastReviewedAt ?? null,
    prNumber: row.prNumber,
    prUrl: row.prUrl,
    latestReviewComment,
    deletedAt: row.deletedAt ?? null,
    deletedBy: row.deletedBy ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function fetchUserNamesMap(db: CmsDatabase, rows: DraftRow[]): Promise<Map<string, string>> {
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.authorId) ids.add(row.authorId);
    if (row.lastEditedBy) ids.add(row.lastEditedBy);
    if (row.reviewerId) ids.add(row.reviewerId);
  }
  const result = new Map<string, string>();
  if (ids.size === 0) return result;

  const userRows = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, [...ids]))
    .all();

  for (const u of userRows) {
    result.set(u.id, u.name);
  }
  return result;
}

function classifyHistoryEvent(
  row: AuditLogRow,
  metadata: Record<string, unknown>,
  actorName: string | null,
): DraftHistoryEvent {
  const fromStatus = (typeof metadata.from === 'string' ? metadata.from : null) as EditorialStatus | null;
  const toStatus = (typeof metadata.to === 'string' ? metadata.to : null) as EditorialStatus | null;
  const comment = typeof metadata.comment === 'string' && metadata.comment.trim() ? metadata.comment : null;

  let kind: DraftHistoryEventKind = 'other';
  let label = row.action;

  if (row.action === 'draft.created') {
    kind = 'created';
    label = 'Rascunho criado';
  } else if (row.action === 'draft.updated') {
    kind = 'edited';
    label = 'Conteúdo editado';
  } else if (row.action === 'draft.status_changed') {
    if (toStatus === 'in_review') {
      kind = 'submitted';
      label = 'Enviado para revisão';
    } else if (toStatus === 'changes_requested') {
      kind = 'rejected';
      label = 'Ajustes solicitados pela revisão';
    } else if (toStatus === 'published') {
      kind = 'approved';
      label = 'Aprovado para publicação';
    } else if (toStatus === 'archived') {
      kind = 'archived';
      label = 'Arquivado';
    } else if (toStatus === 'draft' && fromStatus === 'archived') {
      kind = 'restored';
      label = 'Restaurado para rascunho';
    } else if (toStatus === 'pr_open') {
      kind = 'pr_opened';
      label = 'Pull Request aberto no GitHub';
    } else {
      label = `Status alterado para ${toStatus ?? 'novo status'}`;
    }
  } else if (row.action === 'draft.deleted') {
    kind = 'deleted';
    label = 'Movido para a lixeira (Soft Delete)';
  } else if (row.action === 'draft.restored') {
    kind = 'restored_deleted';
    label = 'Restaurado da lixeira';
  } else if (row.action === 'draft.pr_opened') {
    kind = 'pr_opened';
    label = 'Pull Request aberto no GitHub';
  } else if (row.action === 'draft.pr_merged') {
    kind = 'pr_merged';
    label = 'Publicado no site via Pull Request';
  } else if (row.action === 'review_comment.created') {
    kind = 'comment';
    label = 'Comentário de revisão registrado';
  }

  return {
    id: row.id,
    kind,
    action: row.action,
    label,
    actorId: row.actorId,
    actorName: actorName ?? row.actorEmail,
    actorEmail: row.actorEmail,
    comment,
    fromStatus,
    toStatus,
    metadata,
    createdAt: row.createdAt,
  };
}

function mapCommentRow(row: ReviewCommentRow, authorName?: string | null): ReviewComment {
  return {
    id: row.id,
    draftId: row.draftId,
    authorId: row.authorId,
    ...(authorName ? { authorName } : {}),
    body: row.body,
    createdAt: row.createdAt,
  };
}

async function fetchDraftComments(db: CmsDatabase, draftId: string): Promise<ReviewComment[]> {
  const rows = await db
    .select({
      comment: reviewComments,
      authorName: users.name,
    })
    .from(reviewComments)
    .leftJoin(users, eq(reviewComments.authorId, users.id))
    .where(eq(reviewComments.draftId, draftId))
    .orderBy(asc(reviewComments.createdAt))
    .all();

  return rows.map((entry) => mapCommentRow(entry.comment, entry.authorName));
}

async function fetchLatestCommentsMap(
  db: CmsDatabase,
  draftIds: string[],
): Promise<Map<string, ReviewComment>> {
  const result = new Map<string, ReviewComment>();
  if (draftIds.length === 0) return result;

  const rows = await db
    .select({
      comment: reviewComments,
      authorName: users.name,
    })
    .from(reviewComments)
    .leftJoin(users, eq(reviewComments.authorId, users.id))
    .where(inArray(reviewComments.draftId, draftIds))
    .orderBy(desc(reviewComments.createdAt))
    .all();

  for (const entry of rows) {
    if (!result.has(entry.comment.draftId)) {
      result.set(entry.comment.draftId, mapCommentRow(entry.comment, entry.authorName));
    }
  }
  return result;
}

function canTransitionStatus(
  user: User,
  draft: Draft,
  nextStatus: EditorialStatus,
): { allowed: boolean; reason?: string } {
  if (draft.status === nextStatus) {
    return { allowed: false, reason: 'O rascunho já está neste status.' };
  }

  if (isWebmasterTarget(draft.targetType) && user.role !== 'webmaster') {
    return {
      allowed: false,
      reason: 'Apenas webmasters podem alterar o status de itens estruturais do site.',
    };
  }

  if (user.role === 'escritor') {
    if (draft.authorId !== user.id) {
      return { allowed: false, reason: 'Escritores só podem alterar os próprios rascunhos.' };
    }
    const writerCanSubmit =
      (draft.status === 'draft' || draft.status === 'changes_requested') &&
      (nextStatus === 'in_review' || nextStatus === 'archived');
    const writerCanRestore = draft.status === 'archived' && nextStatus === 'draft';
    if (!writerCanSubmit && !writerCanRestore) {
      return {
        allowed: false,
        reason: 'Escritores só podem enviar para revisão, arquivar ou restaurar os próprios rascunhos.',
      };
    }
    return { allowed: true };
  }

  // revisor e webmaster
  const allowedByCurrent: Record<EditorialStatus, EditorialStatus[]> = {
    draft: ['in_review', 'archived'],
    changes_requested: ['in_review', 'archived'],
    in_review: ['changes_requested', 'pr_open', 'published', 'archived'],
    pr_open: ['published', 'changes_requested', 'archived'],
    published: ['archived'],
    archived: ['draft'],
  };

  if (!allowedByCurrent[draft.status].includes(nextStatus)) {
    return {
      allowed: false,
      reason: `Transição de "${draft.status}" para "${nextStatus}" não permitida.`,
    };
  }

  return { allowed: true };
}

export function createDraftsRouter(db: CmsDatabase) {
  const router = new Hono<AppEnv>();

  router.get('/', async (c) => {
    const user = c.get('user');
    const statusParam = c.req.query('status');
    const targetTypeParam = c.req.query('targetType');
    const mineParam = c.req.query('mine');
    const includeDeletedParam = c.req.query('includeDeleted');
    const onlyDeletedParam = c.req.query('onlyDeleted');

    const conditions: SQL[] = [];

    if (onlyDeletedParam === 'true') {
      conditions.push(isNotNull(drafts.deletedAt));
    } else if (includeDeletedParam !== 'true') {
      conditions.push(isNull(drafts.deletedAt));
    }

    if (user.role === 'escritor' || mineParam === 'true') {
      conditions.push(eq(drafts.authorId, user.id));
    }

    if (statusParam) {
      const parsedStatus = EditorialStatusSchema.safeParse(statusParam);
      if (!parsedStatus.success) {
        return c.json({ error: 'INVALID_FILTER', message: 'Status inválido.' }, 400);
      }
      conditions.push(eq(drafts.status, parsedStatus.data));
    }

    if (targetTypeParam) {
      const parsedType = DraftTargetTypeSchema.safeParse(targetTypeParam);
      if (!parsedType.success) {
        return c.json({ error: 'INVALID_FILTER', message: 'Tipo de conteúdo inválido.' }, 400);
      }
      conditions.push(eq(drafts.targetType, parsedType.data));
    }

    const query = db.select().from(drafts);
    const rows =
      conditions.length > 0
        ? await query
            .where(and(...conditions))
            .orderBy(desc(drafts.updatedAt))
            .all()
        : await query.orderBy(desc(drafts.updatedAt)).all();

    const [latestComments, userNames] = await Promise.all([
      fetchLatestCommentsMap(
        db,
        rows.map((r) => r.id),
      ),
      fetchUserNamesMap(db, rows),
    ]);

    return c.json({
      drafts: rows.map((row) => mapDraftRow(row, latestComments.get(row.id) ?? null, userNames)),
    });
  });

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

    const id = randomUUID();
    const now = new Date().toISOString();

    await db
      .insert(drafts)
      .values({
        id,
        targetType: parsed.data.targetType,
        slug: parsed.data.slug,
        title: parsed.data.title,
        payloadJson: JSON.stringify(parsed.data.payload),
        bodyMdx: parsed.data.bodyMdx,
        status: 'draft',
        authorId: user.id,
        lastEditedBy: null,
        lastEditedAt: null,
        reviewerId: null,
        lastReviewedAt: null,
        prNumber: null,
        prUrl: null,
        deletedAt: null,
        deletedBy: null,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    await recordAuditLog(db, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'draft.created',
      entityType: 'draft',
      entityId: id,
      metadata: { targetType: parsed.data.targetType, slug: parsed.data.slug },
    });

    const created = (await db.select().from(drafts).where(eq(drafts.id, id)).get())!;
    const userNames = new Map<string, string>([[user.id, user.name]]);
    return c.json({ draft: mapDraftRow(created, null, userNames) }, 201);
  });

  router.get('/:id', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const includeDeleted = c.req.query('includeDeleted') === 'true';
    const row = await db.select().from(drafts).where(eq(drafts.id, id)).get();

    if (!row || (row.deletedAt && !includeDeleted)) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    if (user.role === 'escritor' && row.authorId !== user.id) {
      return c.json({ error: 'FORBIDDEN_DRAFT', message: 'Acesso negado a este rascunho.' }, 403);
    }

    const [comments, userNames] = await Promise.all([
      fetchDraftComments(db, id),
      fetchUserNamesMap(db, [row]),
    ]);
    const latestComment = comments.length > 0 ? comments[comments.length - 1] : null;

    return c.json({
      draft: mapDraftRow(row, latestComment, userNames),
      comments,
    });
  });

  router.get('/:id/history', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const row = await db.select().from(drafts).where(eq(drafts.id, id)).get();

    if (!row) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    if (user.role === 'escritor' && row.authorId !== user.id) {
      return c.json({ error: 'FORBIDDEN_DRAFT', message: 'Acesso negado a este rascunho.' }, 403);
    }

    const [auditRows, comments, userNames] = await Promise.all([
      db
        .select({
          log: auditLogs,
          actorName: users.name,
        })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.actorId, users.id))
        .where(and(eq(auditLogs.entityType, 'draft'), eq(auditLogs.entityId, id)))
        .orderBy(desc(auditLogs.createdAt))
        .all(),
      fetchDraftComments(db, id),
      fetchUserNamesMap(db, [row]),
    ]);

    const commentsById = new Map(comments.map((comment) => [comment.id, comment]));
    const commentsByTimestamp = new Map(comments.map((comment) => [comment.createdAt, comment]));

    const events: DraftHistoryEvent[] = auditRows.map(({ log, actorName }) => {
      let metadata: Record<string, unknown> = {};
      try {
        metadata = JSON.parse(log.metadataJson) as Record<string, unknown>;
      } catch {
        metadata = {};
      }

      const event = classifyHistoryEvent(log, metadata, actorName);
      if (!event.comment) {
        if (typeof metadata.commentId === 'string') {
          event.comment = commentsById.get(metadata.commentId)?.body ?? null;
        } else if (event.kind === 'rejected') {
          event.comment = commentsByTimestamp.get(log.createdAt)?.body ?? null;
        }
      }
      return event;
    });

    const latestComment = comments.length > 0 ? comments[comments.length - 1] : null;
    return c.json({
      draft: mapDraftRow(row, latestComment, userNames),
      events,
    });
  });

  router.patch('/:id', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const row = await db.select().from(drafts).where(eq(drafts.id, id)).get();

    if (!row || row.deletedAt) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    const current = mapDraftRow(row);

    if (isWebmasterTarget(current.targetType) && user.role !== 'webmaster') {
      return c.json(
        {
          error: 'FORBIDDEN_WEBMASTER_TARGET',
          message: 'Apenas webmasters podem editar configurações estruturais do site.',
        },
        403,
      );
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
            message: 'Este rascunho está em revisão ou já foi publicado e não pode ser editado pelo autor.',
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

    const now = new Date().toISOString();
    await db
      .update(drafts)
      .set({
        slug: parsed.data.slug ?? row.slug,
        title: parsed.data.title ?? row.title,
        payloadJson:
          parsed.data.payload !== undefined ? JSON.stringify(parsed.data.payload) : row.payloadJson,
        bodyMdx: parsed.data.bodyMdx ?? row.bodyMdx,
        lastEditedBy: user.id,
        lastEditedAt: now,
        updatedAt: now,
      })
      .where(eq(drafts.id, id))
      .run();

    await recordAuditLog(db, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'draft.updated',
      entityType: 'draft',
      entityId: id,
      metadata: { fields: Object.keys(parsed.data) },
    });

    const updated = (await db.select().from(drafts).where(eq(drafts.id, id)).get())!;
    const [latestMap, userNames] = await Promise.all([
      fetchLatestCommentsMap(db, [id]),
      fetchUserNamesMap(db, [updated]),
    ]);
    return c.json({ draft: mapDraftRow(updated, latestMap.get(id) ?? null, userNames) });
  });

  router.post('/:id/status', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const row = await db.select().from(drafts).where(eq(drafts.id, id)).get();

    if (!row || row.deletedAt) {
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

    const current = mapDraftRow(row);
    const check = canTransitionStatus(user, current, parsed.data.status);
    if (!check.allowed) {
      return c.json({ error: 'FORBIDDEN_TRANSITION', message: check.reason }, 403);
    }

    const now = new Date().toISOString();
    const isReviewDecision =
      parsed.data.status === 'changes_requested' ||
      parsed.data.status === 'pr_open' ||
      parsed.data.status === 'published';

    await db
      .update(drafts)
      .set({
        status: parsed.data.status,
        reviewerId: isReviewDecision ? user.id : row.reviewerId,
        lastReviewedAt: isReviewDecision ? now : row.lastReviewedAt,
        prNumber: parsed.data.prNumber ?? row.prNumber,
        prUrl: parsed.data.prUrl ?? row.prUrl,
        updatedAt: now,
      })
      .where(eq(drafts.id, id))
      .run();

    let createdComment: ReviewComment | null = null;
    if (parsed.data.comment) {
      const commentId = randomUUID();
      await db
        .insert(reviewComments)
        .values({
          id: commentId,
          draftId: id,
          authorId: user.id,
          body: parsed.data.comment,
          createdAt: now,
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

    await recordAuditLog(db, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'draft.status_changed',
      entityType: 'draft',
      entityId: id,
      metadata: {
        from: current.status,
        to: parsed.data.status,
        hasComment: Boolean(parsed.data.comment),
        ...(parsed.data.comment ? { comment: parsed.data.comment } : {}),
        ...(parsed.data.prNumber ? { prNumber: parsed.data.prNumber } : {}),
        ...(parsed.data.prUrl ? { prUrl: parsed.data.prUrl } : {}),
      },
    });

    const updated = (await db.select().from(drafts).where(eq(drafts.id, id)).get())!;
    const [latestCommentMap, userNames] = await Promise.all([
      createdComment ? Promise.resolve(new Map<string, ReviewComment>()) : fetchLatestCommentsMap(db, [id]),
      fetchUserNamesMap(db, [updated]),
    ]);
    const latestComment = createdComment ?? latestCommentMap.get(id) ?? null;

    return c.json({
      draft: mapDraftRow(updated, latestComment, userNames),
      ...(createdComment ? { comment: createdComment } : {}),
    });
  });

  router.delete('/:id', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const row = await db.select().from(drafts).where(eq(drafts.id, id)).get();

    if (!row || row.deletedAt) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    const current = mapDraftRow(row);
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

    // Soft Delete obrigatório: registro nunca é removido fisicamente do banco
    const now = new Date().toISOString();
    await db
      .update(drafts)
      .set({
        deletedAt: now,
        deletedBy: user.id,
        updatedAt: now,
      })
      .where(eq(drafts.id, id))
      .run();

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

    return c.json({ deleted: true, softDeleted: true, id, deletedAt: now });
  });

  router.post('/:id/restore', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const row = await db.select().from(drafts).where(eq(drafts.id, id)).get();

    if (!row) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    if (!row.deletedAt) {
      return c.json(
        { error: 'DRAFT_NOT_DELETED', message: 'Este rascunho não está na lixeira.' },
        400,
      );
    }

    const current = mapDraftRow(row);
    const actions = getAvailableDraftActions(user, current);
    if (!actions.canRestoreDeleted) {
      return c.json(
        { error: 'FORBIDDEN_RESTORE', message: 'Sem permissão para restaurar este rascunho.' },
        403,
      );
    }

    const now = new Date().toISOString();
    await db
      .update(drafts)
      .set({
        deletedAt: null,
        deletedBy: null,
        updatedAt: now,
      })
      .where(eq(drafts.id, id))
      .run();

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

    const restored = (await db.select().from(drafts).where(eq(drafts.id, id)).get())!;
    const [latestMap, userNames] = await Promise.all([
      fetchLatestCommentsMap(db, [id]),
      fetchUserNamesMap(db, [restored]),
    ]);
    return c.json({ draft: mapDraftRow(restored, latestMap.get(id) ?? null, userNames) });
  });

  router.post('/:id/comments', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const row = await db.select().from(drafts).where(eq(drafts.id, id)).get();

    if (!row || row.deletedAt) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    if (user.role === 'escritor' && row.authorId !== user.id) {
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

    const commentId = randomUUID();
    const now = new Date().toISOString();

    await db
      .insert(reviewComments)
      .values({
        id: commentId,
        draftId: id,
        authorId: user.id,
        body: parsed.data.body,
        createdAt: now,
      })
      .run();

    await recordAuditLog(db, {
      actorId: user.id,
      actorEmail: user.email,
      action: 'review_comment.created',
      entityType: 'draft',
      entityId: id,
      metadata: { commentId },
    });

    const created = (await db.select().from(reviewComments).where(eq(reviewComments.id, commentId)).get())!;
    return c.json({ comment: mapCommentRow(created, user.name) }, 201);
  });

  return router;
}
