import { eq, inArray } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase, withTransaction, type CmsDatabase } from '../src/db/client.js';
import {
  auditLogs,
  authors,
  contentItems,
  contentRevisions,
  contributors,
  editorialReviews,
  publishRequests,
  revisionAuthors,
  revisionContributors,
  revisionEvents,
  revisionTextDetails,
  sources,
} from '../src/db/schema.js';
import { TEST_EMAILS, makeAuthor } from './factories/index.js';

const WEBMASTER_EMAIL = TEST_EMAILS.webmaster;

function createTestDb() {
  return createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER_EMAIL,
    initialWebmasterName: 'Pedro Webmaster',
  });
}

/**
 * Envolve o `db` real em um proxy capaz de injetar uma falha na N-ésima chamada a
 * `db.insert(...)` — usada para provar o ROLLBACK no meio de um fluxo multi-escrita.
 * Fora do alvo armado, todas as chamadas são repassadas intactas.
 */
function createInjectableDb(real: CmsDatabase) {
  let failOnInsert = Number.POSITIVE_INFINITY;
  let insertCount = 0;

  const proxy = new Proxy(real, {
    get(target, prop, receiver) {
      if (prop === 'insert') {
        return (...args: unknown[]) => {
          insertCount += 1;
          if (insertCount === failOnInsert) {
            throw new Error(`INJECTED_INSERT_FAILURE#${insertCount}`);
          }
          const original = Reflect.get(target, 'insert', target) as (...a: unknown[]) => unknown;
          return original.apply(target, args);
        };
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  }) as CmsDatabase;

  return {
    db: proxy,
    arm: (failOnInsertNumber: number) => {
      insertCount = 0;
      failOnInsert = failOnInsertNumber;
    },
    disarm: () => {
      failOnInsert = Number.POSITIVE_INFINITY;
    },
    count: () => insertCount,
  };
}

async function countRows(
  db: CmsDatabase,
  table:
    | typeof contentItems
    | typeof contentRevisions
    | typeof authors
    | typeof contributors
    | typeof sources
    | typeof revisionAuthors
    | typeof revisionContributors
    | typeof revisionTextDetails
    | typeof revisionEvents
    | typeof auditLogs
    | typeof publishRequests
    | typeof editorialReviews,
): Promise<number> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (await db.select().from(table as any).all()).length;
}

describe('Etapa 0.3 (#38) — withTransaction: helper, aninhamento e isolamento', () => {
  it('(a) uso aninhado participa da transação externa; erro no meio → ROLLBACK total e conexão reutilizável', async () => {
    const { db, close } = createTestDb();
    try {
      await expect(
        withTransaction(db, async () => {
          await db
            .insert(authors)
            .values(makeAuthor({ id: 'autor-externo', slug: 'autor-externo', name: 'Externo' }))
            .run();

          // Aninhado: NÃO abre um segundo BEGIN (não lança "cannot start a transaction
          // within a transaction") e participa da transação externa.
          await withTransaction(db, async () => {
            await db
              .insert(authors)
              .values(makeAuthor({ id: 'autor-interno', slug: 'autor-interno', name: 'Interno' }))
              .run();
          });

          throw new Error('falha simulada após escritas aninhadas');
        }),
      ).rejects.toThrow('falha simulada após escritas aninhadas');

      // Nada permaneceu: nem a escrita externa nem a aninhada.
      expect(
        await db
          .select()
          .from(authors)
          .where(inArray(authors.id, ['autor-externo', 'autor-interno']))
          .all(),
      ).toHaveLength(0);

      // A conexão continua utilizável após o ROLLBACK.
      await withTransaction(db, async () => {
        await db
          .insert(authors)
          .values(makeAuthor({ id: 'autor-pos-rollback', slug: 'autor-pos-rollback', name: 'Depois' }))
          .run();
      });
      expect(
        (await db.select().from(authors).where(eq(authors.id, 'autor-pos-rollback')).all()),
      ).toHaveLength(1);
    } finally {
      close();
    }
  });

  it('(b) transações concorrentes de limites distintos NÃO compartilham o mesmo BEGIN (AsyncLocalStorage)', async () => {
    const { db, close } = createTestDb();
    try {
      // A primeira transação abre o BEGIN, insere e SÓ DEPOIS falha. A segunda é
      // enfileirada e roda no próprio contexto assíncrono. Se o isolamento por
      // AsyncLocalStorage não existisse (contador global), a 2ª "entraria" na 1ª e
      // sofreria o ROLLBACK alheio — o teste falharia.
      const failing = withTransaction(db, async () => {
        await db
          .insert(authors)
          .values(makeAuthor({ id: 'autor-aborta', slug: 'autor-aborta', name: 'Aborta' }))
          .run();
        await new Promise((resolve) => setTimeout(resolve, 25));
        throw new Error('rollback da transação A');
      }).catch((error: unknown) => error);

      const succeeding = withTransaction(db, async () => {
        await db
          .insert(authors)
          .values(makeAuthor({ id: 'autor-sobrevive', slug: 'autor-sobrevive', name: 'Sobrevive' }))
          .run();
      });

      const [failureResult] = await Promise.all([failing, succeeding]);
      expect(failureResult).toBeInstanceOf(Error);
      expect((failureResult as Error).message).toBe('rollback da transação A');

      expect(
        (await db.select().from(authors).where(eq(authors.id, 'autor-sobrevive')).all()),
      ).toHaveLength(1);
      expect(
        (await db.select().from(authors).where(eq(authors.id, 'autor-aborta')).all()),
      ).toHaveLength(0);
    } finally {
      close();
    }
  });
});

describe('Etapa 0.3 (#38) — rollback em fluxos HTTP reais', () => {
  it('(c) falha no meio de POST /api/drafts (draft com filhos) → 500 e ZERO linhas parciais', async () => {
    const { db, close } = createTestDb();
    const injectable = createInjectableDb(db);
    const app = createApp({ db: injectable.db, nodeEnv: 'development', devAuthEmail: WEBMASTER_EMAIL });

    try {
      const baseline = {
        contentItems: await countRows(db, contentItems),
        contentRevisions: await countRows(db, contentRevisions),
        authors: await countRows(db, authors),
        contributors: await countRows(db, contributors),
        sources: await countRows(db, sources),
        revisionAuthors: await countRows(db, revisionAuthors),
        revisionContributors: await countRows(db, revisionContributors),
        revisionTextDetails: await countRows(db, revisionTextDetails),
        revisionEvents: await countRows(db, revisionEvents),
        auditLogs: await countRows(db, auditLogs),
      };

      // 8ª escrita do fluxo = `revision_text_details` (após content_item, fonte,
      // revisão, autor, revision_authors, contribuidor e revision_contributors).
      injectable.arm(8);

      const res = await app.request('/api/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'textos',
          slug: 'rollback-com-filhos',
          title: 'Rollback com filhos',
          bodyMdx: 'Corpo do texto.',
          payload: {
            autores: [{ nome: 'Karl Marx', slug: 'karl-marx' }],
            tradutores: ['Friedrich Engels'],
            categoria_principal: 'materialismo-historico',
            fonte_nome: 'Fonte Rollback',
            revisao_direitos_autorais: true,
          },
        }),
      });

      expect(res.status).toBe(500);
      expect(injectable.count()).toBeGreaterThanOrEqual(8);

      // Nenhuma escrita parcial permaneceu — todas as tabelas voltaram ao baseline.
      expect(await countRows(db, contentItems)).toBe(baseline.contentItems);
      expect(await countRows(db, contentRevisions)).toBe(baseline.contentRevisions);
      expect(await countRows(db, authors)).toBe(baseline.authors);
      expect(await countRows(db, contributors)).toBe(baseline.contributors);
      expect(await countRows(db, sources)).toBe(baseline.sources);
      expect(await countRows(db, revisionAuthors)).toBe(baseline.revisionAuthors);
      expect(await countRows(db, revisionContributors)).toBe(baseline.revisionContributors);
      expect(await countRows(db, revisionTextDetails)).toBe(baseline.revisionTextDetails);
      expect(await countRows(db, revisionEvents)).toBe(baseline.revisionEvents);
      // audit_logs é a ÚNICA exceção deliberada: o error boundary (Fase 4.6 / #56)
      // registra `system.unhandled_error` — exatamente UMA linha nova descrevendo a
      // falha do request. Não é escrita parcial do fluxo de criação: todas as
      // tabelas de negócio acima voltaram ao baseline.
      expect(await countRows(db, auditLogs)).toBe(baseline.auditLogs + 1);
      const boundaryAudits = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.action, 'system.unhandled_error'))
        .all();
      expect(boundaryAudits).toHaveLength(1);

      // O mesmo request, sem a falha injetada, funciona (conexão/utilização intactas).
      injectable.disarm();
      const okRes = await app.request('/api/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'textos',
          slug: 'rollback-com-filhos',
          title: 'Rollback com filhos',
          bodyMdx: 'Corpo do texto.',
          payload: {
            autores: [{ nome: 'Karl Marx', slug: 'karl-marx' }],
            tradutores: ['Friedrich Engels'],
            categoria_principal: 'materialismo-historico',
            fonte_nome: 'Fonte Rollback',
            revisao_direitos_autorais: true,
          },
        }),
      });
      expect(okRes.status).toBe(201);
      expect(await countRows(db, contentRevisions)).toBe(baseline.contentRevisions + 1);
    } finally {
      close();
    }
  });

  it('(d) falha na gravação de publish_requests → 500, status não muda e nenhuma linha parcial', async () => {
    const { db, close } = createTestDb();
    const injectable = createInjectableDb(db);

    const siteRepo = {
      baseBranch: 'main',
      commitAndPushBranch: vi.fn().mockResolvedValue({
        commitSha: 'a'.repeat(40),
        branchName: 'editorial/glossario-rollback-publish',
      }),
    };
    const githubClient = {
      getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
      createPullRequest: vi.fn().mockResolvedValue({
        number: 101,
        url: 'https://github.com/estudemarxismo/site/pull/101',
        state: 'open',
      }),
      getPullRequest: vi.fn(),
    };

    const app = createApp({
      db: injectable.db,
      nodeEnv: 'development',
      devAuthEmail: WEBMASTER_EMAIL,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      siteRepo: siteRepo as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      githubClient: githubClient as any,
    });

    try {
      const createRes = await app.request('/api/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'glossario',
          slug: 'rollback-publish',
          title: 'Rollback publish',
          bodyMdx: 'Definição em MDX.',
          payload: {
            termo: 'Rollback',
            definicao_curta: 'Conceito usado no teste de atomicidade.',
            categoria_principal: 'economia-politica',
            status: 'publicado',
            licenca: 'CC BY-SA 4.0',
            fonte_nome: 'Redação Estude Marxismo',
            revisao_direitos_autorais: true,
          },
        }),
      });
      expect(createRes.status).toBe(201);
      const { draft } = (await createRes.json()) as { draft: Draft };

      const reviewRes = await app.request(`/api/drafts/${draft.id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'in_review' }),
      });
      expect(reviewRes.status).toBe(200);

      const publishRequestsBefore = await countRows(db, publishRequests);
      const editorialReviewsBefore = await countRows(db, editorialReviews);
      const revisionEventsBefore = await countRows(db, revisionEvents);

      // No fluxo de publish a 1ª escrita é `editorial_reviews` e a 2ª é
      // `publish_requests` — a falha injetada derruba a transação inteira.
      injectable.arm(2);

      const publishRes = await app.request(`/api/drafts/${draft.id}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // ADR-0010a — o publish exige a versão da revisão carregada (`expectedVersion`).
        body: JSON.stringify({ expectedVersion: 1 }),
      });

      expect(publishRes.status).toBe(500);
      // As chamadas externas (Git/GitHub) rodaram FORA da transação — o commit já foi
      // criado; o que se prova aqui é que o BANCO não ficou parcialmente alterado.
      expect(siteRepo.commitAndPushBranch).toHaveBeenCalledOnce();
      expect(githubClient.createPullRequest).toHaveBeenCalledOnce();

      expect(await countRows(db, publishRequests)).toBe(publishRequestsBefore);
      expect(await countRows(db, editorialReviews)).toBe(editorialReviewsBefore);
      expect(await countRows(db, revisionEvents)).toBe(revisionEventsBefore);

      const revisionRow = (
        await db.select().from(contentRevisions).where(eq(contentRevisions.id, draft.id)).all()
      )[0];
      expect(revisionRow.workflowStatus).toBe('in_review');

      const itemRow = (
        await db
          .select()
          .from(contentItems)
          .where(eq(contentItems.id, draft.contentItemId!))
          .all()
      )[0];
      expect(itemRow.gitRelativePath).toBeNull();
    } finally {
      close();
    }
  });
});
