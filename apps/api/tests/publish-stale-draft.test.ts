import { describe, expect, it, vi } from 'vitest';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { auditLogs, editorialReviews, publishRequests } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import type { SiteRepoService } from '../src/git/site-repo.js';

/**
 * ADR-0010a — concorrência otimista no publish (CAS por revisão).
 *
 * `POST /api/drafts/:id/publish` exige `expectedVersion` (a versão da revisão que a
 * aba carregou). O servidor compara com `content_revisions.version` e recusa com
 * **409 `STALE_DRAFT`** + `{ currentVersion, lastEditedBy, lastEditedAt }` quando a
 * revisão já avançou — o cenário do incidente de 17/12: a aba publicava o **corpo
 * velho** e sobrescrevia a branch editorial (`--force-with-lease` compara refs Git,
 * não a revisão de negócio). Corpo ausente/inválido → **400 `VALIDATION_ERROR`**.
 *
 * Nos dois casos NADA é escrito no repositório/GitHub nem no banco (o conflito é do
 * cliente; recarregar a versão e republicar resolve).
 */

const WEBMASTER = 'webmaster@estudemarxismo.test';

interface Harness {
  db: ReturnType<typeof createDatabase>['db'];
  close: () => void;
  req: (path: string, init?: { method?: string; body?: unknown }) => Promise<Response>;
  json: <T>(res: Response) => Promise<T>;
  createInReviewDraft: (slug: string) => Promise<Draft>;
  commitAndPushBranch: ReturnType<typeof vi.fn>;
  createPullRequest: ReturnType<typeof vi.fn>;
}

function glossarioPayload(slug: string) {
  return {
    termo: `Verbete ${slug}`,
    definicao_curta: 'Definição curta e válida para o grafo de conhecimento do site.',
    categoria_principal: 'economia-politica',
    status: 'publicado',
    licenca: 'CC BY-SA 4.0',
    fonte_nome: 'Redação Estude Marxismo',
    revisao_direitos_autorais: true,
  };
}

function createHarness(): Harness {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });

  // Stub do motor Git/GitHub: aqui interessa o CONTRATO do publish (o fluxo real de
  // branch/worktree/PR é coberto por git-and-publish.test.ts e publish-hardening.test.ts).
  const commitAndPushBranch = vi.fn(async (opts: { branchName: string }) => ({
    commitSha: 'a'.repeat(40),
    branchName: opts.branchName,
  }));
  const siteRepo = {
    baseBranch: 'main',
    commitAndPushBranch,
  } as unknown as SiteRepoService;

  const createPullRequest = vi.fn(async () => ({
    number: 909,
    url: 'https://github.com/estudemarxismo/site/pull/909',
    state: 'open',
  }));
  const githubClient: GitHubPublisherClient = {
    getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
    createPullRequest,
    getPullRequest: vi.fn(),
  };

  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token.toLowerCase()}` }),
    siteRepo,
    githubClient,
  });

  const req = async (path: string, init: { method?: string; body?: unknown } = {}) =>
    app.request(path, {
      method: init.method ?? 'GET',
      headers: {
        'Cf-Access-Jwt-Assertion': WEBMASTER,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });

  const json = async <T>(res: Response): Promise<T> => (await res.json()) as T;

  const createInReviewDraft = async (slug: string): Promise<Draft> => {
    const created = await req('/api/drafts', {
      method: 'POST',
      body: {
        targetType: 'glossario',
        slug,
        title: `Verbete ${slug}`,
        payload: glossarioPayload(slug),
        bodyMdx: 'Corpo do verbete.',
      },
    });
    expect(created.status).toBe(201);
    const { draft } = await json<{ draft: Draft }>(created);
    // `draft -> in_review` NÃO bumpa a versão: a revisão nasce na versão 1 e é essa
    // a versão que uma aba recém-carregada declara no publish.
    const submit = await req(`/api/drafts/${draft.id}/status`, {
      method: 'POST',
      body: { status: 'in_review' },
    });
    expect(submit.status).toBe(200);
    return draft;
  };

  return { db, close, req, json, createInReviewDraft, commitAndPushBranch, createPullRequest };
}

describe('ADR-0010a — publish com expectedVersion (CAS por revisão)', () => {
  it('publica quando a versão declarada confere com a revisão atual', async () => {
    const h = createHarness();
    try {
      const draft = await h.createInReviewDraft('cas-ok');
      expect(draft.version).toBe(1);

      const res = await h.req(`/api/drafts/${draft.id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(200);
      const body = await h.json<{ published: boolean; branchName: string; pr: { number: number } }>(
        res,
      );
      expect(body.published).toBe(true);
      expect(body.branchName).toBe('editorial/glossario-cas-ok');
      expect(body.pr.number).toBe(909);
      expect(h.commitAndPushBranch).toHaveBeenCalledOnce();
      expect(h.createPullRequest).toHaveBeenCalledOnce();
    } finally {
      h.close();
    }
  });

  it('409 STALE_DRAFT com metadados quando a versão declarada diverge (unit da rota)', async () => {
    const h = createHarness();
    try {
      const draft = await h.createInReviewDraft('cas-divergente');

      const res = await h.req(`/api/drafts/${draft.id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 99 },
      });
      expect(res.status).toBe(409);
      const body = await h.json<{
        error: string;
        message: string;
        currentVersion: number;
        lastEditedBy: string | null;
        lastEditedAt: string | null;
      }>(res);
      expect(body.error).toBe('STALE_DRAFT');
      expect(body.message).toMatch(/recarregue/i);
      // Metadados do "quem/quando" (dados do modelo): rascunho recém-criado ainda não
      // tem edição registrada — os campos vêm nulos, não ausentes.
      expect(body.currentVersion).toBe(1);
      expect(body).toHaveProperty('lastEditedBy', null);
      expect(body).toHaveProperty('lastEditedAt', null);

      // O conflito é do CLIENTE: nada toca o repositório/GitHub nem o banco.
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
      expect(h.createPullRequest).not.toHaveBeenCalled();
      expect(await h.db.select().from(publishRequests).all()).toHaveLength(0);
      expect(await h.db.select().from(editorialReviews).all()).toHaveLength(0);
      const detail = await h.req(`/api/drafts/${draft.id}`);
      expect((await h.json<{ draft: { status: string } }>(detail)).draft.status).toBe('in_review');
    } finally {
      h.close();
    }
  });

  it('409 STALE_DRAFT quando o rascunho é SALVO durante o publish (integração save→publish)', async () => {
    const h = createHarness();
    try {
      const draft = await h.createInReviewDraft('cas-salvo-no-meio');

      // Outra aba (ou outro colaborador) salva a revisão depois que esta aba carregou a
      // versão 1: a revisão avança para a 2 e o corpo da aba fica obsoleto.
      const saved = await h.req(`/api/drafts/${draft.id}`, {
        method: 'PATCH',
        body: { title: 'Verbete editado em outra aba', expectedVersion: 1 },
      });
      expect(saved.status).toBe(200);

      // A aba obsoleta tenta publicar: recusado com quem/quando da edição concorrente.
      const res = await h.req(`/api/drafts/${draft.id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(409);
      const body = await h.json<{
        error: string;
        currentVersion: number;
        lastEditedBy: string | null;
        lastEditedAt: string | null;
      }>(res);
      expect(body.error).toBe('STALE_DRAFT');
      expect(body.currentVersion).toBe(2);
      expect(body.lastEditedBy).toBeTruthy();
      expect(body.lastEditedAt).toBeTruthy();
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
      expect(await h.db.select().from(publishRequests).all()).toHaveLength(0);

      // Recarregar a versão e republicar resolve (o caminho feliz do 409).
      const retry = await h.req(`/api/drafts/${draft.id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 2 },
      });
      expect(retry.status).toBe(200);
      expect(h.commitAndPushBranch).toHaveBeenCalledOnce();
      // A auditoria do publish registra a tentativa bem-sucedida (não a recusada).
      const audits = await h.db.select().from(auditLogs).all();
      expect(audits.filter((row) => row.action === 'draft.pr_opened')).toHaveLength(1);
    } finally {
      h.close();
    }
  });

  it('400 VALIDATION_ERROR quando o corpo não traz expectedVersion válido (campo obrigatório)', async () => {
    const h = createHarness();
    try {
      const draft = await h.createInReviewDraft('cas-sem-versao');
      const invalidBodies: Array<{ label: string; init: { method: string; body?: unknown } }> = [
        { label: 'sem corpo', init: { method: 'POST' } },
        { label: 'objeto vazio', init: { method: 'POST', body: {} } },
        { label: 'zero', init: { method: 'POST', body: { expectedVersion: 0 } } },
        { label: 'negativo', init: { method: 'POST', body: { expectedVersion: -1 } } },
        { label: 'fracionário', init: { method: 'POST', body: { expectedVersion: 1.5 } } },
        { label: 'string', init: { method: 'POST', body: { expectedVersion: '1' } } },
      ];

      for (const { label, init } of invalidBodies) {
        const res = await h.req(`/api/drafts/${draft.id}/publish`, init);
        expect(res.status, label).toBe(400);
        // O corpo inválido é barrado pelo `PublishDraftInputSchema` do pacote
        // compartilhado (fonte única) → 400 no padrão das demais rotas (`issues`).
        // Sem corpo o Zod erra no objeto inteiro (`fieldErrors` vazio, como em qualquer
        // rota do repo); com objeto, o campo obrigatório aparece em `issues.expectedVersion`.
        const body = await h.json<{ error: string; issues?: Record<string, string[]> }>(res);
        expect(body.error, label).toBe('VALIDATION_ERROR');
        expect(body.issues, label).toBeTypeOf('object');
        if (init.body !== undefined) {
          expect(body.issues, label).toHaveProperty('expectedVersion');
        }
      }

      // O rascunho inexistente continua 404 (a existência é checada antes do contrato).
      const notFound = await h.req('/api/drafts/nao-existe/publish', {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(notFound.status).toBe(404);
      expect((await h.json<{ error: string }>(notFound)).error).toBe('DRAFT_NOT_FOUND');
    } finally {
      h.close();
    }
  });
});
