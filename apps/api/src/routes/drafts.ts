import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  CreateDraftInputSchema,
  CreateReviewCommentInputSchema,
  DraftTargetTypeSchema,
  EditorialStatusSchema,
  TransitionDraftStatusInputSchema,
  UpdateDraftInputSchema,
  isWebmasterTarget,
  type Draft,
  type DraftTargetType,
  type EditorialStatus,
  type ReviewComment,
  type User,
} from '@estudemarxismo/shared';
import { recordAuditLog, type CmsDatabase } from '../db/client.js';
import { drafts, reviewComments, type DraftRow, type ReviewCommentRow } from '../db/schema.js';
import type { AppEnv } from '../types.js';

function mapDraftRow(row: DraftRow): Draft {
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
    reviewerId: row.reviewerId,
    prNumber: row.prNumber,
    prUrl: row.prUrl,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapCommentRow(row: ReviewCommentRow): ReviewComment {
  return {
    id: row.id,
    draftId: row.draftId,
    authorId: row.authorId,
    body: row.body,
    createdAt: row.createdAt,
  };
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
      return { allowed: false, reason: 'Escritores só podem enviar os próprios rascunhos.' };
    }
    const writerCanSubmit =
      (draft.status === 'draft' || draft.status === 'changes_requested') &&
      nextStatus === 'in_review';
    if (!writerCanSubmit) {
      return {
        allowed: false,
        reason: 'Escritores só podem enviar rascunhos em edição para revisão.',
      };
    }
    return { allowed: true };
  }

  // revisor e webmaster
  const allowedByCurrent: Record<EditorialStatus, EditorialStatus[]> = {
    draft: ['in_review'],
    changes_requested: ['in_review'],
    in_review: ['changes_requested', 'pr_open', 'published'],
    pr_open: ['published', 'changes_requested'],
    published: [],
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

    const conditions: SQL[] = [];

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

    return c.json({ drafts: rows.map(mapDraftRow) });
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
        reviewerId: null,
        prNumber: null,
        prUrl: null,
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
    return c.json({ draft: mapDraftRow(created) }, 201);
  });

  router.get('/:id', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const row = await db.select().from(drafts).where(eq(drafts.id, id)).get();

    if (!row) {
      return c.json({ error: 'DRAFT_NOT_FOUND', message: 'Rascunho não encontrado.' }, 404);
    }

    if (user.role === 'escritor' && row.authorId !== user.id) {
      return c.json({ error: 'FORBIDDEN_DRAFT', message: 'Acesso negado a este rascunho.' }, 403);
    }

    const comments = await db
      .select()
      .from(reviewComments)
      .where(eq(reviewComments.draftId, id))
      .orderBy(asc(reviewComments.createdAt))
      .all();

    return c.json({
      draft: mapDraftRow(row),
      comments: comments.map(mapCommentRow),
    });
  });

  router.patch('/:id', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const row = await db.select().from(drafts).where(eq(drafts.id, id)).get();

    if (!row) {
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
    return c.json({ draft: mapDraftRow(updated) });
  });

  router.post('/:id/status', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const row = await db.select().from(drafts).where(eq(drafts.id, id)).get();

    if (!row) {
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
        prNumber: parsed.data.prNumber ?? row.prNumber,
        prUrl: parsed.data.prUrl ?? row.prUrl,
        updatedAt: now,
      })
      .where(eq(drafts.id, id))
      .run();

    if (parsed.data.comment) {
      await db
        .insert(reviewComments)
        .values({
          id: randomUUID(),
          draftId: id,
          authorId: user.id,
          body: parsed.data.comment,
          createdAt: now,
        })
        .run();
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
        ...(parsed.data.prNumber ? { prNumber: parsed.data.prNumber } : {}),
        ...(parsed.data.prUrl ? { prUrl: parsed.data.prUrl } : {}),
      },
    });

    const updated = (await db.select().from(drafts).where(eq(drafts.id, id)).get())!;
    return c.json({ draft: mapDraftRow(updated) });
  });

  router.post('/:id/comments', async (c) => {
    const user = c.get('user');
    const id = c.req.param('id');
    const row = await db.select().from(drafts).where(eq(drafts.id, id)).get();

    if (!row) {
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
    return c.json({ comment: mapCommentRow(created) }, 201);
  });

  return router;
}
