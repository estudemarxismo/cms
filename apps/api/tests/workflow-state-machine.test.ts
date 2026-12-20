import { describe, expect, it, vi } from 'vitest';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import type { SiteRepoService } from '../src/git/site-repo.js';

/**
 * Issue #39 (Etapa 0.4) — Máquina de estados inviolável:
 * - `/api/drafts/:id/publish` só aceita `in_review` (ou `pr_open`, republicação idempotente);
 * - `PATCH /api/drafts/:id` bloqueia revisões `published`/`pr_open` para TODOS os papéis;
 * - `/api/pages/:id/status` passa a usar a mesma máquina de transições.
 */

const WEBMASTER = 'webmaster@estudemarxismo.test';
const REVISOR = 'revisor@estudemarxismo.test';
const ESCRITOR = 'escritor@estudemarxismo.test';

function createHarness() {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });

  const createPullRequest = vi.fn().mockResolvedValue({
    number: 501,
    url: 'https://github.com/estudemarxismo/site/pull/501',
    state: 'open',
  });
  const getPullRequest = vi.fn().mockResolvedValue({
    number: 501,
    url: 'https://github.com/estudemarxismo/site/pull/501',
    state: 'open',
    merged: false,
  });

  const githubClient: GitHubPublisherClient = {
    getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
    createPullRequest,
    getPullRequest,
  };

  // Stub do motor Git: os testes aqui focam a máquina de estados (o fluxo real de
  // branch/worktree é coberto por git-and-publish.test.ts).
  const commitAndPushBranch = vi.fn().mockResolvedValue({ commitSha: 'a'.repeat(40) });
  const siteRepo = {
    baseBranch: 'main',
    commitAndPushBranch,
  } as unknown as SiteRepoService;

  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token.toLowerCase()}` }),
    siteRepo,
    githubClient,
  });

  const req = async (
    path: string,
    email: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<Response> =>
    await app.request(path, {
      method: init.method ?? 'GET',
      headers: {
        'Cf-Access-Jwt-Assertion': email,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });

  const json = async <T>(res: Response): Promise<T> => (await res.json()) as T;

  const createUser = async (email: string, name: string, role: string) => {
    const res = await req('/api/users', WEBMASTER, {
      method: 'POST',
      body: { email, name, role },
    });
    expect(res.status).toBe(201);
  };

  // D1 (ADR-0016 §7.1): o carimbo de direitos autorais é ato de revisor/webmaster.
  // O rascunho do escritor nasce com o campo desmarcado e quem publica o atesta.
  const glossarioPayload = {
    termo: 'Mais-valia',
    definicao_curta: 'Valor excedente produzido pela força de trabalho e apropriado pelo capital.',
    categoria_principal: 'economia-politica',
    status: 'publicado',
    licenca: 'CC BY-SA 4.0',
    fonte_nome: 'Redação Estude Marxismo',
    revisao_direitos_autorais: false,
  };

  const createGlossarioDraft = async (authorEmail: string, slug = 'mais-valia') => {
    const res = await req('/api/drafts', authorEmail, {
      method: 'POST',
      body: {
        targetType: 'glossario',
        slug,
        title: 'Mais-valia',
        payload: glossarioPayload,
        bodyMdx: 'A mais-valia expressa a diferença entre o valor produzido e o valor da força de trabalho.',
      },
    });
    expect(res.status).toBe(201);
    const { draft } = await json<{ draft: Draft }>(res);
    return draft;
  };

  /** Atestação da revisão de direitos pelo revisor (bump de versão: draft → v2). */
  const attestCopyright = async (draftId: string) => {
    const res = await req(`/api/drafts/${draftId}`, REVISOR, {
      method: 'PATCH',
      body: { payload: { ...glossarioPayload, revisao_direitos_autorais: true } },
    });
    expect(res.status).toBe(200);
  };

  const transition = (draftId: string, email: string, status: string, extra: object = {}) =>
    req(`/api/drafts/${draftId}/status`, email, { method: 'POST', body: { status, ...extra } });

  const getDraft = async (draftId: string, email: string) => {
    const res = await req(`/api/drafts/${draftId}`, email);
    expect(res.status).toBe(200);
    return (await json<{ draft: Draft }>(res)).draft;
  };

  return {
    app,
    db,
    close,
    req,
    json,
    createUser,
    createGlossarioDraft,
    attestCopyright,
    transition,
    getDraft,
    createPullRequest,
    commitAndPushBranch,
  };
}

describe('Issue #39 — máquina de estados inviolável (publish / PATCH / pages)', () => {
  it('rejeita publicação via PR fora de in_review/pr_open com 409 sem tocar no Git (caso a)', async () => {
    const h = createHarness();
    try {
      await h.createUser(ESCRITOR, 'Escritor Teste', 'escritor');
      await h.createUser(REVISOR, 'Revisor Chefe', 'revisor');

      const draft = await h.createGlossarioDraft(ESCRITOR);
      expect(draft.status).toBe('draft');

      // (a) revisor tenta publicar rascunho ainda em `draft` -> 409 INVALID_STATUS_TRANSITION
      const publishDraft = await h.req(`/api/drafts/${draft.id}/publish`, REVISOR, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(publishDraft.status).toBe(409);
      const publishDraftBody = await h.json<{ error: string; message: string }>(publishDraft);
      expect(publishDraftBody.error).toBe('INVALID_STATUS_TRANSITION');
      expect(publishDraftBody.message).toContain('Rascunho');
      expect(publishDraftBody.message).toContain('Em revisão');

      // Nada foi escrito no Git nem no GitHub, e o status no banco não mudou
      expect(h.createPullRequest).not.toHaveBeenCalled();
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
      expect((await h.getDraft(draft.id, REVISOR)).status).toBe('draft');

      // `changes_requested` também não pode ir direto para PR
      expect((await h.transition(draft.id, ESCRITOR, 'in_review')).status).toBe(200);
      expect(
        (await h.transition(draft.id, REVISOR, 'changes_requested', { comment: 'Ajustar fonte.' }))
          .status,
      ).toBe(200);

      const publishChangesRequested = await h.req(`/api/drafts/${draft.id}/publish`, REVISOR, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(publishChangesRequested.status).toBe(409);
      expect(
        (await h.json<{ error: string }>(publishChangesRequested)).error,
      ).toBe('INVALID_STATUS_TRANSITION');
      expect(h.createPullRequest).not.toHaveBeenCalled();
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();

      // `published` também não republica (mudanças exigem nova revisão)
      expect((await h.transition(draft.id, ESCRITOR, 'in_review')).status).toBe(200);
      expect((await h.transition(draft.id, REVISOR, 'published')).status).toBe(200);
      expect(
        (await h.req(`/api/drafts/${draft.id}/publish`, REVISOR, {
          method: 'POST',
          body: { expectedVersion: 1 },
        })).status,
      ).toBe(409);
      expect(h.createPullRequest).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });

  it('publica a partir de in_review e permite republicação idempotente em pr_open (caso b)', async () => {
    const h = createHarness();
    try {
      await h.createUser(ESCRITOR, 'Escritor Teste', 'escritor');
      await h.createUser(REVISOR, 'Revisor Chefe', 'revisor');

      const draft = await h.createGlossarioDraft(ESCRITOR);

      // Revisor atesta os direitos (D1) e o escritor envia para revisão
      await h.attestCopyright(draft.id);
      expect((await h.transition(draft.id, ESCRITOR, 'in_review')).status).toBe(200);

      // Revisor publica: fluxo existente segue verde
      const publishRes = await h.req(`/api/drafts/${draft.id}/publish`, REVISOR, {
        method: 'POST',
        body: { expectedVersion: 2 },
      });
      expect(publishRes.status).toBe(200);
      const publishBody = await h.json<{
        published: boolean;
        branchName: string;
        relativePath: string;
        pr: { number: number };
      }>(publishRes);
      expect(publishBody.published).toBe(true);
      expect(publishBody.branchName).toBe('editorial/glossario-mais-valia');
      expect(publishBody.relativePath).toBe('src/content/glossario/pt-br/mais-valia.mdx');
      expect(publishBody.pr.number).toBe(501);
      expect(h.commitAndPushBranch).toHaveBeenCalledOnce();
      expect(h.createPullRequest).toHaveBeenCalledOnce();

      const afterPublish = await h.getDraft(draft.id, REVISOR);
      expect(afterPublish.status).toBe('pr_open');
      expect(afterPublish.prNumber).toBe(501);

      // Republicação idempotente do mesmo branch/PR a partir de `pr_open` continua permitida
      const republishRes = await h.req(`/api/drafts/${draft.id}/publish`, REVISOR, {
        method: 'POST',
        body: { expectedVersion: 2 },
      });
      expect(republishRes.status).toBe(200);
      expect(h.createPullRequest).toHaveBeenCalledTimes(2);
      expect((await h.getDraft(draft.id, REVISOR)).status).toBe('pr_open');
    } finally {
      h.close();
    }
  });

  it('bloqueia PATCH em revisões pr_open/published para todos os papéis (casos c e d)', async () => {
    const h = createHarness();
    try {
      await h.createUser(ESCRITOR, 'Escritor Teste', 'escritor');
      await h.createUser(REVISOR, 'Revisor Chefe', 'revisor');

      const draft = await h.createGlossarioDraft(ESCRITOR);
      expect((await h.transition(draft.id, ESCRITOR, 'in_review')).status).toBe(200);
      expect((await h.transition(draft.id, REVISOR, 'pr_open')).status).toBe(200);

      // (d) pr_open -> 409 para revisor, webmaster e autor
      for (const email of [REVISOR, WEBMASTER, ESCRITOR]) {
        const patchRes = await h.req(`/api/drafts/${draft.id}`, email, {
          method: 'PATCH',
          body: { title: 'Tentativa de edição bloqueada' },
        });
        expect(patchRes.status).toBe(409);
        const patchBody = await h.json<{ error: string; message: string }>(patchRes);
        expect(patchBody.error).toBe('REVISION_LOCKED');
        expect(patchBody.message).toContain('NOVA revisão');
      }
      expect((await h.getDraft(draft.id, REVISOR)).title).toBe('Mais-valia');

      // (c) published -> 409 para todos os papéis
      expect((await h.transition(draft.id, REVISOR, 'published')).status).toBe(200);
      for (const email of [REVISOR, WEBMASTER, ESCRITOR]) {
        const patchRes = await h.req(`/api/drafts/${draft.id}`, email, {
          method: 'PATCH',
          body: { bodyMdx: 'Edição em revisão publicada' },
        });
        expect(patchRes.status).toBe(409);
        expect((await h.json<{ error: string }>(patchRes)).error).toBe('REVISION_LOCKED');
      }

      // Sanidade: em `changes_requested` a edição continua liberada (não é regressão)
      const d2 = await h.createGlossarioDraft(ESCRITOR, 'trabalho-abstrato');
      expect((await h.transition(d2.id, ESCRITOR, 'in_review')).status).toBe(200);
      expect((await h.transition(d2.id, REVISOR, 'changes_requested')).status).toBe(200);
      const allowedPatch = await h.req(`/api/drafts/${d2.id}`, ESCRITOR, {
        method: 'PATCH',
        body: { title: 'Trabalho abstrato (revisado)' },
      });
      expect(allowedPatch.status).toBe(200);
    } finally {
      h.close();
    }
  });

  it('bloqueia PATCH também em revisões de estrutura do Webmaster em pr_open', async () => {
    const h = createHarness();
    try {
      const footerRes = await h.req('/api/drafts', WEBMASTER, {
        method: 'POST',
        body: {
          targetType: 'footer',
          slug: 'site-footer',
          title: 'Rodapé Institucional',
          payload: { columns: ['Estudar', 'Explorar', 'Projeto'] },
        },
      });
      expect(footerRes.status).toBe(201);
      const footer = (await h.json<{ draft: Draft }>(footerRes)).draft;

      expect((await h.transition(footer.id, WEBMASTER, 'in_review')).status).toBe(200);
      expect((await h.transition(footer.id, WEBMASTER, 'pr_open')).status).toBe(200);

      const patchRes = await h.req(`/api/drafts/${footer.id}`, WEBMASTER, {
        method: 'PATCH',
        body: { title: 'Rodapé (tentativa)' },
      });
      expect(patchRes.status).toBe(409);
      expect((await h.json<{ error: string }>(patchRes)).error).toBe('REVISION_LOCKED');
    } finally {
      h.close();
    }
  });

  it('aplica a mesma máquina de transições em /api/pages/:id/status (caso e)', async () => {
    const h = createHarness();
    try {
      const createRes = await h.req('/api/pages', WEBMASTER, {
        method: 'POST',
        body: {
          slug: 'apoie-estado',
          routePath: '/apoie-estado/',
          pageTemplateCode: 'support-campaign',
          title: 'Apoie o Estude Marxismo',
          subtitle: 'Projeto livre e sem fins lucrativos.',
        },
      });
      expect(createRes.status).toBe(201);
      const page = (
        await h.json<{ page: { id: string; revision: { workflowStatus: string } } }>(createRes)
      ).page;
      expect(page.revision.workflowStatus).toBe('draft');

      // (e) salto arbitrário draft -> published é rejeitado com 409
      const jumpRes = await h.req(`/api/pages/${page.id}/status`, WEBMASTER, {
        method: 'POST',
        body: { status: 'published' },
      });
      expect(jumpRes.status).toBe(409);
      const jumpBody = await h.json<{ error: string; message: string }>(jumpRes);
      expect(jumpBody.error).toBe('INVALID_STATUS_TRANSITION');
      expect(jumpBody.message).toContain('Rascunho');
      expect(jumpBody.message).toContain('Publicado');

      // Transições válidas continuam funcionando: draft -> in_review -> published
      const reviewRes = await h.req(`/api/pages/${page.id}/status`, WEBMASTER, {
        method: 'POST',
        body: { status: 'in_review' },
      });
      expect(reviewRes.status).toBe(200);
      expect(
        (await h.json<{ page: { revision: { workflowStatus: string } } }>(reviewRes)).page.revision
          .workflowStatus,
      ).toBe('in_review');

      const publishRes = await h.req(`/api/pages/${page.id}/status`, WEBMASTER, {
        method: 'POST',
        body: { status: 'published' },
      });
      expect(publishRes.status).toBe(200);
      const publishedPage = (
        await h.json<{
          page: { revision: { workflowStatus: string }; lifecycleStatus: string };
        }>(publishRes)
      ).page;
      expect(publishedPage.revision.workflowStatus).toBe('published');
      expect(publishedPage.lifecycleStatus).toBe('publicado');

      // published -> draft (voltar sem arquivar) também é inválido
      const revertRes = await h.req(`/api/pages/${page.id}/status`, WEBMASTER, {
        method: 'POST',
        body: { status: 'draft' },
      });
      expect(revertRes.status).toBe(409);
      expect((await h.json<{ error: string }>(revertRes)).error).toBe('INVALID_STATUS_TRANSITION');

      // Status fora do enum continua 400 (validação de entrada)
      const invalidEnum = await h.req(`/api/pages/${page.id}/status`, WEBMASTER, {
        method: 'POST',
        body: { status: 'em_aprovacao' },
      });
      expect(invalidEnum.status).toBe(400);
    } finally {
      h.close();
    }
  });

  it('valida a máquina de estados antes da configuração do publicador (409 tem precedência sobre 503)', async () => {
    const { db, close } = createDatabase(':memory:', {
      initialWebmasterEmail: WEBMASTER,
      initialWebmasterName: 'Webmaster',
    });

    // App sem siteRepo/githubClient: publicador desligado (cenário de dev sem credenciais do GitHub App)
    const app = createApp({
      db,
      nodeEnv: 'production',
      verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token.toLowerCase()}` }),
    });

    const req = async (
      path: string,
      email: string,
      init: { method?: string; body?: unknown } = {},
    ): Promise<Response> =>
      await app.request(path, {
        method: init.method ?? 'GET',
        headers: {
          'Cf-Access-Jwt-Assertion': email,
          ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      });

    try {
      const createRes = await req('/api/drafts', WEBMASTER, {
        method: 'POST',
        body: {
          targetType: 'glossario',
          slug: 'mais-valia-dev',
          title: 'Mais-valia (dev)',
          payload: {
            termo: 'Mais-valia',
            definicao_curta: 'Valor excedente apropriado pelo capital.',
            categoria_principal: 'economia-politica',
            status: 'publicado',
            licenca: 'CC BY-SA 4.0',
            fonte_nome: 'Redação Estude Marxismo',
            revisao_direitos_autorais: true,
          },
          bodyMdx: 'Corpo.',
        },
      });
      expect(createRes.status).toBe(201);
      const draft = ((await createRes.json()) as { draft: Draft }).draft;

      // Status inválido -> 409 mesmo sem publicador configurado
      const invalid = await req(`/api/drafts/${draft.id}/publish`, WEBMASTER, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(invalid.status).toBe(409);
      expect(((await invalid.json()) as { error: string }).error).toBe('INVALID_STATUS_TRANSITION');

      // Transição válida com publicador desligado -> 503 (comportamento de infraestrutura preservado)
      const submit = await req(`/api/drafts/${draft.id}/status`, WEBMASTER, {
        method: 'POST',
        body: { status: 'in_review' },
      });
      expect(submit.status).toBe(200);

      const notConfigured = await req(`/api/drafts/${draft.id}/publish`, WEBMASTER, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(notConfigured.status).toBe(503);
      expect(((await notConfigured.json()) as { error: string }).error).toBe(
        'PUBLISHER_NOT_CONFIGURED',
      );
    } finally {
      close();
    }
  });
});
