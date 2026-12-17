import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import type { SiteRepoService } from '../src/git/site-repo.js';
import { activePublishLockCount, resetPublishLocks } from '../src/services/publish-lock.js';

/**
 * ADR-0010b — single-flight lock por rascunho no publish.
 *
 * O CAS do ADR-0010a (`expectedVersion`) detecta a aba **obsoleta**, mas não o
 * double-click nem duas abas com a **mesma** versão: ambas passam o guard e disputam
 * o mesmo trecho crítico (status → push → PR → tx). Este teste prova o mutex
 * in-process por `revisionId` (`apps/api/src/services/publish-lock.ts`): a segunda
 * requisição concorrente para a MESMA revisão recebe **409 `PUBLISH_IN_PROGRESS`** com
 * `{ startedAt }` na hora (sem fila), rascunhos diferentes não se bloqueiam, e o lock
 * é sempre liberado no `finally` (sucesso/erro/timeout) — sem vazamento.
 */

const WEBMASTER = 'webmaster@estudemarxismo.test';

interface Harness {
  db: ReturnType<typeof createDatabase>['db'];
  close: () => void;
  req: (path: string, init?: { method?: string; body?: unknown }) => Promise<Response>;
  json: <T>(res: Response) => Promise<T>;
  publish: (id: string, expectedVersion: number) => Promise<Response>;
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

/** Deferred controlável para segurar a primeira requisição DENTRO do trecho crítico. */
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function createHarness(): Harness {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });

  // Stub do motor Git/GitHub: aqui interessa a COORDENAÇÃO entre publishers
  // concorrentes, não o pipeline real de branch/worktree/PR (coberto por
  // git-and-publish/publish-hardening). `commitAndPushBranch` é o ponto onde
  // seguramos a requisição 1 para manter o lock ativo enquanto disparamos a 2.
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

  const publish = (id: string, expectedVersion: number) =>
    req(`/api/drafts/${id}/publish`, { method: 'POST', body: { expectedVersion } });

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
    const submit = await req(`/api/drafts/${draft.id}/status`, {
      method: 'POST',
      body: { status: 'in_review' },
    });
    expect(submit.status).toBe(200);
    return draft;
  };

  return {
    db,
    close,
    req,
    json,
    publish,
    createInReviewDraft,
    commitAndPushBranch,
    createPullRequest,
  };
}

describe('ADR-0010b — single-flight lock por rascunho no publish', () => {
  beforeEach(() => {
    // O registro de locks é module-level (por processo): isola cada caso.
    resetPublishLocks();
  });

  it('dois publishers concorrentes na MESMA revisão → 1 sucesso + 1× 409 PUBLISH_IN_PROGRESS', async () => {
    const h = createHarness();
    try {
      const draft = await h.createInReviewDraft('sf-mesma-revisao');

      // Segura a requisição A dentro do trecho crítico (antes do PR), mantendo o lock ativo.
      const entered = deferred();
      const gate = deferred();
      let first = true;
      h.commitAndPushBranch.mockImplementation(async (opts: { branchName: string }) => {
        if (first) {
          first = false;
          entered.resolve();
          await gate.promise;
        }
        return { commitSha: 'a'.repeat(40), branchName: opts.branchName };
      });

      const reqA = h.publish(draft.id, 1);
      await entered.promise; // A já detém o lock e está no push.

      // B (mesma revisão, mesma versão) é recusado na hora — não entra na fila.
      const resB = await h.publish(draft.id, 1);
      expect(resB.status).toBe(409);
      const bodyB = await h.json<{ error: string; message: string; startedAt: string }>(resB);
      expect(bodyB.error).toBe('PUBLISH_IN_PROGRESS');
      expect(bodyB.message).toMatch(/andamento/i);
      expect(typeof bodyB.startedAt).toBe('string');
      expect(bodyB.startedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/); // ISO-8601
      // B foi recusado ANTES de qualquer escrita (nada de push nem PR).
      expect(h.commitAndPushBranch).toHaveBeenCalledOnce();
      expect(h.createPullRequest).not.toHaveBeenCalled();

      // Libera A: conclui normalmente.
      gate.resolve();
      const resA = await reqA;
      expect(resA.status).toBe(200);
      const bodyA = await h.json<{ published: boolean }>(resA);
      expect(bodyA.published).toBe(true);
      expect(h.createPullRequest).toHaveBeenCalledOnce();

      // SEM VAZAMENTO: o lock foi liberado — republicar (status `pr_open` é idempotente)
      // conclui em vez de devolver um 409 PUBLISH_IN_PROGRESS falso.
      expect(activePublishLockCount()).toBe(0);
      const resC = await h.publish(draft.id, 1);
      expect(resC.status).toBe(200);
      expect(h.commitAndPushBranch).toHaveBeenCalledTimes(2);
    } finally {
      h.close();
    }
  });

  it('falha no meio do publish libera o lock — o retry funciona (sem vazamento)', async () => {
    const h = createHarness();
    try {
      const draft = await h.createInReviewDraft('sf-falha-libera');

      // Primeiro publish: o push explode com erro inesperado → boundary 500.
      h.commitAndPushBranch.mockRejectedValueOnce(new Error('boom-de-proposito'));

      const res1 = await h.publish(draft.id, 1);
      expect(res1.status).toBe(500);
      expect((await h.json<{ error: string }>(res1)).error).toBe('INTERNAL_ERROR');
      // O `finally` do handler liberou o lock mesmo com a exceção.
      expect(activePublishLockCount()).toBe(0);

      // O rascunho permanece `in_review` (a tx não rodou) e o retry conclui.
      const res2 = await h.publish(draft.id, 1);
      expect(res2.status).toBe(200);
      expect((await h.json<{ published: boolean }>(res2)).published).toBe(true);
      expect(h.commitAndPushBranch).toHaveBeenCalledTimes(2);
      expect(activePublishLockCount()).toBe(0);
    } finally {
      h.close();
    }
  });

  it('locks de rascunhos DIFERENTES não se bloqueiam (chave por revisionId)', async () => {
    const h = createHarness();
    try {
      const draftA = await h.createInReviewDraft('sf-diff-a');
      const draftB = await h.createInReviewDraft('sf-diff-b');

      // Segura apenas o publish de A.
      const entered = deferred();
      const gate = deferred();
      h.commitAndPushBranch.mockImplementation(async (opts: { branchName: string }) => {
        if (opts.branchName.includes('sf-diff-a')) {
          entered.resolve();
          await gate.promise;
        }
        return { commitSha: 'a'.repeat(40), branchName: opts.branchName };
      });

      const reqA = h.publish(draftA.id, 1);
      await entered.promise; // A detém o lock da revisão A.

      // B (outra revisão) publica em paralelo, sem 409.
      const resB = await h.publish(draftB.id, 1);
      expect(resB.status).toBe(200);
      expect((await h.json<{ published: boolean }>(resB)).published).toBe(true);

      // A ainda está em voo (lock de A não foi afetado por B).
      expect(activePublishLockCount()).toBe(1);
      gate.resolve();
      const resA = await reqA;
      expect(resA.status).toBe(200);
      expect(activePublishLockCount()).toBe(0);
    } finally {
      h.close();
    }
  });
});
