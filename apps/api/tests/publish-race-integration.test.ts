import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase, withTransaction } from '../src/db/client.js';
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
 * 2. **Edição durante o publish (S→P)** — save concorrente (CAS ok) que comita v2 **na
 *    janela do push** → o publish obsoleto recusa com **409 `STALE_DRAFT`** + quem/quando
 *    **e compensa** o PR/branch já criados (Errata 2 do ADR-0010: revalidação fresca na tx).
 * 3. **Publish durante o save (P→S)** — o publish comita `pr_open` antes da tx do save →
 *    o save recusa com **409 `REVISION_LOCKED`** sem bump (simetria da Errata 2).
 * 4. **Merge venceu a corrida (S→P)** — o PR do corpo velho já foi **mesclado** quando a
 *    staleness é detectada → **409 `STALE_DRAFT`**, **sem** fechar o PR e **sem** apagar a
 *    branch (evidência preservada) + alerta `publish.stale_after_merge` (t_b01bfbc4 §2.a).
 * 5. **Retry após conflito** → republicar com a versão atual conclui.
 * 6. **Sem efeitos colaterais** → 1 linha em `publish_requests`/`editorial_reviews`,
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
  getPullRequest: ReturnType<typeof vi.fn>;
  closePullRequest: ReturnType<typeof vi.fn>;
  enableAutoMerge: ReturnType<typeof vi.fn>;
  deleteRemoteBranch: ReturnType<typeof vi.fn>;
  alertNotify: ReturnType<typeof vi.fn>;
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

/** Deixa a fila de microtasks/macrotasks drenar (uma volta no event loop). */
const flushMicrotasks = () => new Promise<void>((r) => setTimeout(r, 0));

/** Aguarda (com timeout) uma condição observável — usado para sincronizar corridas. */
async function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor: condição não satisfeita a tempo');
    await flushMicrotasks();
  }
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
  const deleteRemoteBranch = vi.fn(async () => true);
  const siteRepo = {
    baseBranch: 'main',
    commitAndPushBranch,
    deleteRemoteBranch,
  } as unknown as SiteRepoService;

  const createPullRequest = vi.fn(async () => ({
    number: 909,
    url: 'https://github.com/estudemarxismo/site/pull/909',
    state: 'open',
  }));
  const getPullRequest = vi.fn(async () => ({
    number: 909,
    url: 'https://github.com/estudemarxismo/site/pull/909',
    state: 'open',
    merged: false,
  }));
  const closePullRequest = vi.fn(async () => ({
    number: 909,
    url: 'https://github.com/estudemarxismo/site/pull/909',
    state: 'closed',
  }));
  const enableAutoMerge = vi.fn(async () => ({ enabled: true }));
  const githubClient: GitHubPublisherClient = {
    getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
    createPullRequest,
    getPullRequest,
    closePullRequest,
    enableAutoMerge,
  };

  // Sink de alertas espiado: prova que o caminho `merged` da compensação ALERTA (e que
  // os demais caminhos não alertam por engano).
  const alertNotify = vi.fn(async () => {});

  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token.toLowerCase()}` }),
    siteRepo,
    githubClient,
    alertSink: { enabled: true, notify: alertNotify },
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
    getPullRequest,
    closePullRequest,
    enableAutoMerge,
    deleteRemoteBranch,
    alertNotify,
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
   * **Caso 1 (S→P)** — a edição comita DURANTE o publish (janela do push).
   *
   * O guard de ENTRADA (`publish.ts`, avaliado contra o snapshot do início do handler)
   * não detecta o save que entra na janela do `commitAndPushBranch`. A revalidação
   * **fresca dentro da transação final** (Errata 2 do ADR-0010) vê a versão avançada →
   * `ROLLBACK` (nenhum bookkeeping) → **409 `STALE_DRAFT`** com quem/quando + compensação
   * do push/PR já ocorridos (fecha o PR, apaga a branch) para não deixar conteúdo velho
   * publicável. Sem isto, o publish publicava o **corpo velho** (200) e gravava `pr_open`,
   * divergindo CMS (v2) da branch (v1).
   */
  it('edição concorrente DURANTE o publish → 409 STALE_DRAFT + compensa PR/branch (S→P)', async () => {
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
      const saved = await h.save(draft.id, {
        title: 'Correção durante o publish',
        expectedVersion: 1,
      });
      expect(saved.status).toBe(200);

      gate.resolve();
      const res = await reqPublish;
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

      // COMPENSAÇÃO: o PR/branch com corpo velho não ficam pendentes.
      expect(h.closePullRequest).toHaveBeenCalledTimes(1);
      expect(h.closePullRequest).toHaveBeenCalledWith(909);
      expect(h.deleteRemoteBranch).toHaveBeenCalledWith('editorial/glossario-race-edicao-durante');
      // 409 NUNCA deixa auto-merge armado (achado M1): o armamento só acontece depois de
      // o bookkeeping estar persistido — o PR do corpo velho é fechado, não armado.
      expect(h.enableAutoMerge).not.toHaveBeenCalled();

      // NÃO-DIVERGÊNCIA: nenhum bookkeeping → sem `pr_open` espúrio; a revisão fica em
      // `in_review` na v2 (da edição), pronta para republicar com o corpo novo.
      expect(await h.db.select().from(publishRequests).all()).toHaveLength(0);
      expect(await h.db.select().from(editorialReviews).all()).toHaveLength(0);
      const revision = await h.db
        .select()
        .from(contentRevisions)
        .where(eq(contentRevisions.id, draft.id))
        .get();
      expect(revision?.workflowStatus).toBe('in_review');
      expect(revision?.version).toBe(2);
      expect(activePublishLockCount()).toBe(0);
    } finally {
      h.close();
    }
  });

  /**
   * **Caso 2 (P→S)** — o publish comita `pr_open` DURANTE o save.
   *
   * Achado do TL (simetria obrigatória): o save avalia `canEditRevision`/CAS **fora** da
   * transação (`drafts.ts`). Se o publish comita `pr_open` entre essa leitura e a tx do
   * save, a versão P→S gravaria conteúdo novo numa revisão já **somente-leitura** →
   * CMS ≠ branch. A revalidação **dentro da tx do save** devolve **409 `REVISION_LOCKED`**
   * sem bump. Reproduzido de forma determinística segurando a fila de transações
   * (mesma conexão) para ordenar `publish.tx → save.tx`.
   */
  it('publish comita pr_open DURANTE o save → 409 REVISION_LOCKED, sem bump (P→S)', async () => {
    const h = createHarness();
    try {
      const draft = await h.createInReviewDraft('race-pr-antes-do-save');

      // Segura a fila de transações para forçar a ordem P→S: os dois pedidos enfileiram
      // suas transações atrás da nossa; o publish enfileira primeiro, o save depois —
      // e o save já terá lido `in_review` (fora da tx) quando rodar, enxergando `pr_open`.
      const hold = deferred();
      const held = withTransaction(h.db, async () => {
        await hold.promise;
      });
      await flushMicrotasks();

      const publishReq = h.publish(draft.id, 1);
      // O publish chega até a fila (createPullRequest é o último await antes da tx final).
      await waitFor(() => h.createPullRequest.mock.calls.length === 1);
      await flushMicrotasks();

      // O save lê `in_review` fora da tx (a fila está retida) e enfileira atrás do publish.
      const saveReq = h.save(draft.id, { title: 'Edição tardia', expectedVersion: 1 });
      await flushMicrotasks();

      // Libera a fila: o publish comita `pr_open`; o save vê `pr_open` na tx → 409.
      hold.resolve();
      await held;

      expect((await publishReq).status).toBe(200);
      const saveRes = await saveReq;
      expect(saveRes.status).toBe(409);
      const saveBody = await h.json<{ error: string }>(saveRes);
      expect(saveBody.error).toBe('REVISION_LOCKED');

      // Sem bump nem divergência: revisão em `pr_open` na v1; publish contabilizado 1×.
      const revision = await h.db
        .select()
        .from(contentRevisions)
        .where(eq(contentRevisions.id, draft.id))
        .get();
      expect(revision?.workflowStatus).toBe('pr_open');
      expect(revision?.version).toBe(1);
      expect(await h.db.select().from(publishRequests).all()).toHaveLength(1);
      expect(await h.db.select().from(editorialReviews).all()).toHaveLength(1);
      // 200 com bookkeeping persistido → auto-merge armado 1× (depois da transação).
      expect(h.enableAutoMerge).toHaveBeenCalledOnce();
      expect(h.enableAutoMerge).toHaveBeenCalledWith(909, 'SQUASH');
      expect(activePublishLockCount()).toBe(0);
    } finally {
      h.close();
    }
  });

  /**
   * **Caso 3 (S→P, o merge venceu)** — a edição concorrente entra na janela do push, mas
   * quando a staleness é detectada o PR do corpo velho **já foi mesclado**.
   *
   * Decisão aprovada (`t_b01bfbc4` §2.a): nesse caso a compensação **não** fecha o PR e
   * **não** apaga a branch — ela é a evidência do conteúdo velho que pode ter entrado, e
   * a limpeza é **manual** (alerta `publish.stale_after_merge`, alinhado ao runbook). O
   * publish ainda responde **409 `STALE_DRAFT`** e não grava bookkeeping.
   */
  it('PR já MESCLADO quando a staleness é detectada → 409 STALE_DRAFT sem fechar/apagar a branch (S→P, merge venceu)', async () => {
    const h = createHarness();
    try {
      const draft = await h.createInReviewDraft('race-merge-venceu');

      // Segura o publish DENTRO do push (após o guard de entrada, antes da tx final).
      const entered = deferred();
      const gate = deferred();
      h.commitAndPushBranch.mockImplementation(async (opts: { branchName: string }) => {
        entered.resolve();
        await gate.promise;
        return { commitSha: 'a'.repeat(40), branchName: opts.branchName };
      });

      const reqPublish = h.publish(draft.id, 1);
      await entered.promise; // o guard (v1) já passou; o publish está no push.

      // Save concorrente com CAS ok (a revisão ainda está `in_review`) → versão 1 → 2.
      const saved = await h.save(draft.id, {
        title: 'Correção durante o publish',
        expectedVersion: 1,
      });
      expect(saved.status).toBe(200);

      // O PR do corpo velho foi MESCLADO antes de a staleness ser detectada.
      h.getPullRequest.mockResolvedValue({
        number: 909,
        url: 'https://github.com/estudemarxismo/site/pull/909',
        state: 'closed',
        merged: true,
      });

      gate.resolve();
      const res = await reqPublish;
      expect(res.status).toBe(409);
      const body = await h.json<{ error: string; currentVersion: number }>(res);
      expect(body.error).toBe('STALE_DRAFT');
      expect(body.currentVersion).toBe(2);

      // MERGE VENCEU: a branch é a evidência do incidente → nada de fechar o PR nem de
      // apagar a branch (a decisão manda revisão MANUAL)…
      expect(h.closePullRequest).not.toHaveBeenCalled();
      expect(h.deleteRemoteBranch).not.toHaveBeenCalled();
      expect(h.enableAutoMerge).not.toHaveBeenCalled();
      // …e o operador é avisado explicitamente (o texto do alerta promete branch preservada).
      expect(h.alertNotify).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'publish.stale_after_merge',
          code: 'PUBLISH_STALE_AFTER_MERGE',
          level: 'error',
        }),
      );

      // NÃO-DIVERGÊNCIA: nenhum bookkeeping → sem `pr_open` espúrio; a revisão fica em
      // `in_review` na v2 (da edição), pronta para republicar com o corpo novo.
      expect(await h.db.select().from(publishRequests).all()).toHaveLength(0);
      expect(await h.db.select().from(editorialReviews).all()).toHaveLength(0);
      const revision = await h.db
        .select()
        .from(contentRevisions)
        .where(eq(contentRevisions.id, draft.id))
        .get();
      expect(revision?.workflowStatus).toBe('in_review');
      expect(revision?.version).toBe(2);
      expect(activePublishLockCount()).toBe(0);
    } finally {
      h.close();
    }
  });
});
