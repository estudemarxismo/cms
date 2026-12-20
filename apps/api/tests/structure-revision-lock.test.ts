import { describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { createDatabase, withTransaction } from '../src/db/client.js';
import { auditLogs } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import type { SiteRepoService } from '../src/git/site-repo.js';
import { canEditStructureRow } from '../src/services/structure-workflow.js';

/**
 * Achado **W2** do review `docs/reviews/webmaster-endpoints-review.md` — lock de
 * edição das linhas estruturais em `pr_open`/`published`.
 *
 * Depois do publish estrutural, a linha passa a `pr_open` (e depois `published` no
 * merge). Até aqui os handlers de PATCH/PUT/DELETE não conferiam o estado: a edição
 * era aceita (200) e o CMS passava a divergir do arquivo/Pull Request — o site recebia
 * o valor antigo no merge. Contrato novo: `409 REVISION_LOCKED_STRUCTURE`, com o
 * caminho de reabertura explícito, como os drafts já fazem (`REVISION_LOCKED`).
 */

const WEBMASTER = 'webmaster@estudemarxismo.test';
const COMMIT_SHA = 'c'.repeat(40);

interface Harness {
  db: ReturnType<typeof createDatabase>['db'];
  sqlite: ReturnType<typeof createDatabase>['sqlite'];
  close: () => void;
  req: (
    path: string,
    init?: { method?: string; body?: unknown },
  ) => Promise<Response>;
  commitAndPushBranch: ReturnType<typeof vi.fn>;
  createPullRequest: ReturnType<typeof vi.fn>;
}

function setupApp(): Harness {
  const { db, sqlite, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });

  const commitAndPushBranch = vi.fn().mockResolvedValue({
    commitSha: COMMIT_SHA,
    branchName: 'editorial/navigation-header_main',
  });
  const createPullRequest = vi.fn().mockResolvedValue({
    number: 77,
    url: 'https://github.com/estudemarxismo/site/pull/77',
    state: 'open',
  });
  const siteRepo = { baseBranch: 'main', commitAndPushBranch } as unknown as SiteRepoService;
  const githubClient = { createPullRequest } as unknown as GitHubPublisherClient;

  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token.toLowerCase()}` }),
    siteRepo,
    githubClient,
    runAstroCheck: false,
  });

  async function req(
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<Response> {
    return app.request(path, {
      method: init.method ?? 'GET',
      headers: {
        'Cf-Access-Jwt-Assertion': WEBMASTER,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  }

  return { db, sqlite, close, req, commitAndPushBranch, createPullRequest };
}

/** Deferred controlável para segurar a fila de transações numa corrida determinística. */
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/** Deixa o event loop (microtasks/macrotasks) drenar uma volta. */
const flushMicrotasks = () => new Promise<void>((r) => setTimeout(r, 0));

/** Aguarda (com timeout) uma condição observável — sincroniza a corrida. */
async function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error('waitFor: condição não satisfeita a tempo');
    await flushMicrotasks();
  }
}

/** Id do menu de cabeçalho semeado pela migração 0002. */
async function headerMenuId(h: Harness): Promise<string> {
  const res = await h.req('/api/webmaster/navigation/menus');
  const menus = ((await res.json()) as { menus: { id: string; code: string }[] }).menus;
  return menus.find((m) => m.code === 'header_main')!.id;
}

/** Cria um item de navegação e devolve o id. */
async function createNavItem(h: Harness, body: Record<string, unknown>): Promise<string> {
  const menuId = await headerMenuId(h);
  const res = await h.req('/api/webmaster/navigation/items', {
    method: 'POST',
    body: { menuId, itemKind: 'link', ...body },
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { item: { id: string } }).item.id;
}

/** Semeia um cabeçalho publicável (1 link + CTA) e devolve o id do link. */
async function seedHeader(h: Harness): Promise<string> {
  const itemId = await createNavItem(h, { label: 'Início', href: '/', position: 0 });
  await createNavItem(h, { itemKind: 'cta', label: 'Comece aqui', href: '/trilhas/' });
  return itemId;
}

/** Publica o cabeçalho (marca os itens como `pr_open`). */
async function publishHeader(h: Harness): Promise<Response> {
  return h.req('/api/webmaster/navigation/publish', {
    method: 'POST',
    body: { menuCode: 'header_main' },
  });
}

/** Lê o item de navegação exposto pela API. */
async function getItem(h: Harness, id: string): Promise<Record<string, unknown>> {
  const res = await h.req(`/api/webmaster/navigation/items?menuId=${await headerMenuId(h)}`);
  const items = ((await res.json()) as { items: Record<string, unknown>[] }).items;
  return items.find((i) => i.id === id)!;
}

/** Força o `workflow_status` direto na linha (estados pós-merge não têm rota no CMS). */
function seedStatus(
  h: Harness,
  table: string,
  column: 'id' | 'key',
  id: string,
  status: string,
): void {
  h.sqlite.prepare(`UPDATE ${table} SET workflow_status = ? WHERE ${column} = ?`).run(status, id);
}

/** Conta auditorias por ação (prova que a mutação recusada não escreve nada). */
async function auditCount(h: Harness, action: string): Promise<number> {
  const logs = await h.db.select().from(auditLogs).where(eq(auditLogs.action, action)).all();
  return logs.length;
}

describe('W2 — lock de revisão estrutural (pr_open/published)', () => {
  it('PATCH depois do publish real (`pr_open`) ⇒ 409 REVISION_LOCKED_STRUCTURE, sem escrever', async () => {
    const h = setupApp();
    try {
      const itemId = await seedHeader(h);
      expect((await publishHeader(h)).status).toBe(200);

      const afterPublish = await getItem(h, itemId);
      expect(afterPublish.workflowStatus).toBe('pr_open');

      const patch = await h.req(`/api/webmaster/navigation/items/${itemId}`, {
        method: 'PATCH',
        body: { label: 'Rótulo alterado' },
      });
      expect(patch.status).toBe(409);
      const body = (await patch.json()) as { error: string; message: string };
      expect(body.error).toBe('REVISION_LOCKED_STRUCTURE');
      // A mensagem precisa dizer o caminho de saída, não só negar.
      expect(body.message).toMatch(/Pull Request/i);
      expect(body.message).toMatch(/changes_requested/);

      // Nada foi escrito: valor antigo intacto e nenhuma auditoria de update.
      expect((await getItem(h, itemId)).label).toBe('Início');
      expect(await auditCount(h, 'webmaster.navigation_item.updated')).toBe(0);
    } finally {
      h.close();
    }
  });

  it('PATCH/DELETE em `published` ⇒ 409; `draft`/`in_review`/`changes_requested` continuam editáveis', async () => {
    const h = setupApp();
    try {
      const itemId = await createNavItem(h, { label: 'Início', href: '/' });

      const patchAs = async (label: string, expected: number): Promise<Response> => {
        const res = await h.req(`/api/webmaster/navigation/items/${itemId}`, {
          method: 'PATCH',
          body: { label },
        });
        expect(res.status, `PATCH com label ${label}`).toBe(expected);
        return res;
      };

      expect(((await (await patchAs('Rascunho', 200)).json()) as { item: { label: string } }).item.label)
        .toBe('Rascunho');

      const toReview = await h.req(`/api/webmaster/navigation/items/${itemId}/status`, {
        method: 'POST',
        body: { status: 'in_review' },
      });
      expect(toReview.status).toBe(200);
      await patchAs('Em revisão', 200);

      const toChanges = await h.req(`/api/webmaster/navigation/items/${itemId}/status`, {
        method: 'POST',
        body: { status: 'changes_requested' },
      });
      expect(toChanges.status).toBe(200);
      await patchAs('Ajustes', 200);

      // `published` só é alcançável fora do CMS hoje (D1): semeia o estado na linha.
      seedStatus(h, 'navigation_items', 'id', itemId, 'published');
      const locked = await h.req(`/api/webmaster/navigation/items/${itemId}`, {
        method: 'PATCH',
        body: { label: 'Depois do merge' },
      });
      expect(locked.status).toBe(409);
      expect(((await locked.json()) as { error: string }).error).toBe('REVISION_LOCKED_STRUCTURE');
      expect((await getItem(h, itemId)).label).toBe('Ajustes');

      const del = await h.req(`/api/webmaster/navigation/items/${itemId}`, { method: 'DELETE' });
      expect(del.status).toBe(409);
      expect(((await del.json()) as { error: string }).error).toBe('REVISION_LOCKED_STRUCTURE');
      expect((await getItem(h, itemId)).deletedAt).toBeNull();
    } finally {
      h.close();
    }
  });

  it('PUT de setting em `pr_open`/`published` ⇒ 409 e valor intacto; `draft` grava', async () => {
    const h = setupApp();
    try {
      const key = 'brand.name';
      const put = (valueText: string) =>
        h.req(`/api/webmaster/settings/${key}`, {
          method: 'PUT',
          body: { groupCode: 'brand', valueType: 'string', valueText },
        });
      const getValue = async (): Promise<string> =>
        ((await (await h.req(`/api/webmaster/settings/${key}`)).json()) as {
          setting: { valueText: string };
        }).setting.valueText;

      expect((await put('Estude Marxismo')).status).toBe(201);
      seedStatus(h, 'site_settings', 'key', key, 'pr_open');
      const lockedPrOpen = await put('Valor novo');
      expect(lockedPrOpen.status).toBe(409);
      expect(((await lockedPrOpen.json()) as { error: string }).error).toBe(
        'REVISION_LOCKED_STRUCTURE',
      );
      expect(await getValue()).toBe('Estude Marxismo');

      seedStatus(h, 'site_settings', 'key', key, 'published');
      expect((await put('Valor pós-merge')).status).toBe(409);
      expect(await getValue()).toBe('Estude Marxismo');

      // Reaberto (archived → draft), o PUT volta a valer.
      seedStatus(h, 'site_settings', 'key', key, 'draft');
      expect((await put('Valor novo')).status).toBe(200);
      expect(await getValue()).toBe('Valor novo');
    } finally {
      h.close();
    }
  });

  it('FAQ: grupo e pergunta em `pr_open` recusam PATCH/DELETE; em `draft` continuam editáveis', async () => {
    const h = setupApp();
    try {
      const groupRes = await h.req('/api/webmaster/faq/groups', {
        method: 'POST',
        body: { slug: 'estudantes', eyebrow: 'Dúvidas', title: 'Perguntas' },
      });
      expect(groupRes.status).toBe(201);
      const groupId = ((await groupRes.json()) as { group: { id: string } }).group.id;

      const itemRes = await h.req('/api/webmaster/faq/items', {
        method: 'POST',
        body: { groupId, question: 'O que é?', answer: 'Materialismo histórico.' },
      });
      expect(itemRes.status).toBe(201);
      const itemId = ((await itemRes.json()) as { item: { id: string } }).item.id;

      // O publish estrutural do FAQ marca TODOS os grupos/perguntas ativos como pr_open.
      seedStatus(h, 'faq_groups', 'id', groupId, 'pr_open');
      seedStatus(h, 'faq_items', 'id', itemId, 'pr_open');

      const groupPatch = await h.req(`/api/webmaster/faq/groups/${groupId}`, {
        method: 'PATCH',
        body: { title: 'Título novo' },
      });
      expect(groupPatch.status).toBe(409);
      expect(((await groupPatch.json()) as { error: string }).error).toBe(
        'REVISION_LOCKED_STRUCTURE',
      );

      const itemPatch = await h.req(`/api/webmaster/faq/items/${itemId}`, {
        method: 'PATCH',
        body: { answer: 'Resposta nova.' },
      });
      expect(itemPatch.status).toBe(409);

      const itemDelete = await h.req(`/api/webmaster/faq/items/${itemId}`, { method: 'DELETE' });
      expect(itemDelete.status).toBe(409);
      expect(((await itemDelete.json()) as { error: string }).error).toBe(
        'REVISION_LOCKED_STRUCTURE',
      );

      // Reaberto, o PATCH volta a gravar (o lock é do estado, não do endpoint).
      seedStatus(h, 'faq_items', 'id', itemId, 'draft');
      const reopened = await h.req(`/api/webmaster/faq/items/${itemId}`, {
        method: 'PATCH',
        body: { answer: 'Resposta nova.' },
      });
      expect(reopened.status).toBe(200);
    } finally {
      h.close();
    }
  });

  it('reabrir por status (`pr_open` → `changes_requested`) libera a edição e o novo publish atualiza o PR', async () => {
    const h = setupApp();
    try {
      const itemId = await seedHeader(h);
      expect((await publishHeader(h)).status).toBe(200);

      const reopen = await h.req(`/api/webmaster/navigation/items/${itemId}/status`, {
        method: 'POST',
        body: { status: 'changes_requested' },
      });
      expect(reopen.status).toBe(200);
      expect(((await reopen.json()) as { item: { workflowStatus: string } }).item.workflowStatus).toBe(
        'changes_requested',
      );

      const patch = await h.req(`/api/webmaster/navigation/items/${itemId}`, {
        method: 'PATCH',
        body: { label: 'Início (revisado)' },
      });
      expect(patch.status).toBe(200);

      const republish = await publishHeader(h);
      expect(republish.status).toBe(200);
      expect(h.commitAndPushBranch).toHaveBeenCalledTimes(2);
      const lastCall = h.commitAndPushBranch.mock.calls[1][0] as { fileContent: string };
      expect(lastCall.fileContent).toContain('Início (revisado)');
    } finally {
      h.close();
    }
  });

  it('corrida P→S: publish comita `pr_open` entre a leitura e a escrita do PATCH ⇒ 409 (revalidação na tx)', async () => {
    const h = setupApp();
    try {
      const itemId = await seedHeader(h);

      // Retém a fila de transações (module-level) para ordenar `publish.tx → patch.tx`.
      const hold = deferred();
      const held = withTransaction(h.db, async () => {
        await hold.promise;
      });
      await flushMicrotasks();

      const publishReq = publishHeader(h);
      // O publish chega à fila de transações (createPullRequest é o último await antes dela).
      await waitFor(() => h.createPullRequest.mock.calls.length === 1);
      await flushMicrotasks();

      // O PATCH lê o item ainda em `draft` FORA da tx e enfileira atrás do publish.
      const patchReq = h.req(`/api/webmaster/navigation/items/${itemId}`, {
        method: 'PATCH',
        body: { label: 'Edição tardia' },
      });
      await flushMicrotasks();

      hold.resolve();
      await held;

      expect((await publishReq).status).toBe(200);
      const patchRes = await patchReq;
      expect(patchRes.status).toBe(409);
      expect(((await patchRes.json()) as { error: string }).error).toBe(
        'REVISION_LOCKED_STRUCTURE',
      );

      // Sem divergência: o item fica `pr_open` com o rótulo publicado (sem a edição tardia).
      const item = await getItem(h, itemId);
      expect(item.workflowStatus).toBe('pr_open');
      expect(item.label).toBe('Início');
    } finally {
      h.close();
    }
  });
});

describe('W2 — serviço: canEditStructureRow', () => {
  it('libera os estados editáveis e bloqueia pr_open/published com o caminho de reabertura', () => {
    for (const status of ['draft', 'in_review', 'changes_requested', 'archived']) {
      expect(canEditStructureRow(status), status).toEqual({ allowed: true });
    }

    const prOpen = canEditStructureRow('pr_open');
    expect(prOpen.allowed).toBe(false);
    expect(prOpen.reason).toMatch(/changes_requested/);
    expect(prOpen.reason).toMatch(/Pull Request/i);

    const published = canEditStructureRow('published');
    expect(published.allowed).toBe(false);
    expect(published.reason).toMatch(/archived/);
    expect(published.reason).toMatch(/draft/);
  });
});
