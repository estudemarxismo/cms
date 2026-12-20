import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { auditLogs, publishRequests, revisionEvents } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import {
  AstroCheckError,
  buildGitAuthEnv,
  GitPushError,
  resolveAstroCheckTimeoutMs,
  SiteRepoService,
  withRepoLock,
  type SiteRepoService as SiteRepoServiceType,
} from '../src/git/site-repo.js';
import { verifyGitHubSignature } from '../src/routes/webhooks.js';

/**
 * Etapa 0.10 (#45) — endurecimento do motor de publicação:
 * 1. `astro check` on por padrão + erro 422 coerente;
 * 2. webhook GitHub (merge → published);
 * 3. mutex por repoPath;
 * 4. prune de `editorial/*` só após merge;
 * 5. token do GitHub fora da URL.
 */

const WEBHOOK_SECRET = 'test-webhook-secret-1234567890';
const WEBMASTER = 'webmaster@estudemarxismo.test';

interface FakeSiteRepoSpies {
  commitAndPushBranch: ReturnType<typeof vi.fn>;
  deleteRemoteBranch: ReturnType<typeof vi.fn>;
}

function createFakeSiteRepo(overrides: Partial<Record<string, unknown>> = {}) {
  const spies: FakeSiteRepoSpies = {
    commitAndPushBranch: vi.fn(
      async (opts: { branchName: string; runAstroCheck?: boolean }) => ({
        commitSha: 'f'.repeat(40),
        branchName: opts.branchName,
      }),
    ),
    deleteRemoteBranch: vi.fn(async (_branchName: string) => true),
  };
  const service = {
    repoPath: '/tmp/fake-site-repo',
    remoteUrl: 'https://github.com/estudemarxismo/site.git',
    baseBranch: 'main',
    ...spies,
    ...overrides,
  } as unknown as SiteRepoServiceType;
  return { service, spies };
}

function createBareFixture() {
  const root = mkdtempSync(join(tmpdir(), 'estudemarxismo-hardening-'));
  const bareDir = join(root, 'remote.git');
  const seedDir = join(root, 'seed');
  const cloneDir = join(root, 'workspace-site');

  mkdirSync(bareDir, { recursive: true });
  execFileSync('git', ['init', '--bare', '--initial-branch=main', bareDir]);
  mkdirSync(seedDir, { recursive: true });
  execFileSync('git', ['init', '--initial-branch=main'], { cwd: seedDir });
  writeFileSync(join(seedDir, 'README.md'), '# site\n', 'utf-8');
  execFileSync('git', ['add', '.'], { cwd: seedDir });
  execFileSync(
    'git',
    ['-c', 'user.name=Seed', '-c', 'user.email=seed@estudemarxismo.test', 'commit', '-m', 'seed'],
    { cwd: seedDir },
  );
  execFileSync('git', ['remote', 'add', 'origin', bareDir], { cwd: seedDir });
  execFileSync('git', ['push', '-u', 'origin', 'main'], { cwd: seedDir });

  return { root, bareDir, cloneDir, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

async function setupApp(options: { siteRepo?: SiteRepoServiceType; runAstroCheck?: boolean } = {}) {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Pedro Webmaster',
  });

  const siteRepo = options.siteRepo ?? createFakeSiteRepo().service;
  const createPullRequest = vi.fn().mockResolvedValue({
    number: 123,
    url: 'https://github.com/estudemarxismo/site/pull/123',
    state: 'open',
  });
  const githubClient: GitHubPublisherClient = {
    getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
    createPullRequest,
    getPullRequest: vi.fn(),
  };

  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token, sub: token }),
    siteRepo,
    githubClient,
    runAstroCheck: options.runAstroCheck,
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

  return { db, close, app, req, siteRepo, githubClient, createInReviewGlossario };
}

function prMergedBody(prNumber: number, branchName: string): string {
  return JSON.stringify({
    action: 'closed',
    number: prNumber,
    pull_request: {
      number: prNumber,
      merged: true,
      merge_commit_sha: 'a'.repeat(40),
      html_url: `https://github.com/estudemarxismo/site/pull/${prNumber}`,
      head: { ref: branchName },
      base: { ref: 'main' },
      merged_by: { login: 'pedro-webmaster' },
    },
    repository: { full_name: 'estudemarxismo/site' },
  });
}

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

describe('#45 / A2 — token do GitHub fora da URL e fora do argv do git', () => {
  it('monta a autenticação em GIT_CONFIG_* (env do processo), com o header em base64', () => {
    const remote = 'https://github.com/estudemarxismo/site.git';
    const token = 'ghs_super_secret_token_value';
    const env = buildGitAuthEnv(remote, token);

    expect(env.GIT_CONFIG_COUNT).toBe('1');
    expect(env.GIT_CONFIG_KEY_0).toBe('http.extraHeader');
    const encoded = env.GIT_CONFIG_VALUE_0.slice('AUTHORIZATION: basic '.length);
    expect(Buffer.from(encoded, 'base64').toString('utf-8')).toBe(['x-access-token', token].join(':'));
    // O env carrega o header em base64 (0400 do dono em /proc/<pid>/environ),
    // nunca o token em texto claro; a URL permanece limpa (sem user:pass).
    expect(env.GIT_CONFIG_VALUE_0).not.toContain(token);
    expect(remote).not.toContain('@');
    expect(remote).not.toContain(token);
  });

  it('não injeta header quando não há token ou o remoto não é HTTPS', () => {
    expect(buildGitAuthEnv('https://github.com/x/y.git', undefined)).toEqual({});
    expect(buildGitAuthEnv('/tmp/local-remote.git', 'token')).toEqual({});
  });

  it('o git de verdade lê o header do ambiente (mesma semântica do `-c`)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'estudemarxismo-git-auth-real-'));
    const token = 'ghs_real_process_token_value';
    try {
      const service = new SiteRepoService({
        repoPath: dir,
        remoteUrl: 'https://github.com/estudemarxismo/site.git',
        getAuthToken: async () => token,
      });
      // `runGitRemote` é privado; o cast existe só para provar, com um `git`
      // real, que a configuração injetada no env chega ao processo — sem `-c`.
      const runRemote = (
        service as unknown as { runGitRemote(args: string[]): Promise<string> }
      ).runGitRemote.bind(service);

      const header = await runRemote(['config', '--get', 'http.extraHeader']);

      expect(header).toBe(
        `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`, 'utf-8').toString('base64')}`,
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('#45 — timeout do astro check', () => {
  it('usa o default de 120000ms e respeita ASTRO_CHECK_TIMEOUT_MS válido', () => {
    expect(resolveAstroCheckTimeoutMs(undefined)).toBe(120_000);
    expect(resolveAstroCheckTimeoutMs('')).toBe(120_000);
    expect(resolveAstroCheckTimeoutMs('abc')).toBe(120_000);
    expect(resolveAstroCheckTimeoutMs('0')).toBe(120_000);
    expect(resolveAstroCheckTimeoutMs('45000')).toBe(45_000);
  });

  it('executa o check no worktree só com runAstroCheck=true e propaga a falha como AstroCheckError', async () => {
    const fixture = createBareFixture();
    try {
      const runner = vi.fn(async (cwd: string, timeoutMs: number) => {
        expect(timeoutMs).toBe(30_000);
        throw new AstroCheckError('error: conteúdo inválido no worktree', timeoutMs);
      });
      const service = new SiteRepoService({
        repoPath: fixture.cloneDir,
        remoteUrl: fixture.bareDir,
        astroCheckTimeoutMs: 30_000,
        astroCheckRunner: runner,
      });

      const base = {
        relativePath: 'src/content/glossario/pt-br/astro-teste.mdx',
        fileContent: '---\ntermo: Astro\n---\n\nCorpo.\n',
        commitMessage: 'test: astro check',
        authorName: 'Pedro',
        authorEmail: 'pedro@estudemarxismo.test',
      };

      // Desligado: não chama o runner e o push é concluído.
      await expect(
        service.commitAndPushBranch({
          ...base,
          branchName: 'editorial/glossario-astro-sem-check',
          runAstroCheck: false,
        }),
      ).resolves.toMatchObject({ branchName: 'editorial/glossario-astro-sem-check' });
      expect(runner).not.toHaveBeenCalled();

      // Ligado: chama o runner e propaga a falha sem abrir o PR (branch não é criada).
      await expect(
        service.commitAndPushBranch({
          ...base,
          branchName: 'editorial/glossario-astro-com-check',
          runAstroCheck: true,
        }),
      ).rejects.toBeInstanceOf(AstroCheckError);
      expect(runner).toHaveBeenCalledOnce();
    } finally {
      fixture.cleanup();
    }
  });
});

describe('#45 — mutex por repoPath', () => {
  it('serializa duas operações concorrentes no mesmo caminho (sem sobreposição)', async () => {
    const repoPath = `/tmp/repo-lock-${Date.now()}`;
    const events: string[] = [];
    let active = 0;

    const op = (name: string, delay: number) => async () => {
      active += 1;
      expect(active).toBe(1); // nunca há duas operações ativas ao mesmo tempo
      events.push(`${name}:start`);
      await new Promise((resolve) => setTimeout(resolve, delay));
      events.push(`${name}:end`);
      active -= 1;
    };

    await Promise.all([
      withRepoLock(repoPath, op('first', 30)),
      withRepoLock(repoPath, op('second', 5)),
    ]);

    expect(events).toEqual(['first:start', 'first:end', 'second:start', 'second:end']);
  });

  it('não serializa caminhos distintos', async () => {
    const a = withRepoLock(`/tmp/repo-a-${Date.now()}`, async () => {
      await new Promise((r) => setTimeout(r, 20));
      return 'a';
    });
    const b = withRepoLock(`/tmp/repo-b-${Date.now()}`, async () => 'b');
    await expect(Promise.all([a, b])).resolves.toEqual(['a', 'b']);
  });
});

describe('#45 — prune de editorial/* apenas se merged', () => {
  it('recusa deletar branch fora do prefixo editorial/', async () => {
    const service = new SiteRepoService({
      repoPath: '/tmp/nope',
      remoteUrl: 'https://github.com/estudemarxismo/site.git',
    });
    await expect(service.deleteRemoteBranch('feature/qualquer')).resolves.toBe(false);
    await expect(service.deleteRemoteBranch('main')).resolves.toBe(false);
  });
});

describe('#45 — astro check no publish (ON por padrão)', () => {
  it('passa runAstroCheck=true por padrão ao motor Git', async () => {
    const fake = createFakeSiteRepo();
    const ctx = await setupApp({ siteRepo: fake.service });
    try {
      const id = await ctx.createInReviewGlossario('mais-valia-padrao');
      const res = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });
      expect(res.status).toBe(200);
      expect(fake.spies.commitAndPushBranch).toHaveBeenCalledOnce();
      const call = fake.spies.commitAndPushBranch.mock.calls[0][0] as { runAstroCheck?: boolean };
      expect(call.runAstroCheck).toBe(true);
    } finally {
      ctx.close();
    }
  });

  it('respeita runAstroCheck=false explícito', async () => {
    const fake = createFakeSiteRepo();
    const ctx = await setupApp({ siteRepo: fake.service, runAstroCheck: false });
    try {
      const id = await ctx.createInReviewGlossario('mais-valia-desligado');
      const res = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });
      expect(res.status).toBe(200);
      const call = fake.spies.commitAndPushBranch.mock.calls[0][0] as { runAstroCheck?: boolean };
      expect(call.runAstroCheck).toBe(false);
    } finally {
      ctx.close();
    }
  });

  it('falha do astro check → 422 ASTRO_CHECK_FAILED, sem abrir PR e mantendo in_review', async () => {
    const fake = createFakeSiteRepo({
      commitAndPushBranch: vi.fn(async () => {
        throw new AstroCheckError('error: conteúdo inválido em src/content/textos', 120_000);
      }),
    });
    const ctx = await setupApp({ siteRepo: fake.service });
    try {
      const id = await ctx.createInReviewGlossario('mais-valia-quebrado');
      const res = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });
      expect(res.status).toBe(422);
      const body = (await res.json()) as { error: string; outputSummary?: string };
      expect(body.error).toBe('ASTRO_CHECK_FAILED');
      expect(body.outputSummary).toContain('conteúdo inválido');

      // Nenhum PR aberto e status editorial preservado.
      expect(ctx.githubClient.createPullRequest).not.toHaveBeenCalled();
      const detail = await ctx.req(`/api/drafts/${id}`);
      const detailBody = (await detail.json()) as { draft: { status: string } };
      expect(detailBody.draft.status).toBe('in_review');

      // Falha registrada em audit_logs.
      const audits = await ctx.db.select().from(auditLogs).all();
      expect(audits.some((row) => row.action === 'draft.astro_check_failed')).toBe(true);
    } finally {
      ctx.close();
    }
  });
});

describe('#45 — webhook GitHub (merge → published)', () => {
  it('assinar/verificar HMAC-SHA256 corretamente', () => {
    const body = '{"ok":true}';
    expect(verifyGitHubSignature(body, signBody(body), WEBHOOK_SECRET)).toBe(true);
    expect(verifyGitHubSignature(body, signBody(body, 'outro-secret'), WEBHOOK_SECRET)).toBe(false);
    expect(verifyGitHubSignature(body, undefined, WEBHOOK_SECRET)).toBe(false);
    expect(verifyGitHubSignature(body, 'sha1=deadbeef', WEBHOOK_SECRET)).toBe(false);
  });

  it('PR merged transita pr_open → published, grava eventos/auditoria, poda a branch e é idempotente', async () => {
    const fake = createFakeSiteRepo();
    const ctx = await setupApp({ siteRepo: fake.service });
    try {
      const id = await ctx.createInReviewGlossario('mais-valia-webhook');
      const publish = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });
      expect(publish.status).toBe(200);
      const publishBody = (await publish.json()) as { branchName: string };
      expect(publishBody.branchName).toBe('editorial/glossario-mais-valia-webhook');

      const preRequest = await ctx.db.select().from(publishRequests).all();
      expect(preRequest).toHaveLength(1);
      expect(preRequest[0].prStatus).toBe('open');
      expect(preRequest[0].prNumber).toBe(123);

      const body = prMergedBody(123, publishBody.branchName);
      const res = await ctx.app.request('/api/webhooks/github', {
        method: 'POST',
        headers: webhookHeaders(body),
        body,
      });
      expect(res.status).toBe(200);
      const json = (await res.json()) as { handled: boolean; status: string; branchPruned: boolean };
      expect(json.handled).toBe(true);
      expect(json.status).toBe('published');
      expect(json.branchPruned).toBe(true);

      // Estado persistido
      const request = (await ctx.db.select().from(publishRequests).all())[0];
      expect(request.prStatus).toBe('merged');
      expect(request.mergedAt).toBeTruthy();

      const detail = await ctx.req(`/api/drafts/${id}`);
      const detailBody = (await detail.json()) as { draft: { status: string } };
      expect(detailBody.draft.status).toBe('published');

      const events = (await ctx.db.select().from(revisionEvents).all()).filter(
        (row) => row.eventType === 'published',
      );
      expect(events).toHaveLength(1);
      expect(events[0].fromStatus).toBe('pr_open');
      expect(events[0].toStatus).toBe('published');

      // Prune chamado com o branch editorial correto
      expect(fake.spies.deleteRemoteBranch).toHaveBeenCalledWith(
        'editorial/glossario-mais-valia-webhook',
      );

      // Reenvio do GitHub não duplica nada
      const resend = await ctx.app.request('/api/webhooks/github', {
        method: 'POST',
        headers: webhookHeaders(body),
        body,
      });
      expect(resend.status).toBe(200);
      const resendJson = (await resend.json()) as { idempotent?: boolean; status: string };
      expect(resendJson.status).toBe('published');
      expect(resendJson.idempotent).toBe(true);
      const eventsAfter = (await ctx.db.select().from(revisionEvents).all()).filter(
        (row) => row.eventType === 'published',
      );
      expect(eventsAfter).toHaveLength(1);
    } finally {
      ctx.close();
    }
  });

  it('não poda branch fora do prefixo editorial mesmo com PR merged', async () => {
    const fake = createFakeSiteRepo();
    const ctx = await setupApp({ siteRepo: fake.service });
    try {
      const id = await ctx.createInReviewGlossario('mais-valia-sem-poda');
      await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });

      const body = prMergedBody(123, 'feature/nao-editorial');
      const res = await ctx.app.request('/api/webhooks/github', {
        method: 'POST',
        headers: webhookHeaders(body),
        body,
      });
      expect(res.status).toBe(200);
      expect(fake.spies.deleteRemoteBranch).not.toHaveBeenCalled();
    } finally {
      ctx.close();
    }
  });

  it('rejeita assinatura inválida com 401 INVALID_SIGNATURE', async () => {
    const ctx = await setupApp();
    try {
      const body = prMergedBody(999, 'editorial/glossario-x');
      const res = await ctx.app.request('/api/webhooks/github', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-GitHub-Event': 'pull_request',
          'X-Hub-Signature-256': 'sha256=0000',
        },
        body,
      });
      expect(res.status).toBe(401);
      const json = (await res.json()) as { error: string; message: string };
      expect(json.error).toBe('INVALID_SIGNATURE');
      expect(json.message).toBeTruthy();
    } finally {
      ctx.close();
    }
  });

  it('ignora eventos não relacionados (não-pull_request e PR fechado sem merge)', async () => {
    const ctx = await setupApp();
    try {
      const body = prMergedBody(1, 'editorial/glossario-y');
      const eventRes = await ctx.app.request('/api/webhooks/github', {
        method: 'POST',
        headers: webhookHeaders(body, 'push'),
        body,
      });
      expect(eventRes.status).toBe(202);
      expect(((await eventRes.json()) as { reason: string }).reason).toBe('ignored_event');

      const notMerged = JSON.stringify({
        action: 'closed',
        number: 1,
        pull_request: { number: 1, merged: false, head: { ref: 'editorial/glossario-y' } },
        repository: { full_name: 'estudemarxismo/site' },
      });
      const actionRes = await ctx.app.request('/api/webhooks/github', {
        method: 'POST',
        headers: webhookHeaders(notMerged),
        body: notMerged,
      });
      expect(actionRes.status).toBe(202);
      expect(((await actionRes.json()) as { reason: string }).reason).toBe(
        'publish_request_not_found',
      );
    } finally {
      ctx.close();
    }
  });

  it('responde 503 WEBHOOK_NOT_CONFIGURED quando GITHUB_WEBHOOK_SECRET não está configurado', async () => {
    const { db, close } = createDatabase(':memory:', { initialWebmasterEmail: WEBMASTER });
    try {
      const app = createApp({
        db,
        nodeEnv: 'production',
        verifier: async (token) => ({ email: token, sub: token }),
        githubWebhookSecret: '',
      });
      const body = prMergedBody(1, 'editorial/glossario-z');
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
      const json = (await res.json()) as { error: string; message: string };
      expect(json.error).toBe('WEBHOOK_NOT_CONFIGURED');
      expect(json.message).toMatch(/GITHUB_WEBHOOK_SECRET/);
    } finally {
      close();
    }
  });
});

describe('P0 — publish grava commit_sha de repo sha256 (formato de objeto sha256)', () => {
  it('aceita o SHA de 64 chars no publish_requests e transita para pr_open (sem 500)', async () => {
    const SHA256 = 'a'.repeat(64);
    const fake = createFakeSiteRepo({
      commitAndPushBranch: vi.fn(async (opts: { branchName: string }) => ({
        commitSha: SHA256,
        branchName: opts.branchName,
      })),
    });
    const ctx = await setupApp({ siteRepo: fake.service });
    try {
      const id = await ctx.createInReviewGlossario('commit-sha256-objeto');
      const res = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { published: boolean; commitSha: string };
      expect(body.published).toBe(true);
      expect(body.commitSha).toBe(SHA256);

      // O bookkeeping (que antes morria no CHECK) grava o SHA de 64 chars.
      const request = (await ctx.db.select().from(publishRequests).all())[0];
      expect(request.commitSha).toBe(SHA256);
      expect(request.prStatus).toBe('open');

      const detail = await ctx.req(`/api/drafts/${id}`);
      const detailBody = (await detail.json()) as { draft: { status: string } };
      expect(detailBody.draft.status).toBe('pr_open');
    } finally {
      ctx.close();
    }
  });
});

describe('P0 — push rejeitado no publish: 409/502 acionável (nunca 500 genérico)', () => {
  it('branch editorial divergente (stale info) → 409 PUBLISH_BRANCH_CONFLICT com hint', async () => {
    const fake = createFakeSiteRepo({
      commitAndPushBranch: vi.fn(async () => {
        throw new GitPushError('BRANCH_CONFLICT', ' ! [rejected] (stale info)');
      }),
    });
    const ctx = await setupApp({ siteRepo: fake.service });
    try {
      const id = await ctx.createInReviewGlossario('branch-conflito');
      const res = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });
      expect(res.status).toBe(409);
      const body = (await res.json()) as {
        error: string;
        message: string;
        stage?: string;
        subcode?: string;
        branchName?: string;
      };
      expect(body.error).toBe('PUBLISH_BRANCH_CONFLICT');
      expect(body.stage).toBe('push');
      expect(body.subcode).toBe('BRANCH_CONFLICT');
      expect(body.branchName).toBe('editorial/glossario-branch-conflito');
      expect(body.message).toMatch(/divergiu|publique novamente/i);

      // Nada foi aberto e o status editorial é preservado (o editor republica).
      expect(ctx.githubClient.createPullRequest).not.toHaveBeenCalled();
      const detail = await ctx.req(`/api/drafts/${id}`);
      expect(((await detail.json()) as { draft: { status: string } }).draft.status).toBe('in_review');

      const audits = await ctx.db.select().from(auditLogs).all();
      expect(audits.some((row) => row.action === 'draft.publish_branch_conflict')).toBe(true);
    } finally {
      ctx.close();
    }
  });

  it('push 403 do App (Contents: Read apenas) → 502 PUBLISH_GIT_PUSH_DENIED com hint', async () => {
    const fake = createFakeSiteRepo({
      commitAndPushBranch: vi.fn(async () => {
        throw new GitPushError('PERMISSION_DENIED', 'remote: Write access to repository not granted.');
      }),
    });
    const ctx = await setupApp({ siteRepo: fake.service });
    try {
      const id = await ctx.createInReviewGlossario('push-negado');
      const res = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });
      expect(res.status).toBe(502);
      const body = (await res.json()) as { error: string; message: string; subcode?: string };
      expect(body.error).toBe('PUBLISH_GIT_PUSH_DENIED');
      expect(body.subcode).toBe('PERMISSION_DENIED');
      expect(body.message).toMatch(/Contents: Read and write/i);

      const audits = await ctx.db.select().from(auditLogs).all();
      expect(audits.some((row) => row.action === 'draft.publish_push_denied')).toBe(true);
    } finally {
      ctx.close();
    }
  });

  it('comando Git que estoura o timeout → 502 PUBLISH_GIT_PUSH_FAILED + auditoria própria', async () => {
    // A1 do review de 20/12: sem timeout por comando, o publish ficava pendurado no
    // git e a fila do clone congelava até restart. Agora o processo é encerrado e a
    // falha chega ao operador como 502 acionável (nunca 500 genérico), com auditoria.
    const fake = createFakeSiteRepo({
      commitAndPushBranch: vi.fn(async () => {
        throw new GitPushError(
          'TIMEOUT',
          'git push excedeu o timeout de 120000ms e foi encerrado.',
        );
      }),
    });
    const ctx = await setupApp({ siteRepo: fake.service });
    try {
      const id = await ctx.createInReviewGlossario('push-timeout');
      const res = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });
      expect(res.status).toBe(502);
      const body = (await res.json()) as {
        error: string;
        message: string;
        subcode?: string;
        branchName?: string;
      };
      expect(body.error).toBe('PUBLISH_GIT_PUSH_FAILED');
      expect(body.subcode).toBe('TIMEOUT');
      // Acionável: nomeia a configuração e o que verificar, não um "erro interno".
      expect(body.message).toMatch(/GIT_TIMEOUT_MS/);
      expect(body.message).toMatch(/rede|DNS|proxy/i);

      // Nada foi aberto e o rascunho continua publicável (sem perda de estado).
      expect(ctx.githubClient.createPullRequest).not.toHaveBeenCalled();
      const detail = await ctx.req(`/api/drafts/${id}`);
      expect(((await detail.json()) as { draft: { status: string } }).draft.status).toBe(
        'in_review',
      );

      const audits = await ctx.db.select().from(auditLogs).all();
      expect(audits.some((row) => row.action === 'draft.publish_push_timeout')).toBe(true);
    } finally {
      ctx.close();
    }
  });

  it('falha de push genuinamente desconhecida permanece 500 INTERNAL_ERROR', async () => {
    const fake = createFakeSiteRepo({
      commitAndPushBranch: vi.fn(async () => {
        throw new Error('falha inesperada de rede');
      }),
    });
    const ctx = await setupApp({ siteRepo: fake.service });
    try {
      const id = await ctx.createInReviewGlossario('push-desconhecido');
      const res = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });
      expect(res.status).toBe(500);
      expect(((await res.json()) as { error: string }).error).toBe('INTERNAL_ERROR');
    } finally {
      ctx.close();
    }
  });
});
