import { describe, expect, it } from 'vitest';
import type { AuditLog, Draft, User } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';

function createMockAuthApp() {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: 'webmaster@estudemarxismo.com.br',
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
        { email: 'escritor1@estudemarxismo.com.br', name: 'Escritor Um', role: 'escritor' },
        { email: 'escritor2@estudemarxismo.com.br', name: 'Escritor Dois', role: 'escritor' },
        { email: 'revisor@estudemarxismo.com.br', name: 'Revisor Chefe', role: 'revisor' },
      ]) {
        const res = await req('/api/users', 'webmaster@estudemarxismo.com.br', {
          method: 'POST',
          body: payload,
        });
        expect(res.status).toBe(201);
      }

      // Escritor não acessa gestão de usuários nem auditoria
      expect((await req('/api/users', 'escritor1@estudemarxismo.com.br')).status).toBe(403);
      expect((await req('/api/audit-logs', 'escritor1@estudemarxismo.com.br')).status).toBe(403);

      // Escritor não pode criar rascunho de estrutura do Webmaster (header/footer)
      const forbiddenHeader = await req('/api/drafts', 'escritor1@estudemarxismo.com.br', {
        method: 'POST',
        body: {
          targetType: 'header',
          slug: 'site-header',
          title: 'Cabeçalho Principal',
        },
      });
      expect(forbiddenHeader.status).toBe(403);

      // 2. Escritor 1 cria rascunho de texto clássico
      const createDraftRes = await req('/api/drafts', 'escritor1@estudemarxismo.com.br', {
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
        await req('/api/drafts', 'escritor2@estudemarxismo.com.br')
      ).json()) as { drafts: Draft[] };
      expect(listE2.drafts).toHaveLength(0);
      expect(
        (await req(`/api/drafts/${draft.id}`, 'escritor2@estudemarxismo.com.br')).status,
      ).toBe(403);

      // Escritor 1 não pode publicar direto (403)
      const directPublish = await req(
        `/api/drafts/${draft.id}/status`,
        'escritor1@estudemarxismo.com.br',
        { method: 'POST', body: { status: 'published' } },
      );
      expect(directPublish.status).toBe(403);

      // Escritor 1 envia para revisão
      const submitRes = await req(
        `/api/drafts/${draft.id}/status`,
        'escritor1@estudemarxismo.com.br',
        { method: 'POST', body: { status: 'in_review' } },
      );
      expect(submitRes.status).toBe(200);

      // Enquanto está in_review, escritor 1 fica bloqueado de editar (409)
      const lockedEdit = await req(`/api/drafts/${draft.id}`, 'escritor1@estudemarxismo.com.br', {
        method: 'PATCH',
        body: { title: 'Tentativa bloqueada' },
      });
      expect(lockedEdit.status).toBe(409);

      // 3. Revisor vê fila, solicita ajustes com comentário
      const reqChanges = await req(
        `/api/drafts/${draft.id}/status`,
        'revisor@estudemarxismo.com.br',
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
        await req('/api/drafts', 'escritor1@estudemarxismo.com.br')
      ).json()) as { drafts: Draft[] };
      expect(listE1.drafts[0].latestReviewComment?.body).toContain('Marxists.org');
      expect(listE1.drafts[0].latestReviewComment?.authorName).toBe('Revisor Chefe');

      // Escritor 1 lê comentário, ajusta e reenvia
      const detailRes = await req(`/api/drafts/${draft.id}`, 'escritor1@estudemarxismo.com.br');
      const detail = (await detailRes.json()) as {
        draft: Draft;
        comments: { body: string; authorName?: string }[];
      };
      expect(detail.comments).toHaveLength(1);
      expect(detail.comments[0].body).toContain('Marxists.org');
      expect(detail.comments[0].authorName).toBe('Revisor Chefe');

      expect(
        (
          await req(`/api/drafts/${draft.id}`, 'escritor1@estudemarxismo.com.br', {
            method: 'PATCH',
            body: { bodyMdx: '## Introdução\nTexto revisado com referência.' },
          })
        ).status,
      ).toBe(200);

      expect(
        (
          await req(`/api/drafts/${draft.id}/status`, 'escritor1@estudemarxismo.com.br', {
            method: 'POST',
            body: { status: 'in_review' },
          })
        ).status,
      ).toBe(200);

      // 4. Revisor abre PR e depois marca publicado
      const prOpen = await req(`/api/drafts/${draft.id}/status`, 'revisor@estudemarxismo.com.br', {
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
        'revisor@estudemarxismo.com.br',
        { method: 'POST', body: { status: 'published' } },
      );
      expect(published.status).toBe(200);

      // 5. Trilha de auditoria registra todas as transições e GET /api/drafts/:id/history retorna linha do tempo (#27)
      const auditRes = await req(
        `/api/audit-logs?entityType=draft&entityId=${draft.id}`,
        'webmaster@estudemarxismo.com.br',
      );
      expect(auditRes.status).toBe(200);
      const { logs } = (await auditRes.json()) as { logs: AuditLog[] };
      const actions = logs.map((l) => l.action);
      expect(actions).toContain('draft.created');
      expect(actions).toContain('draft.updated');
      expect(actions.filter((a) => a === 'draft.status_changed')).toHaveLength(5);

      // Listagem inclui criador, último editor e último revisor resolvidos por nome
      const enrichedList = (await (
        await req('/api/drafts', 'revisor@estudemarxismo.com.br')
      ).json()) as { drafts: Draft[] };
      const enriched = enrichedList.drafts.find((item) => item.id === draft.id)!;
      expect(enriched.authorName).toBe('Escritor Um');
      expect(enriched.lastEditorName).toBe('Escritor Um');
      expect(enriched.lastEditedAt).toBeTruthy();
      expect(enriched.reviewerName).toBe('Revisor Chefe');
      expect(enriched.lastReviewedAt).toBeTruthy();

      // Histórico em linha do tempo acessível ao autor e revisor, negado ao escritor 2
      expect(
        (await req(`/api/drafts/${draft.id}/history`, 'escritor2@estudemarxismo.com.br')).status,
      ).toBe(403);
      const historyRes = await req(`/api/drafts/${draft.id}/history`, 'escritor1@estudemarxismo.com.br');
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
      const meRes = await req('/api/me', 'webmaster@estudemarxismo.com.br');
      const { user } = (await meRes.json()) as { user: User };

      const selfDeactivate = await req(`/api/users/${user.id}`, 'webmaster@estudemarxismo.com.br', {
        method: 'PATCH',
        body: { active: false },
      });
      expect(selfDeactivate.status).toBe(400);

      const footerDraftRes = await req('/api/drafts', 'webmaster@estudemarxismo.com.br', {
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
        { email: 'e1@estudemarxismo.com.br', name: 'Escritor Um', role: 'escritor' },
        { email: 'e2@estudemarxismo.com.br', name: 'Escritor Dois', role: 'escritor' },
        { email: 'rev@estudemarxismo.com.br', name: 'Revisor', role: 'revisor' },
      ]) {
        expect(
          (await req('/api/users', 'webmaster@estudemarxismo.com.br', { method: 'POST', body: payload }))
            .status,
        ).toBe(201);
      }

      // Escritor 1 cria rascunho próprio, arquiva, restaura e exclui
      const d1Res = await req('/api/drafts', 'e1@estudemarxismo.com.br', {
        method: 'POST',
        body: { targetType: 'textos', slug: 'rascunho-arquivavel', title: 'Rascunho Arquivável' },
      });
      expect(d1Res.status).toBe(201);
      const { draft: d1 } = (await d1Res.json()) as { draft: Draft };

      // Escritor 2 não pode excluir rascunho do Escritor 1
      expect((await req(`/api/drafts/${d1.id}`, 'e2@estudemarxismo.com.br', { method: 'DELETE' })).status).toBe(
        403,
      );

      // Escritor 1 arquiva e restaura
      const arch1 = await req(`/api/drafts/${d1.id}/status`, 'e1@estudemarxismo.com.br', {
        method: 'POST',
        body: { status: 'archived' },
      });
      expect(arch1.status).toBe(200);
      expect(((await arch1.json()) as { draft: Draft }).draft.status).toBe('archived');

      const restore1 = await req(`/api/drafts/${d1.id}/status`, 'e1@estudemarxismo.com.br', {
        method: 'POST',
        body: { status: 'draft' },
      });
      expect(restore1.status).toBe(200);
      expect(((await restore1.json()) as { draft: Draft }).draft.status).toBe('draft');

      // Escritor 1 exclui seu rascunho (Soft Delete — preservado no banco!)
      const del1 = await req(`/api/drafts/${d1.id}`, 'e1@estudemarxismo.com.br', { method: 'DELETE' });
      expect(del1.status).toBe(200);
      const del1Json = (await del1.json()) as {
        deleted: boolean;
        softDeleted: boolean;
        deletedAt: string;
      };
      expect(del1Json.softDeleted).toBe(true);
      expect(del1Json.deletedAt).toBeTruthy();

      // Oculto das rotas padrão, mas preservado com deletedAt no SQLite (onlyDeleted / includeDeleted)
      expect((await req(`/api/drafts/${d1.id}`, 'e1@estudemarxismo.com.br')).status).toBe(404);
      const trashList = (await (
        await req('/api/drafts?onlyDeleted=true', 'e1@estudemarxismo.com.br')
      ).json()) as { drafts: Draft[] };
      expect(trashList.drafts.map((d) => d.id)).toContain(d1.id);
      expect(trashList.drafts[0].deletedAt).toBeTruthy();

      // Escritor 2 não pode restaurar rascunho excluído do Escritor 1
      expect(
        (await req(`/api/drafts/${d1.id}/restore`, 'e2@estudemarxismo.com.br', { method: 'POST' }))
          .status,
      ).toBe(403);

      // Escritor 1 restaura seu rascunho da lixeira e depois move de volta para a lixeira
      const restoreDeleted = await req(`/api/drafts/${d1.id}/restore`, 'e1@estudemarxismo.com.br', {
        method: 'POST',
      });
      expect(restoreDeleted.status).toBe(200);
      const restoredDraft = ((await restoreDeleted.json()) as { draft: Draft }).draft;
      expect(restoredDraft.deletedAt).toBeNull();
      expect((await req(`/api/drafts/${d1.id}`, 'e1@estudemarxismo.com.br')).status).toBe(200);

      // Auditoria registra draft.deleted (softDelete) e draft.restored
      const auditDel = (await (
        await req(`/api/audit-logs?entityType=draft&entityId=${d1.id}`, 'webmaster@estudemarxismo.com.br')
      ).json()) as { logs: AuditLog[] };
      const d1Actions = auditDel.logs.map((l) => l.action);
      expect(d1Actions).toContain('draft.deleted');
      expect(d1Actions).toContain('draft.restored');

      // Rascunho em revisão: escritor não pode arquivar nem excluir; revisor aprova, não exclui publicado direto, arquiva e exclui
      const d2Res = await req('/api/drafts', 'e1@estudemarxismo.com.br', {
        method: 'POST',
        body: { targetType: 'analises', slug: 'analise-revisao', title: 'Análise em Revisão' },
      });
      const { draft: d2 } = (await d2Res.json()) as { draft: Draft };

      expect(
        (
          await req(`/api/drafts/${d2.id}/status`, 'e1@estudemarxismo.com.br', {
            method: 'POST',
            body: { status: 'in_review' },
          })
        ).status,
      ).toBe(200);

      // Escritor bloqueado em in_review
      expect(
        (
          await req(`/api/drafts/${d2.id}/status`, 'e1@estudemarxismo.com.br', {
            method: 'POST',
            body: { status: 'archived' },
          })
        ).status,
      ).toBe(403);
      expect((await req(`/api/drafts/${d2.id}`, 'e1@estudemarxismo.com.br', { method: 'DELETE' })).status).toBe(
        403,
      );

      // Revisor aprova -> published
      expect(
        (
          await req(`/api/drafts/${d2.id}/status`, 'rev@estudemarxismo.com.br', {
            method: 'POST',
            body: { status: 'published' },
          })
        ).status,
      ).toBe(200);

      // Não pode excluir publicado direto antes de arquivar
      expect((await req(`/api/drafts/${d2.id}`, 'rev@estudemarxismo.com.br', { method: 'DELETE' })).status).toBe(
        403,
      );

      // Revisor arquiva e depois exclui
      expect(
        (
          await req(`/api/drafts/${d2.id}/status`, 'rev@estudemarxismo.com.br', {
            method: 'POST',
            body: { status: 'archived' },
          })
        ).status,
      ).toBe(200);
      expect((await req(`/api/drafts/${d2.id}`, 'rev@estudemarxismo.com.br', { method: 'DELETE' })).status).toBe(
        200,
      );
    } finally {
      close();
    }
  });
});
