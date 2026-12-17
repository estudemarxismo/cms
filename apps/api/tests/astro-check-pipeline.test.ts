import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import {
  AstroCheckError,
  SiteRepoService,
  type SiteRepoCommandRunner,
} from '../src/git/site-repo.js';
import { TEST_EMAILS, resetFactories } from './factories/index.js';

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

      // `npm ci` no CLONE (repoPath), com devDeps forçadas e flags não-interativas.
      const install = record.find((call) => call.command === 'npm' && call.args[0] === 'ci');
      expect(install).toBeDefined();
      expect(install?.cwd).toBe(fixture.cloneDir);
      expect(install?.args).toEqual(
        expect.arrayContaining(['--no-audit', '--no-fund', '--ignore-scripts', '--include=dev']),
      );
      expect(install?.env.CI).toBe('1');
      expect(install?.env.ASTRO_TELEMETRY_DISABLED).toBe('1');

      // O check rodou no WORKTREE (não no clone) e nunca via `npx`.
      expect(checkCwds).toHaveLength(1);
      expect(checkCwds[0]).not.toBe(fixture.cloneDir);
      expect(record.some((call) => call.command === 'npx')).toBe(false);

      // O node_modules do clone permanece intacto (o link foi desfeito, não o alvo).
      expect(existsSync(join(fixture.cloneDir, 'node_modules', 'astro', 'package.json'))).toBe(true);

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

      const pubRes = await req(`/api/drafts/${draft.id}/publish`, 'POST');
      expect(pubRes.status).toBe(422);
      const body = (await pubRes.json()) as { error: string; message: string; outputSummary?: string };
      expect(body.error).toBe('ASTRO_CHECK_FAILED');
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
