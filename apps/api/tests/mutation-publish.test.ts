import { describe, expect, it, vi } from 'vitest';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { publishRequests } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import { SiteRepoService } from '../src/git/site-repo.js';

/**
 * Issue #72 (Fase 6) — testes adicionais para matar mutantes sobreviventes do
 * router de publicação (`publish.ts`): 404/400/503 de pré-condições e o caminho
 * `sync-pr` (merge → published, poda de branch).
 */

const WEBMASTER = 'webmaster@estudemarxismo.test';

interface HarnessOptions {
  siteRepo?: SiteRepoService;
  githubClient?: GitHubPublisherClient;
}

function createHarness(options: HarnessOptions = {}) {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });

  const app = createApp({
    db,
    nodeEnv: 'development',
    devAuthEmail: WEBMASTER,
    siteRepo: options.siteRepo,
    githubClient: options.githubClient,
  });

  const req = (path: string, init: { method?: string; body?: unknown } = {}) =>
    app.request(path, {
      method: init.method ?? 'GET',
      headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });

  const createDraft = async (
    targetType: string,
    slug: string,
    payload: Record<string, unknown> = {},
  ): Promise<Draft> => {
    const res = await req('/api/drafts', {
      method: 'POST',
      body: { targetType, slug, title: `Título ${slug}`, payload, bodyMdx: 'Corpo.' },
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { draft: Draft }).draft;
  };

  const glossarioPayload = () => ({
    termo: 'Mais-valia',
    definicao_curta: 'Valor excedente apropriado pelo capital.',
    categoria_principal: 'economia-politica',
    status: 'publicado',
    licenca: 'CC BY-SA 4.0',
    fonte_nome: 'Redação Estude Marxismo',
    revisao_direitos_autorais: true,
  });

  const submit = (id: string) =>
    req(`/api/drafts/${id}/status`, { method: 'POST', body: { status: 'in_review' } });

  return { db, close, req, createDraft, glossarioPayload, submit };
}

function fakeSiteRepo(overrides: Partial<Record<string, unknown>> = {}) {
  const deleteRemoteBranch = vi.fn(async () => true);
  const commitAndPushBranch = vi.fn(async (opts: { branchName: string }) => ({
    commitSha: 'f'.repeat(40),
    branchName: opts.branchName,
  }));
  const service = {
    baseBranch: 'main',
    commitAndPushBranch,
    deleteRemoteBranch,
    ...overrides,
  } as unknown as SiteRepoService;
  return { service, commitAndPushBranch, deleteRemoteBranch };
}

function fakeGithub() {
  const createPullRequest = vi.fn(async () => ({
    number: 777,
    url: 'https://github.com/estudemarxismo/site/pull/777',
    state: 'open',
  }));
  const getPullRequest = vi.fn(async () => ({
    number: 777,
    url: 'https://github.com/estudemarxismo/site/pull/777',
    state: 'open',
    merged: false,
  }));
  const client = { getInstallationToken: vi.fn(async () => 't'), createPullRequest, getPullRequest };
  return { client: client as unknown as GitHubPublisherClient, createPullRequest, getPullRequest };
}

describe('#72 — publish: pré-condições de erro', () => {
  it('rascunho inexistente → 404 DRAFT_NOT_FOUND', async () => {
    const h = createHarness();
    try {
      const res = await h.req('/api/drafts/nao-existe/publish', { method: 'POST' });
      expect(res.status).toBe(404);
      expect(((await res.json()) as { error: string }).error).toBe('DRAFT_NOT_FOUND');
    } finally {
      h.close();
    }
  });

  it('alvo de publicação não suportado (footer) → 400 UNSUPPORTED_PUBLISH_TARGET', async () => {
    const h = createHarness();
    try {
      const footer = await h.createDraft('footer', 'site-footer', { columns: ['A'] });
      const res = await h.req(`/api/drafts/${footer.id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: string }).error).toBe('UNSUPPORTED_PUBLISH_TARGET');
    } finally {
      h.close();
    }
  });

  it('sem motor Git/GitHub configurado → 503 PUBLISHER_NOT_CONFIGURED', async () => {
    const h = createHarness();
    try {
      const draft = await h.createDraft('glossario', 'mais-valia-sem-motor', h.glossarioPayload());
      expect((await h.submit(draft.id)).status).toBe(200);
      const res = await h.req(`/api/drafts/${draft.id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(503);
      expect(((await res.json()) as { error: string }).error).toBe('PUBLISHER_NOT_CONFIGURED');
    } finally {
      h.close();
    }
  });
});

describe('#72 — sync-pr: pré-condições e transição por merge', () => {
  it('sem GitHub App configurado → 503 PUBLISHER_NOT_CONFIGURED', async () => {
    const h = createHarness();
    try {
      const res = await h.req('/api/drafts/qualquer/sync-pr', { method: 'POST' });
      expect(res.status).toBe(503);
    } finally {
      h.close();
    }
  });

  it('rascunho inexistente → 404 PR_NOT_FOUND', async () => {
    const gh = fakeGithub();
    const h = createHarness({ githubClient: gh.client });
    try {
      const res = await h.req('/api/drafts/nao-existe/sync-pr', { method: 'POST' });
      expect(res.status).toBe(404);
      expect(((await res.json()) as { error: string }).error).toBe('PR_NOT_FOUND');
    } finally {
      h.close();
    }
  });

  it('rascunho sem Pull Request associado → 404 PR_NOT_FOUND', async () => {
    const gh = fakeGithub();
    const h = createHarness({ githubClient: gh.client });
    try {
      const draft = await h.createDraft('glossario', 'sem-pr', h.glossarioPayload());
      const res = await h.req(`/api/drafts/${draft.id}/sync-pr`, { method: 'POST' });
      expect(res.status).toBe(404);
      expect(((await res.json()) as { error: string }).error).toBe('PR_NOT_FOUND');
    } finally {
      h.close();
    }
  });

  it('PR mergulhado → status published, grava merge e poda a branch editorial', async () => {
    const gh = fakeGithub();
    const site = fakeSiteRepo();
    const h = createHarness({ githubClient: gh.client, siteRepo: site.service });
    try {
      const draft = await h.createDraft('glossario', 'mais-valia-merge', h.glossarioPayload());
      expect((await h.submit(draft.id)).status).toBe(200);

      const publishRes = await h.req(`/api/drafts/${draft.id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(publishRes.status).toBe(200);
      const { branchName } = (await publishRes.json()) as { branchName: string };
      expect(branchName).toBe('editorial/glossario-mais-valia-merge');

      gh.getPullRequest.mockResolvedValueOnce({
        number: 777,
        url: 'https://github.com/estudemarxismo/site/pull/777',
        state: 'closed',
        merged: true,
      });

      const syncRes = await h.req(`/api/drafts/${draft.id}/sync-pr`, { method: 'POST' });
      expect(syncRes.status).toBe(200);
      expect(((await syncRes.json()) as { status: string }).status).toBe('published');

      expect(site.deleteRemoteBranch).toHaveBeenCalledWith(branchName);

      const rows = await h.db.select().from(publishRequests).all();
      expect(rows[0].prStatus).toBe('merged');
      expect(rows[0].mergedAt).toBeTruthy();
    } finally {
      h.close();
    }
  });

  it('PR ainda aberto → status preservado e sem poda', async () => {
    const gh = fakeGithub();
    const site = fakeSiteRepo();
    const h = createHarness({ githubClient: gh.client, siteRepo: site.service });
    try {
      const draft = await h.createDraft('glossario', 'mais-valia-aberto', h.glossarioPayload());
      expect((await h.submit(draft.id)).status).toBe(200);
      await h.req(`/api/drafts/${draft.id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });

      const syncRes = await h.req(`/api/drafts/${draft.id}/sync-pr`, { method: 'POST' });
      expect(syncRes.status).toBe(200);
      expect(((await syncRes.json()) as { status: string }).status).toBe('pr_open');
      expect(site.deleteRemoteBranch).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });
});
