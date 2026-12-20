import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { botCommitIdentity, SiteRepoService, type CommitBranchOptions } from '../src/git/site-repo.js';

/** App ID público do GitHub App `estudemarxismo-cms` (ADR-0014 §8.2: slug público, não segredo). */
const APP_ID = '369241951';
const BOT_NAME = 'estudemarxismo-cms[bot]';
const BOT_EMAIL = `${APP_ID}+${BOT_NAME}@users.noreply.github.com`;
const FALLBACK_EMAIL = `${BOT_NAME}@users.noreply.github.com`;

/**
 * Repo `site` fixture: um remoto *bare* + um commit de seed empurrado para `main`.
 *
 * `SiteRepoService.commitAndPushBranch` clona o remoto por conta própria, então o
 * teste exercita o mesmo caminho de produção sem tocar em `estudemarxismo/site`.
 *
 * @returns Caminhos do fixture e o `cleanup` do diretório temporário.
 * @example
 * ```ts
 * const fixture = createBareSiteRepoFixture();
 * try { /* ... *\/ } finally { fixture.cleanup(); }
 * ```
 */
function createBareSiteRepoFixture() {
  const root = mkdtempSync(join(tmpdir(), 'cms-pii-identity-'));
  const bareDir = join(root, 'remote.git');
  const seedDir = join(root, 'seed');
  const cloneDir = join(root, 'workspace-site');

  mkdirSync(bareDir, { recursive: true });
  execFileSync('git', ['init', '--bare', '--initial-branch=main', bareDir]);

  mkdirSync(seedDir, { recursive: true });
  execFileSync('git', ['init', '--initial-branch=main'], { cwd: seedDir });
  const glossarioDir = join(seedDir, 'src', 'content', 'glossario', 'pt-br');
  mkdirSync(glossarioDir, { recursive: true });
  writeFileSync(join(glossarioDir, '.gitkeep'), '', 'utf-8');
  execFileSync('git', ['add', '.'], { cwd: seedDir });
  execFileSync(
    'git',
    [
      '-c',
      'user.name=Seed',
      '-c',
      'user.email=seed@estudemarxismo.test',
      'commit',
      '-m',
      'seed',
    ],
    { cwd: seedDir },
  );
  execFileSync('git', ['remote', 'add', 'origin', bareDir], { cwd: seedDir });
  execFileSync('git', ['push', '-u', 'origin', 'main'], { cwd: seedDir });

  return { root, bareDir, seedDir, cloneDir, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

/**
 * Nomes das propriedades de `interface CommitBranchOptions` no fonte real da API.
 *
 * O gate `typecheck` só compila `apps/api/src`; esta varredura via parser do TS é a
 * prova em runtime de que o contrato **não** oferece onde reintroduzir identidade
 * humana — o compilador barra o call site, e o fonte é o que o compilador lê.
 *
 * @returns Nomes declarados no `interface` (ordem do arquivo).
 * @throws {Error} Se o `interface CommitBranchOptions` não existir no fonte.
 * @example
 * ```ts
 * commitBranchOptionNames(); // → ['branchName', 'relativePath', 'fileContent', ...]
 * ```
 */
function commitBranchOptionNames(): string[] {
  const sourcePath = fileURLToPath(new URL('../src/git/site-repo.ts', import.meta.url));
  const file = ts.createSourceFile(
    sourcePath,
    readFileSync(sourcePath, 'utf-8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const names: string[] = [];
  for (const statement of file.statements) {
    if (ts.isInterfaceDeclaration(statement) && statement.name.text === 'CommitBranchOptions') {
      for (const member of statement.members) {
        if (ts.isPropertySignature(member) && member.name) names.push(member.name.getText(file));
      }
    }
  }
  if (names.length === 0) throw new Error('interface CommitBranchOptions não encontrado');
  return names;
}

describe('ADR-0014 §8.5 — identidade técnica do commit (helper puro)', () => {
  it('forma canônica com `GITHUB_APP_ID` configurado', () => {
    expect(botCommitIdentity(APP_ID)).toEqual({ name: BOT_NAME, email: BOT_EMAIL });
  });

  it('normaliza o `appId` com trim', () => {
    expect(botCommitIdentity('  369241951  ')).toEqual({ name: BOT_NAME, email: BOT_EMAIL });
  });

  it('fallback sem appId (undefined, vazio ou só espaços) — nunca `undefined+…`', () => {
    for (const appId of [undefined, '', '   ']) {
      expect(botCommitIdentity(appId)).toEqual({ name: BOT_NAME, email: FALLBACK_EMAIL });
    }
  });
});

describe('ADR-0014 §8.5/§8.6 — contrato de `CommitBranchOptions` sem identidade humana', () => {
  it('não declara `authorName`/`authorEmail` (mediação por compilação)', () => {
    const names = commitBranchOptionNames();
    expect(names).not.toContain('authorName');
    expect(names).not.toContain('authorEmail');
    // Nenhuma opção substituta: o parâmetro seria o próprio defeito (D2-c).
    expect(names.filter((name) => /author|identity|committer/i.test(name))).toEqual([]);
    expect(names).toEqual(
      expect.arrayContaining(['branchName', 'relativePath', 'fileContent', 'commitMessage']),
    );
  });

  it('commit real no repo fixture tem o App como autor E committer, ignorando PII injetada', async () => {
    const fixture = createBareSiteRepoFixture();
    try {
      const repo = new SiteRepoService({
        repoPath: fixture.cloneDir,
        remoteUrl: fixture.bareDir,
        authEnv: { GITHUB_APP_ID: APP_ID },
      });

      const branch = 'editorial/pii-identidade';
      // Regressão simulada: as opções antigas, se alguém tentar reintroduzir PII,
      // não têm efeito (o contrato não as declara; o cast só as injeta em runtime).
      const options = {
        branchName: branch,
        relativePath: 'src/content/glossario/pt-br/pii.mdx',
        fileContent: '---\ntermo: PII\n---\n\nCorpo do verbete.\n',
        commitMessage: 'content(glossario): teste de identidade do commit',
        runAstroCheck: false,
        authorName: 'Pedro Revisor',
        authorEmail: 'revisor@estudemarxismo.test',
      } as CommitBranchOptions;

      const { commitSha } = await repo.commitAndPushBranch(options);
      expect(commitSha).toMatch(/^[0-9a-f]{40}$/);

      const log = execFileSync(
        'git',
        ['--git-dir', fixture.bareDir, 'log', '-1', '--format=%an|%ae|%cn|%ce', `refs/heads/${branch}`],
        { encoding: 'utf-8' },
      ).trim();
      expect(log).toBe(`${BOT_NAME}|${BOT_EMAIL}|${BOT_NAME}|${BOT_EMAIL}`);
      expect(log).not.toMatch(/revisor@|Pedro Revisor/);
    } finally {
      fixture.cleanup();
    }
  });
});
