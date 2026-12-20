import { describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { categories, contentItems, contentRevisions, licenses, publishRequests, sources, users } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import { PUBLISH_ATTRIBUTION_LINE } from '../src/git/publish-attribution.js';
import type { SiteRepoService } from '../src/git/site-repo.js';
import { makeContentItem, makeContentRevision } from './factories/index.js';

const WEBMASTER = 'webmaster@estudemarxismo.test';
const ESCRITOR = 'escritor@estudemarxismo.test';
const COMMIT_SHA = 'd'.repeat(64);

interface Harness {
  db: ReturnType<typeof createDatabase>['db'];
  close: () => void;
  commitAndPushBranch: ReturnType<typeof vi.fn>;
  createPullRequest: ReturnType<typeof vi.fn>;
  req: (
    asEmail: string | null,
    path: string,
    init?: { method?: string; body?: unknown },
  ) => Promise<Response>;
}

function setupApp(): Harness {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });

  const commitAndPushBranch = vi.fn().mockResolvedValue({
    commitSha: COMMIT_SHA,
    branchName: 'editorial/categories-atlas',
  });
  const createPullRequest = vi.fn().mockResolvedValue({
    number: 14,
    url: 'https://github.com/estudemarxismo/site/pull/14',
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
    asEmail: string | null,
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<Response> {
    return app.request(path, {
      method: init.method ?? 'GET',
      headers: {
        ...(asEmail ? { 'Cf-Access-Jwt-Assertion': asEmail } : {}),
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  }

  return { db, close, commitAndPushBranch, createPullRequest, req };
}

async function categoryBySlug(h: Harness, slug: string) {
  const rows = await h.db.select().from(categories).all();
  return rows.find((c) => c.slug === slug)!;
}

/** Semeia um conteúdo ativo (item + revisão) referenciando a categoria. */
async function seedReferencedContent(h: Harness, categoryId: string): Promise<void> {
  const [user] = await h.db.select().from(users).all();
  const [license] = await h.db.select().from(licenses).all();
  const [source] = await h.db.select().from(sources).all();

  const item = makeContentItem({ createdBy: user.id });
  await h.db.insert(contentItems).values(item).run();
  const revision = makeContentRevision({
    contentItemId: item.id,
    createdBy: user.id,
    categoryId,
    sourceId: source.id,
    licenseCode: license.code,
  });
  await h.db.insert(contentRevisions).values(revision).run();
}

describe('Issue #14 — publish estrutural das categorias', () => {
  it('gera category-meta.ts com as 6 categorias, abre PR e grava publish_requests', async () => {
    const h = setupApp();
    try {
      const res = await h.req(WEBMASTER, '/api/webmaster/categories/publish', {
        method: 'POST',
        body: {},
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        published: boolean;
        branchName: string;
        relativePath: string;
        pr: { number: number };
      };
      expect(body.published).toBe(true);
      expect(body.branchName).toBe('editorial/categories-atlas');
      expect(body.relativePath).toBe('src/data/category-meta.ts');

      expect(h.commitAndPushBranch).toHaveBeenCalledOnce();
      const call = h.commitAndPushBranch.mock.calls[0][0] as {
        relativePath: string;
        fileContent: string;
        commitMessage: string;
      };
      expect(call.relativePath).toBe('src/data/category-meta.ts');
      expect(call.commitMessage).toContain('#14');
      expect(call.fileContent).toContain('export const CATEGORY_META_DATA');
      expect(call.fileContent).toContain("slug: 'materialismo-historico',");
      expect(call.fileContent).toContain("slug: 'questao-nacional-colonial',");

      // Achado W5 / decisão D2 (ADR-0014 §8.6): o histórico do GitHub é imutável —
      // nenhum e-mail no corpo do PR e o commit é assinado pelo App.
      const prInput = h.createPullRequest.mock.calls[0][0] as { body: string };
      expect(prInput.body).not.toContain(WEBMASTER);
      expect(prInput.body).not.toMatch(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/);
      expect(prInput.body).toContain(PUBLISH_ATTRIBUTION_LINE);
      // D2-c: o contrato de `commitAndPushBranch` não tem onde passar identidade humana.
      const gitInput = h.commitAndPushBranch.mock.calls[0][0] as Record<string, unknown>;
      expect(Object.keys(gitInput)).not.toContain('authorName');
      expect(Object.keys(gitInput)).not.toContain('authorEmail');

      const prs = await h.db
        .select()
        .from(publishRequests)
        .where(eq(publishRequests.scope, 'categories'))
        .all();
      expect(prs).toHaveLength(1);
      expect(prs[0].prNumber).toBe(14);
    } finally {
      h.close();
    }
  });

  it('BLOQUEIA remover categoria ainda referenciada pelo acervo (400 + sem Git)', async () => {
    const h = setupApp();
    try {
      const cat = await categoryBySlug(h, 'materialismo-historico');
      await seedReferencedContent(h, cat.id);
      // Arquivar a categoria diretamente (a rota de DELETE também protegeria).
      await h.db
        .update(categories)
        .set({ deletedAt: '2026-12-19T00:00:00.000Z' })
        .where(eq(categories.id, cat.id))
        .run();

      const res = await h.req(WEBMASTER, '/api/webmaster/categories/publish', {
        method: 'POST',
        body: {},
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string; errors: { message: string }[] };
      expect(body.error).toBe('CATEGORY_META_VALIDATION_ERROR');
      expect(
        body.errors.some(
          (e) => e.message.includes('materialismo-historico') && e.message.includes('referenciada'),
        ),
      ).toBe(true);
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });

  it('recusa publicar sem uma categoria canônica (400)', async () => {
    const h = setupApp();
    try {
      const cat = await categoryBySlug(h, 'teoria-critica');
      await h.db
        .update(categories)
        .set({ deletedAt: '2026-12-19T00:00:00.000Z' })
        .where(eq(categories.id, cat.id))
        .run();

      const res = await h.req(WEBMASTER, '/api/webmaster/categories/publish', {
        method: 'POST',
        body: {},
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string; errors: { message: string }[] };
      expect(body.error).toBe('CATEGORY_META_VALIDATION_ERROR');
      expect(body.errors.some((e) => e.message.includes('canônica'))).toBe(true);
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });

  it('exige o papel webmaster (escritor 403; anônimo 401)', async () => {
    const h = setupApp();
    try {
      await h.req(WEBMASTER, '/api/users', {
        method: 'POST',
        body: { email: ESCRITOR, name: 'Escritor de teste', role: 'escritor' },
      });
      expect(
        (
          await h.req(ESCRITOR, '/api/webmaster/categories/publish', { method: 'POST', body: {} })
        ).status,
      ).toBe(403);
      expect(
        (await h.req(null, '/api/webmaster/categories/publish', { method: 'POST', body: {} })).status,
      ).toBe(401);
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });
});
