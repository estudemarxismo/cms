import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildPushArgs,
  classifyGitPushFailure,
  GitPushError,
  parseLsRemoteSha,
  SiteRepoService,
} from '../src/git/site-repo.js';

/**
 * P0 (17/12) — `publish` de retry morria no push com `stale info`.
 *
 * O motor fazia `git push --force-with-lease <url> HEAD:refs/heads/<branch>` **sem
 * expectativa explícita**. Quando a branch `editorial/*` já existe no remoto (retry
 * de um publish anterior), o git não consegue resolver a expectativa — o push usa uma
 * **URL**, não um remote nomeado — e rejeita com
 * `! [rejected] HEAD -> editorial/… (stale info)`. O publish quebrava (500 genérico)
 * e exigia limpeza manual da branch remota antes de um novo retry.
 *
 * A prova usa um repositório **bare real** (mesmo padrão dos demais testes de Git).
 */

const SEED_EMAIL = 'seed@estudemarxismo.test';

function createBareSiteRepoFixture() {
  const root = mkdtempSync(join(tmpdir(), 'estudemarxismo-lease-fixture-'));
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
    root,
    bareDir,
    seedDir,
    cloneDir,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

/** Cria a branch editorial no remoto por fora do motor (simula execução anterior). */
function preCreateRemoteEditorialBranch(
  fixture: ReturnType<typeof createBareSiteRepoFixture>,
  branch: string,
): void {
  const { seedDir } = fixture;
  writeFileSync(join(seedDir, 'antigo.md'), 'versao 0\n', 'utf-8');
  execFileSync('git', ['checkout', '-q', '-b', branch], { cwd: seedDir });
  execFileSync('git', ['add', '.'], { cwd: seedDir });
  execFileSync(
    'git',
    ['-c', 'user.name=Seed', '-c', `user.email=${SEED_EMAIL}`, 'commit', '-m', 'antigo'],
    { cwd: seedDir },
  );
  execFileSync('git', ['push', '-q', 'origin', branch], { cwd: seedDir });
}

/** SHA atual de `refs/heads/<branch>` no repositório bare, ou `null` se ausente. */
function remoteBranchSha(bareDir: string, branch: string): string | null {
  const out = execFileSync('git', ['ls-remote', '--heads', bareDir, `refs/heads/${branch}`], {
    encoding: 'utf-8',
  }).trim();
  return out ? (out.split(/\s+/)[0] ?? null) : null;
}

const BRANCH = 'editorial/textos-retry';
const BASE = {
  branchName: BRANCH,
  relativePath: 'src/content/textos/pt-br/retry.mdx',
  authorName: 'Pedro Revisor',
  authorEmail: 'revisor@estudemarxismo.test',
  runAstroCheck: false,
};

describe('P0 — lease explícito no push do publish (retry sem limpeza manual)', () => {
  it('aceite: branch já existente no remoto → o retry publica (antes: stale info / 500)', async () => {
    const fixture = createBareSiteRepoFixture();
    try {
      // Execução "anterior" do publish deixou a branch no remoto.
      preCreateRemoteEditorialBranch(fixture, BRANCH);
      const anteriorSha = remoteBranchSha(fixture.bareDir, BRANCH);
      expect(anteriorSha).not.toBeNull();

      const repo = new SiteRepoService({ repoPath: fixture.cloneDir, remoteUrl: fixture.bareDir });

      // Retry: a branch JÁ existe → o push só passa com lease explícito do SHA atual.
      const first = await repo.commitAndPushBranch({
        ...BASE,
        fileContent: '---\ntitulo: Retry\n---\n\nversao 2\n',
        commitMessage: 'content(textos): publica retry (v2)',
      });
      expect(remoteBranchSha(fixture.bareDir, BRANCH)).toBe(first.commitSha);

      // 2º retry (idempotência): continua funcionando, sem limpeza manual da branch.
      const second = await repo.commitAndPushBranch({
        ...BASE,
        fileContent: '---\ntitulo: Retry\n---\n\nversao 3\n',
        commitMessage: 'content(textos): publica retry (v3)',
      });
      const finalSha = remoteBranchSha(fixture.bareDir, BRANCH);
      expect(finalSha).toBe(second.commitSha);
      expect(finalSha).not.toBe(first.commitSha);

      const pushed = execFileSync(
        'git',
        ['--git-dir', fixture.bareDir, 'show', `${BRANCH}:${BASE.relativePath}`],
        { encoding: 'utf-8' },
      );
      expect(pushed).toContain('versao 3');
    } finally {
      fixture.cleanup();
    }
  });

  it('causa-raiz: `--force-with-lease` IMPLÍCITO (URL, branch já existente) é rejeitado com stale info', () => {
    const fixture = createBareSiteRepoFixture();
    try {
      preCreateRemoteEditorialBranch(fixture, BRANCH);

      // Reprodução do comportamento ANTIGO, com git de verdade: clone + worktree +
      // commit e push sem expectativa explícita.
      const clone = fixture.cloneDir;
      execFileSync('git', ['clone', '-q', fixture.bareDir, clone]);
      const wt = join(fixture.root, 'wt');
      execFileSync('git', ['worktree', 'add', '-B', BRANCH, wt, 'main'], { cwd: clone });
      writeFileSync(join(wt, 'novo.md'), 'versao 2\n', 'utf-8');
      execFileSync('git', ['add', '.'], { cwd: wt });
      execFileSync(
        'git',
        ['-c', 'user.name=T', '-c', `user.email=${SEED_EMAIL}`, 'commit', '-m', 'novo'],
        { cwd: wt },
      );

      let message = '';
      try {
        execFileSync('git', ['push', '--force-with-lease', fixture.bareDir, `HEAD:refs/heads/${BRANCH}`], {
          cwd: wt,
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch (error) {
        message = String((error as { stderr?: string }).stderr ?? (error as Error).message);
      }
      expect(message).toContain('stale info');
      expect(classifyGitPushFailure(message)).toBe('BRANCH_CONFLICT');
    } finally {
      fixture.cleanup();
    }
  });

  it('branch ausente → push sem lease (criação); existente → lease explícito com o SHA atual', () => {
    expect(buildPushArgs('https://github.com/estudemarxismo/site.git', BRANCH, null)).toEqual([
      'push',
      'https://github.com/estudemarxismo/site.git',
      `HEAD:refs/heads/${BRANCH}`,
    ]);

    const sha = 'a'.repeat(40);
    expect(buildPushArgs('https://github.com/estudemarxismo/site.git', BRANCH, sha)).toEqual([
      'push',
      `--force-with-lease=refs/heads/${BRANCH}:${sha}`,
      'https://github.com/estudemarxismo/site.git',
      `HEAD:refs/heads/${BRANCH}`,
    ]);
  });

  it('parse seguro do `ls-remote`: sha1/sha256, vazio (ausente) e lixo (erro explícito)', () => {
    const sha1 = 'b'.repeat(40);
    const sha256 = 'c'.repeat(64);
    expect(parseLsRemoteSha(`${sha1}\trefs/heads/${BRANCH}\n`)).toBe(sha1);
    expect(parseLsRemoteSha(`${sha256}\trefs/heads/${BRANCH}\n`)).toBe(sha256);
    expect(parseLsRemoteSha('')).toBeNull();
    expect(parseLsRemoteSha('\n  \n')).toBeNull();
    expect(() => parseLsRemoteSha('nao-e-sha\trefs/heads/x\n')).toThrow(/SHA inesperado/);
  });

  it('classifica a rejeição real (stderr do bug) como conflito e o 403 do App como permissão', () => {
    // stderr verbatim do incidente de produção (reqId 01a28556-…).
    const stale = [
      `To https://github.com/estudemarxismo/site.git`,
      ` ! [rejected]        HEAD -> editorial/textos-texto-classssico-1 (stale info)`,
      `error: failed to push some refs to 'https://github.com/estudemarxismo/site.git'`,
    ].join('\n');
    expect(classifyGitPushFailure(stale)).toBe('BRANCH_CONFLICT');

    const denied = [
      'remote: Write access to repository not granted.',
      'fatal: unable to access https://github.com/estudemarxismo/site.git/: The requested URL returned error: 403',
    ].join('\n');
    expect(classifyGitPushFailure(denied)).toBe('PERMISSION_DENIED');

    // Rejeição por permissão tem prioridade (não vira "conflito").
    expect(classifyGitPushFailure(`${denied}\n ! [rejected] (pre-receive hook declined)`)).toBe(
      'PERMISSION_DENIED',
    );
    // Sem sinal conhecido → null (o chamador relança → 500, nunca mascara de conflito).
    expect(classifyGitPushFailure('fatal: unable to access: Could not resolve host')).toBeNull();
    expect(classifyGitPushFailure('')).toBeNull();
  });

  it('expõe o subcódigo e o hint acionável em `GitPushError`', () => {
    const conflict = new GitPushError('BRANCH_CONFLICT', 'detalhe cru');
    expect(conflict.name).toBe('GitPushError');
    expect(conflict.subcode).toBe('BRANCH_CONFLICT');
    expect(conflict.hint).toMatch(/divergiu|retry|limpeza/i);
    expect(conflict.detail).toBe('detalhe cru');
  });
});
