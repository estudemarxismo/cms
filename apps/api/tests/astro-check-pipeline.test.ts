import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { createPackagesTokenProvider, type GitHubPublisherClient } from '../src/git/github-app.js';
import {
  AstroCheckError,
  RegistryAuthError,
  SiteRepoService,
  isRegistryAuthFailure,
  resolveSiteDepsCacheDir,
  type SiteRepoCommandRunner,
} from '../src/git/site-repo.js';
import { createLogger } from '../src/observability/logger.js';
import { TEST_EMAILS, resetFactories } from './factories/index.js';

/** Token sintético do registry privado injetado nos testes (nunca é credencial real). */
const TEST_REGISTRY_TOKEN = 'ghp_test_registry_token';

/**
 * Fix P0 (17/12) — "Publicar via PR" falhava porque o `astro check` rodava no
 * worktree **sem deps** (`node_modules` é gitignored e não vem com `git worktree
 * add`), via `npx astro` NÃO-pinado → o npx baixava `astro@7.5.2` avulso e caía no
 * prompt interativo `@astrojs/check ... Continue?` (não-TTY) → falha.
 *
 * A correção: `npm ci` idempotente no clone → link de `node_modules` para o
 * worktree → `npm run check` (binário LOCAL, nunca `npx`) em ambiente
 * não-interativo (`CI=1`/`ASTRO_TELEMETRY_DISABLED=1`), reportando o **tail** real
 * do output no 422.
 *
 * Os testes abaixo injetam um `commandRunner` (mock do spawn) e usam um clone Git
 * REAL — reproduzindo o cenário "clone sem node_modules".
 */

interface RecordedCall {
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
}

/** Cria um `node_modules` falso (astro + `@astrojs/check`) para o diretório dado. */
function installFakeNodeModules(dir: string): void {
  mkdirSync(join(dir, 'node_modules', 'astro'), { recursive: true });
  writeFileSync(join(dir, 'node_modules', 'astro', 'package.json'), '{}', 'utf-8');
  mkdirSync(join(dir, 'node_modules', '@astrojs', 'check'), { recursive: true });
  writeFileSync(join(dir, 'node_modules', '@astrojs', 'check', 'package.json'), '{}', 'utf-8');
  mkdirSync(join(dir, 'node_modules', '.bin'), { recursive: true });
  writeFileSync(join(dir, 'node_modules', '.bin', 'astro'), '#!/bin/sh\n', 'utf-8');
}

/** Runner falso: registra as chamadas e simula `npm ci` + `npm run check`. */
function fakeRunner(options: {
  record: RecordedCall[];
  onInstall?: (cwd: string) => void | Promise<void>;
  onCheck?: (cwd: string) => void | Promise<void>;
}): SiteRepoCommandRunner {
  return async (command, args, runOptions) => {
    options.record.push({ command, args, cwd: runOptions.cwd, env: runOptions.env });
    if (command === 'npm' && args[0] === 'ci') {
      if (options.onInstall) await options.onInstall(runOptions.cwd);
      else installFakeNodeModules(runOptions.cwd);
      return { stdout: 'added 1 package', stderr: '' };
    }
    if (command === 'npm' && args[0] === 'run' && args[1] === 'check') {
      if (options.onCheck) await options.onCheck(runOptions.cwd);
      return { stdout: 'astro check: 0 errors', stderr: '' };
    }
    throw new Error(`comando inesperado no runner falso: ${command} ${args.join(' ')}`);
  };
}

/** Repositório-semente com esqueleto de site (package.json + lock + coleções). */
function createSiteFixture() {
  const root = mkdtempSync(join(tmpdir(), 'estudemarxismo-astro-'));
  const bareDir = join(root, 'remote.git');
  const seedDir = join(root, 'seed');
  const cloneDir = join(root, 'workspace-site');
  const runGit = (args: string[], cwd: string) =>
    execFileSync('git', args, { cwd, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'pipe'] });

  mkdirSync(bareDir, { recursive: true });
  runGit(['init', '--bare', '--initial-branch=main', bareDir], root);

  mkdirSync(seedDir, { recursive: true });
  runGit(['init', '--initial-branch=main'], seedDir);
  writeFileSync(
    join(seedDir, 'package.json'),
    JSON.stringify({ name: 'estudemarxismo', scripts: { check: 'astro check' } }, null, 2),
    'utf-8',
  );
  writeFileSync(join(seedDir, 'package-lock.json'), '{"lockfileVersion":3}\n', 'utf-8');
  writeFileSync(join(seedDir, 'astro.config.mjs'), 'export default {};\n', 'utf-8');
  writeFileSync(join(seedDir, 'tsconfig.json'), '{}\n', 'utf-8');
  const glossarioDir = join(seedDir, 'src', 'content', 'glossario', 'pt-br');
  mkdirSync(glossarioDir, { recursive: true });
  writeFileSync(join(glossarioDir, '.gitkeep'), '', 'utf-8');

  runGit(['add', '.'], seedDir);
  runGit(
    ['-c', 'user.name=Seed', '-c', 'user.email=seed@estudemarxismo.test', 'commit', '-m', 'seed'],
    seedDir,
  );
  runGit(['remote', 'add', 'origin', bareDir], seedDir);
  runGit(['push', '-u', 'origin', 'main'], seedDir);

  return {
    root,
    bareDir,
    seedDir,
    cloneDir,
    cleanup: () =>
      rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }),
  };
}

function commitOptions(branchName: string, relativePath: string) {
  return {
    branchName,
    relativePath,
    fileContent: '---\ntermo: Teste\n---\n\nCorpo do verbete.\n',
    commitMessage: 'content(glossario): teste',
    authorName: 'Pedro Webmaster',
    authorEmail: 'pedro@estudemarxismo.test',
    runAstroCheck: true,
  };
}

describe('Fix 17/12 — publish instala deps do site e roda `astro check` local (sem npx)', () => {
  it('instala no clone e roda `npm run check` LOCAL no worktree, com env não-interativo', async () => {
    const fixture = createSiteFixture();
    const record: RecordedCall[] = [];
    const checkCwds: string[] = [];
    const service = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: { NODE_AUTH_TOKEN: TEST_REGISTRY_TOKEN },
      commandRunner: fakeRunner({
        record,
        onCheck: (cwd) => {
          checkCwds.push(cwd);
          // As deps do clone estão visíveis ao worktree via link (o bug era justamente a ausência).
          expect(existsSync(join(cwd, 'node_modules', 'astro', 'package.json'))).toBe(true);
          expect(existsSync(join(cwd, 'node_modules', '@astrojs', 'check', 'package.json'))).toBe(true);
        },
      }),
    });

    try {
      const result = await service.commitAndPushBranch(
        commitOptions('editorial/glossario-check-ok', 'src/content/glossario/pt-br/check-ok.mdx'),
      );
      expect(result.branchName).toBe('editorial/glossario-check-ok');

      // `npm ci` numa ENTRADA DE CACHE fora do clone (keyed pelo hash do lock),
      // com devDeps forçadas e flags não-interativas.
      const install = record.find((call) => call.command === 'npm' && call.args[0] === 'ci');
      expect(install).toBeDefined();
      expect(install?.cwd).not.toBe(fixture.cloneDir);
      expect(install?.cwd.startsWith(resolveSiteDepsCacheDir(fixture.cloneDir))).toBe(true);
      expect(install?.args).toEqual(
        expect.arrayContaining(['--no-audit', '--no-fund', '--ignore-scripts', '--include=dev']),
      );
      expect(install?.env.CI).toBe('1');
      expect(install?.env.ASTRO_TELEMETRY_DISABLED).toBe('1');
      // O `npm ci` roda com loglevel `error` (o default `silent` engoliria justamente o
      // `npm error code E401/E403` que classifica a falha de credencial — verificado
      // contra o npm real: com `silent` o stderr sai VAZIO).
      expect(install?.env.npm_config_loglevel).toBe('error');

      // O check rodou no WORKTREE (não no clone) e nunca via `npx`.
      expect(checkCwds).toHaveLength(1);
      expect(checkCwds[0]).not.toBe(fixture.cloneDir);
      expect(record.some((call) => call.command === 'npx')).toBe(false);

      // As deps vivem na entrada de cache (fora do clone); o clone fica sem node_modules.
      expect(existsSync(join(fixture.cloneDir, 'node_modules', 'astro', 'package.json'))).toBe(
        false,
      );
      expect(
        existsSync(join(install!.cwd, 'node_modules', 'astro', 'package.json')),
      ).toBe(true);

      // O commit chegou ao remoto com o arquivo escrito.
      const pushed = execFileSync(
        'git',
        [
          '--git-dir',
          fixture.bareDir,
          'show',
          'refs/heads/editorial/glossario-check-ok:src/content/glossario/pt-br/check-ok.mdx',
        ],
        { encoding: 'utf-8' },
      );
      expect(pushed).toContain('termo: Teste');
    } finally {
      fixture.cleanup();
    }
  });

  it('cache: a segunda publicação NÃO reinstala as deps (npm ci uma única vez)', async () => {
    const fixture = createSiteFixture();
    const record: RecordedCall[] = [];
    const service = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: { NODE_AUTH_TOKEN: TEST_REGISTRY_TOKEN },
      commandRunner: fakeRunner({ record }),
    });

    try {
      await service.commitAndPushBranch(
        commitOptions('editorial/glossario-cache-1', 'src/content/glossario/pt-br/cache-1.mdx'),
      );
      await service.commitAndPushBranch(
        commitOptions('editorial/glossario-cache-2', 'src/content/glossario/pt-br/cache-2.mdx'),
      );

      const installs = record.filter((call) => call.command === 'npm' && call.args[0] === 'ci');
      const checks = record.filter(
        (call) => call.command === 'npm' && call.args[0] === 'run' && call.args[1] === 'check',
      );
      expect(installs).toHaveLength(1);
      expect(checks).toHaveLength(2);
    } finally {
      fixture.cleanup();
    }
  });

  it('falha do check → AstroCheckError com o TAIL real do astro (não o banner de telemetria)', async () => {
    const fixture = createSiteFixture();
    const banner = [
      'Astro collects anonymous usage data ...',
      'Run "astro telemetry disable" to opt-out.',
    ].join('\n');
    const astroErrors = [
      'src/content/textos/marx.mdx:12:3 - error ts(2304): Cannot find name "MaisValia".',
      'Result (1 error, 0 warnings)',
    ].join('\n');
    const service = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: { NODE_AUTH_TOKEN: TEST_REGISTRY_TOKEN },
      commandRunner: fakeRunner({
        record: [],
        onCheck: () => {
          throw Object.assign(new Error('Command failed with exit code 1'), {
            killed: false,
            stdout: '',
            stderr: `${banner}\n${astroErrors}`,
          });
        },
      }),
    });

    try {
      const error = await service
        .commitAndPushBranch(
          commitOptions('editorial/glossario-check-fail', 'src/content/glossario/pt-br/fail.mdx'),
        )
        .catch((err: unknown) => err);

      expect(error).toBeInstanceOf(AstroCheckError);
      const summary = (error as AstroCheckError).outputSummary;
      expect(summary).toContain('Cannot find name "MaisValia"');
      expect(summary).toContain('Result (1 error, 0 warnings)');
    } finally {
      fixture.cleanup();
    }
  });

  it('falha do `npm ci` → AstroCheckError e o check nem é tentado', async () => {
    const fixture = createSiteFixture();
    const record: RecordedCall[] = [];
    const service = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: { NODE_AUTH_TOKEN: TEST_REGISTRY_TOKEN },
      commandRunner: fakeRunner({
        record,
        onInstall: () => {
          throw Object.assign(new Error('npm ci failed'), {
            killed: false,
            stdout: '',
            stderr: 'npm error code ETARGET\nnpm error notarget No matching version found for astro@99.',
          });
        },
      }),
    });

    try {
      const error = await service
        .commitAndPushBranch(
          commitOptions('editorial/glossario-dep-fail', 'src/content/glossario/pt-br/dep.mdx'),
        )
        .catch((err: unknown) => err);

      expect(error).toBeInstanceOf(AstroCheckError);
      expect((error as AstroCheckError).outputSummary).toContain('ETARGET');
      expect(record.some((call) => call.args[0] === 'run')).toBe(false);
    } finally {
      fixture.cleanup();
    }
  });

  it('timeout/output gigante não trava: vira AstroCheckError com resumo limitado em tamanho', async () => {
    const fixture = createSiteFixture();
    const service = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: { NODE_AUTH_TOKEN: TEST_REGISTRY_TOKEN },
      commandRunner: fakeRunner({
        record: [],
        onCheck: () => {
          throw Object.assign(new Error('Command failed'), {
            killed: true,
            stdout: 'x'.repeat(2_000_000),
            stderr: '',
          });
        },
      }),
    });

    try {
      const error = await service
        .commitAndPushBranch(
          commitOptions('editorial/glossario-timeout', 'src/content/glossario/pt-br/timeout.mdx'),
        )
        .catch((err: unknown) => err);

      expect(error).toBeInstanceOf(AstroCheckError);
      const astroError = error as AstroCheckError;
      expect(astroError.message).toContain('timeout');
      expect(astroError.outputSummary.length).toBeLessThan(5000);
    } finally {
      fixture.cleanup();
    }
  });
});

describe('Fix 17/12 — API: falha do check mapeada em 422 com outputSummary do astro', () => {
  it('publish com clone sem deps: instala, o check falha e a resposta é 422 ASTRO_CHECK_FAILED', async () => {
    const fixture = createSiteFixture();
    resetFactories();
    const { db, close } = createDatabase(':memory:', {
      initialWebmasterEmail: TEST_EMAILS.webmaster,
      initialWebmasterName: 'Pedro Webmaster',
    });

    const record: RecordedCall[] = [];
    const siteRepo = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: { NODE_AUTH_TOKEN: TEST_REGISTRY_TOKEN },
      commandRunner: fakeRunner({
        record,
        onCheck: () => {
          throw Object.assign(new Error('Command failed'), {
            killed: false,
            stdout: '',
            stderr:
              'src/content/glossario/pt-br/mais-valia.mdx:7:1 - error ts(2322): Tipo incompatível no campo "definicao_curta".',
          });
        },
      }),
    });

    const createPullRequest = vi.fn();
    const githubClient = {
      getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
      createPullRequest,
      getPullRequest: vi.fn(),
    } as unknown as GitHubPublisherClient;

    const app = createApp({
      db,
      nodeEnv: 'production',
      verifier: async (token) => ({ email: token, sub: token }),
      siteRepo,
      githubClient,
    });

    const req = (path: string, method = 'GET', body?: unknown) =>
      app.request(path, {
        method,
        headers: {
          'Cf-Access-Jwt-Assertion': TEST_EMAILS.webmaster,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

    try {
      const createRes = await req('/api/drafts', 'POST', {
        targetType: 'glossario',
        slug: 'mais-valia-check',
        title: 'Mais-valia',
        payload: {
          termo: 'Mais-valia',
          definicao_curta: 'Valor excedente produzido pela força de trabalho e apropriado pelo capital.',
          categoria_principal: 'economia-politica',
          status: 'publicado',
          licenca: 'CC BY-SA 4.0',
          fonte_nome: 'Redação Estude Marxismo',
          revisao_direitos_autorais: true,
        },
        bodyMdx: 'A mais-valia expressa a diferença entre o valor produzido e o valor da força de trabalho.',
      });
      expect(createRes.status).toBe(201);
      const { draft } = (await createRes.json()) as { draft: Draft };

      const submit = await req(`/api/drafts/${draft.id}/status`, 'POST', { status: 'in_review' });
      expect(submit.status).toBe(200);

      const pubRes = await req(`/api/drafts/${draft.id}/publish`, 'POST', { expectedVersion: 1 });
      expect(pubRes.status).toBe(422);
      const body = (await pubRes.json()) as { error: string; message: string; outputSummary?: string };
      expect(body.error).toBe('ASTRO_CHECK_FAILED');
      expect((body as { stage?: string }).stage).toBe('check');
      expect(body.outputSummary).toContain('Tipo incompatível');
      expect(createPullRequest).not.toHaveBeenCalled();

      // As deps foram instaladas no clone (o "sem node_modules" foi resolvido).
      expect(record.some((call) => call.command === 'npm' && call.args[0] === 'ci')).toBe(true);
    } finally {
      close();
      fixture.cleanup();
    }
  });
});

/** Logger com sink capturado, para inspecionar as linhas emitidas em JSON. */
function recordingLogger(): { logger: ReturnType<typeof createLogger>; lines: Array<Record<string, unknown>> } {
  const lines: Array<Record<string, unknown>> = [];
  const logger = createLogger({
    level: 'debug',
    sink: (line) => lines.push(JSON.parse(line) as Record<string, unknown>),
  });
  return { logger, lines };
}

/** Chave RSA descartável (2048 bits) em PEM PKCS#1 — só para exercitar o JWT do App. */
function ephemeralRsaPem(): string {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
}

describe('Fix P0b (17/12) — credencial do registry privado (GitHub Packages)', () => {
  it('sem deps e sem NODE_AUTH_TOKEN → RegistryAuthError acionável (nunca timeout) e sem rodar npm ci', async () => {
    const fixture = createSiteFixture();
    const record: RecordedCall[] = [];
    const service = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: {}, // sem NODE_AUTH_TOKEN e sem provider
      commandRunner: fakeRunner({ record }),
    });

    try {
      const error = await service
        .commitAndPushBranch(commitOptions('editorial/glossario-sem-token', 'src/content/glossario/pt-br/sem-token.mdx'))
        .catch((err: unknown) => err);

      expect(error).toBeInstanceOf(RegistryAuthError);
      expect(error).not.toBeInstanceOf(AstroCheckError);
      const message = (error as Error).message;
      expect(message).toContain('NODE_AUTH_TOKEN');
      expect(message).toContain('Packages');
      expect(message).not.toContain('timeout');
      // A falha é ANTES do `npm ci`: nada de disparar o install sem credencial.
      expect(record.some((call) => call.args[0] === 'ci')).toBe(false);
    } finally {
      fixture.cleanup();
    }
  });

  it('injeta NODE_AUTH_TOKEN (do ambiente) no env do `npm ci` e do `npm run check` — e não consulta o provider', async () => {
    const fixture = createSiteFixture();
    const record: RecordedCall[] = [];
    const provider = vi.fn().mockResolvedValue('should-not-be-used');
    const service = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: { NODE_AUTH_TOKEN: 'env-token-123' },
      registryTokenProvider: provider,
      commandRunner: fakeRunner({ record }),
    });

    try {
      await service.commitAndPushBranch(
        commitOptions('editorial/glossario-env-token', 'src/content/glossario/pt-br/env-token.mdx'),
      );

      const install = record.find((call) => call.command === 'npm' && call.args[0] === 'ci');
      const check = record.find((call) => call.command === 'npm' && call.args[0] === 'run');
      expect(install?.env.NODE_AUTH_TOKEN).toBe('env-token-123');
      expect(check?.env.NODE_AUTH_TOKEN).toBe('env-token-123');
      // O check mantém `silent` (o ruído do npm não é útil lá); só o `npm ci` sobe para
      // `error` para que a falha de credencial seja classificável.
      expect(check?.env.npm_config_loglevel).toBe('silent');
      // Precedência: o token do ambiente vence; o App não é mintado.
      expect(provider).not.toHaveBeenCalled();
    } finally {
      fixture.cleanup();
    }
  });

  it('usa o token mintado do App (provider) quando não há NODE_AUTH_TOKEN, e injeta no env do npm ci', async () => {
    const fixture = createSiteFixture();
    const record: RecordedCall[] = [];
    const provider = vi.fn().mockResolvedValue('ghs_app_minted_token');
    const service = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: {},
      registryTokenProvider: provider,
      commandRunner: fakeRunner({ record }),
    });

    try {
      await service.commitAndPushBranch(
        commitOptions('editorial/glossario-app-token', 'src/content/glossario/pt-br/app-token.mdx'),
      );

      const install = record.find((call) => call.command === 'npm' && call.args[0] === 'ci');
      expect(install?.env.NODE_AUTH_TOKEN).toBe('ghs_app_minted_token');
      expect(provider).toHaveBeenCalledTimes(1);
    } finally {
      fixture.cleanup();
    }
  });

  it('provider falha (App sem Packages: read → 422) → RegistryAuthError com o detalhe, não timeout', async () => {
    const fixture = createSiteFixture();
    const provider = vi.fn().mockRejectedValue(
      new Error('Falha ao gerar token do GitHub App (422): The permissions requested are not granted to this installation'),
    );
    const service = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: {},
      registryTokenProvider: provider,
      commandRunner: fakeRunner({ record: [] }),
    });

    try {
      const error = await service
        .commitAndPushBranch(commitOptions('editorial/glossario-422', 'src/content/glossario/pt-br/app-422.mdx'))
        .catch((err: unknown) => err);

      expect(error).toBeInstanceOf(RegistryAuthError);
      expect((error as RegistryAuthError).detail).toContain('422');
      expect((error as Error).message).not.toContain('timeout');
    } finally {
      fixture.cleanup();
    }
  });

  it('log separa os estágios: falha do `npm ci` (não-credencial) → site.deps.install_failed', async () => {
    const fixture = createSiteFixture();
    const { logger, lines } = recordingLogger();
    const service = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: { NODE_AUTH_TOKEN: TEST_REGISTRY_TOKEN },
      logger,
      commandRunner: fakeRunner({
        record: [],
        onInstall: () => {
          throw Object.assign(new Error('npm ci failed'), {
            killed: false,
            stdout: '',
            stderr: 'npm error code ETARGET\nnpm error notarget No matching version found for astro@99.',
          });
        },
      }),
    });

    try {
      await service
        .commitAndPushBranch(commitOptions('editorial/glossario-log-install', 'src/content/glossario/pt-br/log-install.mdx'))
        .catch(() => undefined);

      expect(lines.some((line) => line.msg === 'site.deps.install_failed')).toBe(true);
      expect(lines.some((line) => line.msg === 'site.deps.check_failed')).toBe(false);
      // Erro de conteúdo/versão NÃO é credencial.
      expect(lines.some((line) => line.msg === 'site.deps.install_auth_failed')).toBe(false);
    } finally {
      fixture.cleanup();
    }
  });

  it('falha de CREDENCIAL no `npm ci` (403 do GitHub Packages) → RegistryAuthError e log site.deps.install_auth_failed', async () => {
    const fixture = createSiteFixture();
    const { logger, lines } = recordingLogger();
    const service = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: { NODE_AUTH_TOKEN: TEST_REGISTRY_TOKEN },
      logger,
      commandRunner: fakeRunner({
        record: [],
        onInstall: () => {
          throw Object.assign(new Error('Command failed: npm ci'), {
            killed: false,
            stdout: '',
            stderr:
              'npm error code E403\nnpm error 403 Forbidden - GET https://npm.pkg.github.com/download/@estudemarxismo/shared/1.0.1 - Permission installation not allowed to Read organization package',
          });
        },
      }),
    });

    try {
      const error = await service
        .commitAndPushBranch(commitOptions('editorial/glossario-log-auth', 'src/content/glossario/pt-br/log-auth.mdx'))
        .catch((err: unknown) => err);

      // Credencial ≠ conteúdo: vira RegistryAuthError (→ 503), não AstroCheckError (→ 422).
      expect(error).toBeInstanceOf(RegistryAuthError);
      expect(error).not.toBeInstanceOf(AstroCheckError);
      expect((error as Error).message).toContain('read:packages');
      expect((error as RegistryAuthError).detail).toContain('Permission installation not allowed');
      expect(lines.some((line) => line.msg === 'site.deps.install_auth_failed')).toBe(true);
      expect(lines.some((line) => line.msg === 'site.deps.install_failed')).toBe(false);
    } finally {
      fixture.cleanup();
    }
  });

  it('classifica credencial vs conteúdo pela saída do npm (teste dos dois lados)', () => {
    // Strings VERBATIM capturadas do npm real neste host (não inventadas):
    //   npm install de @estudemarxismo/shared com token inválido contra o GitHub Packages.
    const realNpm401 =
      'npm error code E401\n' +
      'npm error 401 Unauthorized - GET https://npm.pkg.github.com/@estudemarxismo%2fshared - ' +
      'unauthenticated: User cannot be authenticated with the token provided.';
    //   pacote inexistente (404) — NÃO é credencial:
    const realNpm404 =
      'npm error code E404\n' +
      'npm error 404 Not Found - GET https://registry.npmjs.org/this-package-does-not-exist-xyz-123 - Not found\n' +
      "npm error 404  The requested resource 'this-package-does-not-exist-xyz-123@1.0.0' could not be found " +
      'or you do not have permission to access it.';

    // Credencial: código do npm (E401/E403), `Permission installation not allowed` e
    // `403 Forbidden`/`unauthenticated` no host do GitHub Packages.
    expect(isRegistryAuthFailure(realNpm401)).toBe(true);
    expect(
      isRegistryAuthFailure(
        'npm error code E403\nnpm error 403 Forbidden - GET https://npm.pkg.github.com/download/@estudemarxismo/shared/1.0.1 - Permission installation not allowed to Read organization package',
      ),
    ).toBe(true);
    expect(
      isRegistryAuthFailure(
        '401 Unauthorized - GET https://npm.pkg.github.com/download/@estudemarxismo/shared/1.0.1 unauthenticated',
      ),
    ).toBe(true);
    // Conteúdo/projeto: pacote ou versão inexistente permanecem erro de install (422).
    expect(isRegistryAuthFailure(realNpm404)).toBe(false);
    expect(
      isRegistryAuthFailure(
        'npm error code ETARGET\nnpm error notarget No matching version found for astro@99.',
      ),
    ).toBe(false);
    // `403 Forbidden` sem o host do registry (ex.: proxy) não é classificado como credencial.
    expect(isRegistryAuthFailure('npm error 403 Forbidden - GET https://registry.example.com/x')).toBe(
      false,
    );
    expect(isRegistryAuthFailure('')).toBe(false);
  });

  it('warm das deps: com `npm ci` pulado (cache) a credencial NÃO é exercida; com install, é', async () => {
    // (1) Deps já na entrada de cache (keyed pelo hash do lock) → install pulado.
    const cached = createSiteFixture();
    const cachedRecord: RecordedCall[] = [];
    const cachedService = new SiteRepoService({
      repoPath: cached.cloneDir,
      remoteUrl: cached.bareDir,
      authEnv: { NODE_AUTH_TOKEN: TEST_REGISTRY_TOKEN },
      commandRunner: fakeRunner({ record: cachedRecord }),
    });
    try {
      // 1ª chamada instala (cache miss); a 2ª é cache hit → `npm ci` pulado.
      await cachedService.ensureRuntimeDeps();
      expect(await cachedService.ensureRuntimeDeps()).toEqual({
        installed: true,
        credentialExercised: false,
      });
      expect(cachedRecord.filter((call) => call.args[0] === 'ci')).toHaveLength(1);
    } finally {
      cached.cleanup();
    }

    // (2) Clone sem node_modules → `npm ci` roda com a credencial → credentialExercised: true.
    const fresh = createSiteFixture();
    const record: RecordedCall[] = [];
    const freshService = new SiteRepoService({
      repoPath: fresh.cloneDir,
      remoteUrl: fresh.bareDir,
      authEnv: { NODE_AUTH_TOKEN: TEST_REGISTRY_TOKEN },
      commandRunner: fakeRunner({ record }),
    });
    try {
      expect(await freshService.ensureRuntimeDeps()).toEqual({
        installed: true,
        credentialExercised: true,
      });
      expect(record.some((call) => call.args[0] === 'ci')).toBe(true);
    } finally {
      fresh.cleanup();
    }
  });

  it('log separa os estágios: falha do check → site.deps.check_failed', async () => {
    const fixture = createSiteFixture();
    const { logger, lines } = recordingLogger();
    const service = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: { NODE_AUTH_TOKEN: TEST_REGISTRY_TOKEN },
      logger,
      commandRunner: fakeRunner({
        record: [],
        onCheck: () => {
          throw Object.assign(new Error('Command failed'), {
            killed: false,
            stdout: '',
            stderr: 'src/content/glossario/pt-br/x.mdx:1:1 - error ts(2322): Tipo incompatível',
          });
        },
      }),
    });

    try {
      await service
        .commitAndPushBranch(commitOptions('editorial/glossario-log-check', 'src/content/glossario/pt-br/log-check.mdx'))
        .catch(() => undefined);

      expect(lines.some((line) => line.msg === 'site.deps.check_failed')).toBe(true);
      expect(lines.some((line) => line.msg === 'site.deps.install_failed')).toBe(false);
    } finally {
      fixture.cleanup();
    }
  });
});

describe('Fix P0b — provider de token do registry (createPackagesTokenProvider)', () => {
  it('minta restrito a packages:read e cacheia até ~5 min antes de expires_at', async () => {
    const pem = ephemeralRsaPem();
    let nowMs = Date.parse('2026-12-17T12:00:00Z');
    const bodies: unknown[] = [];
    const fetchImpl = vi.fn(async (_url: unknown, init?: { body?: string }) => {
      bodies.push(init?.body ? JSON.parse(init.body) : undefined);
      return new Response(
        JSON.stringify({
          token: `ghs_token_${bodies.length}`,
          expires_at: new Date(nowMs + 3_600_000).toISOString(),
        }),
        { status: 201 },
      );
    }) as unknown as typeof fetch;

    const getToken = createPackagesTokenProvider({
      appId: '12345',
      installationId: '67890',
      privateKeyBase64: pem,
      fetchImpl,
      now: () => nowMs,
    });

    const first = await getToken();
    const second = await getToken();
    // 2º uso (ex.: publish seguinte) reusa o cache — NÃO reminta.
    expect(second).toBe(first);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    // Menor privilégio: pede só `packages: read`.
    expect(bodies[0]).toEqual({ permissions: { packages: 'read' } });

    // Avança para dentro da margem de 5 min antes de expirar → reminta.
    nowMs += 3_600_000 - 60_000;
    const third = await getToken();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(third).not.toBe(first);
  });

  it('App sem Packages: read (422 do GitHub) → erro com o status (base da mensagem acionável)', async () => {
    const pem = ephemeralRsaPem();
    const fetchImpl = vi.fn(async () =>
      new Response('The permissions requested are not granted to this installation', { status: 422 }),
    ) as unknown as typeof fetch;

    const getToken = createPackagesTokenProvider({
      appId: '12345',
      installationId: '67890',
      privateKeyBase64: pem,
      fetchImpl,
    });

    await expect(getToken()).rejects.toThrow(/422/);
  });
});

/**
 * Harness de publish: app real (`createApp`) com um rascunho `glossario` já em
 * `in_review` (pronto para publicar) e um `githubClient` stub. Devolve o helper de
 * request, o rascunho e o spy de `createPullRequest` para as asserções do 422/503.
 */
async function createPublishHarness(options: {
  commandRunner: SiteRepoCommandRunner;
  authEnv?: NodeJS.ProcessEnv;
}) {
  const fixture = createSiteFixture();
  resetFactories();
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: TEST_EMAILS.webmaster,
    initialWebmasterName: 'Pedro Webmaster',
  });

  const siteRepo = new SiteRepoService({
    repoPath: fixture.cloneDir,
    remoteUrl: fixture.bareDir,
    commandRunner: options.commandRunner,
    ...(options.authEnv ? { authEnv: options.authEnv } : {}),
  });

  const createPullRequest = vi.fn(async () => ({
    number: 99,
    url: 'https://github.com/estudemarxismo/site/pull/99',
    state: 'open',
  }));
  const githubClient = {
    getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
    createPullRequest,
    getPullRequest: vi.fn(),
  } as unknown as GitHubPublisherClient;

  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token, sub: token }),
    siteRepo,
    githubClient,
  });

  const req = (path: string, method = 'GET', body?: unknown) =>
    app.request(path, {
      method,
      headers: {
        'Cf-Access-Jwt-Assertion': TEST_EMAILS.webmaster,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  const created = await req('/api/drafts', 'POST', {
    targetType: 'glossario',
    slug: 'mais-valia-p0b',
    title: 'Mais-valia',
    payload: {
      termo: 'Mais-valia',
      definicao_curta: 'Valor excedente produzido pela força de trabalho e apropriado pelo capital.',
      categoria_principal: 'economia-politica',
      status: 'publicado',
      licenca: 'CC BY-SA 4.0',
      fonte_nome: 'Redação Estude Marxismo',
      revisao_direitos_autorais: true,
    },
    bodyMdx: 'A mais-valia expressa a diferença entre o valor produzido e o valor da força de trabalho.',
  });
  if (created.status !== 201) {
    throw new Error(`falha ao criar o rascunho do harness: ${created.status}`);
  }
  const { draft } = (await created.json()) as { draft: Draft };
  const submitted = await req(`/api/drafts/${draft.id}/status`, 'POST', { status: 'in_review' });
  if (submitted.status !== 200) {
    throw new Error(`falha ao enviar para revisão: ${submitted.status}`);
  }

  return {
    req,
    draft,
    createPullRequest,
    cleanup: () => {
      close();
      fixture.cleanup();
    },
  };
}

describe('Fix P0b — API: install vs check distinguíveis e credencial ausente → 503', () => {
  it('falha do `npm ci` por CREDENCIAL (403 do GitHub Packages) → 503 PUBLISH_REGISTRY_AUTH_MISSING acionável', async () => {
    const record: RecordedCall[] = [];
    const harness = await createPublishHarness({
      authEnv: { NODE_AUTH_TOKEN: TEST_REGISTRY_TOKEN },
      commandRunner: fakeRunner({
        record,
        onInstall: () => {
          throw Object.assign(new Error('Command failed: npm ci'), {
            killed: false,
            stdout: '',
            stderr:
              'npm error code E403\nnpm error 403 Forbidden - GET https://npm.pkg.github.com/download/@estudemarxismo/shared/1.0.1 - Permission installation not allowed to Read organization package',
          });
        },
      }),
    });

    try {
      const res = await harness.req(`/api/drafts/${harness.draft.id}/publish`, 'POST', {
        expectedVersion: 1,
      });
      // Credencial ≠ conteúdo: 503 acionável (não 422 ASTRO_CHECK_FAILED stage=install).
      expect(res.status).toBe(503);
      const body = (await res.json()) as { error: string; message: string };
      expect(body.error).toBe('PUBLISH_REGISTRY_AUTH_MISSING');
      expect(body.message).toContain('NODE_AUTH_TOKEN');
      expect(body.message).toContain('read:packages');
      expect(body.message).toContain('classic');
      expect(body.message).not.toContain('timeout');
      expect(harness.createPullRequest).not.toHaveBeenCalled();
      // O `npm ci` rodou (com o token) antes de ser recusado pelo registry.
      expect(record.some((call) => call.args[0] === 'ci')).toBe(true);
    } finally {
      harness.cleanup();
    }
  });

  it('falha do `npm ci` por CONTEÚDO (404 pacote inexistente) → 422 ASTRO_CHECK_FAILED stage=install (contrato mantido)', async () => {
    const harness = await createPublishHarness({
      authEnv: { NODE_AUTH_TOKEN: TEST_REGISTRY_TOKEN },
      commandRunner: fakeRunner({
        record: [],
        onInstall: () => {
          throw Object.assign(new Error('Command failed: npm ci'), {
            killed: false,
            stdout: '',
            stderr:
              'npm error code E404\nnpm error 404 Not Found - GET https://npm.pkg.github.com/@estudemarxismo/inexistente',
          });
        },
      }),
    });

    try {
      const res = await harness.req(`/api/drafts/${harness.draft.id}/publish`, 'POST', {
        expectedVersion: 1,
      });
      expect(res.status).toBe(422);
      const body = (await res.json()) as { error: string; stage?: string; outputSummary?: string };
      expect(body.error).toBe('ASTRO_CHECK_FAILED');
      expect(body.stage).toBe('install');
      expect(body.outputSummary).toContain('E404');
      expect(harness.createPullRequest).not.toHaveBeenCalled();
    } finally {
      harness.cleanup();
    }
  });

  it('credencial ausente (sem env e sem App) → 503 PUBLISH_REGISTRY_AUTH_MISSING acionável, sem abrir PR', async () => {
    const record: RecordedCall[] = [];
    const harness = await createPublishHarness({
      authEnv: {}, // nem NODE_AUTH_TOKEN nem provider
      commandRunner: fakeRunner({ record }),
    });

    try {
      const res = await harness.req(`/api/drafts/${harness.draft.id}/publish`, 'POST', {
        expectedVersion: 1,
      });
      expect(res.status).toBe(503);
      const body = (await res.json()) as { error: string; message: string };
      expect(body.error).toBe('PUBLISH_REGISTRY_AUTH_MISSING');
      expect(body.message).toContain('NODE_AUTH_TOKEN');
      expect(body.message).not.toContain('timeout');
      expect(harness.createPullRequest).not.toHaveBeenCalled();
      // Falhou ANTES do install: nada de `npm ci` sem credencial.
      expect(record.some((call) => call.args[0] === 'ci')).toBe(false);
    } finally {
      harness.cleanup();
    }
  });
});
