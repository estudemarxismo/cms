import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A2 do retro-review de 20/12 (`docs/reviews/publicacao-via-pr-review.md`): o
 * *installation token* ia em **argv** do processo `git`
 * (`-c http.extraHeader=AUTHORIZATION: basic <base64>`), legível por qualquer
 * usuário do host em `/proc/<pid>/cmdline` — base64 não é proteção.
 *
 * A fronteira de execução (`node:child_process.execFile`) é mockada para
 * registrar **exatamente** o que chegaria ao processo: argv e env. O teste
 * falha se qualquer material de credencial voltar para o argv — em texto claro
 * ou em base64 — e exige a configuração no env (`GIT_CONFIG_*`).
 */

/** Chamadas capturadas na fronteira de execução (`execFile`). */
const gitCalls = vi.hoisted(() => [] as { args: string[]; env: Record<string, string | undefined> }[]);

vi.mock('node:child_process', () => ({
  // Intercepta somente `execFile` (argv em array, sem shell) para gravar o que
  // chegaria ao processo; nenhum comando é interpolado em string de shell.
  execFile: (
    _file: string,
    args: string[],
    options: { env?: Record<string, string | undefined> },
    callback: (error: unknown, result?: { stdout: string; stderr: string }) => void,
  ) => {
    gitCalls.push({ args: [...args], env: options.env ?? {} });
    callback(null, { stdout: '', stderr: '' });
  },
}));

const { SiteRepoService } = await import('../src/git/site-repo.js');

const TOKEN = 'ghs_argv_probe_token_nao_real';
const BASIC = Buffer.from(`x-access-token:${TOKEN}`, 'utf-8').toString('base64');
const HTTPS_REMOTE = 'https://github.com/estudemarxismo/site.git';

let repoPath: string;

beforeEach(() => {
  gitCalls.length = 0;
  repoPath = mkdtempSync(join(tmpdir(), 'estudemarxismo-git-auth-env-'));
  // `syncInternal` decide clone × fetch por `<repoPath>/.git`; aqui simulamos
  // um clone já existente para exercitar o caminho remoto de `fetch`.
  mkdirSync(join(repoPath, '.git'), { recursive: true });
});

afterEach(() => {
  rmSync(repoPath, { recursive: true, force: true });
});

describe('A2 — credencial do Git vai pelo env do processo, nunca pelo argv', () => {
  it('argv não carrega material de credencial; GIT_CONFIG_* carrega o header', async () => {
    const service = new SiteRepoService({
      repoPath,
      remoteUrl: HTTPS_REMOTE,
      getAuthToken: async () => TOKEN,
    });

    await service.sync();

    expect(gitCalls.length).toBeGreaterThanOrEqual(4);
    for (const call of gitCalls) {
      const argv = call.args.join(' ');
      expect(argv).not.toContain(TOKEN);
      expect(argv).not.toContain(BASIC);
      expect(argv).not.toContain('extraHeader');
      expect(call.args).not.toContain('AUTHORIZATION: basic');
    }

    const fetchCall = gitCalls.find((call) => call.args[0] === 'fetch');
    expect(fetchCall).toBeDefined();
    expect(fetchCall?.env.GIT_CONFIG_COUNT).toBe('1');
    expect(fetchCall?.env.GIT_CONFIG_KEY_0).toBe('http.extraHeader');
    expect(fetchCall?.env.GIT_CONFIG_VALUE_0).toBe(`AUTHORIZATION: basic ${BASIC}`);
    expect(fetchCall?.env.GIT_TERMINAL_PROMPT).toBe('0');

    // A credencial NÃO é espalhada para comandos locais: só o processo remoto a recebe.
    const localCall = gitCalls.find((call) => call.args[0] === 'rev-parse');
    expect(localCall).toBeDefined();
    expect(localCall?.env.GIT_CONFIG_COUNT).toBeUndefined();
    expect(localCall?.env.GIT_CONFIG_VALUE_0).toBeUndefined();
  });

  it('sem token ou com remoto não-HTTPS não injeta configuração nenhuma', async () => {
    const withoutToken = new SiteRepoService({ repoPath, remoteUrl: HTTPS_REMOTE });
    await withoutToken.sync();
    expect(gitCalls).not.toHaveLength(0);
    expect(gitCalls.every((call) => call.env.GIT_CONFIG_COUNT === undefined)).toBe(true);

    gitCalls.length = 0;
    const localRemote = new SiteRepoService({
      repoPath,
      remoteUrl: '/tmp/remote-local.git',
      getAuthToken: async () => TOKEN,
    });
    await localRemote.sync();
    expect(gitCalls).not.toHaveLength(0);
    expect(gitCalls.every((call) => call.env.GIT_CONFIG_COUNT === undefined)).toBe(true);
    expect(gitCalls.every((call) => !call.args.join(' ').includes(BASIC))).toBe(true);
  });
});
