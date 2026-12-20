import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { DraftDiffSchema, type Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { contentItems, contentRevisions, publishRequests, users } from '../src/db/schema.js';
import { makeContentRevision } from './factories/index.js';

const WEBMASTER = 'webmaster@estudemarxismo.test';
const ESCRITOR = 'escritor@estudemarxismo.test';
const ESCRITOR2 = 'escritor2@estudemarxismo.test';
const REVISOR = 'revisor@estudemarxismo.test';

interface Harness {
  db: ReturnType<typeof createDatabase>['db'];
  close: () => void;
  req: (
    asEmail: string | null,
    path: string,
    init?: { method?: string; body?: unknown },
  ) => Promise<Response>;
}

function setupApp(): Harness {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });
  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token.toLowerCase()}` }),
  });

  async function req(
    asEmail: string | null,
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<Response> {
    return app.request(path, {
      method: init.method ?? 'GET',
      headers: {
        ...(asEmail ? { 'Cf-Access-Jwt-Assertion': asEmail } : {}),
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  }

  return { db, close, req };
}

async function seedUsers(h: Harness): Promise<void> {
  for (const payload of [
    { email: ESCRITOR, name: 'Escritor Um', role: 'escritor' },
    { email: ESCRITOR2, name: 'Escritor Dois', role: 'escritor' },
    { email: REVISOR, name: 'Revisor Chefe', role: 'revisor' },
  ]) {
    const res = await h.req(WEBMASTER, '/api/users', { method: 'POST', body: payload });
    expect(res.status).toBe(201);
  }
}

async function createDraft(h: Harness, slug = 'revisao-editorial'): Promise<Draft> {
  const res = await h.req(ESCRITOR, '/api/drafts', {
    method: 'POST',
    body: {
      targetType: 'textos',
      slug,
      title: 'Título do rascunho',
      payload: { categoria: 'materialismo-historico' },
      bodyMdx: '## Intro\nlinha mantida\nlinha nova',
    },
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { draft: Draft }).draft;
}

describe('Issue #15 — revisão editorial: comentários, diff e status de CI (backend)', () => {
  it('cria, lista e resolve comentários internos, com auditoria e thread', async () => {
    const h = setupApp();
    try {
      await seedUsers(h);
      const draft = await createDraft(h);

      // Escritor envia para revisão (para o revisor poder comentar/decidir).
      expect(
        (
          await h.req(ESCRITOR, `/api/drafts/${draft.id}/status`, {
            method: 'POST',
            body: { status: 'in_review' },
          })
        ).status,
      ).toBe(200);

      // Revisor comenta.
      const created = await h.req(REVISOR, `/api/drafts/${draft.id}/comments`, {
        method: 'POST',
        body: { body: 'Falta a referência da edição.', fieldPath: 'bodyMdx' },
      });
      expect(created.status).toBe(201);
      const comment = ((await created.json()) as { comment: Record<string, unknown> }).comment;
      expect(comment.body).toBe('Falta a referência da edição.');
      expect(comment.authorName).toBe('Revisor Chefe');
      expect(comment.fieldPath).toBe('bodyMdx');
      expect(comment.resolvedAt).toBeNull();
      const commentId = comment.id as string;

      // Resposta na thread (parentCommentId válido).
      const reply = await h.req(ESCRITOR, `/api/drafts/${draft.id}/comments`, {
        method: 'POST',
        body: { body: 'Adicionei a referência.', parentCommentId: commentId },
      });
      expect(reply.status).toBe(201);
      expect(
        ((await reply.json()) as { comment: { parentCommentId: string } }).comment.parentCommentId,
      ).toBe(commentId);

      // Resposta com pai inexistente → 400.
      expect(
        (
          await h.req(ESCRITOR, `/api/drafts/${draft.id}/comments`, {
            method: 'POST',
            body: { body: 'x', parentCommentId: 'nao-existe' },
          })
        ).status,
      ).toBe(400);

      // Escritor não autor não resolve (403).
      expect(
        (
          await h.req(ESCRITOR2, `/api/drafts/${draft.id}/comments/${commentId}/resolve`, {
            method: 'POST',
          })
        ).status,
      ).toBe(403);

      // Revisor resolve.
      const resolved = await h.req(
        REVISOR,
        `/api/drafts/${draft.id}/comments/${commentId}/resolve`,
        { method: 'POST' },
      );
      expect(resolved.status).toBe(200);
      const resolvedComment = ((await resolved.json()) as {
        comment: { resolvedAt: string | null; resolvedByName: string | null };
      }).comment;
      expect(resolvedComment.resolvedAt).toBeTruthy();
      expect(resolvedComment.resolvedByName).toBe('Revisor Chefe');

      // Idempotente: resolver de novo devolve o mesmo estado.
      const again = await h.req(
        REVISOR,
        `/api/drafts/${draft.id}/comments/${commentId}/resolve`,
        { method: 'POST' },
      );
      expect(again.status).toBe(200);
      expect(
        ((await again.json()) as { comment: { resolvedAt: string } }).comment.resolvedAt,
      ).toBe(resolvedComment.resolvedAt);

      // GET detalhe lista a thread com o estado de resolução.
      const detail = await h.req(ESCRITOR, `/api/drafts/${draft.id}`);
      const detailData = (await detail.json()) as {
        comments: { id: string; resolvedAt: string | null; parentCommentId: string | null }[];
      };
      expect(detailData.comments).toHaveLength(2);
      const listed = detailData.comments.find((c) => c.id === commentId);
      expect(listed?.resolvedAt).toBeTruthy();

      // Auditoria registrada.
      const audit = await h.req(
        WEBMASTER,
        `/api/audit-logs?entityType=draft&entityId=${draft.id}`,
      );
      const actions = ((await audit.json()) as { logs: { action: string }[] }).logs.map(
        (l) => l.action,
      );
      expect(actions).toContain('review_comment.created');
      expect(actions).toContain('review_comment.resolved');
    } finally {
      h.close();
    }
  });

  it('compute diff campo-a-campo + texto contra a versão publicada (main)', async () => {
    const h = setupApp();
    try {
      await seedUsers(h);
      const draft = await createDraft(h, 'diff-vs-main');

      const revision = (
        await h.db
          .select()
          .from(contentRevisions)
          .where(eq(contentRevisions.id, draft.id))
          .get()
      )!;
      const escritor = (await h.db.select().from(users).where(eq(users.email, ESCRITOR)).get())!;

      // Base publicada (espelho de main) para o MESMO item, com título/corpo distintos.
      const baseId = 'base-rev-000001';
      await h.db
        .insert(contentRevisions)
        .values(
          makeContentRevision({
            id: baseId,
            contentItemId: revision.contentItemId,
            createdBy: escritor.id,
            categoryId: revision.categoryId,
            sourceId: revision.sourceId,
            revisionNumber: 2,
            workflowStatus: 'published',
            version: 1,
            title: 'Título publicado',
            summary: 'Resumo publicado',
            bodyMdx: '## Intro\nlinha mantida\nlinha removida',
          }),
        )
        .run();
      await h.db
        .update(contentItems)
        .set({ publishedRevisionId: baseId, lifecycleStatus: 'publicado' })
        .where(eq(contentItems.id, revision.contentItemId))
        .run();

      const res = await h.req(ESCRITOR, `/api/drafts/${draft.id}/diff`);
      expect(res.status).toBe(200);
      const diff = (await res.json()) as {
        hasBase: boolean;
        baseRevisionId: string | null;
        fields: { field: string; before: unknown; after: unknown; changed: boolean }[];
        lines: { type: string; text: string }[];
        summary: { fieldsChanged: number; linesAdded: number; linesRemoved: number };
      };
      expect(diff.hasBase).toBe(true);
      expect(diff.baseRevisionId).toBe(baseId);
      // O payload do endpoint obedece ao `DraftDiffSchema` publicado (Issue #15-follow).
      expect(DraftDiffSchema.safeParse(diff).success).toBe(true);

      const title = diff.fields.find((f) => f.field === 'title')!;
      expect(title.changed).toBe(true);
      expect(title.before).toBe('Título publicado');
      expect(title.after).toBe('Título do rascunho');

      // Diff de texto: a linha "linha removida" sumiu e "linha nova" entrou.
      const removed = diff.lines.filter((l) => l.type === 'removed').map((l) => l.text);
      const added = diff.lines.filter((l) => l.type === 'added').map((l) => l.text);
      expect(removed).toContain('linha removida');
      expect(added).toContain('linha nova');
      expect(diff.summary.linesAdded).toBeGreaterThan(0);
      expect(diff.summary.linesRemoved).toBeGreaterThan(0);

      // Rascunho sem versão publicada → hasBase=false e tudo adicionado.
      const fresh = await createDraft(h, 'sem-base-publicada');
      const freshDiff = (await (
        await h.req(ESCRITOR, `/api/drafts/${fresh.id}/diff`)
      ).json()) as {
        hasBase: boolean;
        baseRevisionId: string | null;
        lines: { type: string }[];
      };
      expect(freshDiff.hasBase).toBe(false);
      expect(freshDiff.baseRevisionId).toBeNull();
      expect(freshDiff.lines.every((l) => l.type === 'added')).toBe(true);
    } finally {
      h.close();
    }
  });

  it('expõe prStatus/ciStatus do PR no Draft hidratado', async () => {
    const h = setupApp();
    try {
      await seedUsers(h);
      const draft = await createDraft(h, 'status-ci');

      const revisor = (await h.db.select().from(users).where(eq(users.email, REVISOR)).get())!;
      await h.db
        .insert(publishRequests)
        .values({
          id: 'pr-req-000001',
          scope: 'content',
          contentRevisionId: draft.id,
          pageRevisionId: null,
          requestedBy: revisor.id,
          branchName: `editorial/textos-${draft.slug}`,
          commitSha: null,
          prNumber: 77,
          prUrl: 'https://github.com/estudemarxismo/site/pull/77',
          prStatus: 'open',
          ciStatus: 'failure',
          errorMessage: null,
          mergedAt: null,
          createdAt: '2026-12-19T00:00:00.000Z',
          updatedAt: '2026-12-19T00:00:00.000Z',
        })
        .run();

      const detail = await h.req(ESCRITOR, `/api/drafts/${draft.id}`);
      const hydrated = ((await detail.json()) as { draft: Record<string, unknown> }).draft;
      expect(hydrated.prNumber).toBe(77);
      expect(hydrated.prStatus).toBe('open');
      expect(hydrated.ciStatus).toBe('failure');
    } finally {
      h.close();
    }
  });
});
