import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GIT_TIMEOUT_MS,
  GIT_MAX_BUFFER_BYTES,
  GitPushError,
  resolveGitTimeoutMs,
  SiteRepoService,
} from '../src/git/site-repo.js';
import { describeGitPushError } from '../src/observability/errors.js';

/**
 * A1 (retro-review @sec `t_90ed5f30`) — ALTO: `runGit` executava `git` **sem
 * `timeout` e sem `maxBuffer`**.
 *
 * `withRepoLock` serializa *todas* as operações do clone e o `publish-lock` não
 * expira: um `git fetch`/`push`/`ls-remote` pendurado (rede, DNS, GitHub lento,
 * proxy) congelava a fila inteira → publish indisponível até restart do container.
 *
 * A prova usa Git **real**: um hook `pre-push` que dorme 10 s faz o `git push`
 * pendurar de forma determinística (sem rede), e o timeout do motor precisa
 * encerrá-lo — devolvendo `GitPushError('TIMEOUT')` e **liberando a fila**.
 * O timeout injetado vale para TODOS os comandos Git do serviço: ele precisa ser
 * folgado sobre o *setup* (`worktree add`/`commit`) e continua bem abaixo do hook,
 * senão o teste mede a latência da máquina — não o corte do timeout (t_99f27020).
 */

const SEED_EMAIL = 'seed@estudemarxismo.test';
/**
 * Timeout injetado no serviço no teste (10x menor que o default de produção de 120 s).
 *
 * `gitTimeoutMs` é injetado na instância e vale para **todos** os comandos Git do
 * `SiteRepoService` — inclusive o *setup* (`git worktree add`, `add`, `commit`).
 * Com 300 ms o `worktree add` já estourava sob a suíte inteira em paralelo
 * (~32 workers, Windows) e o erro chegava classificado como TIMEOUT do comando
 * errado (flake do `t_99f27020`); o pior setup medido nessa condição ficou em
 * ~0,5 s, então 3 s mantêm ≥5x de folga sem perder o que o teste prova.
 */
const TEST_GIT_TIMEOUT_MS = 3000;
/** Duração do hook `pre-push` plantado no clone (deterministicamente > timeout). */
const HOOK_SLEEP_SECONDS = 10;

/**
 * Clone real de um remoto bare (mesmo padrão de `publish-branch-lease.test.ts`),
 * com um commit em `main` — suficiente para `commitAndPushBranch` criar o
 * worktree e tentar o push.
 */
function createCloneFixture() {
  const root = mkdtempSync(join(tmpdir(), 'estudemarxismo-git-timeout-'));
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
    ['-c', 'user.name=Seed', '-c', `user.email=${SEED_EMAIL}`, 'commit', '-m', 'seed'],
    { cwd: seedDir },
  );
  execFileSync('git', ['remote', 'add', 'origin', bareDir], { cwd: seedDir });
  execFileSync('git', ['push', '-u', 'origin', 'main'], { cwd: seedDir });

  return {
    bareDir,
    cloneDir,
    /** Clone do remoto = `repoPath` do `SiteRepoService`. */
    initClone: (): void => execFileSync('git', ['clone', bareDir, cloneDir]),
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

/**
 * Planta um hook `pre-push` que dorme — o `git push` passa a pendurar por
 * `HOOK_SLEEP_SECONDS` (determinístico, sem depender de rede/DNS/proxy).
 */
function plantSleepingPrePushHook(cloneDir: string): void {
  const hookPath = join(cloneDir, '.git', 'hooks', 'pre-push');
  writeFileSync(hookPath, `#!/bin/sh\nsleep ${HOOK_SLEEP_SECONDS}\n`, 'utf-8');
  chmodSync(hookPath, 0o755);
}

/** Opções mínimas de `commitAndPushBranch` para exercitar o mesmo caminho do publish. */
const COMMIT_OPTIONS = {
  branchName: 'editorial/textos-timeout',
  relativePath: 'src/content/textos/pt-br/timeout.mdx',
  fileContent: '---\ntitulo: Timeout\n---\n\ncorpo\n',
  commitMessage: 'content(textos): publica timeout',
  authorName: 'Pedro Webmaster',
  authorEmail: 'webmaster@estudemarxismo.test',
  runAstroCheck: false,
} as const;

describe('A1 — timeout por comando Git (default, env e inválidos)', () => {
  it('usa 120 s por default e aceita override por env (valores inválidos → default)', () => {
    expect(DEFAULT_GIT_TIMEOUT_MS).toBe(120_000);
    expect(resolveGitTimeoutMs(undefined)).toBe(120_000);
    expect(resolveGitTimeoutMs('')).toBe(120_000);
    expect(resolveGitTimeoutMs('0')).toBe(120_000);
    expect(resolveGitTimeoutMs('-5')).toBe(120_000);
    expect(resolveGitTimeoutMs('abc')).toBe(120_000);
    expect(resolveGitTimeoutMs('2500')).toBe(2500);
    expect(resolveGitTimeoutMs('2500.9')).toBe(2500);
  });

  it('fixa o teto de saída de um comando Git em 10 MB', () => {
    expect(GIT_MAX_BUFFER_BYTES).toBe(10 * 1024 * 1024);
  });
});

describe('A1 — git pendurado não trava o publish (timeout real do processo)', () => {
  it('push que pendura no hook é encerrado e vira GitPushError(TIMEOUT)', async () => {
    const fixture = createCloneFixture();
    try {
      fixture.initClone();
      plantSleepingPrePushHook(fixture.cloneDir);
      const service = new SiteRepoService({
        repoPath: fixture.cloneDir,
        remoteUrl: fixture.bareDir,
        gitTimeoutMs: TEST_GIT_TIMEOUT_MS,
      });

      const startedAt = Date.now();
      const error = await service.commitAndPushBranch(COMMIT_OPTIONS).then(
        () => null,
        (failure: unknown) => failure,
      );
      const elapsedMs = Date.now() - startedAt;

      expect(error).toBeInstanceOf(GitPushError);
      const pushError = error as GitPushError;
      expect(pushError.subcode).toBe('TIMEOUT');
      // Encerrado pelo timeout, não esperado o hook (margem de 2 s prova o corte).
      expect(elapsedMs).toBeLessThan(HOOK_SLEEP_SECONDS * 1000 - 2000);
      expect(pushError.message).toMatch(/excedeu|timeout/i);

      // Reframe do push: nunca vaza o header de autenticação no detalhe auditado.
      expect(pushError.detail ?? '').not.toMatch(/extraHeader|AUTHORIZATION/i);
      expect(pushError.detail ?? '').toMatch(/push/);
    } finally {
      fixture.cleanup();
    }
  }, 20_000);

  it('depois do timeout a fila do mesmo clone volta a andar (próxima operação roda)', async () => {
    const fixture = createCloneFixture();
    try {
      fixture.initClone();
      plantSleepingPrePushHook(fixture.cloneDir);
      const service = new SiteRepoService({
        repoPath: fixture.cloneDir,
        remoteUrl: fixture.bareDir,
        gitTimeoutMs: TEST_GIT_TIMEOUT_MS,
      });

      const startedAt = Date.now();
      // A 1ª operação pendura no push; a 2ª entra na fila do MESMO repoPath.
      const hungPublish = service.commitAndPushBranch(COMMIT_OPTIONS);
      const queuedSync = service.sync();

      await expect(hungPublish).rejects.toMatchObject({ subcode: 'TIMEOUT' });

      // A fila liberou: a operação enfileirada conclui (não fica presa atrás do push).
      const { headSha } = await queuedSync;
      expect(headSha).toMatch(/^[0-9a-f]{40,64}$/);
      expect(Date.now() - startedAt).toBeLessThan(HOOK_SLEEP_SECONDS * 1000);
    } finally {
      fixture.cleanup();
    }
  }, 20_000);
});

describe('A1 — contrato HTTP do timeout classificado', () => {
  it('traduz GitPushError(TIMEOUT) em 502 PUBLISH_GIT_PUSH_FAILED acionável', () => {
    const descriptor = describeGitPushError(new GitPushError('TIMEOUT', 'git push excedeu'));

    expect(descriptor.status).toBe(502);
    expect(descriptor.code).toBe('PUBLISH_GIT_PUSH_FAILED');
    expect(descriptor.extra).toMatchObject({ stage: 'push', subcode: 'TIMEOUT' });
    // Acionável: diz o que fazer, não é um "erro interno" genérico.
    expect(descriptor.message).toMatch(/timeout|tempo/i);
    expect(descriptor.message).toMatch(/publique novamente|tente novamente|rede/i);
  });
});
