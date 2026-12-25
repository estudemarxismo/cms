import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { publishRequests } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import type { SiteRepoService } from '../src/git/site-repo.js';
import { createLogger } from '../src/observability/logger.js';

/**
 * Auto-merge (squash) do PR de conteúdo — spec `pipeline-conteudo` §7.2 / ADR-0020 §2.6
 * (site#107).
 *
 * O publish de conteúdo arma `enableAutoMerge(pr.number, 'SQUASH')` **logo após**
 * `createPullRequest`, **não-fatal**: falha vira `warn` e a resposta do publish (200,
 * `published: true`, `prStatus: open`, rascunho `pr_open`) não muda. As rotas
 * `webmaster-*.ts` (PR de `src/data/*.ts` = código) **não** armam auto-merge (R11).
 */

const WEBMASTER = 'webmaster@estudemarxismo.test';
const COMMIT_SHA = 'b'.repeat(64);

interface Harness {
  db: ReturnType<typeof createDatabase>['db'];
  close: () => void;
  events: string[];
  lines: Array<Record<string, unknown>>;
  createPullRequest: ReturnType<typeof vi.fn>;
  enableAutoMerge: ReturnType<typeof vi.fn>;
  req: (path: string, init?: { method?: string; body?: unknown }) => Promise<Response>;
  createInReviewGlossario: (slug: string) => Promise<string>;
}

async function setupApp(): Promise<Harness> {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });

  const events: string[] = [];
  const commitAndPushBranch = vi.fn(async (opts: { branchName: string }) => {
    events.push('commitAndPushBranch');
    return { commitSha: COMMIT_SHA, branchName: opts.branchName };
  });
  const createPullRequest = vi.fn(async () => {
    events.push('createPullRequest');
    return {
      number: 123,
      url: 'https://github.com/estudemarxismo/site/pull/123',
      state: 'open',
    };
  });
  const enableAutoMerge = vi.fn(async () => {
    events.push('enableAutoMerge');
    return { enabled: true };
  });
  const getPullRequest = vi.fn(async () => ({
    number: 123,
    url: 'https://github.com/estudemarxismo/site/pull/123',
    state: 'closed',
    merged: true,
  }));
  const closePullRequest = vi.fn(async () => ({
    number: 123,
    url: 'https://github.com/estudemarxismo/site/pull/123',
    state: 'closed',
    merged: false,
  }));

  const siteRepo = {
    repoPath: '/tmp/fake-site-repo',
    remoteUrl: 'https://github.com/estudemarxismo/site.git',
    baseBranch: 'main',
    commitAndPushBranch,
  } as unknown as SiteRepoService;
  const githubClient = {
    getInstallationToken: vi.fn(async () => 'ghs_mock_token'),
    createPullRequest,
    getPullRequest,
    closePullRequest,
    enableAutoMerge,
  } as unknown as GitHubPublisherClient;

  const lines: Array<Record<string, unknown>> = [];
  const logger = createLogger({
    level: 'debug',
    sink: (line) => lines.push(JSON.parse(line) as Record<string, unknown>),
  });

  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token, sub: token }),
    siteRepo,
    githubClient,
    runAstroCheck: false,
    logger,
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

  async function createInReviewGlossario(slug: string): Promise<string> {
    const created = await req('/api/drafts', {
      method: 'POST',
      body: {
        targetType: 'glossario',
        slug,
        title: `Verbete ${slug}`,
        payload: {
          termo: `Verbete ${slug}`,
          definicao_curta: 'Definição curta e válida para o grafo de conhecimento do site.',
          categoria_principal: 'economia-politica',
          status: 'publicado',
          licenca: 'CC BY-SA 4.0',
          fonte_nome: 'Redação Estude Marxismo',
          revisao_direitos_autorais: true,
        },
        bodyMdx: 'Corpo do verbete.',
      },
    });
    expect(created.status).toBe(201);
    const { draft } = (await created.json()) as { draft: { id: string } };
    const submitted = await req(`/api/drafts/${draft.id}/status`, {
      method: 'POST',
      body: { status: 'in_review' },
    });
    expect(submitted.status).toBe(200);
    return draft.id;
  }

  return {
    db,
    close,
    events,
    lines,
    createPullRequest,
    enableAutoMerge,
    req,
    createInReviewGlossario,
  };
}

/** Cria um item de navegação no menu `header_main` (semeado pela migração) e devolve o id. */
async function createHeaderItem(h: Harness, body: Record<string, unknown>): Promise<string> {
  const menus = await h.req('/api/webmaster/navigation/menus');
  const header = ((await menus.json()) as { menus: { id: string; code: string }[] }).menus.find(
    (menu) => menu.code === 'header_main',
  )!;
  const res = await h.req('/api/webmaster/navigation/items', {
    method: 'POST',
    body: { menuId: header.id, ...body },
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { item: { id: string } }).item.id;
}

/** Semeia um cabeçalho válido para o publish de navegação (2 links + 1 submenu + CTA). */
async function seedHeader(h: Harness): Promise<void> {
  await createHeaderItem(h, { itemKind: 'link', label: 'Início', href: '/', position: 0 });
  const groupId = await createHeaderItem(h, {
    itemKind: 'group',
    label: 'Conteúdos',
    href: '/textos/',
    position: 1,
  });
  await createHeaderItem(h, {
    itemKind: 'link',
    label: 'Autores',
    href: '/textos/autores/',
    parentId: groupId,
    position: 0,
  });
  await createHeaderItem(h, {
    itemKind: 'cta',
    label: 'Por onde começar?',
    href: '/trilhas/#diagnostico',
    position: 2,
  });
}

describe('site#107 — publish de conteúdo arma o auto-merge (squash) do PR', () => {
  it('chama enableAutoMerge(pr.number, SQUASH) 1× depois de createPullRequest, sem mudar a resposta', async () => {
    const h = await setupApp();
    try {
      const id = await h.createInReviewGlossario('mais-valia-automerge');
      const res = await h.req(`/api/drafts/${id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        published: boolean;
        branchName: string;
        pr: { number: number };
      };
      expect(body.published).toBe(true);
      expect(body.branchName).toBe('editorial/glossario-mais-valia-automerge');
      expect(body.pr.number).toBe(123);

      expect(h.enableAutoMerge).toHaveBeenCalledOnce();
      expect(h.enableAutoMerge).toHaveBeenCalledWith(123, 'SQUASH');
      // Ordem: o auto-merge é armado logo depois de o PR existir.
      expect(h.events).toEqual(['commitAndPushBranch', 'createPullRequest', 'enableAutoMerge']);

      // A resposta do publish não ganha campo de auto-merge (contrato inalterado).
      expect(Object.keys(body).sort()).toEqual([
        'branchName',
        'commitSha',
        'media',
        'pr',
        'published',
        'relativePath',
        'variants',
      ]);
      // Bookkeeping inalterado: prStatus `open` e rascunho `pr_open`.
      const [request] = await h.db.select().from(publishRequests).all();
      expect(request.prStatus).toBe('open');
      const detail = await h.req(`/api/drafts/${id}`);
      expect(((await detail.json()) as { draft: { status: string } }).draft.status).toBe('pr_open');

      const info = h.lines.find((line) => line.msg === 'publish.auto_merge_armed');
      expect(info?.level).toBe('info');
      expect(info?.prNumber).toBe(123);
      expect(info?.draftSlug).toBe('mais-valia-automerge');
    } finally {
      h.close();
    }
  });

  it('com PR reutilizado (criado antes) arma o auto-merge no número devolvido pelo createPullRequest', async () => {
    const h = await setupApp();
    try {
      h.createPullRequest.mockResolvedValueOnce({
        number: 77,
        url: 'https://github.com/estudemarxismo/site/pull/77',
        state: 'open',
      });
      const id = await h.createInReviewGlossario('mais-valia-reusado');
      const res = await h.req(`/api/drafts/${id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(200);
      expect(h.enableAutoMerge).toHaveBeenCalledOnce();
      expect(h.enableAutoMerge).toHaveBeenCalledWith(77, 'SQUASH');
    } finally {
      h.close();
    }
  });

  it('enabled:false (ex.: allow_auto_merge=false) → publish segue 200/published e grava warn com o reason', async () => {
    const h = await setupApp();
    try {
      const reason = 'allow_auto_merge está desligado em estudemarxismo/site';
      h.enableAutoMerge.mockResolvedValueOnce({ enabled: false, reason });
      const id = await h.createInReviewGlossario('mais-valia-sem-automerge');
      const res = await h.req(`/api/drafts/${id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { published: boolean; pr: { number: number } };
      expect(body.published).toBe(true);
      expect(body.pr.number).toBe(123);

      // Estado editorial e bookkeeping seguem o caminho normal do publish.
      const [request] = await h.db.select().from(publishRequests).all();
      expect(request.prStatus).toBe('open');
      const detail = await h.req(`/api/drafts/${id}`);
      expect(((await detail.json()) as { draft: { status: string } }).draft.status).toBe('pr_open');

      const warn = h.lines.find((line) => line.msg === 'publish.auto_merge_failed');
      expect(warn?.level).toBe('warn');
      expect(warn?.prNumber).toBe(123);
      expect(warn?.reason).toBe(reason);
      expect(h.lines.some((line) => line.level === 'error')).toBe(false);
    } finally {
      h.close();
    }
  });

  it('enableAutoMerge lançando (cliente fora do contrato) → publish segue 200/published e grava warn', async () => {
    const h = await setupApp();
    try {
      h.enableAutoMerge.mockRejectedValueOnce(new Error('falha inesperada no cliente'));
      const id = await h.createInReviewGlossario('mais-valia-throw');
      const res = await h.req(`/api/drafts/${id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { published: boolean };
      expect(body.published).toBe(true);

      const warn = h.lines.find((line) => line.msg === 'publish.auto_merge_failed');
      expect(warn?.level).toBe('warn');
      expect(String(warn?.reason)).toContain('falha inesperada no cliente');
      expect(h.lines.some((line) => line.level === 'error')).toBe(false);
    } finally {
      h.close();
    }
  });
});

describe('site#107 — rotas webmaster (PR de código em src/data/*.ts) NÃO armam auto-merge', () => {
  it('footer, faq, categories e navigation publicam via PR sem chamar enableAutoMerge', async () => {
    const h = await setupApp();
    try {
      for (const scope of ['footer', 'faq', 'categories']) {
        const res = await h.req(`/api/webmaster/${scope}/publish`, {
          method: 'POST',
          body: {},
        });
        expect(res.status, `publish de ${scope}`).toBe(200);
      }
      // A navegação exige um cabeçalho válido (o resto vem semeado pela migração).
      await seedHeader(h);
      const nav = await h.req('/api/webmaster/navigation/publish', {
        method: 'POST',
        body: {},
      });
      expect(nav.status).toBe(200);

      expect(h.createPullRequest).toHaveBeenCalledTimes(4);
      expect(h.enableAutoMerge).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });

  it('guard estático (R11): enableAutoMerge só existe em github-app.ts, e2e-mock-github.ts e routes/publish.ts', () => {
    const srcDir = fileURLToPath(new URL('../src', import.meta.url));
    const hits = readdirSync(srcDir, { recursive: true })
      .map((entry) => String(entry))
      .filter((entry) => entry.endsWith('.ts'))
      .filter((entry) => readFileSync(join(srcDir, entry), 'utf-8').includes('enableAutoMerge'))
      .map((entry) => relative(srcDir, join(srcDir, entry)).split(sep).join('/'))
      .sort();

    expect(hits).toEqual(['git/e2e-mock-github.ts', 'git/github-app.ts', 'routes/publish.ts']);
  });
});
