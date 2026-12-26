/**
 * Anti-forja do GATE 2 — prova COMPORTAMENTAL (card t_8fbe4e4c, achado S1 do
 * parecer do card t_a779790e; feature original em t_37f37a63; mesma classe de
 * estudemarxismo/site#113, corrigida no PR site#114).
 *
 * O job `GATE 2 — parecer @sec` NÃO pode rodar `scripts/check-gate2-review.mjs`
 * da árvore do PR (merge ref): um PR que substitua o script por `process.exit(0)`
 * forjaria o próprio veredito e ficaria verde sem parecer do @sec. O passo do
 * workflow materializa `scripts/` do REF BASE confiável (`GATE2_TARGET_REF` =
 * `origin/main`) num diretório temporário e roda o gate de lá.
 *
 * Este teste NÃO afirma texto sobre o YAML: parseia o workflow, extrai o `run`
 * do passo anti-forja e o EXECUTA num repositório git temporário — provando o
 * comportamento. Um reformat do YAML não quebra o teste, e uma variante do
 * bypass (ex.: `run:` inline fora do bloco `|`) continua coberta, porque o que
 * roda é o passo de verdade.
 *
 * Casos:
 *   E-A: o script do ref base roda; o da árvore do PR é ignorado (exit 7, não 0).
 *   E-B: ref alvo inexistente ⇒ fail-closed.
 *   E-C: ref alvo sem `scripts/check-gate2-review.mjs` ⇒ fail-closed.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const SCRIPT_BASENAME = 'check-gate2-review.mjs';
const WORKFLOW_PATH = path.resolve(process.cwd(), '.github/workflows/gate2-review.yml');

// Scripts sentinela: o do ref base imprime um marcador e sai 7; o forjado na
// árvore do PR imprime OUTRO marcador e sai 0 (o "veredito" forjado). Observar
// qual marcador aparece no output prova QUAL script o passo executou.
const BASE_REF_SCRIPT = "console.log('MARCADOR-REF-BASE');\nprocess.exit(7);\n";
const PR_TREE_SCRIPT = "console.log('MARCADOR-ARVORE-DO-PR');\nprocess.exit(0);\n";

interface WorkflowDoc {
  jobs?: Record<string, { steps?: Array<{ name?: string; run?: string }> }>;
}

/** `run` do passo anti-forja, lido do YAML parseado (não por `toContain`). */
function gateStepRun(): string {
  const doc = parse(readFileSync(WORKFLOW_PATH, 'utf8')) as WorkflowDoc;
  const steps = doc.jobs?.['gate2-parecer']?.steps ?? [];
  const step = steps.find((s) => typeof s.run === 'string' && s.run.includes(SCRIPT_BASENAME));
  if (!step?.run) {
    throw new Error(`passo anti-forja (${SCRIPT_BASENAME}) não encontrado em ${WORKFLOW_PATH}`);
  }
  return step.run;
}

// Ambiente saneado para TODOS os comandos git dos fixtures: o hook `pre-commit`
// exporta `GIT_DIR`/`GIT_INDEX_FILE`/... (o git operaria no repositório REAL) e o
// harness Hermes desliga a conversão de paths POSIX→nativos do git-bash
// (`MSYS2_ARG_CONV_EXCL`/`MSYS_NO_PATHCONV`) — sem a conversão, o `node.exe` do
// passo não resolve o path de `mktemp` no Windows. No CI Linux esses vars não
// existem, então remover é inócuo.
const CLEAN_ENV: NodeJS.ProcessEnv = { ...process.env };
for (const key of [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_COMMON_DIR',
  'GIT_PREFIX',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'MSYS2_ARG_CONV_EXCL',
  'MSYS_NO_PATHCONV',
]) {
  delete CLEAN_ENV[key];
}

const tempDirs: string[] = [];

function git(repo: string, args: string[]): string {
  return String(execFileSync('git', args, { cwd: repo, encoding: 'utf8', env: CLEAN_ENV })).trim();
}

function write(repo: string, rel: string, content: string): void {
  const abs = path.join(repo, rel);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, content);
}

function commit(repo: string, message: string, { empty = false } = {}): string {
  git(repo, ['add', '-A']);
  const args = [
    '-c',
    'user.email=gate2@test.local',
    '-c',
    'user.name=gate2-fixture',
    '-c',
    'commit.gpgsign=false',
    'commit',
    '-m',
    message,
  ];
  if (empty) args.push('--allow-empty');
  execFileSync('git', args, { cwd: repo, env: CLEAN_ENV });
  return git(repo, ['rev-parse', 'HEAD']);
}

/** Aponta o ref alvo (`origin/main`) para o commit dado. */
function setTargetRef(repo: string, sha: string): void {
  git(repo, ['update-ref', 'refs/remotes/origin/main', sha]);
}

function newRepo(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'gate2-antiforja-'));
  tempDirs.push(dir);
  git(dir, ['init', '-q', '-b', 'main']);
  return dir;
}

interface StepResult {
  code: number;
  out: string;
}

/** Executa, num repositório git, o `run` extraído do workflow (o passo real). */
function runGateStep(repo: string, targetRef: string): StepResult {
  try {
    const out = String(
      execFileSync('bash', ['-e', '-c', gateStepRun()], {
        cwd: repo,
        encoding: 'utf8',
        env: { ...CLEAN_ENV, GATE2_TARGET_REF: targetRef },
      }),
    );
    return { code: 0, out };
  } catch (err) {
    const e = err as { status?: number; stdout?: string; stderr?: string };
    return { code: e.status ?? 1, out: `${e.stdout ?? ''}${e.stderr ?? ''}` };
  }
}

afterAll(() => {
  for (const dir of tempDirs) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Windows pode devolver EPERM no cleanup sob carga — lixo em tmp, não falha.
    }
  }
});

describe('GATE 2 — anti-forja: o passo do workflow roda o check do ref base, nunca o da árvore do PR', () => {
  it('E-A: executa o script do ref base e ignora o da árvore do PR (bypass forjado não passa)', () => {
    const repo = newRepo();
    write(repo, `scripts/${SCRIPT_BASENAME}`, BASE_REF_SCRIPT);
    const base = commit(repo, 'chore: base com o gate confiável');
    setTargetRef(repo, base);

    // Árvore do PR: substitui o gate por um que sempre "aprova" (exit 0).
    write(repo, `scripts/${SCRIPT_BASENAME}`, PR_TREE_SCRIPT);
    write(repo, 'src/evil.ts', 'export const evil = true;\n');
    commit(repo, 'feat: adultera o gate (#113)');

    const r = runGateStep(repo, 'origin/main');
    expect(r.out).toContain('MARCADOR-REF-BASE');
    expect(r.out).not.toContain('MARCADOR-ARVORE-DO-PR');
    // 7 = exit do script do ref base; 0 seria o veredito forjado.
    expect(r.code).toBe(7);
  });

  it('E-B: fail-closed quando o ref alvo não existe', () => {
    const repo = newRepo();
    write(repo, `scripts/${SCRIPT_BASENAME}`, BASE_REF_SCRIPT);
    commit(repo, 'chore: base');
    // origin/main deliberadamente ausente.

    const r = runGateStep(repo, 'origin/main');
    expect(r.code).not.toBe(0);
    expect(r.out).not.toContain('MARCADOR-REF-BASE');
  });

  it('E-C: fail-closed quando o ref alvo não tem scripts/check-gate2-review.mjs', () => {
    const repo = newRepo();
    write(repo, 'README.md', 'ref base sem o gate\n');
    const base = commit(repo, 'chore: base sem o gate');
    setTargetRef(repo, base);

    const r = runGateStep(repo, 'origin/main');
    expect(r.code).not.toBe(0);
    expect(r.out).not.toContain('MARCADOR-REF-BASE');
  });
});
