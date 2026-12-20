import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { auditLogs, publishRequests, revisionEvents } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import type { SiteRepoService } from '../src/git/site-repo.js';

/**
 * P0 (17/12) — webhook `pull_request.closed` do PR **#54** (merge squash).
 *
 * Reproduz a entrega real `95893608-fa8c-11f1-9603-9207247881f9`
 * (`estudemarxismo/site`, PR #54, branch `editorial/textos-texto-classssico-1`
 * **deletada** no merge) e prova que o handler:
 * 1. localiza o `publish_requests` por `pr_number` — **sem** depender da branch
 *    remota (o `head.ref` do payload aponta para uma branch que não existe mais);
 * 2. transita `pr_open → published` e é idempotente;
 * 3. trata `closed` **sem** merge (`merged: false`) → `changes_requested`.
 */

const WEBHOOK_SECRET = 'test-webhook-secret-1234567890';
const WEBMASTER = 'webmaster@estudemarxismo.test';
const PR_NUMBER = 54;

/** Payload real da entrega do PR #54 (merge squash `c1c772e`), campos relevantes. */
const PR54_MERGED_PAYLOAD = JSON.stringify({
  action: 'closed',
  number: PR_NUMBER,
  pull_request: {
    number: PR_NUMBER,
    merged: true,
    merged_at: '2026-12-18T02:41:53Z',
    merge_commit_sha: 'c1c772e21807219762beb4c25827ad6043075a1acbb1200b450548d7572fc79c',
    html_url: `https://github.com/estudemarxismo/site/pull/${PR_NUMBER}`,
    head: {
      ref: 'editorial/textos-texto-classssico-1',
      sha: 'f17ed125716406d25c5955bf46bedb4d137c98bf73add66d47d4f56b9ebdfe43',
    },
    base: { ref: 'main' },
    merged_by: { login: 'opedropontes' },
    user: { login: 'estudemarxismo-cms[bot]' },
  },
  repository: { full_name: 'estudemarxismo/site' },
});

/** Mesmo PR fechado **sem** merge (branch abandonada). */
const PR54_CLOSED_UNMERGED_PAYLOAD = JSON.stringify({
  action: 'closed',
  number: PR_NUMBER,
  pull_request: {
    number: PR_NUMBER,
    merged: false,
    merged_at: null,
    head: { ref: 'editorial/textos-texto-classssico-1' },
    base: { ref: 'main' },
  },
  repository: { full_name: 'estudemarxismo/site' },
});

function signBody(body: string, secret = WEBHOOK_SECRET) {
  return `sha256=${createHmac('sha256', secret).update(body, 'utf-8').digest('hex')}`;
}

function webhookHeaders(body: string, event = 'pull_request') {
  return {
    'Content-Type': 'application/json',
    'X-GitHub-Event': event,
    'X-Hub-Signature-256': signBody(body),
  };
}

function createFakeSiteRepo() {
  const spies = {
    commitAndPushBranch: vi.fn(async (opts: { branchName: string }) => ({
      commitSha: 'f'.repeat(40),
      branchName: opts.branchName,
    })),
    deleteRemoteBranch: vi.fn(async (_branchName: string) => true),
  };
  const service = {
    repoPath: '/tmp/fake-site-repo',
    remoteUrl: 'https://github.com/estudemarxismo/site.git',
    baseBranch: 'main',
    ...spies,
  } as unknown as SiteRepoService;
  return { service, spies };
}

async function setupApp() {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Pedro Webmaster',
  });

  const fake = createFakeSiteRepo();
  // O publicador devolve o número REAL do PR (#54) — casa com a fixture da entrega.
  const createPullRequest = vi.fn().mockResolvedValue({
    number: PR_NUMBER,
    url: `https://github.com/estudemarxismo/site/pull/${PR_NUMBER}`,
    state: 'open',
  });
  const githubClient: GitHubPublisherClient = {
    getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
    createPullRequest,
    getPullRequest: vi.fn(),
    closePullRequest: vi.fn(),
  };

  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token, sub: token }),
    siteRepo: fake.service,
    githubClient,
    githubWebhookSecret: WEBHOOK_SECRET,
  });

  const req = (path: string, method = 'GET', body?: unknown, email = WEBMASTER) =>
    app.request(path, {
      method,
      headers: {
        'Cf-Access-Jwt-Assertion': email,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  async function createInReviewGlossario(slug: string): Promise<string> {
    const createRes = await req('/api/drafts', 'POST', {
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
    });
    expect(createRes.status).toBe(201);
    const { draft } = (await createRes.json()) as { draft: { id: string } };
    const submit = await req(`/api/drafts/${draft.id}/status`, 'POST', { status: 'in_review' });
    expect(submit.status).toBe(200);
    return draft.id;
  }

  /** Publica o rascunho (abre o PR) e devolve o id da revisão. */
  async function publish(slug: string): Promise<string> {
    const id = await createInReviewGlossario(slug);
    const res = await req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });
    expect(res.status).toBe(200);
    return id;
  }

  return { db, close, app, req, fake, githubClient, createInReviewGlossario, publish };
}

describe('P0 — webhook PR #54 (merged) flips pr_open → published', () => {
  it('localiza por pr_number (branch deletada no payload), transita e é idempotente', async () => {
    const ctx = await setupApp();
    try {
      const id = await ctx.publish('texto-classssico-1');

      const pre = (await ctx.db.select().from(publishRequests).all())[0];
      expect(pre.prNumber).toBe(PR_NUMBER);
      expect(pre.prStatus).toBe('open');

      const res = await ctx.app.request('/api/webhooks/github', {
        method: 'POST',
        headers: webhookHeaders(PR54_MERGED_PAYLOAD),
        body: PR54_MERGED_PAYLOAD,
      });
      expect(res.status).toBe(200);
      const json = (await res.json()) as { handled: boolean; status: string };
      expect(json.handled).toBe(true);
      expect(json.status).toBe('published');

      // Estado persistido: publish_requests + rascunho.
      const request = (await ctx.db.select().from(publishRequests).all())[0];
      expect(request.prStatus).toBe('merged');
      expect(request.mergedAt).toBeTruthy();

      const detail = await ctx.req(`/api/drafts/${id}`);
      expect(((await detail.json()) as { draft: { status: string } }).draft.status).toBe(
        'published',
      );

      const published = (await ctx.db.select().from(revisionEvents).all()).filter(
        (row) => row.eventType === 'published',
      );
      expect(published).toHaveLength(1);
      expect(published[0].fromStatus).toBe('pr_open');
      expect(published[0].toStatus).toBe('published');

      const audits = await ctx.db.select().from(auditLogs).all();
      expect(audits.some((row) => row.action === 'draft.pr_merged')).toBe(true);

      // Reenvio do GitHub (retry) → no-op idempotente, sem duplicar eventos.
      const resend = await ctx.app.request('/api/webhooks/github', {
        method: 'POST',
        headers: webhookHeaders(PR54_MERGED_PAYLOAD),
        body: PR54_MERGED_PAYLOAD,
      });
      expect(resend.status).toBe(200);
      expect(((await resend.json()) as { idempotent?: boolean }).idempotent).toBe(true);
      const after = (await ctx.db.select().from(revisionEvents).all()).filter(
        (row) => row.eventType === 'published',
      );
      expect(after).toHaveLength(1);
    } finally {
      ctx.close();
    }
  });

  it('transita mesmo com o head.ref AUSENTE no payload (não depende da branch remota)', async () => {
    const ctx = await setupApp();
    try {
      const id = await ctx.publish('sem-branch-no-payload');

      const body = JSON.stringify({
        action: 'closed',
        number: PR_NUMBER,
        pull_request: {
          number: PR_NUMBER,
          merged: true,
          merged_at: '2026-12-18T02:41:53Z',
          head: null,
        },
        // A4 (review de 20/12): o escopo do repositório é obrigatório — o GitHub
        // sempre envia `repository`, e o handler recusa o payload sem ele.
        repository: { full_name: 'estudemarxismo/site' },
      });
      const res = await ctx.app.request('/api/webhooks/github', {
        method: 'POST',
        headers: webhookHeaders(body),
        body,
      });
      expect(res.status).toBe(200);
      expect(((await res.json()) as { status: string }).status).toBe('published');

      const detail = await ctx.req(`/api/drafts/${id}`);
      expect(((await detail.json()) as { draft: { status: string } }).draft.status).toBe(
        'published',
      );
    } finally {
      ctx.close();
    }
  });
});

describe('P0 — webhook PR fechado SEM merge devolve o rascunho para ajustes', () => {
  it('closed + merged:false → pr_open → changes_requested (idempotente)', async () => {
    const ctx = await setupApp();
    try {
      const id = await ctx.publish('fechado-sem-merge');

      const res = await ctx.app.request('/api/webhooks/github', {
        method: 'POST',
        headers: webhookHeaders(PR54_CLOSED_UNMERGED_PAYLOAD),
        body: PR54_CLOSED_UNMERGED_PAYLOAD,
      });
      expect(res.status).toBe(200);
      const json = (await res.json()) as { handled: boolean; status: string };
      expect(json.handled).toBe(true);
      expect(json.status).toBe('changes_requested');

      // O rascunho NÃO fica preso em `pr_open`.
      const detail = await ctx.req(`/api/drafts/${id}`);
      expect(((await detail.json()) as { draft: { status: string } }).draft.status).toBe(
        'changes_requested',
      );

      const request = (await ctx.db.select().from(publishRequests).all())[0];
      expect(request.prStatus).toBe('closed');
      expect(request.mergedAt).toBeNull();

      const events = (await ctx.db.select().from(revisionEvents).all()).filter(
        (row) => row.eventType === 'changes_requested',
      );
      expect(events).toHaveLength(1);
      expect(events[0].fromStatus).toBe('pr_open');
      expect(events[0].toStatus).toBe('changes_requested');

      // Reenvio → idempotente.
      const resend = await ctx.app.request('/api/webhooks/github', {
        method: 'POST',
        headers: webhookHeaders(PR54_CLOSED_UNMERGED_PAYLOAD),
        body: PR54_CLOSED_UNMERGED_PAYLOAD,
      });
      expect(resend.status).toBe(200);
      expect(((await resend.json()) as { idempotent?: boolean }).idempotent).toBe(true);
      const after = (await ctx.db.select().from(revisionEvents).all()).filter(
        (row) => row.eventType === 'changes_requested',
      );
      expect(after).toHaveLength(1);
    } finally {
      ctx.close();
    }
  });

  it('PR fechado sem merge sem publish_request correspondente → 202 (nada a transitar)', async () => {
    const ctx = await setupApp();
    try {
      const body = JSON.stringify({
        action: 'closed',
        number: 999,
        pull_request: { number: 999, merged: false, head: { ref: 'editorial/inexistente' } },
        repository: { full_name: 'estudemarxismo/site' },
      });
      const res = await ctx.app.request('/api/webhooks/github', {
        method: 'POST',
        headers: webhookHeaders(body),
        body,
      });
      expect(res.status).toBe(202);
      expect(((await res.json()) as { reason: string }).reason).toBe(
        'publish_request_not_found',
      );
    } finally {
      ctx.close();
    }
  });
});
