import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import {
  authors,
  contentItems,
  contributors,
  sources,
  users,
} from '../src/db/schema.js';
import {
  resolveOrCreateAuthorId,
  resolveOrCreateContributorId,
  resolveOrCreateSourceId,
  resolveOrCreateTargetContentItem,
} from '../src/services/content-repository.js';

const WEBMASTER_EMAIL = 'webmaster@estudemarxismo.com.br';

function createTestDb() {
  return createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER_EMAIL,
    initialWebmasterName: 'Pedro Webmaster',
  });
}

function createDevApp() {
  const { db, close } = createTestDb();
  const app = createApp({ db, nodeEnv: 'development', devAuthEmail: WEBMASTER_EMAIL });
  return { app, db, close };
}

async function postDraft(
  app: ReturnType<typeof createDevApp>['app'],
  body: Record<string, unknown>,
): Promise<Response> {
  return app.request('/api/drafts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

async function postStatus(
  app: ReturnType<typeof createDevApp>['app'],
  id: string,
  status: string,
): Promise<Response> {
  return app.request(`/api/drafts/${id}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
}

describe('Etapa 0.5 (#40) — resolveOrCreate* idempotente e revision_number livre de race', () => {
  it('(a) chamar o mesmo resolver 2x sequencialmente → mesmo id e 1 única linha', async () => {
    const { db, close } = createTestDb();
    try {
      const now = new Date().toISOString();
      const wm = (await db.select().from(users).where(eq(users.email, WEBMASTER_EMAIL)).get())!;

      // Baseline (a tabela de fontes já vem semeada: editorial-proprio + mia)
      const sourcesBefore = (await db.select().from(sources).all()).length;

      const author1 = await resolveOrCreateAuthorId(db, { nome: 'Karl Marx', slug: 'karl-marx' }, now);
      const author2 = await resolveOrCreateAuthorId(db, { nome: 'Karl Marx', slug: 'karl-marx' }, now);
      expect(author1).toBe(author2);
      expect((await db.select().from(authors).where(eq(authors.slug, 'karl-marx')).all())).toHaveLength(1);

      const contributor1 = await resolveOrCreateContributorId(db, 'Friedrich Engels', now);
      const contributor2 = await resolveOrCreateContributorId(db, 'Friedrich Engels', now);
      expect(contributor1).toBe(contributor2);
      expect(
        (await db.select().from(contributors).where(eq(contributors.slug, 'friedrich-engels')).all()),
      ).toHaveLength(1);

      const source1 = await resolveOrCreateSourceId(db, 'Fonte Idempotente', now);
      const source2 = await resolveOrCreateSourceId(db, 'Fonte Idempotente', now);
      expect(source1).toBe(source2);
      expect((await db.select().from(sources).all()).length).toBe(sourcesBefore + 1);

      const target1 = await resolveOrCreateTargetContentItem(
        db,
        'luta-de-classes',
        'glossario',
        'pt-br',
        wm.id,
        now,
      );
      const target2 = await resolveOrCreateTargetContentItem(
        db,
        'luta-de-classes',
        'glossario',
        'pt-br',
        wm.id,
        now,
      );
      expect(target1).toBe(target2);
      expect(
        (await db.select().from(contentItems).where(eq(contentItems.slug, 'luta-de-classes')).all()),
      ).toHaveLength(1);
    } finally {
      close();
    }
  });

  it('(b) resolver sobre registro pré-existente não faz throw e devolve o existente; soft-deleted não bloqueia', async () => {
    const { db, close } = createTestDb();
    try {
      const now = new Date().toISOString();

      // Autor já existente (INSERT direto, como faria um backfill/seeder).
      await db
        .insert(authors)
        .values({
          id: 'autor-pre-existente',
          slug: 'karl-marx',
          name: 'Karl Marx',
          createdAt: now,
          updatedAt: now,
        })
        .run();

      const resolved = await resolveOrCreateAuthorId(db, { nome: 'Karl Marx', slug: 'karl-marx' }, now);
      expect(resolved).toBe('autor-pre-existente');
      expect((await db.select().from(authors).where(eq(authors.slug, 'karl-marx')).all())).toHaveLength(1);

      // Registro soft-deleted com o mesmo slug não é coberto pelo índice parcial
      // `WHERE deleted_at IS NULL` → o resolver cria um novo registro ativo.
      await db
        .insert(authors)
        .values({
          id: 'autor-removido',
          slug: 'jose-neves',
          name: 'José Neves',
          deletedAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      const revived = await resolveOrCreateAuthorId(db, { nome: 'José Neves', slug: 'jose-neves' }, now);
      expect(revived).not.toBe('autor-removido');
      const joseRows = await db.select().from(authors).where(eq(authors.slug, 'jose-neves')).all();
      expect(joseRows).toHaveLength(2);
      expect(joseRows.filter((r) => r.deletedAt === null)).toHaveLength(1);
    } finally {
      close();
    }
  });

  it('(c) criar 2 revisões em sequência → revisionNumbers 1 e 2 monotônicos', async () => {
    const { app, close } = createDevApp();
    try {
      const first = await postDraft(app, {
        targetType: 'textos',
        slug: 'obra-monotonica',
        title: 'Obra Monotônica',
        bodyMdx: '',
      });
      expect(first.status).toBe(201);
      const draft1 = ((await first.json()) as { draft: Draft }).draft;
      expect(draft1.revisionNumber).toBe(1);

      // Decisão #1 (1 revisão aberta por conteúdo): arquiva antes de abrir a 2ª.
      expect((await postStatus(app, draft1.id, 'archived')).status).toBe(200);

      const second = await postDraft(app, {
        targetType: 'textos',
        slug: 'obra-monotonica',
        title: 'Obra Monotônica (revisão 2)',
        bodyMdx: '',
      });
      expect(second.status).toBe(201);
      const draft2 = ((await second.json()) as { draft: Draft }).draft;
      expect(draft2.revisionNumber).toBe(2);
      expect(draft2.revisionNumber ?? 0).toBeGreaterThan(draft1.revisionNumber ?? 0);
    } finally {
      close();
    }
  });

  it('(d) concorrência: Promise.all de 2 requests resolve o mesmo autor/fonte sem 500 e sem duplicatas', async () => {
    // Nota: node:sqlite é SÍNCRONO e o app usa uma única conexão compartilhada,
    // então as escritas serializam no event loop. O que este teste prova é a
    // IDEMPOTÊNCIA sob requisições concorrentes (Promise.all): nenhum erro de
    // UNIQUE constraint e uma única linha por slug.
    const { db, app, close } = createDevApp();
    try {
      const payload = {
        autores: [{ nome: 'Karl Marx', slug: 'karl-marx' }],
        fonte_nome: 'Fonte Concorrente',
      };
      const [resA, resB] = await Promise.all([
        postDraft(app, {
          targetType: 'textos',
          slug: 'concorrente-a',
          title: 'Concorrente A',
          bodyMdx: '',
          payload,
        }),
        postDraft(app, {
          targetType: 'textos',
          slug: 'concorrente-b',
          title: 'Concorrente B',
          bodyMdx: '',
          payload,
        }),
      ]);

      expect(resA.status).toBe(201);
      expect(resB.status).toBe(201);

      expect((await db.select().from(authors).where(eq(authors.slug, 'karl-marx')).all())).toHaveLength(1);
      expect(
        (await db.select().from(sources).where(eq(sources.slug, 'fonte-concorrente')).all()),
      ).toHaveLength(1);
    } finally {
      close();
    }
  });
});
