import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { contentRevisions, editorialReviews, publishRequests } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import type { SiteRepoService } from '../src/git/site-repo.js';
import { activePublishLockCount, resetPublishLocks } from '../src/services/publish-lock.js';

/**
 * ADR-0010 — **corrida de integração** (não unit) do publish sob concorrência REAL.
 *
 * Complementa `publish-stale-draft.test.ts` (contrato da rota, casos sequenciais) e
 * `publish-single-flight.test.ts` (single-flight com gate artificial): aqui as duas
 * requisições concorrentes são **disparadas juntas** (`Promise.all`, sem intercalação
 * manual) contra a implementação REAL — banco SQLite de fixture (`:memory:`) e o
 * pipeline HTTP real do Hono; o motor Git/GitHub é **stub** (mesmo critério dos E2E
 * existentes), pois o alvo é a coordenação entre publishers, não o worktree/PR real
 * (coberto por `git-and-publish`/`publish-hardening`).
 *
 * Cenários (escopo do card `t_090393d7`):
 * 1. **2 publishers, mesma revisão** → exatamente **1 sucesso (`pr_open`) + 1× 409**
 *    (`PUBLISH_IN_PROGRESS` ou `STALE_DRAFT` — a ordem é não-determinística; ver nota).
 * 2. **Edição durante o publish** — save concorrente (CAS ok) → o publish obsoleto
 *    (**cenário original do dono**) recusa com **409 `STALE_DRAFT`** + quem/quando.
 * 3. **Retry após conflito** → republicar com a versão atual conclui.
 * 4. **Sem efeitos colaterais** → 1 linha em `publish_requests`/`editorial_reviews`,
 *    1 push, 1 PR, branch único por publicação bem-sucedida.
 *
 * ### Nota de não-determinismo (cenário 1)
 * As duas requisições declaram a **mesma** `expectedVersion`, então o perdedor não pode
 * ser recusado por CAS (a versão não avançou) — na prática ele cai no **single-flight
 * lock** e recebe `PUBLISH_IN_PROGRESS`. O teste aceita também `STALE_DRAFT` (se, por
 * ordem de agendamento, uma requisição chegasse após um bump — o que não ocorre aqui,
 * mas a asserção fica robusta a mudanças de implementação).
 */
const WEBMASTER = 'webmaster@estudemarxismo.test';

interface Harness {
  db: ReturnType<typeof createDatabase>['db'];
  close: () => void;
  req: (path: string, init?: { method?: string; body?: unknown }) => Promise<Response>;
  json: <T>(res: Response) => Promise<T>;
  publish: (id: string, expectedVersion: number) => Promise<Response>;
  save: (id: string, body: Record<string, unknown>) => Promise<Response>;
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

/** Deferred controlável para segurar uma requisição DENTRO do trecho crítico (push). */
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

  const save = (id: string, body: Record<string, unknown>) =>
    req(`/api/drafts/${id}`, { method: 'PATCH', body });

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
    save,
    createInReviewDraft,
    commitAndPushBranch,
    createPullRequest,
  };
}

describe('ADR-0010 — corrida de integração do publish (concorrência REAL)', () => {
  beforeEach(() => {
    // O registro de single-flight é module-level (por processo): isola cada caso.
    resetPublishLocks();
  });

  it('2 publishers concorrentes na MESMA revisão (Promise.all) → exatamente 1× 200 + 1× 409', async () => {
    const h = createHarness();
    try {
      const draft = await h.createInReviewDraft('race-mesma-revisao');

      // Disparadas JUNTAS, sem gate: a coordenação real (lock + CAS) decide o vencedor.
      const [resA, resB] = await Promise.all([h.publish(draft.id, 1), h.publish(draft.id, 1)]);

      const statuses = [resA.status, resB.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);

      const winner = resA.status === 200 ? resA : resB;
      const loser = resA.status === 409 ? resA : resB;
      expect((await h.json<{ published: boolean }>(winner)).published).toBe(true);

      const loserBody = await h.json<{ error: string }>(loser);
      expect(['PUBLISH_IN_PROGRESS', 'STALE_DRAFT']).toContain(loserBody.error);

      // EFEITOS COLATERAIS: o perdedor não toca o repositório/GitHub nem o banco —
      // exatamente 1 push, 1 PR, 1 linha em publish_requests e 1 em editorial_reviews.
      expect(h.commitAndPushBranch).toHaveBeenCalledTimes(1);
      expect(h.createPullRequest).toHaveBeenCalledTimes(1);
      expect(await h.db.select().from(publishRequests).all()).toHaveLength(1);
      expect(await h.db.select().from(editorialReviews).all()).toHaveLength(1);

      // BRANCH ÚNICO: o único push usou exatamente o branch editorial derivado.
      const pushedBranches = h.commitAndPushBranch.mock.calls.map(
        (call) => (call[0] as { branchName: string }).branchName,
      );
      expect(pushedBranches).toEqual(['editorial/glossario-race-mesma-revisao']);

      // A revisão terminou em `pr_open` (o vencedor publicou).
      const revision = await h.db
        .select()
        .from(contentRevisions)
        .where(eq(contentRevisions.id, draft.id))
        .get();
      expect(revision?.workflowStatus).toBe('pr_open');

      // SEM VAZAMENTO de lock.
      expect(activePublishLockCount()).toBe(0);
    } finally {
      h.close();
    }
  });

  it('o perdedor concorrente é recusado NA HORA (sem fila) e não escreve nada enquanto o 1º está no push', async () => {
    const h = createHarness();
    try {
      const draft = await h.createInReviewDraft('race-recusa-imediata');

      // Segura o 1º publish DENTRO do push (garante que o lock está retido quando o 2º chega).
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
      await entered.promise;

      const resB = await h.publish(draft.id, 1);
      expect(resB.status).toBe(409);
      const bodyB = await h.json<{ error: string; message: string; startedAt: string }>(resB);
      expect(bodyB.error).toBe('PUBLISH_IN_PROGRESS');
      expect(bodyB.message).toMatch(/andamento/i);
      expect(bodyB.startedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      // Nada aconteceu no perdedor (recusa ANTES de domínio/push/PR/DB).
      expect(h.commitAndPushBranch).toHaveBeenCalledTimes(1);
      expect(h.createPullRequest).not.toHaveBeenCalled();
      expect(await h.db.select().from(publishRequests).all()).toHaveLength(0);
      expect(await h.db.select().from(editorialReviews).all()).toHaveLength(0);

      gate.resolve();
      expect((await reqA).status).toBe(200);
      expect(activePublishLockCount()).toBe(0);
    } finally {
      h.close();
    }
  });

  it('edição concorrente ANTES do publish → 409 STALE_DRAFT com quem/quando; retry com a versão atual → 200', async () => {
    const h = createHarness();
    try {
      const draft = await h.createInReviewDraft('race-edicao-antes');

      // Save concorrente (outra aba/colaborador): CAS ok — a versão vai de 1 para 2.
      const saved = await h.save(draft.id, { title: 'Editado em outra aba', expectedVersion: 1 });
      expect(saved.status).toBe(200);

      // A aba obsoleta (carregou a v1) tenta publicar → recusada com quem/quando.
      const stale = await h.publish(draft.id, 1);
      expect(stale.status).toBe(409);
      const staleBody = await h.json<{
        error: string;
        currentVersion: number;
        lastEditedBy: string | null;
        lastEditedAt: string | null;
      }>(stale);
      expect(staleBody.error).toBe('STALE_DRAFT');
      expect(staleBody.currentVersion).toBe(2);
      expect(staleBody.lastEditedBy).toBeTruthy();
      expect(staleBody.lastEditedAt).toBeTruthy();
      // Nada tocou o repositório/GitHub nem o banco.
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
      expect(await h.db.select().from(publishRequests).all()).toHaveLength(0);

      // RETRY com a versão atual → conclui (caminho de recuperação do 409).
      const retry = await h.publish(draft.id, 2);
      expect(retry.status).toBe(200);
      expect((await h.json<{ published: boolean }>(retry)).published).toBe(true);
      expect(h.commitAndPushBranch).toHaveBeenCalledTimes(1);
      expect(await h.db.select().from(publishRequests).all()).toHaveLength(1);
      expect(await h.db.select().from(editorialReviews).all()).toHaveLength(1);
      expect(activePublishLockCount()).toBe(0);
    } finally {
      h.close();
    }
  });

  /**
   * ⚠️ **LACUNA CONHECIDA** (card de correção `t_9fa450f8`).
   *
   * O CAS do ADR-0010a é avaliado UMA vez, contra a revisão lida no início do handler
   * (`publish.ts:393` → guard em `:425`). Um save que comita DURANTE o publish (na janela
   * do push, segundos) não é reavaliado: o publish publica o **corpo velho** e grava
   * `pr_open`, deixando o CMS (v2) divergente da branch (v1). O single-flight lock não
   * cobre esse caminho (o save não consulta o lock).
   *
   * `it.fails` registra o **comportamento exigido** (409 `STALE_DRAFT`) como ainda NÃO
   * atendido — assim a suíte fica verde e o dia em que a janela for fechada este teste
   * "passa inesperadamente" (o vitest sinaliza), forçando a remoção do marcador.
   * Hoje: publish responde **200** e empurra conteúdo obsoleto.
   */
  it.fails(
    'edição concorrente DURANTE o publish deveria recusar com 409 STALE_DRAFT (lacuna — ver t_9fa450f8)',
    async () => {
      const h = createHarness();
      try {
        const draft = await h.createInReviewDraft('race-edicao-durante');

        // Segura o publish DENTRO do push (após o guard, antes da tx).
        const entered = deferred();
        const gate = deferred();
        h.commitAndPushBranch.mockImplementation(async (opts: { branchName: string }) => {
          entered.resolve();
          await gate.promise;
          return { commitSha: 'a'.repeat(40), branchName: opts.branchName };
        });

        const reqPublish = h.publish(draft.id, 1);
        await entered.promise; // o guard (v1) já passou; o publish está no push.

        // Save concorrente com CAS ok (a revisão está `in_review`) → versão 1 → 2.
        const saved = await h.save(draft.id, { title: 'Correção durante o publish', expectedVersion: 1 });
        expect(saved.status).toBe(200);

        gate.resolve();
        const res = await reqPublish;
        // COMPORTAMENTO EXIGIDO (hoje falha: a resposta é 200 e o corpo publicado é o velho).
        expect(res.status).toBe(409);
      } finally {
        h.close();
      }
    },
  );
});
