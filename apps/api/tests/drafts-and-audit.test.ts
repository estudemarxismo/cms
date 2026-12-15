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

      // Escritor 1 lê comentário, ajusta e reenvia
      const detailRes = await req(`/api/drafts/${draft.id}`, 'escritor1@estudemarxismo.com.br');
      const detail = (await detailRes.json()) as { draft: Draft; comments: { body: string }[] };
      expect(detail.comments).toHaveLength(1);
      expect(detail.comments[0].body).toContain('Marxists.org');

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

      // 5. Trilha de auditoria registra todas as transições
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
});
