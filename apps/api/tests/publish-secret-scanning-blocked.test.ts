import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { auditLogs } from '../src/db/schema.js';
import type { AlertSink } from '../src/observability/alert.js';
import {
  createGitHubAppClient,
  SecretScanningBlockedError,
  type GitHubPublisherClient,
} from '../src/git/github-app.js';
import {
  SECRET_SCANNING_BLOCKED_HINT,
  SECRET_SCANNING_BLOCKED_PR_COMPENSATED_HINT,
  SECRET_SCANNING_BLOCKED_PR_HINT,
  extractPushProtectionBypassUrl,
  extractPushProtectionLocations,
} from '../src/git/push-protection.js';
import { createLogger } from '../src/observability/logger.js';
import {
  AstroCheckError,
  classifyGitPushFailure,
  GitPushError,
  SiteRepoService,
} from '../src/git/site-repo.js';
import {
  describeError,
  describeGitPushError,
  describeSecretScanningBlockedApiError,
} from '../src/observability/errors.js';

/**
 * Push protection do GitHub → **422 `PUBLISH_SECRET_SCANNING_BLOCKED`** com a URL de
 * bypass e instrução acionável ao autor (card `t_3a447d62`).
 *
 * O publish empurra a branch editorial por `git push` (motor `SiteRepoService`), então
 * a push protection bloqueia o push (GH013, com `unblock-secret` URL) — e não um JSON
 * de commit. O cliente da API (`createGitHubAppClient`) também reconhece o corpo
 * `secret_scanning` de um 409/422 defensivamente, caindo no MESMO erro tipado.
 *
 * Regressão obrigatória: um 422 que NÃO é de secret scanning continua genérico
 * (`ASTRO_CHECK_FAILED` no publish; `Error ... 422` no cliente da API).
 */

const WEBMASTER = 'webmaster@estudemarxismo.test';

/** Logger com sink capturado (linhas JSON parseadas), para inspecionar o log do push. */
function recordingLogger(): {
  logger: ReturnType<typeof createLogger>;
  lines: Array<Record<string, unknown>>;
} {
  const lines: Array<Record<string, unknown>> = [];
  const logger = createLogger({
    level: 'debug',
    sink: (line) => lines.push(JSON.parse(line) as Record<string, unknown>),
  });
  return { logger, lines };
}

const BYPASS_URL =
  'https://github.com/estudemarxismo/site/security/secret-scanning/unblock-secret/AbCdEfGhIjKlMnOpQrStUvWxYz012345';

/** Linhas enviadas pelo GitHub no bloqueio (o cliente git prefixa cada uma com `remote: `). */
const PUSH_PROTECTION_SERVER_LINES = [
  'error: GH013: Repository rule violations found for refs/heads/editorial/textos-exemplo.',
  '',
  '- GITHUB PUSH PROTECTION',
  '  —————————————————————————————————————————',
  '    Resolve the following violations before pushing again',
  '',
  '    - Push cannot contain secrets',
  '',
  '     (?) Learn how to resolve a blocked push',
  '     https://docs.github.com/code-security/secret-scanning/working-with-secret-scanning-and-push-protection/working-with-push-protection-from-the-command-line#resolving-a-blocked-push',
  '',
  '      —— Slack API Token ———————————————————————————————————',
  '       locations:',
  '         - commit: 3f37ec6d655416bd721e316da4a65b057d0034a16c88f47e2914a0b0951d6734',
  '           path: src/content/textos/pt-br/exemplo.mdx:12',
  '',
  '       (?) To push, remove secret from commit(s) or follow this URL to allow the secret.',
  `       ${BYPASS_URL}`,
  '',
  '',
].join('\n');

/** stderr típico do `git push` bloqueado pela push protection do GitHub (GH013). */
const PUSH_PROTECTION_STDERR = [
  'remote: error: GH013: Repository rule violations found for refs/heads/editorial/textos-exemplo.',
  'remote: ',
  'remote: - GITHUB PUSH PROTECTION',
  'remote:   —————————————————————————————————————————',
  'remote:     Resolve the following violations before pushing again',
  'remote: ',
  'remote:     - Push cannot contain secrets',
  'remote: ',
  'remote:      (?) Learn how to resolve a blocked push',
  'remote:      https://docs.github.com/code-security/secret-scanning/working-with-secret-scanning-and-push-protection/working-with-push-protection-from-the-command-line#resolving-a-blocked-push',
  'remote: ',
  'remote:       —— Slack API Token ———————————————————————————————————',
  'remote:        locations:',
  'remote:          - commit: 3f37ec6d655416bd721e316da4a65b057d0034a16c88f47e2914a0b0951d6734',
  'remote:            path: src/content/textos/pt-br/exemplo.mdx:12',
  'remote: ',
  'remote:        (?) To push, remove secret from commit(s) or follow this URL to allow the secret.',
  `remote:        ${BYPASS_URL}`,
  'remote: ',
  'To https://github.com/estudemarxismo/site.git',
  ' ! [remote rejected] HEAD -> editorial/textos-exemplo (push declined due to repository rule violations)',
  "error: failed to push some refs to 'https://github.com/estudemarxismo/site.git'",
].join('\n');

describe('classificação do push protection (git push)', () => {
  it('stderr GH013 do GitHub → SECRET_SCANNING_BLOCKED (mesmo contendo [remote rejected])', () => {
    expect(classifyGitPushFailure(PUSH_PROTECTION_STDERR)).toBe('SECRET_SCANNING_BLOCKED');
  });

  it('extrai a URL de bypass (`unblock-secret`) do output e devolve null quando ausente', () => {
    expect(extractPushProtectionBypassUrl(PUSH_PROTECTION_STDERR)).toBe(BYPASS_URL);
    expect(extractPushProtectionBypassUrl('remote: error: falha qualquer sem URL')).toBeNull();
    // GHES: mesmo path, host/org/repo diferentes.
    const ghes =
      'remote: https://ghes.exemplo.org/org/repo/security/secret-scanning/unblock-secret/XYZ123_-abc';
    expect(extractPushProtectionBypassUrl(ghes)).toBe(ghes.replace('remote: ', ''));
  });

  it('extrai a localização sanitizada (`arquivo:linha`) do GH013 — sem o token da URL', () => {
    const locations = extractPushProtectionLocations(PUSH_PROTECTION_STDERR);
    expect(locations).toEqual(['src/content/textos/pt-br/exemplo.mdx:12']);
    // O extrato é a localização, nunca a URL de bypass nem o token dela.
    expect(JSON.stringify(locations)).not.toContain('unblock-secret');
    expect(JSON.stringify(locations)).not.toContain('AbCdEfGh');
    // Sem `path:` no texto → lista vazia (não inventa localização).
    expect(extractPushProtectionLocations('remote: - GITHUB PUSH PROTECTION')).toEqual([]);
  });

  it('422/rejeição NÃO relacionada continua sendo o erro genérico de sempre', () => {
    // Rejeição comum de branch (não é segredo).
    expect(
      classifyGitPushFailure(
        ' ! [rejected]        HEAD -> editorial/textos-exemplo (stale info)\nerror: failed to push some refs',
      ),
    ).toBe('BRANCH_CONFLICT');
    // Hook qualquer (pre-receive declined), sem sinais de push protection.
    expect(
      classifyGitPushFailure(' ! [remote rejected] HEAD -> main (pre-receive hook declined)'),
    ).toBe('BRANCH_CONFLICT');
    // Falha com "422" no texto não vira bloqueio de segredo.
    expect(classifyGitPushFailure('remote: error: HTTP 422 Unprocessable Entity')).toBeNull();
    expect(classifyGitPushFailure('fatal: unable to access: Could not resolve host')).toBeNull();
  });

  it('GitPushError(SECRET_SCANNING_BLOCKED) carrega bypassUrl e hint acionável', () => {
    const error = new GitPushError('SECRET_SCANNING_BLOCKED', PUSH_PROTECTION_STDERR);
    expect(error.name).toBe('GitPushError');
    expect(error.subcode).toBe('SECRET_SCANNING_BLOCKED');
    expect(error.bypassUrl).toBe(BYPASS_URL);
    expect(error.hint).toBe(SECRET_SCANNING_BLOCKED_HINT);
    expect(error.hint).toMatch(/segredo/i);
    expect(error.hint).toMatch(/bypass/i);
    // Erros de outros subcódigos nunca ganham bypassUrl.
    expect(new GitPushError('BRANCH_CONFLICT', PUSH_PROTECTION_STDERR).bypassUrl).toBeNull();
    // P2: a localização sanitizada (`arquivo:linha`) acompanha o erro — e só no
    // SECRET_SCANNING_BLOCKED (os demais subcódigos vêm com lista vazia).
    expect(error.locations).toEqual(['src/content/textos/pt-br/exemplo.mdx:12']);
    expect(new GitPushError('BRANCH_CONFLICT', PUSH_PROTECTION_STDERR).locations).toEqual([]);
  });

  it('hint descreve o caminho real do push do GitHub App (não manda abrir a URL gerada pelo App)', () => {
    // O push do publish é feito pelo GitHub App (installation token, sem identidade de
    // usuário): a URL `unblock-secret` só abre para quem fez o push — o hint não pode
    // prometer que abri-la resolve e deve apontar o caminho real (refazer o push com a
    // própria identidade de quem tem privilégio de bypass).
    expect(SECRET_SCANNING_BLOCKED_HINT).toMatch(/GitHub App/);
    expect(SECRET_SCANNING_BLOCKED_HINT).toMatch(/só abre para quem fez o push/i);
    expect(SECRET_SCANNING_BLOCKED_HINT).toMatch(/própria identidade/);
    expect(SECRET_SCANNING_BLOCKED_HINT).not.toMatch(/peça o bypass/i);
  });

  it('describeGitPushError → 422 PUBLISH_SECRET_SCANNING_BLOCKED com bypassUrl no corpo', () => {
    const descriptor = describeGitPushError(
      new GitPushError('SECRET_SCANNING_BLOCKED', PUSH_PROTECTION_STDERR),
    );
    expect(descriptor.status).toBe(422);
    expect(descriptor.code).toBe('PUBLISH_SECRET_SCANNING_BLOCKED');
    expect(descriptor.message).toBe(SECRET_SCANNING_BLOCKED_HINT);
    expect(descriptor.extra).toEqual({
      stage: 'push',
      subcode: 'SECRET_SCANNING_BLOCKED',
      bypassUrl: BYPASS_URL,
    });
  });

  it('describeGitPushError sem URL no detalhe mantém 422 com bypassUrl null (contrato estável)', () => {
    const descriptor = describeGitPushError(
      new GitPushError('SECRET_SCANNING_BLOCKED', 'remote: - GITHUB PUSH PROTECTION'),
    );
    expect(descriptor.status).toBe(422);
    expect(descriptor.code).toBe('PUBLISH_SECRET_SCANNING_BLOCKED');
    expect(descriptor.extra.bypassUrl).toBeNull();
  });
});

describe('cliente da API do GitHub — corpo `secret_scanning`', () => {
  function ephemeralRsaPem(): string {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    return privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
  }

  function createClient(fetchImpl: typeof fetch) {
    return createGitHubAppClient({
      appId: '12345',
      installationId: '67890',
      privateKeyBase64: ephemeralRsaPem(),
      owner: 'estudemarxismo',
      repo: 'site',
      fetchImpl,
    });
  }

  function tokenResponse(): Response {
    return new Response(
      JSON.stringify({ token: 'ghs_test', expires_at: new Date(Date.now() + 3_600_000).toISOString() }),
      { status: 201 },
    );
  }

  const INPUT = {
    title: '[CMS] textos: Exemplo',
    head: 'editorial/textos-exemplo',
    base: 'main',
    body: 'Publicação de teste',
  };

  it('422 com `metadata.secret_scanning` → SecretScanningBlockedError (placeholder ids)', async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      if (String(input).endsWith('/access_tokens')) return tokenResponse();
      return new Response(
        JSON.stringify({
          message: 'Validation Failed',
          documentation_url: 'https://docs.github.com/rest',
          status: '422',
          metadata: {
            secret_scanning: {
              bypass_placeholders: [
                { placeholder_id: '2k4dM4tseyC5lPIsjl5emX9sPNk', token_type: 'slack_api_token' },
              ],
            },
          },
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;
    const client = createClient(fetchImpl);

    const error = await client.createPullRequest(INPUT).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(SecretScanningBlockedError);
    const blocked = error as SecretScanningBlockedError;
    expect(blocked.name).toBe('SecretScanningBlockedError');
    expect(blocked.status).toBe(422);
    expect(blocked.placeholderIds).toEqual(['2k4dM4tseyC5lPIsjl5emX9sPNk']);
    expect(blocked.bypassUrl).toBeNull();
  });

  it('corpo com `secret_scanning` no topo e URL de bypass → extrai a URL', async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      if (String(input).endsWith('/access_tokens')) return tokenResponse();
      return new Response(
        JSON.stringify({
          message: 'Validation Failed',
          status: 422,
          secret_scanning: {
            bypass_url: BYPASS_URL,
            bypass_placeholders: [{ placeholder_id: 'plh_top', token_type: 'github_personal_access_token' }],
          },
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;
    const client = createClient(fetchImpl);

    const error = await client.createPullRequest(INPUT).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(SecretScanningBlockedError);
    expect((error as SecretScanningBlockedError).bypassUrl).toBe(BYPASS_URL);
    expect((error as SecretScanningBlockedError).placeholderIds).toEqual(['plh_top']);
  });

  it('422 NÃO relacionado (sem secret_scanning) continua sendo o erro genérico 422', async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).endsWith('/access_tokens')) return tokenResponse();
      if (init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            message: 'Validation Failed',
            errors: [{ resource: 'PullRequest', field: 'head', code: 'invalid' }],
          }),
          { status: 422, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify([]), { status: 200 });
    }) as unknown as typeof fetch;
    const client = createClient(fetchImpl);

    const error = await client.createPullRequest(INPUT).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(SecretScanningBlockedError);
    expect((error as Error).message).toMatch(/422/);
  });

  it('caminho feliz: 201 continua devolvendo o PR (sem regressão)', async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      if (String(input).endsWith('/access_tokens')) return tokenResponse();
      return new Response(
        JSON.stringify({ number: 321, html_url: 'https://github.com/estudemarxismo/site/pull/321', state: 'open' }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;
    const client = createClient(fetchImpl);

    await expect(client.createPullRequest(INPUT)).resolves.toEqual({
      number: 321,
      url: 'https://github.com/estudemarxismo/site/pull/321',
      state: 'open',
    });
  });

  it('describeError(SecretScanningBlockedError) → 422 PUBLISH_SECRET_SCANNING_BLOCKED', () => {
    const descriptor = describeError(
      new SecretScanningBlockedError({ status: 422, bypassUrl: BYPASS_URL, placeholderIds: ['p1'] }),
    );
    expect(descriptor.status).toBe(422);
    expect(descriptor.code).toBe('PUBLISH_SECRET_SCANNING_BLOCKED');
    expect(descriptor.message).toBe(SECRET_SCANNING_BLOCKED_PR_HINT);
    expect(descriptor.extra).toMatchObject({
      stage: 'pr',
      subcode: 'SECRET_SCANNING_BLOCKED',
      bypassUrl: BYPASS_URL,
    });
  });

  it('describeSecretScanningBlockedApiError: mensagem por stage — `pr` não diz que nada foi enviado', () => {
    const apiError = new SecretScanningBlockedError({ status: 422, bypassUrl: BYPASS_URL });

    // Sem compensação (ou desconhecida): a branch pode continuar no remoto.
    const kept = describeSecretScanningBlockedApiError(apiError);
    expect(kept.extra).toEqual({ stage: 'pr', subcode: 'SECRET_SCANNING_BLOCKED', bypassUrl: BYPASS_URL });
    expect(kept.message).toBe(SECRET_SCANNING_BLOCKED_PR_HINT);
    expect(kept.message).not.toMatch(/Nada foi enviado ao repositório/);
    expect(kept.message).toMatch(/NÃO foi removida/);
    expect(kept.message).toMatch(/GitHub App/);

    // Compensada (deleteRemoteBranch OK): a mensagem afirma que a branch foi removida.
    const compensated = describeSecretScanningBlockedApiError(apiError, {
      branchCompensated: true,
    });
    expect(compensated.message).toBe(SECRET_SCANNING_BLOCKED_PR_COMPENSATED_HINT);
    expect(compensated.message).toMatch(/removeu a branch/);
    expect(compensated.message).not.toMatch(/Nada foi enviado ao repositório/);
    expect(compensated.extra).toEqual({
      stage: 'pr',
      subcode: 'SECRET_SCANNING_BLOCKED',
      bypassUrl: BYPASS_URL,
    });
  });
});

describe('publish ponta a ponta — push real bloqueado pela push protection', () => {
  function createBareRemoteWithPushProtectionHook() {
    const root = mkdtempSync(join(tmpdir(), 'estudemarxismo-push-protection-'));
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

    // O hook do remoto *bare* devolve exatamente o bloqueio do GitHub: o cliente git
    // prefixa cada linha recebida com `remote: ` e a rejeição vira
    // `! [remote rejected] … (pre-receive hook declined)`.
    const hookPath = join(bareDir, 'hooks', 'pre-receive');
    writeFileSync(
      hookPath,
      `#!/bin/sh\ncat >&2 <<'GITHUB_PUSH_PROTECTION'\n${PUSH_PROTECTION_SERVER_LINES}\nGITHUB_PUSH_PROTECTION\nexit 1\n`,
      'utf-8',
    );
    chmodSync(hookPath, 0o755);

    return {
      root,
      bareDir,
      cloneDir,
      cleanup: () => rmSync(root, { recursive: true, force: true }),
    };
  }

  interface FakeSiteRepoSpies {
    commitAndPushBranch: ReturnType<typeof vi.fn>;
    deleteRemoteBranch: ReturnType<typeof vi.fn>;
  }

  function createFakeSiteRepo(overrides: Partial<Record<string, unknown>> = {}) {
    const spies: FakeSiteRepoSpies = {
      commitAndPushBranch: vi.fn(async (opts: { branchName: string }) => ({
        commitSha: 'f'.repeat(40),
        branchName: opts.branchName,
      })),
      deleteRemoteBranch: vi.fn(async () => true),
    };
    const service = {
      repoPath: '/tmp/fake-site-repo',
      remoteUrl: 'https://github.com/estudemarxismo/site.git',
      baseBranch: 'main',
      ...spies,
      ...overrides,
    } as unknown as SiteRepoService;
    return { service, spies };
  }

  async function setupApp(options: {
    siteRepo: SiteRepoService;
    githubClient?: GitHubPublisherClient;
    alert?: AlertSink;
  }) {
    const { db, close } = createDatabase(':memory:', {
      initialWebmasterEmail: WEBMASTER,
      initialWebmasterName: 'Pedro Webmaster',
    });
    const createPullRequest = vi.fn().mockResolvedValue({
      number: 123,
      url: 'https://github.com/estudemarxismo/site/pull/123',
      state: 'open',
    });
    const githubClient: GitHubPublisherClient = options.githubClient ?? {
      getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
      createPullRequest,
      getPullRequest: vi.fn(),
    };
    const app = createApp({
      db,
      nodeEnv: 'production',
      verifier: async (token) => ({ email: token, sub: token }),
      siteRepo: options.siteRepo,
      githubClient,
      runAstroCheck: false,
      alertSink: options.alert,
    });
    const req = (path: string, method = 'GET', body?: unknown) =>
      app.request(path, {
        method,
        headers: {
          'Cf-Access-Jwt-Assertion': WEBMASTER,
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

    return { db, close, req, createInReviewGlossario, createPullRequest };
  }

  it('push real (bare + hook GH013) → 422 PUBLISH_SECRET_SCANNING_BLOCKED com bypassUrl e nada aberto', async () => {
    const fixture = createBareRemoteWithPushProtectionHook();
    const notify = vi.fn(async () => {});
    const sink: AlertSink = { enabled: true, notify };
    const logs = recordingLogger();
    const siteRepo = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      logger: logs.logger,
    });
    const ctx = await setupApp({ siteRepo, alert: sink });
    try {
      const id = await ctx.createInReviewGlossario('push-protection');
      const res = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });

      expect(res.status).toBe(422);
      const body = (await res.json()) as {
        error: string;
        message: string;
        stage?: string;
        subcode?: string;
        bypassUrl?: string | null;
      };
      expect(body.error).toBe('PUBLISH_SECRET_SCANNING_BLOCKED');
      expect(body.stage).toBe('push');
      expect(body.subcode).toBe('SECRET_SCANNING_BLOCKED');
      expect(body.bypassUrl).toBe(BYPASS_URL);
      expect(body.message).toBe(SECRET_SCANNING_BLOCKED_HINT);

      // Nada foi publicado: sem PR, sem branch remota e o rascunho segue publicável.
      expect(ctx.createPullRequest).not.toHaveBeenCalled();
      const remoteHeads = execFileSync('git', ['ls-remote', '--heads', fixture.bareDir], {
        encoding: 'utf-8',
      });
      expect(remoteHeads).not.toContain('editorial/');
      const detail = await ctx.req(`/api/drafts/${id}`);
      expect(((await detail.json()) as { draft: { status: string } }).draft.status).toBe('in_review');

      // P2: o log do push registra a localização sanitizada (fora do corte de 500 chars
      // do `reason`) e nunca o token da URL de bypass.
      const pushFailed = logs.lines.find((line) => line.msg === 'site.publish.push_failed');
      expect(pushFailed).toBeDefined();
      expect(pushFailed?.locations).toEqual(['src/content/textos/pt-br/exemplo.mdx:12']);
      expect(JSON.stringify(pushFailed)).not.toContain('unblock-secret');
      expect(JSON.stringify(pushFailed)).not.toContain('AbCdEfGhIjKl');

      // Auditoria própria + alerta operacional (não é 500 nem erro mudo); a auditoria
      // carrega o mesmo extrato sanitizado de localização.
      const audits = await ctx.db.select().from(auditLogs).all();
      expect(audits.some((row) => row.action === 'draft.publish_secret_scanning_blocked')).toBe(
        true,
      );
      const secretAudit = audits.find(
        (row) => row.action === 'draft.publish_secret_scanning_blocked',
      );
      expect(JSON.parse(secretAudit!.metadataJson)).toMatchObject({
        subcode: 'SECRET_SCANNING_BLOCKED',
        locations: ['src/content/textos/pt-br/exemplo.mdx:12'],
      });
      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'publish.secret_scanning_blocked',
          code: 'PUBLISH_SECRET_SCANNING_BLOCKED',
          entityId: id,
        }),
      );
    } finally {
      ctx.close();
      fixture.cleanup();
    }
  });

  it('secret scanning bloqueado na API (createPullRequest) → mesmo 422 com stage "pr"', async () => {
    const fake = createFakeSiteRepo();
    const notify = vi.fn(async () => {});
    const sink: AlertSink = { enabled: true, notify };
    const githubClient: GitHubPublisherClient = {
      getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
      createPullRequest: vi.fn(async () => {
        throw new SecretScanningBlockedError({
          status: 422,
          bypassUrl: BYPASS_URL,
          placeholderIds: ['plh_1'],
          detail: '{"metadata":{"secret_scanning":{"bypass_placeholders":[{"placeholder_id":"plh_1"}]}}}',
        });
      }),
      getPullRequest: vi.fn(),
    };
    const ctx = await setupApp({ siteRepo: fake.service, githubClient, alert: sink });
    try {
      const id = await ctx.createInReviewGlossario('push-protection-api');
      const res = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });

      expect(res.status).toBe(422);
      const body = (await res.json()) as {
        error: string;
        message: string;
        stage?: string;
        subcode?: string;
        bypassUrl?: string | null;
      };
      expect(body.error).toBe('PUBLISH_SECRET_SCANNING_BLOCKED');
      expect(body.stage).toBe('pr');
      expect(body.subcode).toBe('SECRET_SCANNING_BLOCKED');
      expect(body.bypassUrl).toBe(BYPASS_URL);
      // S1: a branch já estava no remoto — a resposta não pode dizer que nada foi
      // enviado; com a compensação OK a mensagem diz que a branch foi removida.
      expect(body.message).toBe(SECRET_SCANNING_BLOCKED_PR_COMPENSATED_HINT);
      expect(body.message).not.toMatch(/Nada foi enviado ao repositório/);
      expect(fake.spies.deleteRemoteBranch).toHaveBeenCalledWith(
        'editorial/glossario-push-protection-api',
      );
      expect(fake.spies.deleteRemoteBranch).toHaveBeenCalledTimes(1);

      // Sem bookkeeping: o rascunho continua em `in_review`.
      const detail = await ctx.req(`/api/drafts/${id}`);
      expect(((await detail.json()) as { draft: { status: string } }).draft.status).toBe('in_review');

      const audits = await ctx.db.select().from(auditLogs).all();
      expect(audits.some((row) => row.action === 'draft.publish_secret_scanning_blocked')).toBe(
        true,
      );
      const secretAudit = audits.find(
        (row) => row.action === 'draft.publish_secret_scanning_blocked',
      );
      expect(JSON.parse(secretAudit!.metadataJson)).toMatchObject({
        stage: 'pr',
        branchCompensated: true,
      });
      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'publish.secret_scanning_blocked',
          code: 'PUBLISH_SECRET_SCANNING_BLOCKED',
          entityId: id,
        }),
      );
    } finally {
      ctx.close();
    }
  });

  it('stage "pr" sem conseguir apagar a branch: mensagem diz que ela NÃO foi removida + alerta', async () => {
    const fake = createFakeSiteRepo();
    fake.spies.deleteRemoteBranch.mockRejectedValueOnce(new Error('remote indisponível'));
    const notify = vi.fn(async () => {});
    const sink: AlertSink = { enabled: true, notify };
    const githubClient: GitHubPublisherClient = {
      getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
      createPullRequest: vi.fn(async () => {
        throw new SecretScanningBlockedError({ status: 422, bypassUrl: BYPASS_URL });
      }),
      getPullRequest: vi.fn(),
    };
    const ctx = await setupApp({ siteRepo: fake.service, githubClient, alert: sink });
    try {
      const id = await ctx.createInReviewGlossario('push-protection-api-sem-branch');
      const res = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });

      expect(res.status).toBe(422);
      const body = (await res.json()) as { stage?: string; message: string };
      expect(body.stage).toBe('pr');
      // A compensação falhou: a mensagem não pode afirmar que a branch foi removida.
      expect(body.message).toBe(SECRET_SCANNING_BLOCKED_PR_HINT);
      expect(body.message).toMatch(/NÃO foi removida/);
      expect(fake.spies.deleteRemoteBranch).toHaveBeenCalledWith(
        'editorial/glossario-push-protection-api-sem-branch',
      );
      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'publish.secret_scanning_compensation_failed',
          code: 'PUBLISH_SECRET_SCANNING_COMPENSATION_FAILED',
          entityId: id,
        }),
      );
      const audits = await ctx.db.select().from(auditLogs).all();
      const secretAudit = audits.find(
        (row) => row.action === 'draft.publish_secret_scanning_blocked',
      );
      expect(JSON.parse(secretAudit!.metadataJson)).toMatchObject({
        stage: 'pr',
        branchCompensated: false,
      });
    } finally {
      ctx.close();
    }
  });

  it('422 NÃO relacionado (astro check) continua 422 ASTRO_CHECK_FAILED — não vira segredo', async () => {
    const fake = createFakeSiteRepo({
      commitAndPushBranch: vi.fn(async () => {
        throw new AstroCheckError('error: tipo inválido no MDX', 120_000, 'check');
      }),
    });
    const ctx = await setupApp({ siteRepo: fake.service });
    try {
      const id = await ctx.createInReviewGlossario('astro-check-generico');
      const res = await ctx.req(`/api/drafts/${id}/publish`, 'POST', { expectedVersion: 1 });
      expect(res.status).toBe(422);
      const body = (await res.json()) as { error: string; message: string };
      expect(body.error).toBe('ASTRO_CHECK_FAILED');
      expect(body.error).not.toBe('PUBLISH_SECRET_SCANNING_BLOCKED');
      expect(body).not.toHaveProperty('bypassUrl');
    } finally {
      ctx.close();
    }
  });
});
