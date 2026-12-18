// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SiteRepoService,
  computeSiteDepsKey,
  isSiteDepsInstalled,
  resolveSiteDepsCacheDir,
  type SiteRepoCommandRunner,
} from '../src/git/site-repo.js';
import { createLogger } from '../src/observability/logger.js';

/**
 * "Opção A" (18/12) — cache de deps do site keyed pelo **hash do `package-lock.json`**,
 * fora do clone. Estes testes provam:
 *
 * 1. `computeSiteDepsKey` é estável (mesmo lock → mesma chave) e sensível (lock novo →
 *    chave nova).
 * 2. cache hit/miss no `commitAndPushBranch`: 1ª publicação instala; a 2ª (mesmo lock)
 *    **pula** o `npm ci`; mudar o lock força uma **nova** instalação (clean install, sem
 *    deps obsoletas).
 * 3. a instrumentação emite `publish.stage { stage, ms }` por estágio (`deps_install`
 *    com `cached`, `astro_check`, `worktree_add`, `git_commit`, `git_push`, `repo_total`).
 */

interface RecordedCall {
  command: string;
  args: string[];
  cwd: string;
}

/** Cria um `node_modules` falso (astro + `@astrojs/check`) para o diretório dado. */
function installFakeNodeModules(dir: string): void {
  mkdirSync(join(dir, 'node_modules', 'astro'), { recursive: true });
  writeFileSync(join(dir, 'node_modules', 'astro', 'package.json'), '{}', 'utf-8');
  mkdirSync(join(dir, 'node_modules', '@astrojs', 'check'), { recursive: true });
  writeFileSync(join(dir, 'node_modules', '@astrojs', 'check', 'package.json'), '{}', 'utf-8');
}

/** Runner falso: registra as chamadas e simula `npm ci` (instala no cwd) + `npm run check`. */
function fakeRunner(record: RecordedCall[]): SiteRepoCommandRunner {
  return async (command, args, runOptions) => {
    record.push({ command, args, cwd: runOptions.cwd });
    if (command === 'npm' && args[0] === 'ci') {
      installFakeNodeModules(runOptions.cwd);
      return { stdout: 'added 1 package', stderr: '' };
    }
    if (command === 'npm' && args[0] === 'run' && args[1] === 'check') {
      return { stdout: 'astro check: 0 errors', stderr: '' };
    }
    throw new Error(`comando inesperado no runner falso: ${command} ${args.join(' ')}`);
  };
}

/** Repositório-semente com esqueleto de site (package.json + lock + coleções). */
function createSiteFixture() {
  const root = mkdtempSync(join(tmpdir(), 'estudemarxismo-deps-cache-'));
  const bareDir = join(root, 'remote.git');
  const seedDir = join(root, 'seed');
  const cloneDir = join(root, 'workspace-site');
  const depsCacheDir = join(root, 'site-deps-cache');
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
  writeFileSync(join(seedDir, 'package-lock.json'), '{"lockfileVersion":3,"v":"A"}\n', 'utf-8');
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
    cloneDir,
    depsCacheDir,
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

/** Logger com sink capturado, para inspecionar as linhas emitidas em JSON. */
function recordingLogger() {
  const lines: Array<Record<string, unknown>> = [];
  const logger = createLogger({
    level: 'debug',
    sink: (line) => lines.push(JSON.parse(line) as Record<string, unknown>),
  });
  return { logger, lines };
}

describe('computeSiteDepsKey — chave do cache = hash do package-lock.json', () => {
  it('é estável para o mesmo lock e muda quando o lock muda (16 hex)', () => {
    const a = computeSiteDepsKey('{"lockfileVersion":3,"v":"A"}\n');
    const b = computeSiteDepsKey('{"lockfileVersion":3,"v":"A"}\n');
    const c = computeSiteDepsKey('{"lockfileVersion":3,"v":"B"}\n');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('cache de deps do site — hit/miss keyed pelo hash do lock', () => {
  it('1ª publicação instala (miss), a 2ª pula o npm ci (hit), mudar o lock reinstala (miss)', async () => {
    const fixture = createSiteFixture();
    const record: RecordedCall[] = [];
    const service = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: { NODE_AUTH_TOKEN: 'ghp_test_registry_token' },
      siteDepsCacheDir: fixture.depsCacheDir,
      commandRunner: fakeRunner(record),
    });

    try {
      await service.commitAndPushBranch(
        commitOptions('editorial/glossario-cache-a', 'src/content/glossario/pt-br/a.mdx'),
      );
      const installsAfterFirst = record.filter((c) => c.args[0] === 'ci');
      expect(installsAfterFirst).toHaveLength(1);
      // O `npm ci` roda FORA do clone, numa entrada keyed pelo hash do lock.
      expect(installsAfterFirst[0].cwd).not.toBe(fixture.cloneDir);
      expect(installsAfterFirst[0].cwd.startsWith(fixture.depsCacheDir)).toBe(true);

      // 2ª publicação, MESMO lock → cache hit → npm ci NÃO roda de novo.
      await service.commitAndPushBranch(
        commitOptions('editorial/glossario-cache-b', 'src/content/glossario/pt-br/b.mdx'),
      );
      expect(record.filter((c) => c.args[0] === 'ci')).toHaveLength(1);
      expect(record.filter((c) => c.args[0] === 'run' && c.args[1] === 'check')).toHaveLength(2);

      // Lock muda (ex.: nova versão do site) → chave nova → clean install.
      writeFileSync(
        join(fixture.cloneDir, 'package-lock.json'),
        '{"lockfileVersion":3,"v":"B"}\n',
        'utf-8',
      );
      await service.commitAndPushBranch(
        commitOptions('editorial/glossario-cache-c', 'src/content/glossario/pt-br/c.mdx'),
      );
      const installs = record.filter((c) => c.args[0] === 'ci');
      expect(installs).toHaveLength(2);
      // As duas instalações foram em entradas DIFERENTES (chaves distintas do cache).
      expect(installs[0].cwd).not.toBe(installs[1].cwd);
    } finally {
      fixture.cleanup();
    }
  });

  it('a entrada de cache tem o node_modules completo e fica fora do clone', async () => {
    const fixture = createSiteFixture();
    const record: RecordedCall[] = [];
    const service = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: { NODE_AUTH_TOKEN: 'ghp_test_registry_token' },
      siteDepsCacheDir: fixture.depsCacheDir,
      commandRunner: fakeRunner(record),
    });

    try {
      await service.commitAndPushBranch(
        commitOptions('editorial/glossario-cache-struct', 'src/content/glossario/pt-br/s.mdx'),
      );
      const lockContent = readFileSync(join(fixture.cloneDir, 'package-lock.json'), 'utf-8');
      const key = computeSiteDepsKey(lockContent);
      const cacheEntryDir = join(fixture.depsCacheDir, key);
      expect(isSiteDepsInstalled(cacheEntryDir)).toBe(true);
      // O clone NÃO recebe node_modules (as deps vivem no cache).
      expect(existsSync(join(fixture.cloneDir, 'node_modules'))).toBe(false);
    } finally {
      fixture.cleanup();
    }
  });

  it('resolveSiteDepsCacheDir: default irmão do clone; SITE_DEPS_CACHE_DIR sobrescreve', () => {
    expect(resolveSiteDepsCacheDir('/workspace/site', undefined)).toBe(
      join('/workspace', '.site-deps-cache'),
    );
    expect(resolveSiteDepsCacheDir('/workspace/site', '/data/site-deps')).toBe('/data/site-deps');
    expect(resolveSiteDepsCacheDir('/workspace/site', '  ')).toBe(
      join('/workspace', '.site-deps-cache'),
    );
  });
});

describe('instrumentação por estágio — publish.stage { stage, ms }', () => {
  it('emite a duração de cada estágio do preparo do commit, com cache hit em deps_install', async () => {
    const fixture = createSiteFixture();
    const { logger, lines } = recordingLogger();
    const service = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      authEnv: { NODE_AUTH_TOKEN: 'ghp_test_registry_token' },
      siteDepsCacheDir: fixture.depsCacheDir,
      logger,
      commandRunner: fakeRunner([]),
    });

    try {
      await service.commitAndPushBranch(
        commitOptions('editorial/glossario-timing-1', 'src/content/glossario/pt-br/t1.mdx'),
      );
      await service.commitAndPushBranch(
        commitOptions('editorial/glossario-timing-2', 'src/content/glossario/pt-br/t2.mdx'),
      );

      const stages = lines
        .filter((line) => line.msg === 'publish.stage')
        .map((line) => line.stage as string);
      for (const stage of [
        'worktree_add',
        'deps_install',
        'astro_check',
        'git_commit',
        'git_push',
        'repo_total',
      ]) {
        expect(stages).toContain(stage);
      }

      // Todo `ms` é um número inteiro >= 0.
      const timings = lines.filter((line) => line.msg === 'publish.stage');
      for (const line of timings) {
        expect(typeof line.ms).toBe('number');
        expect(Number.isInteger(line.ms)).toBe(true);
        expect(line.ms as number).toBeGreaterThanOrEqual(0);
      }

      // A 2ª publicação (mesmo lock) registra deps_install como cache HIT.
      const depsStages = timings.filter((line) => line.stage === 'deps_install');
      expect(depsStages).toHaveLength(2);
      expect(depsStages[0].installed).toBe(true);
      expect(depsStages[0].cached).toBe(false);
      expect(depsStages[1].installed).toBe(false);
      expect(depsStages[1].cached).toBe(true);
    } finally {
      fixture.cleanup();
    }
  });
});
