import { describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { faqGroups, faqItems, publishRequests } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import { PUBLISH_ATTRIBUTION_LINE } from '../src/git/publish-attribution.js';
import type { SiteRepoService } from '../src/git/site-repo.js';

const WEBMASTER = 'webmaster@estudemarxismo.test';
const ESCRITOR = 'escritor@estudemarxismo.test';
const COMMIT_SHA = 'c'.repeat(64);

interface Harness {
  db: ReturnType<typeof createDatabase>['db'];
  sqlite: ReturnType<typeof createDatabase>['sqlite'];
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
  const { db, sqlite, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });

  const commitAndPushBranch = vi.fn().mockResolvedValue({
    commitSha: COMMIT_SHA,
    branchName: 'editorial/faq-pagina',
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

  return { db, sqlite, close, commitAndPushBranch, createPullRequest, req };
}

interface FaqGroupDto {
  id: string;
  slug: string;
  eyebrow: string;
  title: string;
}
interface FaqItemDto {
  id: string;
  groupId: string;
  question: string;
}

async function faqGroupsOf(h: Harness): Promise<FaqGroupDto[]> {
  const res = await h.req(WEBMASTER, '/api/webmaster/faq/groups');
  return ((await res.json()) as { groups: FaqGroupDto[] }).groups;
}

async function faqItemsOf(h: Harness): Promise<FaqItemDto[]> {
  const res = await h.req(WEBMASTER, '/api/webmaster/faq/items');
  return ((await res.json()) as { items: FaqItemDto[] }).items;
}

describe('Issue #14 — seed do FAQ (migração 0013)', () => {
  it('semeia os 3 grupos vigentes com as perguntas', async () => {
    const h = setupApp();
    try {
      const groups = await faqGroupsOf(h);
      expect(groups.map((g) => g.slug)).toEqual(['comecar', 'mitos', 'plataforma']);
      const items = await faqItemsOf(h);
      expect(items).toHaveLength(12);
      expect(items.some((i) => i.question.startsWith('Nunca li Marx'))).toBe(true);
    } finally {
      h.close();
    }
  });
});

describe('Issue #14 — publish estrutural do FAQ', () => {
  it('gera faq.ts, abre PR, grava publish_requests e marca grupos/itens pr_open', async () => {
    const h = setupApp();
    try {
      const res = await h.req(WEBMASTER, '/api/webmaster/faq/publish', { method: 'POST', body: {} });
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        published: boolean;
        branchName: string;
        relativePath: string;
        pr: { number: number };
      };
      expect(body.published).toBe(true);
      expect(body.branchName).toBe('editorial/faq-pagina');
      expect(body.relativePath).toBe('src/data/faq.ts');
      expect(body.pr.number).toBe(14);

      expect(h.commitAndPushBranch).toHaveBeenCalledOnce();
      const call = h.commitAndPushBranch.mock.calls[0][0] as {
        relativePath: string;
        fileContent: string;
        commitMessage: string;
        runAstroCheck: boolean;
      };
      expect(call.relativePath).toBe('src/data/faq.ts');
      expect(call.commitMessage).toContain('#14');
      expect(call.runAstroCheck).toBe(false);
      expect(call.fileContent).toContain('export const FAQ_GROUPS');
      expect(call.fileContent).toContain("id: 'comecar',");
      expect(call.fileContent).toContain("linkHref: '/trilhas/#primeiros-passos',");
      expect(h.createPullRequest).toHaveBeenCalledOnce();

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
        .where(eq(publishRequests.scope, 'faq'))
        .all();
      expect(prs).toHaveLength(1);
      expect(prs[0].prNumber).toBe(14);
      expect(prs[0].prStatus).toBe('open');

      const groups = await h.db.select().from(faqGroups).all();
      expect(groups.every((g) => g.workflowStatus === 'pr_open')).toBe(true);
      const items = await h.db.select().from(faqItems).all();
      expect(items.every((i) => i.workflowStatus === 'pr_open')).toBe(true);
    } finally {
      h.close();
    }
  });

  it('recusa link interno inválido (400 FAQ_VALIDATION_ERROR, sem tocar no Git)', async () => {
    const h = setupApp();
    try {
      const items = await faqItemsOf(h);
      const patch = await h.req(WEBMASTER, `/api/webmaster/faq/items/${items[0].id}`, {
        method: 'PATCH',
        body: { linkLabel: 'Quebrado', linkHref: '/rota-inexistente/' },
      });
      expect(patch.status).toBe(200);

      const res = await h.req(WEBMASTER, '/api/webmaster/faq/publish', { method: 'POST', body: {} });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string; errors: { message: string }[] };
      expect(body.error).toBe('FAQ_VALIDATION_ERROR');
      expect(body.errors.some((e) => e.message.includes('não corresponde a nenhuma rota'))).toBe(true);
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });

  it('achado W3 — recusa publicar linkHref com esquema proibido já gravado no banco', async () => {
    const h = setupApp();
    try {
      const items = await faqItemsOf(h);
      // Simula um valor gravado ANTES da allowlist (a borda hoje recusaria o PATCH).
      h.sqlite
        .prepare('UPDATE faq_items SET link_label = ?, link_href = ? WHERE id = ?')
        .run('Clique', 'javascript:alert(1)', items[0].id);

      const res = await h.req(WEBMASTER, '/api/webmaster/faq/publish', { method: 'POST', body: {} });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string; errors: { message: string }[] };
      expect(body.error).toBe('FAQ_VALIDATION_ERROR');
      expect(body.errors.some((e) => e.message.includes('não é permitido'))).toBe(true);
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
        (await h.req(ESCRITOR, '/api/webmaster/faq/publish', { method: 'POST', body: {} })).status,
      ).toBe(403);
      expect(
        (await h.req(null, '/api/webmaster/faq/publish', { method: 'POST', body: {} })).status,
      ).toBe(401);
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });

  it('responde 503 quando o motor Git/GitHub não está configurado', async () => {
    const { db, close } = createDatabase(':memory:', {
      initialWebmasterEmail: WEBMASTER,
      initialWebmasterName: 'Webmaster',
    });
    try {
      const app = createApp({
        db,
        nodeEnv: 'production',
        verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token}` }),
      });
      const res = await app.request('/api/webmaster/faq/publish', {
        method: 'POST',
        headers: { 'Cf-Access-Jwt-Assertion': WEBMASTER, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      expect(res.status).toBe(503);
      expect(((await res.json()) as { error: string }).error).toBe('PUBLISHER_NOT_CONFIGURED');
    } finally {
      close();
    }
  });
});
