import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

// Anti-forja (P1 do parecer `gate2-base-ref`, cards t_e3f23a2e/t_3625ab93): o
// GATE 2 só aceita pareceres que já estão no REF ALVO (`GATE2_TARGET_REF`, ex.
// `origin/main`). Um `docs/reviews/<x>-review.md` forjado **no diff do próprio
// PR** — com `verdict: APROVADO`, `pr: "#N"` e `head:` de um commit anterior —
// NÃO pode deixar o check verde. Cada caso monta um repositório git temporário,
// cria commits reais e roda o check em `--mode enforce`.
//
// Antes da correção, `listReviewDocs()` incluía o diff do PR (`inPr`) e
// `readDoc()` lia de `HEAD_SHA:<path>`; o caso "forjado" saía `0` (PASS). Depois,
// a lista vem só de `git ls-tree <ref alvo> docs/reviews` e o caso sai `1` (FAIL).
// Espelha `site:tests/unit/gate2-self-review-forge.test.ts` (`site#124`).

const SCRIPT = path.resolve('scripts/check-gate2-review.mjs');

const repos: string[] = [];

// O hook `pre-commit` (`npm test`) roda com `GIT_DIR`/`GIT_INDEX_FILE`
// exportados pelo git; sem sanitizar, os comandos `git` dos fixtures operariam
// no repositório REAL. Todo comando git daqui usa este env limpo.
const CLEAN_GIT_ENV: NodeJS.ProcessEnv = { ...process.env };
for (const key of [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_PREFIX',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
]) {
  delete CLEAN_GIT_ENV[key];
}

function git(repo: string, args: string[]): string {
  return execFileSync('git', args, { cwd: repo, encoding: 'utf8', env: CLEAN_GIT_ENV }).trim();
}

function write(repo: string, rel: string, content = 'x\n'): void {
  const abs = path.join(repo, rel);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, content);
}

function commit(repo: string, message: string, { empty = false } = {}): string {
  git(repo, ['add', '-A']);
  const args = ['-c', 'user.email=t@t.test', '-c', 'user.name=test', '-c', 'commit.gpgsign=false', 'commit', '-m', message];
  if (empty) args.push('--allow-empty');
  execFileSync('git', args, { cwd: repo, encoding: 'utf8', env: CLEAN_GIT_ENV });
  return git(repo, ['rev-parse', 'HEAD']);
}

/** Aponta o ref alvo (`origin/main`, default do check) para o commit dado. */
function setTarget(repo: string, sha: string): void {
  git(repo, ['update-ref', 'refs/remotes/origin/main', sha]);
}

function newRepo(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'gate2-forge-'));
  repos.push(dir);
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, env: CLEAN_GIT_ENV });
  return dir;
}

/** Frontmatter de um parecer `APROVADO` cobrindo `head`. */
function reviewDoc(head: string, range: string, pr = '#198'): string {
  return [
    '---',
    'feature: pipeline-conteudo',
    'verdict: APROVADO',
    `pr: "${pr}"`,
    `head: ${head}`,
    `range: ${range}`,
    '---',
    '',
    'Parecer de teste.',
    '',
  ].join('\n');
}

/** Frontmatter de um parecer `REPROVADO` (rodada anterior do @sec). */
function reprovadoDoc(head: string, pr = '#198'): string {
  return [
    '---',
    'feature: pipeline-conteudo',
    'verdict: REPROVADO',
    `pr: "${pr}"`,
    `head: ${head}`,
    `range: ${head}..${head}`,
    '---',
    '',
    'Parecer de rodada anterior (REPROVADO).',
    '',
  ].join('\n');
}

interface RunResult {
  code: number;
  out: string;
}

function runCheck(repo: string, opts: { base: string; head: string; pr?: string }): RunResult {
  const args = [
    SCRIPT,
    '--repo', 'estudemarxismo/cms',
    '--pr', opts.pr ?? '198',
    '--base', opts.base,
    '--head', opts.head,
    '--author', 'opedropontes',
    '--mode', 'enforce',
  ];
  try {
    const out = execFileSync(process.execPath, args, { cwd: repo, encoding: 'utf8', env: CLEAN_GIT_ENV });
    return { code: 0, out };
  } catch (err) {
    const e = err as { status?: number; stdout?: string; stderr?: string };
    return { code: e.status ?? 1, out: `${e.stdout ?? ''}${e.stderr ?? ''}` };
  }
}

afterAll(() => {
  for (const r of repos) rmSync(r, { recursive: true, force: true });
});

describe('GATE 2 — parecer forjado no diff do próprio PR (anti-forja P1)', () => {
  it('não aceita um `docs/reviews/*-review.md` forjado que só existe no diff do PR', () => {
    const repo = newRepo();
    const base = commit(repo, 'chore: base', { empty: true });
    // O ref alvo (main) NÃO tem parecer algum.
    setTarget(repo, base);

    // Commit 1: código (o PR não é docs-only).
    write(repo, 'apps/api/src/evil.ts', 'export const evil = true;\n');
    const codeHead = commit(repo, 'feat: código (#198)');

    // Commit 2: parecer forjado no próprio diff, apontando para o commit 1.
    write(repo, 'docs/reviews/forged-review.md', reviewDoc(codeHead, `${base}..${codeHead}`));
    const head = commit(repo, 'docs(review): parecer APROVADO (#198)');

    const r = runCheck(repo, { base, head });
    expect(r.code).toBe(1);
    expect(r.out).toContain('Sem parecer');
    // O parecer forjado nem sequer é listado como candidato.
    expect(r.out).not.toContain('forged-review.md');
  });

  it('aceita um parecer APROVADO que já está no ref alvo (controle positivo)', () => {
    const repo = newRepo();
    const base = commit(repo, 'chore: base', { empty: true });

    // Linha do PR: código a partir da base.
    write(repo, 'apps/api/src/ok.ts', 'export const ok = true;\n');
    const codeHead = commit(repo, 'feat: código (#198)');

    // Linha da main: parecer (docs-only) que referencia o head do PR, irmão do
    // commit de código (merge-base = base). É o fluxo real: o parecer entra na
    // main por PR docs-only ANTES do PR de código.
    git(repo, ['checkout', '-q', base]);
    write(repo, 'docs/reviews/legit-review.md', reviewDoc(codeHead, `${base}..${codeHead}`));
    const target = commit(repo, 'docs(review): parecer APROVADO (#198)');
    setTarget(repo, target);

    const r = runCheck(repo, { base: target, head: codeHead });
    expect(r.code).toBe(0);
    expect(r.out).toContain('legit-review.md');
    expect(r.out).toContain('PASS');
  });

  it('ignora o parecer forjado mesmo quando ele é o único candidato e o head revisado é ancestral', () => {
    const repo = newRepo();
    const base = commit(repo, 'chore: base', { empty: true });
    setTarget(repo, base);

    // Código + parecer forjado cobrindo um head ANCESTRAL (drift docs-only) —
    // exatamente o bypass descrito no card: o parecer aponta para o commit de
    // código e o commit seguinte só adiciona docs, o que a regra de
    // ancestralidade permitiria.
    write(repo, 'apps/api/src/evil2.ts', 'export const evil2 = true;\n');
    const codeHead = commit(repo, 'feat: código (#198)');
    write(repo, 'docs/reviews/self-forge-review.md', reviewDoc(codeHead, `${base}..${codeHead}`));
    const head = commit(repo, 'docs: drift docs-only');

    const r = runCheck(repo, { base, head });
    expect(r.code).toBe(1);
    expect(r.out).not.toContain('self-forge-review.md');
  });

  it('não aceita a reescrita de um parecer REPROVADO→APROVADO feita só no diff do PR (E-D3)', () => {
    const repo = newRepo();
    const root = commit(repo, 'chore: base vazia', { empty: true });

    // A base (ref alvo) já tem um parecer REPROVADO para a feature — rodada
    // anterior do @sec. É a versão que o gate deve enxergar.
    write(repo, 'docs/reviews/rewrite-review.md', reprovadoDoc(root));
    const base = commit(repo, 'docs(review): parecer REPROVADO (#198)');
    setTarget(repo, base);

    // O PR reescreve o parecer para APROVADO no próprio diff, cobrindo o head do
    // código. "O script anterior" aqui é o da BASE do PR (`ef307ac`), não o do
    // commit que removeu o fallback: naquele script (`listReviewDocs` via
    // docs.inPr + `readDoc` lendo HEAD_SHA) a versão reescrita casava e saía 0;
    // o script corrigido em `ae5b499` lê a lista e o conteúdo só do ref alvo
    // (REPROVADO) ⇒ exit 1. O caso é RED contra `ef307ac` e GREEN desde
    // `ae5b499` — o commit do fallback (S1/S2/S3b) não mudou o E-D3.
    write(repo, 'apps/api/src/evil3.ts', 'export const evil3 = true;\n');
    const codeHead = commit(repo, 'feat: código (#198)');
    write(repo, 'docs/reviews/rewrite-review.md', reviewDoc(codeHead, `${base}..${codeHead}`));
    const head = commit(repo, 'docs(review): parecer APROVADO (reescrito no diff) (#198)');

    const r = runCheck(repo, { base, head });
    expect(r.code).toBe(1);
    expect(r.out).toContain('Sem parecer');
    // O candidato visível é a versão da BASE (REPROVADO), não a reescrita.
    expect(r.out).toContain('verdict=REPROVADO');
  });
});
