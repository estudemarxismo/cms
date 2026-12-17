import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import type { AuditLog, Draft, User } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { contentRevisions } from '../src/db/schema.js';
import { parsePagination } from '../src/http/pagination.js';

function createMockAuthApp() {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: 'webmaster@estudemarxismo.test',
    initialWebmasterName: 'Webmaster',
  });

  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({
      email: token.toLowerCase(),
      sub: `sub-${token.toLowerCase()}`,
    }),
  });

  async function req(
    path: string,
    asEmail: string,
    init: { method?: string; body?: unknown } = {},
  ) {
    return app.request(path, {
      method: init.method ?? 'GET',
      headers: {
        'Cf-Access-Jwt-Assertion': asEmail,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  }

  return { app, db, close, req };
}

describe('Fase 1.2 — SQLite/Drizzle: usuários, rascunhos, revisões e auditoria', () => {
  it('gerencia ciclo completo editorial (escritor -> revisor -> publicado) com isolamento e trilha de auditoria', async () => {
    const { close, req } = createMockAuthApp();
    try {
      // 1. Webmaster cria escritor1, escritor2 e revisor
      for (const payload of [
        { email: 'escritor1@estudemarxismo.test', name: 'Escritor Um', role: 'escritor' },
        { email: 'escritor2@estudemarxismo.test', name: 'Escritor Dois', role: 'escritor' },
        { email: 'revisor@estudemarxismo.test', name: 'Revisor Chefe', role: 'revisor' },
      ]) {
        const res = await req('/api/users', 'webmaster@estudemarxismo.test', {
          method: 'POST',
          body: payload,
        });
        expect(res.status).toBe(201);
      }

      // Escritor não acessa gestão de usuários nem auditoria
      expect((await req('/api/users', 'escritor1@estudemarxismo.test')).status).toBe(403);
      expect((await req('/api/audit-logs', 'escritor1@estudemarxismo.test')).status).toBe(403);

      // Escritor não pode criar rascunho de estrutura do Webmaster (header/footer)
      const forbiddenHeader = await req('/api/drafts', 'escritor1@estudemarxismo.test', {
        method: 'POST',
        body: {
          targetType: 'header',
          slug: 'site-header',
          title: 'Cabeçalho Principal',
        },
      });
      expect(forbiddenHeader.status).toBe(403);

      // 2. Escritor 1 cria rascunho de texto clássico
      const createDraftRes = await req('/api/drafts', 'escritor1@estudemarxismo.test', {
        method: 'POST',
        body: {
          targetType: 'textos',
          slug: 'manifesto-comunista-notas',
          title: 'Notas ao Manifesto Comunista',
          payload: { categoria: 'materialismo-historico', nivel: 'iniciante' },
          bodyMdx: '## Introdução\nTexto inicial.',
        },
      });
      expect(createDraftRes.status).toBe(201);
      const { draft } = (await createDraftRes.json()) as { draft: Draft };
      expect(draft.status).toBe('draft');

      // Escritor 2 não enxerga nem edita rascunho do Escritor 1
      const listE2 = (await (
        await req('/api/drafts', 'escritor2@estudemarxismo.test')
      ).json()) as { drafts: Draft[] };
      expect(listE2.drafts).toHaveLength(0);
      expect(
        (await req(`/api/drafts/${draft.id}`, 'escritor2@estudemarxismo.test')).status,
      ).toBe(403);

      // Escritor 1 não pode publicar direto (403)
      const directPublish = await req(
        `/api/drafts/${draft.id}/status`,
        'escritor1@estudemarxismo.test',
        { method: 'POST', body: { status: 'published' } },
      );
      expect(directPublish.status).toBe(403);

      // Escritor 1 envia para revisão
      const submitRes = await req(
        `/api/drafts/${draft.id}/status`,
        'escritor1@estudemarxismo.test',
        { method: 'POST', body: { status: 'in_review' } },
      );
      expect(submitRes.status).toBe(200);

      // Enquanto está in_review, escritor 1 fica bloqueado de editar (409)
      const lockedEdit = await req(`/api/drafts/${draft.id}`, 'escritor1@estudemarxismo.test', {
        method: 'PATCH',
        body: { title: 'Tentativa bloqueada' },
      });
      expect(lockedEdit.status).toBe(409);

      // 3. Revisor vê fila, solicita ajustes com comentário
      const reqChanges = await req(
        `/api/drafts/${draft.id}/status`,
        'revisor@estudemarxismo.test',
        {
          method: 'POST',
          body: {
            status: 'changes_requested',
            comment: 'Falta incluir referência da edição Marxists.org.',
          },
        },
      );
      expect(reqChanges.status).toBe(200);
      const reqChangesData = (await reqChanges.json()) as {
        draft: Draft;
        comment?: { body: string; authorName?: string };
      };
      expect(reqChangesData.draft.status).toBe('changes_requested');
      expect(reqChangesData.draft.latestReviewComment?.body).toContain('Marxists.org');
      expect(reqChangesData.draft.latestReviewComment?.authorName).toBe('Revisor Chefe');
      expect(reqChangesData.comment?.authorName).toBe('Revisor Chefe');

      // Listagem do Escritor 1 já traz o motivo da recusa em latestReviewComment (Issue #23)
      const listE1 = (await (
        await req('/api/drafts', 'escritor1@estudemarxismo.test')
      ).json()) as { drafts: Draft[] };
      expect(listE1.drafts[0].latestReviewComment?.body).toContain('Marxists.org');
      expect(listE1.drafts[0].latestReviewComment?.authorName).toBe('Revisor Chefe');

      // Escritor 1 lê comentário, ajusta e reenvia
      const detailRes = await req(`/api/drafts/${draft.id}`, 'escritor1@estudemarxismo.test');
      const detail = (await detailRes.json()) as {
        draft: Draft;
        comments: { body: string; authorName?: string }[];
      };
      expect(detail.comments).toHaveLength(1);
      expect(detail.comments[0].body).toContain('Marxists.org');
      expect(detail.comments[0].authorName).toBe('Revisor Chefe');

      expect(
        (
          await req(`/api/drafts/${draft.id}`, 'escritor1@estudemarxismo.test', {
            method: 'PATCH',
            body: { bodyMdx: '## Introdução\nTexto revisado com referência.' },
          })
        ).status,
      ).toBe(200);

      expect(
        (
          await req(`/api/drafts/${draft.id}/status`, 'escritor1@estudemarxismo.test', {
            method: 'POST',
            body: { status: 'in_review' },
          })
        ).status,
      ).toBe(200);

      // 4. Revisor abre PR e depois marca publicado
      const prOpen = await req(`/api/drafts/${draft.id}/status`, 'revisor@estudemarxismo.test', {
        method: 'POST',
        body: {
          status: 'pr_open',
          prNumber: 42,
          prUrl: 'https://github.com/estudemarxismo/site/pull/42',
        },
      });
      expect(prOpen.status).toBe(200);
      const prDraft = ((await prOpen.json()) as { draft: Draft }).draft;
      expect(prDraft.prNumber).toBe(42);
      expect(prDraft.prUrl).toBe('https://github.com/estudemarxismo/site/pull/42');

      const published = await req(
        `/api/drafts/${draft.id}/status`,
        'revisor@estudemarxismo.test',
        { method: 'POST', body: { status: 'published' } },
      );
      expect(published.status).toBe(200);

      // 5. Trilha de auditoria registra todas as transições e GET /api/drafts/:id/history retorna linha do tempo (#27)
      const auditRes = await req(
        `/api/audit-logs?entityType=draft&entityId=${draft.id}`,
        'webmaster@estudemarxismo.test',
      );
      expect(auditRes.status).toBe(200);
      const { logs } = (await auditRes.json()) as { logs: AuditLog[] };
      const actions = logs.map((l) => l.action);
      expect(actions).toContain('draft.created');
      expect(actions).toContain('draft.updated');
      expect(actions.filter((a) => a === 'draft.status_changed')).toHaveLength(5);

      // Listagem inclui criador, último editor e último revisor resolvidos por nome.
      // O rascunho já está `published`, então precisa de filtro explícito —
      // a listagem default só devolve status ATIVOS.
      const enrichedList = (await (
        await req('/api/drafts?status=published', 'revisor@estudemarxismo.test')
      ).json()) as { drafts: Draft[] };
      const enriched = enrichedList.drafts.find((item) => item.id === draft.id)!;
      expect(enriched.authorName).toBe('Escritor Um');
      expect(enriched.lastEditorName).toBe('Escritor Um');
      expect(enriched.lastEditedAt).toBeTruthy();
      expect(enriched.reviewerName).toBe('Revisor Chefe');
      expect(enriched.lastReviewedAt).toBeTruthy();

      // Histórico em linha do tempo acessível ao autor e revisor, negado ao escritor 2
      expect(
        (await req(`/api/drafts/${draft.id}/history`, 'escritor2@estudemarxismo.test')).status,
      ).toBe(403);
      const historyRes = await req(`/api/drafts/${draft.id}/history`, 'escritor1@estudemarxismo.test');
      expect(historyRes.status).toBe(200);
      const historyJson = (await historyRes.json()) as {
        draft: Draft;
        events: { kind: string; actorName: string; comment?: string | null }[];
      };
      expect(historyJson.events.map((e) => e.kind)).toContain('created');
      expect(historyJson.events.map((e) => e.kind)).toContain('edited');
      expect(historyJson.events.map((e) => e.kind)).toContain('rejected');
      expect(historyJson.events.map((e) => e.kind)).toContain('approved');
      const rejectedEvent = historyJson.events.find((e) => e.kind === 'rejected');
      expect(rejectedEvent?.actorName).toBe('Revisor Chefe');
      expect(rejectedEvent?.comment).toContain('Marxists.org');
    } finally {
      close();
    }
  });

  it('impede webmaster de se autodesativar e restringe edições de header/footer apenas ao webmaster', async () => {
    const { close, req } = createMockAuthApp();
    try {
      const meRes = await req('/api/me', 'webmaster@estudemarxismo.test');
      const { user } = (await meRes.json()) as { user: User };

      const selfDeactivate = await req(`/api/users/${user.id}`, 'webmaster@estudemarxismo.test', {
        method: 'PATCH',
        body: { active: false },
      });
      expect(selfDeactivate.status).toBe(400);

      const footerDraftRes = await req('/api/drafts', 'webmaster@estudemarxismo.test', {
        method: 'POST',
        body: {
          targetType: 'footer',
          slug: 'site-footer',
          title: 'Rodapé Institucional',
          payload: { columns: ['Estudar', 'Explorar', 'Projeto'] },
        },
      });
      expect(footerDraftRes.status).toBe(201);
    } finally {
      close();
    }
  });

  it('permite arquivar, restaurar e excluir rascunhos conforme papel/status (Issue #22) com auditoria', async () => {
    const { close, req } = createMockAuthApp();
    try {
      for (const payload of [
        { email: 'e1@estudemarxismo.test', name: 'Escritor Um', role: 'escritor' },
        { email: 'e2@estudemarxismo.test', name: 'Escritor Dois', role: 'escritor' },
        { email: 'rev@estudemarxismo.test', name: 'Revisor', role: 'revisor' },
      ]) {
        expect(
          (await req('/api/users', 'webmaster@estudemarxismo.test', { method: 'POST', body: payload }))
            .status,
        ).toBe(201);
      }

      // Escritor 1 cria rascunho próprio, arquiva, restaura e exclui
      const d1Res = await req('/api/drafts', 'e1@estudemarxismo.test', {
        method: 'POST',
        body: { targetType: 'textos', slug: 'rascunho-arquivavel', title: 'Rascunho Arquivável' },
      });
      expect(d1Res.status).toBe(201);
      const { draft: d1 } = (await d1Res.json()) as { draft: Draft };

      // Escritor 2 não pode excluir rascunho do Escritor 1
      expect((await req(`/api/drafts/${d1.id}`, 'e2@estudemarxismo.test', { method: 'DELETE' })).status).toBe(
        403,
      );

      // Escritor 1 arquiva e restaura
      const arch1 = await req(`/api/drafts/${d1.id}/status`, 'e1@estudemarxismo.test', {
        method: 'POST',
        body: { status: 'archived' },
      });
      expect(arch1.status).toBe(200);
      expect(((await arch1.json()) as { draft: Draft }).draft.status).toBe('archived');

      const restore1 = await req(`/api/drafts/${d1.id}/status`, 'e1@estudemarxismo.test', {
        method: 'POST',
        body: { status: 'draft' },
      });
      expect(restore1.status).toBe(200);
      expect(((await restore1.json()) as { draft: Draft }).draft.status).toBe('draft');

      // Escritor 1 exclui seu rascunho (Soft Delete — preservado no banco!)
      const del1 = await req(`/api/drafts/${d1.id}`, 'e1@estudemarxismo.test', { method: 'DELETE' });
      expect(del1.status).toBe(200);
      const del1Json = (await del1.json()) as {
        deleted: boolean;
        softDeleted: boolean;
        deletedAt: string;
      };
      expect(del1Json.softDeleted).toBe(true);
      expect(del1Json.deletedAt).toBeTruthy();

      // Oculto das rotas padrão, mas preservado com deletedAt no SQLite (onlyDeleted / includeDeleted)
      expect((await req(`/api/drafts/${d1.id}`, 'e1@estudemarxismo.test')).status).toBe(404);
      const trashList = (await (
        await req('/api/drafts?onlyDeleted=true', 'e1@estudemarxismo.test')
      ).json()) as { drafts: Draft[] };
      expect(trashList.drafts.map((d) => d.id)).toContain(d1.id);
      expect(trashList.drafts[0].deletedAt).toBeTruthy();

      // Escritor 2 não pode restaurar rascunho excluído do Escritor 1
      expect(
        (await req(`/api/drafts/${d1.id}/restore`, 'e2@estudemarxismo.test', { method: 'POST' }))
          .status,
      ).toBe(403);

      // Escritor 1 restaura seu rascunho da lixeira e depois move de volta para a lixeira
      const restoreDeleted = await req(`/api/drafts/${d1.id}/restore`, 'e1@estudemarxismo.test', {
        method: 'POST',
      });
      expect(restoreDeleted.status).toBe(200);
      const restoredDraft = ((await restoreDeleted.json()) as { draft: Draft }).draft;
      expect(restoredDraft.deletedAt).toBeNull();
      expect((await req(`/api/drafts/${d1.id}`, 'e1@estudemarxismo.test')).status).toBe(200);

      // Auditoria registra draft.deleted (softDelete) e draft.restored
      const auditDel = (await (
        await req(`/api/audit-logs?entityType=draft&entityId=${d1.id}`, 'webmaster@estudemarxismo.test')
      ).json()) as { logs: AuditLog[] };
      const d1Actions = auditDel.logs.map((l) => l.action);
      expect(d1Actions).toContain('draft.deleted');
      expect(d1Actions).toContain('draft.restored');

      // Rascunho em revisão: escritor não pode arquivar nem excluir; revisor aprova, não exclui publicado direto, arquiva e exclui
      const d2Res = await req('/api/drafts', 'e1@estudemarxismo.test', {
        method: 'POST',
        body: { targetType: 'analises', slug: 'analise-revisao', title: 'Análise em Revisão' },
      });
      const { draft: d2 } = (await d2Res.json()) as { draft: Draft };

      expect(
        (
          await req(`/api/drafts/${d2.id}/status`, 'e1@estudemarxismo.test', {
            method: 'POST',
            body: { status: 'in_review' },
          })
        ).status,
      ).toBe(200);

      // Escritor bloqueado em in_review
      expect(
        (
          await req(`/api/drafts/${d2.id}/status`, 'e1@estudemarxismo.test', {
            method: 'POST',
            body: { status: 'archived' },
          })
        ).status,
      ).toBe(403);
      expect((await req(`/api/drafts/${d2.id}`, 'e1@estudemarxismo.test', { method: 'DELETE' })).status).toBe(
        403,
      );

      // Revisor aprova -> published
      expect(
        (
          await req(`/api/drafts/${d2.id}/status`, 'rev@estudemarxismo.test', {
            method: 'POST',
            body: { status: 'published' },
          })
        ).status,
      ).toBe(200);

      // Não pode excluir publicado direto antes de arquivar
      expect((await req(`/api/drafts/${d2.id}`, 'rev@estudemarxismo.test', { method: 'DELETE' })).status).toBe(
        403,
      );

      // Revisor arquiva e depois exclui
      expect(
        (
          await req(`/api/drafts/${d2.id}/status`, 'rev@estudemarxismo.test', {
            method: 'POST',
            body: { status: 'archived' },
          })
        ).status,
      ).toBe(200);
      expect((await req(`/api/drafts/${d2.id}`, 'rev@estudemarxismo.test', { method: 'DELETE' })).status).toBe(
        200,
      );
    } finally {
      close();
    }
  });

  // Issue #70 (Fase 6) — payload enxuto + paginação das listas.
  it('lista enxuta (sem bodyMdx) e paginação limit/offset por updatedAt', async () => {
    const { db, close, req } = createMockAuthApp();
    try {
      const createdIds: string[] = [];
      for (let i = 0; i < 5; i++) {
        const res = await req('/api/drafts', 'webmaster@estudemarxismo.test', {
          method: 'POST',
          body: {
            targetType: 'textos',
            slug: `perf-${i}`,
            title: `Perf ${i}`,
            bodyMdx: `# Corpo ${i}`,
          },
        });
        expect(res.status).toBe(201);
        createdIds.push(((await res.json()) as { draft: Draft }).draft.id);
      }

      // updated_at determinístico e distinto para ordenação estável entre páginas
      for (let i = 0; i < createdIds.length; i++) {
        await db
          .update(contentRevisions)
          .set({ updatedAt: `2026-02-${String(i + 1).padStart(2, '0')}T00:00:00.000Z` })
          .where(eq(contentRevisions.id, createdIds[i]))
          .run();
      }

      const page1Res = await req('/api/drafts?limit=3', 'webmaster@estudemarxismo.test');
      const page1 = (await page1Res.json()) as { drafts: Record<string, unknown>[] };
      expect(page1.drafts).toHaveLength(3);
      // Listagem NÃO expõe o corpo MDX (payload enxuto).
      for (const item of page1.drafts) {
        expect('bodyMdx' in item).toBe(false);
      }

      const page2 = (await (
        await req('/api/drafts?limit=3&offset=3', 'webmaster@estudemarxismo.test')
      ).json()) as { drafts: { id: string }[] };
      expect(page2.drafts).toHaveLength(2);

      const ids1 = page1.drafts.map((d) => d.id as string);
      const page2Ids = page2.drafts.map((d) => d.id);
      expect(ids1.some((id) => page2Ids.includes(id))).toBe(false);
      expect(new Set([...ids1, ...page2Ids]).size).toBe(5);

      // GET por id mantém o corpo completo.
      const detailRes = await req(`/api/drafts/${ids1[0]}`, 'webmaster@estudemarxismo.test');
      const detail = (await detailRes.json()) as { draft: Draft };
      expect(detail.draft.bodyMdx).toContain('Corpo');

      // `limit` acima do teto é clampado (não quebra) e devolve tudo disponível.
      const clamped = (await (
        await req('/api/drafts?limit=9999', 'webmaster@estudemarxismo.test')
      ).json()) as { drafts: unknown[] };
      expect(clamped.drafts).toHaveLength(5);
    } finally {
      close();
    }
  });

  // Fix "Meus Rascunhos lista acervo publicado": o filtro default de
  // `GET /api/drafts` deve devolver apenas status ATIVOS
  // (draft/in_review/changes_requested), nunca os espelhos `published`.
  it('lista apenas status ATIVOS por padrão (sem status / status=all) e só devolve published com filtro explícito', async () => {
    const { close, req } = createMockAuthApp();
    try {
      // Dois conteúdos do webmaster: um permanece rascunho ativo, o outro é publicado.
      const ativoRes = await req('/api/drafts', 'webmaster@estudemarxismo.test', {
        method: 'POST',
        body: { targetType: 'textos', slug: 'ativo-padrao', title: 'Rascunho Ativo' },
      });
      const aPublicarRes = await req('/api/drafts', 'webmaster@estudemarxismo.test', {
        method: 'POST',
        body: { targetType: 'textos', slug: 'publicado-padrao', title: 'Rascunho a Publicar' },
      });
      const ativo = ((await ativoRes.json()) as { draft: Draft }).draft;
      const aPublicar = ((await aPublicarRes.json()) as { draft: Draft }).draft;
      expect(ativo.status).toBe('draft');

      // draft -> in_review -> published (transições permitidas ao webmaster).
      expect(
        (
          await req(`/api/drafts/${aPublicar.id}/status`, 'webmaster@estudemarxismo.test', {
            method: 'POST',
            body: { status: 'in_review' },
          })
        ).status,
      ).toBe(200);
      const publishedRes = await req(
        `/api/drafts/${aPublicar.id}/status`,
        'webmaster@estudemarxismo.test',
        { method: 'POST', body: { status: 'published' } },
      );
      expect(publishedRes.status).toBe(200);
      expect(((await publishedRes.json()) as { draft: Draft }).draft.status).toBe('published');

      // 1) Sem `status` → só ativos; o publicado NÃO aparece (núcleo do bug).
      const defaultList = (await (
        await req('/api/drafts', 'webmaster@estudemarxismo.test')
      ).json()) as { drafts: Draft[] };
      const defaultIds = defaultList.drafts.map((d) => d.id);
      expect(defaultIds).toContain(ativo.id);
      expect(defaultIds).not.toContain(aPublicar.id);
      expect(
        defaultList.drafts.every((d) =>
          ['draft', 'in_review', 'changes_requested'].includes(d.status),
        ),
      ).toBe(true);

      // 2) `status=all` (rótulo "Todos os ativos" da UI) → mesmo comportamento.
      const allList = (await (
        await req('/api/drafts?status=all', 'webmaster@estudemarxismo.test')
      ).json()) as { drafts: Draft[] };
      const allIds = allList.drafts.map((d) => d.id);
      expect(allIds).toContain(ativo.id);
      expect(allIds).not.toContain(aPublicar.id);

      // 3) `status=published` explícito → o publicado aparece; o ativo, não.
      const publishedList = (await (
        await req('/api/drafts?status=published', 'webmaster@estudemarxismo.test')
      ).json()) as { drafts: Draft[] };
      const publishedIds = publishedList.drafts.map((d) => d.id);
      expect(publishedIds).toContain(aPublicar.id);
      expect(publishedIds).not.toContain(ativo.id);

      // 4) `includeDeleted` continua funcionando: a visão (inclusive lixeira)
      //    ignora o default de ativos e volta a listar o publicado.
      const includeDeletedList = (await (
        await req('/api/drafts?includeDeleted=true', 'webmaster@estudemarxismo.test')
      ).json()) as { drafts: Draft[] };
      const incIds = includeDeletedList.drafts.map((d) => d.id);
      expect(incIds).toContain(ativo.id);
      expect(incIds).toContain(aPublicar.id);
    } finally {
      close();
    }
  });

  // Issue #70 — parsing de paginação (unitário).
  describe('parsePagination (#70)', () => {
    const fakeContext = (query: Record<string, string>) =>
      ({
        req: { query: (key: string) => query[key] },
      }) as never;

    it('aplica defaults 100/0 e clampa limit em 1..500', () => {
      expect(parsePagination(fakeContext({}))).toEqual({ limit: 100, offset: 0 });
      expect(parsePagination(fakeContext({ limit: '0' }))).toEqual({ limit: 1, offset: 0 });
      expect(parsePagination(fakeContext({ limit: '-5' }))).toEqual({ limit: 1, offset: 0 });
      expect(parsePagination(fakeContext({ limit: '9999' }))).toEqual({ limit: 500, offset: 0 });
      expect(parsePagination(fakeContext({ limit: 'abc' }))).toEqual({ limit: 100, offset: 0 });
      expect(parsePagination(fakeContext({ limit: '20', offset: '40' }))).toEqual({
        limit: 20,
        offset: 40,
      });
      expect(parsePagination(fakeContext({ offset: '-3' }))).toEqual({ limit: 100, offset: 0 });
    });
  });
});
