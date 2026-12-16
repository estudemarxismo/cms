/**
 * Preparação do ambiente E2E (Issue #53) — roda ANTES da API subir.
 *
 * Executado por `npm run e2e:prepare` (encadeado no `command` do webServer do
 * Playwright), e não por `globalSetup`: o Playwright inicia os `webServer`
 * ANTES do globalSetup, e a API abriria o SQLite dentro de `e2e/.artifacts`
 * (WAL preso no Windows → EPERM ao recriar a pasta).
 *
 * Prepara um ambiente 100% descartável e offline para o fluxo editorial:
 *
 * 1. `e2e/.artifacts/` é recriado do zero (banco, mídia, clone do site);
 * 2. um repositório-semente com o esqueleto `src/content/*` é criado e enviado
 *    para um **bare repo local** que faz o papel de `origin`;
 * 3. o clone de trabalho (`SITE_REPO_PATH`) é criado a partir desse bare, de modo
 *    que o motor Git real (`SiteRepoService`) possa criar branch/worktree/commit
 *    e empurrar a publicação sem tocar em `github.com`;
 * 4. o banco SQLite NÃO é criado aqui: a API aplica as migrations e semeia o
 *    webmaster inicial no primeiro boot.
 *
 * Nenhuma credencial real e nenhum dado pessoal real entram neste ambiente.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  E2E_ROOT,
  E2E_SITE_REPO_PATH,
  E2E_SITE_REMOTE_PATH,
  E2E_SITE_SEED_PATH,
} from './paths';

const GIT_IDENTITY = [
  '-c',
  'user.name=E2E CMS',
  '-c',
  'user.email=e2e@estudemarxismo.test',
  '-c',
  'commit.gpgsign=false',
  '-c',
  'init.defaultBranch=main',
];

function git(args: string[], cwd: string): string {
  return execFileSync('git', [...GIT_IDENTITY, ...args], {
    cwd,
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
}

/** Esqueleto mínimo do repositório do site (sem node_modules, sem Astro instalado). */
function seedSiteRepository(): void {
  mkdirSync(E2E_SITE_SEED_PATH, { recursive: true });

  git(['init', '-q'], E2E_SITE_SEED_PATH);
  git(['checkout', '-q', '-B', 'main'], E2E_SITE_SEED_PATH);

  writeFileSync(
    join(E2E_SITE_SEED_PATH, 'README.md'),
    '# Site (semente E2E)\n\nRepositório descartável usado pelos testes E2E do CMS.\n',
    'utf-8',
  );

  for (const collection of ['textos', 'analises', 'glossario', 'trilhas', 'timeline']) {
    const dir = join(E2E_SITE_SEED_PATH, 'src', 'content', collection);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, '.gitkeep'), '', 'utf-8');
  }
  mkdirSync(join(E2E_SITE_SEED_PATH, 'public', 'media'), { recursive: true });
  writeFileSync(join(E2E_SITE_SEED_PATH, 'public', 'media', '.gitkeep'), '', 'utf-8');

  git(['add', '-A'], E2E_SITE_SEED_PATH);
  git(['commit', '-q', '-m', 'chore(e2e): semente do repositório do site'], E2E_SITE_SEED_PATH);
}

function publishSeedToBareRemote(): void {
  git(['init', '-q', '--bare', E2E_SITE_REMOTE_PATH], E2E_ROOT);
  git(['push', '-q', E2E_SITE_REMOTE_PATH, 'main:refs/heads/main'], E2E_SITE_SEED_PATH);
  // O clone/`worktree add` precisa de um HEAD válido no remoto (main).
  git(['symbolic-ref', 'HEAD', 'refs/heads/main'], E2E_SITE_REMOTE_PATH);
}

function cloneWorkingCopy(): void {
  git(['clone', '-q', '--branch', 'main', E2E_SITE_REMOTE_PATH, E2E_SITE_REPO_PATH], E2E_ROOT);
  git(['remote', 'set-url', 'origin', E2E_SITE_REMOTE_PATH], E2E_SITE_REPO_PATH);
}

export function prepareEnv(): void {
  // Windows mantém handles abertos por alguns ms (antivírus/WAL do SQLite):
  // repetir a remoção evita EPERM intermitente.
  rmSync(E2E_ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  mkdirSync(E2E_ROOT, { recursive: true });

  seedSiteRepository();
  publishSeedToBareRemote();
  cloneWorkingCopy();

  console.log(`[e2e] ambiente descartável pronto em ${E2E_ROOT}`);
}

// Executado como script (`npx tsx e2e/prepare-env.ts`).
prepareEnv();
