import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { publishRequests, revisionEvents } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import type { SiteRepoService } from '../src/git/site-repo.js';
import { parseGitHubRepositoryFullName } from '../src/routes/webhooks.js';

/**
 * Achados A4/A5/A7 do review `publicacao-via-pr` (20/12):
 * - A4: o webhook confere o repositório de origem do PR (`payload.repository.full_name`)
 *   contra o repositório do publicador — PR de outro repo com o MESMO número não transita.
 * - A5: `sync-pr` respeita a máquina de estados (`isWorkflowTransitionAllowed`) como o
 *   webhook — `archived`/`draft` não saltam para `published`.
 * - A7: contrato de rota do webhook (401/503/202) asserido pelo CÓDIGO de erro.
 */

const WEBHOOK_SECRET = 'test-webhook-secret-1234567890';
const WEBMASTER = 'webmaster@estudemarxismo.test';
const PR_NUMBER = 123;
const SITE_REPOSITORY = 'estudemarxismo/site';

function signBody(body: string, secret = WEBHOOK_SECRET) {
  return `sha256=${createHmac('sha256', secret).update(body, 'utf-8').digest('hex')}`;
}

function webhookHeaders(body: string, event = 'pull_request', secret = WEBHOOK_SECRET) {
  return {
    'Content-Type': 'application/json',
    'X-GitHub-Event': event,
    'X-Hub-Signature-256': signBody(body, secret),
  };
}

/** Payload de `pull_request.closed` mesclado; `repository: undefined` OMITE o bloco. */
function mergedPayload(
  prNumber: number,
  options: { repository?: string | null; branch?: string } = {},
) {
  const payload: Record<string, unknown> = {
    action: 'closed',
    number: prNumber,
    pull_request: {
      number: prNumber,
      merged: true,
      merged_at: '2026-12-20T04:00:00Z',
      merge_commit_sha: 'c'.repeat(64),
      head: { ref: options.branch ?? 'editorial/glossario-webhook-escopo' },
      base: { ref: 'main' },
    },
  };
  if ('repository' in options) {
    payload.repository = options.repository === null ? null : { full_name: options.repository };
  }
  return JSON.stringify(payload);
}

interface HarnessOptions {
  /** Repositório explícito no `createApp` (default: derivado do `siteRepo.remoteUrl`). */
  githubRepository?: string;
  /** Sem `siteRepo`/`githubRepository`, o webhook não tem como saber o repo esperado. */
  withoutSiteRepo?: boolean;
}

async function setupApp(options: HarnessOptions = {}) {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Pedro Webmaster',
  });

  const deleteRemoteBranch = vi.fn(async (_branchName: string) => true);
  const commitAndPushBranch = vi.fn(async (opts: { branchName: string }) => ({
    commitSha: 'f'.repeat(40),
    branchName: opts.branchName,
  }));
  const siteRepo = {
    repoPath: '/tmp/fake-site-repo',
    remoteUrl: 'https://github.com/estudemarxismo/site.git',
    baseBranch: 'main',
    commitAndPushBranch,
    deleteRemoteBranch,
  } as unknown as SiteRepoService;

  const createPullRequest = vi.fn(async () => ({
    number: PR_NUMBER,
    url: `https://github.com/estudemarxismo/site/pull/${PR_NUMBER}`,
    state: 'open',
  }));
  const getPullRequest = vi.fn();
  const githubClient: GitHubPublisherClient = {
    getInstallationToken: vi.fn(async () => 'mock-token'),
    createPullRequest,
    getPullRequest,
    closePullRequest: vi.fn(),
  };

  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token, sub: token }),
    siteRepo: options.withoutSiteRepo ? undefined : siteRepo,
    githubClient,
    githubWebhookSecret: WEBHOOK_SECRET,
    githubRepository: options.githubRepository,
  });

  const req = (path: string, init: { method?: string; body?: unknown } = {}) =>
    app.request(path, {
      method: init.method ?? 'GET',
      headers: {
        'Cf-Access-Jwt-Assertion': WEBMASTER,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });

  const postWebhook = (body: string, event = 'pull_request') =>
    app.request('/api/webhooks/github', {
      method: 'POST',
      headers: webhookHeaders(body, event),
      body,
    });

  /** Cria + envia para revisão + publica (abre o PR #123): devolve id e branch. */
  async function publish(slug: string): Promise<{ id: string; branchName: string }> {
    const createRes = await req('/api/drafts', {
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
    expect(createRes.status).toBe(201);
    const { draft } = (await createRes.json()) as { draft: { id: string } };
    const submit = await req(`/api/drafts/${draft.id}/status`, {
      method: 'POST',
      body: { status: 'in_review' },
    });
    expect(submit.status).toBe(200);
    const publishRes = await req(`/api/drafts/${draft.id}/publish`, {
      method: 'POST',
      body: { expectedVersion: 1 },
    });
    expect(publishRes.status).toBe(200);
    const published = (await publishRes.json()) as { branchName: string };
    return { id: draft.id, branchName: published.branchName };
  }

  const draftStatus = async (id: string) => {
    const detail = await req(`/api/drafts/${id}`);
    return ((await detail.json()) as { draft: { status: string } }).draft.status;
  };

  const publishedEvents = async () =>
    (await db.select().from(revisionEvents).all()).filter(
      (row) => row.eventType === 'published',
    );

  return {
    db,
    close,
    app,
    req,
    postWebhook,
    publish,
    draftStatus,
    publishedEvents,
    getPullRequest,
    deleteRemoteBranch,
  };
}

describe('A4 — webhook confere o repositório de origem do PR', () => {
  it('PR de OUTRO repositório com o mesmo número não transita o rascunho (202 ignored_repository)', async () => {
    const h = await setupApp();
    try {
      const { id, branchName } = await h.publish('webhook-escopo');
      // O payload malicioso traz o MESMO número de PR e a MESMA branch editorial —
      // só o repositório de origem difere. Sem o escopo, o lookup casaria por ambos.
      const body = mergedPayload(PR_NUMBER, {
        repository: 'estudemarxismo/outro-repo',
        branch: branchName,
      });

      const res = await h.postWebhook(body);
      expect(res.status).toBe(202);
      const json = (await res.json()) as { handled: boolean; reason: string; repository: string };
      expect(json.handled).toBe(false);
      expect(json.reason).toBe('ignored_repository');
      expect(json.repository).toBe('estudemarxismo/outro-repo');

      // Nada foi escrito: rascunho segue em `pr_open`, PR segue `open`, sem evento/Prune.
      expect(await h.draftStatus(id)).toBe('pr_open');
      const rows = await h.db.select().from(publishRequests).all();
      expect(rows[0].prStatus).toBe('open');
      expect(rows[0].mergedAt).toBeNull();
      expect(await h.publishedEvents()).toHaveLength(0);
      expect(h.deleteRemoteBranch).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });

  it('payload SEM bloco repository é recusado (fail-closed) e nada transita', async () => {
    const h = await setupApp();
    try {
      const { id } = await h.publish('webhook-sem-repo');
      const res = await h.postWebhook(mergedPayload(PR_NUMBER));

      expect(res.status).toBe(202);
      const json = (await res.json()) as { reason: string; repository: null };
      expect(json.reason).toBe('ignored_repository');
      expect(json.repository).toBeNull();
      expect(await h.draftStatus(id)).toBe('pr_open');
      expect(await h.publishedEvents()).toHaveLength(0);
    } finally {
      h.close();
    }
  });

  it('aceita o repositório derivado do remoteUrl do siteRepo (controle positivo)', async () => {
    const h = await setupApp();
    try {
      const { id } = await h.publish('webhook-repo-certo');
      const res = await h.postWebhook(mergedPayload(PR_NUMBER, { repository: SITE_REPOSITORY }));

      expect(res.status).toBe(200);
      expect(((await res.json()) as { status: string }).status).toBe('published');
      expect(await h.draftStatus(id)).toBe('published');
    } finally {
      h.close();
    }
  });

  it('sem siteRepo nem githubRepository o webhook fica inativo (503 WEBHOOK_REPOSITORY_NOT_CONFIGURED)', async () => {
    const h = await setupApp({ withoutSiteRepo: true });
    try {
      const res = await h.postWebhook(mergedPayload(PR_NUMBER, { repository: SITE_REPOSITORY }));
      expect(res.status).toBe(503);
      expect(((await res.json()) as { error: string }).error).toBe(
        'WEBHOOK_REPOSITORY_NOT_CONFIGURED',
      );
    } finally {
      h.close();
    }
  });
});

describe('A5 — sync-pr respeita a máquina de estados', () => {
  it('PR mesclado em rascunho ARCHIVED → 202 invalid_transition (não publica, não poda)', async () => {
    const h = await setupApp();
    try {
      const { id } = await h.publish('sync-pr-arquivado');
      const archive = await h.req(`/api/drafts/${id}/status`, {
        method: 'POST',
        body: { status: 'archived' },
      });
      expect(archive.status).toBe(200);

      h.getPullRequest.mockResolvedValueOnce({
        number: PR_NUMBER,
        url: `https://github.com/estudemarxismo/site/pull/${PR_NUMBER}`,
        state: 'closed',
        merged: true,
      });

      const res = await h.req(`/api/drafts/${id}/sync-pr`, { method: 'POST' });
      expect(res.status).toBe(202);
      const json = (await res.json()) as {
        handled: boolean;
        reason: string;
        fromStatus: string;
        prNumber: number;
      };
      expect(json.handled).toBe(false);
      expect(json.reason).toBe('invalid_transition');
      expect(json.fromStatus).toBe('archived');
      expect(json.prNumber).toBe(PR_NUMBER);

      // O rascunho continua arquivado e o registro do PR não foi "mergeado".
      expect(await h.draftStatus(id)).toBe('archived');
      const rows = await h.db.select().from(publishRequests).all();
      expect(rows[0].prStatus).toBe('open');
      expect(rows[0].mergedAt).toBeNull();
      expect(await h.publishedEvents()).toHaveLength(0);
      expect(h.deleteRemoteBranch).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });

  it('sync-pr de PR mesclado em pr_open continua 200 published e é idempotente', async () => {
    const h = await setupApp();
    try {
      const { id } = await h.publish('sync-pr-idempotente');
      const merged = {
        number: PR_NUMBER,
        url: `https://github.com/estudemarxismo/site/pull/${PR_NUMBER}`,
        state: 'closed',
        merged: true,
      };
      h.getPullRequest.mockResolvedValueOnce(merged);

      const first = await h.req(`/api/drafts/${id}/sync-pr`, { method: 'POST' });
      expect(first.status).toBe(200);
      expect(((await first.json()) as { status: string }).status).toBe('published');

      // Reenvio (mesh PR já processado): 200 idempotente, sem evento duplicado.
      h.getPullRequest.mockResolvedValueOnce(merged);
      const second = await h.req(`/api/drafts/${id}/sync-pr`, { method: 'POST' });
      expect(second.status).toBe(200);
      expect(((await second.json()) as { status: string }).status).toBe('published');
      expect(await h.publishedEvents()).toHaveLength(1);
    } finally {
      h.close();
    }
  });
});

describe('A7 — contrato de rota do webhook (códigos, não só status)', () => {
  it('401 INVALID_SIGNATURE quando a assinatura não casa', async () => {
    const h = await setupApp();
    try {
      const body = mergedPayload(PR_NUMBER, { repository: SITE_REPOSITORY });
      const res = await h.app.request('/api/webhooks/github', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-GitHub-Event': 'pull_request',
          'X-Hub-Signature-256': 'sha256=deadbeef',
        },
        body,
      });
      expect(res.status).toBe(401);
      const json = (await res.json()) as { error: string; message: string };
      expect(json.error).toBe('INVALID_SIGNATURE');
      expect(json.message).toBeTruthy();

      // Controle: a mesma rota com a assinatura correta NÃO responde 401.
      const ok = await h.app.request('/api/webhooks/github', {
        method: 'POST',
        headers: webhookHeaders(body),
        body,
      });
      expect(ok.status).not.toBe(401);
    } finally {
      h.close();
    }
  });

  it('503 WEBHOOK_NOT_CONFIGURED sem GITHUB_WEBHOOK_SECRET', async () => {
    const { db, close } = createDatabase(':memory:', { initialWebmasterEmail: WEBMASTER });
    try {
      const app = createApp({
        db,
        nodeEnv: 'production',
        verifier: async (token) => ({ email: token, sub: token }),
        githubWebhookSecret: '',
      });
      const body = mergedPayload(PR_NUMBER, { repository: SITE_REPOSITORY });
      const res = await app.request('/api/webhooks/github', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-GitHub-Event': 'pull_request',
          'X-Hub-Signature-256': signBody(body),
        },
        body,
      });
      expect(res.status).toBe(503);
      expect(((await res.json()) as { error: string }).error).toBe('WEBHOOK_NOT_CONFIGURED');
    } finally {
      close();
    }
  });

  it('202 ignored_event para evento que não é pull_request', async () => {
    const h = await setupApp();
    try {
      const body = mergedPayload(PR_NUMBER, { repository: SITE_REPOSITORY });
      const res = await h.postWebhook(body, 'push');
      expect(res.status).toBe(202);
      const json = (await res.json()) as { handled: boolean; reason: string; event: string };
      expect(json.handled).toBe(false);
      expect(json.reason).toBe('ignored_event');
      expect(json.event).toBe('push');
    } finally {
      h.close();
    }
  });
});

describe('A4 — parseGitHubRepositoryFullName (URLs de remoto GitHub)', () => {
  it('extrai owner/repo das formas HTTPS e SSH', () => {
    expect(parseGitHubRepositoryFullName('https://github.com/estudemarxismo/site.git')).toBe(
      SITE_REPOSITORY,
    );
    expect(parseGitHubRepositoryFullName('https://github.com/estudemarxismo/site')).toBe(
      SITE_REPOSITORY,
    );
    expect(parseGitHubRepositoryFullName('https://github.com/estudemarxismo/site/')).toBe(
      SITE_REPOSITORY,
    );
    expect(parseGitHubRepositoryFullName('git@github.com:estudemarxismo/site.git')).toBe(
      SITE_REPOSITORY,
    );
    expect(parseGitHubRepositoryFullName('ssh://git@github.com/estudemarxismo/site.git')).toBe(
      SITE_REPOSITORY,
    );
  });

  it('devolve undefined para remoto não-GitHub, malformado ou vazio', () => {
    expect(parseGitHubRepositoryFullName(undefined)).toBeUndefined();
    expect(parseGitHubRepositoryFullName('')).toBeUndefined();
    expect(parseGitHubRepositoryFullName('https://gitlab.com/estudemarxismo/site.git')).toBeUndefined();
    expect(parseGitHubRepositoryFullName('https://github.com/apenas-owner')).toBeUndefined();
    expect(parseGitHubRepositoryFullName('/tmp/local-remote.git')).toBeUndefined();
  });
});
