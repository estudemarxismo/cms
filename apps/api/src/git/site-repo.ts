import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { promisify } from 'node:util';
import {
  SITE_CONTENT_FORMAT,
  normalizeContentSlug,
  type SiteContentType,
} from '@estudemarxismo/shared';
import { parseMdxDocument } from './serializer.js';
import {
  SECRET_SCANNING_BLOCKED_HINT,
  extractPushProtectionBypassUrl,
  extractPushProtectionLocations,
  isPushProtectionOutput,
} from './push-protection.js';
import type { Logger } from '../observability/logger.js';
import { logStage, measureStage } from '../observability/timing.js';

const execFileAsync = promisify(execFile);

/** Timeout padrão do `astro check` (2 min) — sobrescrevível via `ASTRO_CHECK_TIMEOUT_MS`. */
export const DEFAULT_ASTRO_CHECK_TIMEOUT_MS = 120_000;

/**
 * Timeout padrão de **um comando Git** do motor de publicação (2 min) —
 * sobrescrevível via `GIT_TIMEOUT_MS`.
 *
 * Sem ele, um `git fetch`/`push`/`ls-remote` pendurado (rede, DNS, GitHub lento,
 * proxy) fica em voo para sempre: `withRepoLock` serializa *todas* as operações
 * do clone e o `publish-lock` não expira, então a fila inteira congela e o
 * publish só volta após restart do container (achado A1 do review de 20/12).
 */
export const DEFAULT_GIT_TIMEOUT_MS = 120_000;

/**
 * Teto de saída (stdout+stderr) de **um comando Git** — 10 MB.
 *
 * O default do `execFile` é 1 MB: um `git clone`/`fetch` verboso (progresso,
 * hooks, reescrita de refs) estoura o buffer e mata um publish que daria certo.
 */
export const GIT_MAX_BUFFER_BYTES = 10 * 1024 * 1024;

/**
 * Timeout padrão do `npm ci` no clone do site (10 min) — sobrescrevível via
 * `SITE_DEPS_INSTALL_TIMEOUT_MS`. Generoso de propósito: a primeira instalação
 * (clone limpo) baixa a árvore inteira do site; nas seguintes as deps já estão
 * no clone (cache) e o passo é pulado.
 */
export const DEFAULT_SITE_DEPS_INSTALL_TIMEOUT_MS = 600_000;

/** Prefixo canônico das branches editoriais criadas pelo CMS. */
export const EDITORIAL_BRANCH_PREFIX = 'editorial/';

/** Slug público do GitHub App que opera o CMS (`github.com/apps/estudemarxismo-cms`). */
const BOT_COMMIT_SLUG = 'estudemarxismo-cms[bot]';

/**
 * Identidade técnica (GitHub App, zero PII) usada como autor **e** committer de
 * todo commit que o CMS cria no repositório do site.
 *
 * O formato `<appId>+<slug>@users.noreply.github.com` é o noreply canônico do
 * GitHub para Apps: identifica a automação, não uma pessoa física, e nunca vira
 * caixa postal real. Sem `appId` (env ausente/vazia) o e-mail cai no fallback do
 * bot — evita o literal `undefined+…` no commit.
 *
 * Decisão D2 do ADR-0014 (§8.2/§8.5): commits do CMS não expõem nome ou e-mail
 * do ator humano, porque o histórico do Git é imutável.
 *
 * @param appId `GITHUB_APP_ID` (aceita espaços nas pontas; vazio ⇒ fallback).
 * @returns Nome e e-mail canônicos do bot (`{ name, email }`).
 * @example
 * ```ts
 * botCommitIdentity('369241951');
 * // → { name: 'estudemarxismo-cms[bot]',
 * //     email: '369241951+estudemarxismo-cms[bot]@users.noreply.github.com' }
 * botCommitIdentity(undefined);
 * // → { name: 'estudemarxismo-cms[bot]',
 * //     email: 'estudemarxismo-cms[bot]@users.noreply.github.com' }
 * ```
 */
export function botCommitIdentity(appId?: string): { name: string; email: string } {
  const trimmed = appId?.trim();
  const localPart = trimmed ? `${trimmed}+${BOT_COMMIT_SLUG}` : BOT_COMMIT_SLUG;
  return { name: BOT_COMMIT_SLUG, email: `${localPart}@users.noreply.github.com` };
}

/** resolve o timeout do `astro check`, ignorando valores inválidos (<= 0 / não numéricos). */
export function resolveAstroCheckTimeoutMs(
  raw: string | undefined = process.env.ASTRO_CHECK_TIMEOUT_MS,
): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0
    ? Math.floor(parsed)
    : DEFAULT_ASTRO_CHECK_TIMEOUT_MS;
}

/**
 * Resolve o timeout de **um comando Git**, ignorando valores inválidos
 * (vazio / <= 0 / não numérico) — cai no default de 2 min.
 *
 * @param raw Valor cru de `GIT_TIMEOUT_MS` (default: o ambiente do processo).
 * @returns Timeout em milissegundos, sempre inteiro positivo.
 * @example
 * ```ts
 * resolveGitTimeoutMs(undefined); // 120000
 * resolveGitTimeoutMs('500');     // 500
 * resolveGitTimeoutMs('0');       // 120000 (inválido → default)
 * ```
 */
export function resolveGitTimeoutMs(raw: string | undefined = process.env.GIT_TIMEOUT_MS): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0
    ? Math.floor(parsed)
    : DEFAULT_GIT_TIMEOUT_MS;
}

/** resolve o timeout do `npm ci` no clone, ignorando valores inválidos (<= 0 / não numéricos). */
export function resolveSiteDepsInstallTimeoutMs(
  raw: string | undefined = process.env.SITE_DEPS_INSTALL_TIMEOUT_MS,
): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0
    ? Math.floor(parsed)
    : DEFAULT_SITE_DEPS_INSTALL_TIMEOUT_MS;
}

/** Nome do diretório de cache de deps criado ao lado do clone (default). */
export const SITE_DEPS_CACHE_DIRNAME = '.site-deps-cache';

/**
 * Resolve o diretório **persistente** do cache de dependências do site.
 *
 * Fica **fora do clone** (o clone do `site` é reescrito por `git reset --hard`
 * a cada sync; as deps não devem depender dele). Default: irmão do clone
 * (`<dir do clone>/.site-deps-cache`), sobrescrevível por `SITE_DEPS_CACHE_DIR`
 * — no container aponte para um volume, ex.: `/data/site-deps`.
 *
 * @param repoPath Caminho local do clone do `site`.
 * @param raw Valor cru de `SITE_DEPS_CACHE_DIR` (vazio → default).
 * @returns Caminho absoluto (ou relativo) do diretório de cache.
 */
export function resolveSiteDepsCacheDir(
  repoPath: string,
  raw: string | undefined = process.env.SITE_DEPS_CACHE_DIR,
): string {
  const trimmed = raw?.trim();
  if (trimmed) return trimmed;
  return join(dirname(repoPath), SITE_DEPS_CACHE_DIRNAME);
}

/**
 * Chave do cache de deps: **hash do `package-lock.json`** (sha256, 16 hex).
 *
 * Keying por conteúdo do lockfile é o que garante que uma mudança de lock
 * (novo pacote/versão) gere uma **chave nova** → clean install, nunca deps
 * obsoletas servidas de um `node_modules` antigo. Mesmo lock → mesma chave →
 * cache hit (skip do `npm ci`).
 *
 * @param lockfileContent Conteúdo cru do `package-lock.json` do site.
 * @returns Chave curta e estável (16 caracteres hex).
 * @example
 * ```ts
 * computeSiteDepsKey('{"lockfileVersion":3}'); // ex.: "b2c3…" (estável p/ o mesmo conteúdo)
 * ```
 */
export function computeSiteDepsKey(lockfileContent: string): string {
  return createHash('sha256').update(lockfileContent).digest('hex').slice(0, 16);
}

/**
 * Ambiente **não-interativo** para `npm ci`/`astro check` no publish.
 *
 * `CI=1` + `ASTRO_TELEMETRY_DISABLED=1` impedem o prompt interativo
 * (`@astrojs/check ... Continue? Yes/No`) que, sem TTY, quebrava o publish em
 * produção (bug de 17/12). Os `npm_config_*` silenciam o banner de telemetria e o
 * bloco de erro verboso do npm para que o `outputSummary` do 422 carregue apenas a
 * saída relevante do `astro check`.
 *
 * @param base Ambiente base do processo (default `process.env`).
 * @param registryToken Quando presente, vira `NODE_AUTH_TOKEN` no ambiente do filho
 *   — o `.npmrc` do site expande `${NODE_AUTH_TOKEN}` para baixar o pacote privado
 *   `@estudemarxismo/shared` do GitHub Packages (Fix P0b de 17/12).
 * @param options `npmLogLevel`: nível do npm no filho (default `silent`). **O `npm ci`
 *   precisa de `error`** — com `silent` o npm não emite NADA no stderr, e sem o
 *   `npm error code E401/E403` não há como classificar a falha de credencial (o
 *   403 voltaria a passar por erro de conteúdo). Ver `installSiteDepsIfNeeded`.
 * @returns Cópia do ambiente com as flags não-interativas (e o token, se houver).
 */
export function buildPublishCheckEnv(
  base: NodeJS.ProcessEnv = process.env,
  registryToken?: string,
  options?: { npmLogLevel?: string },
): NodeJS.ProcessEnv {
  return {
    ...base,
    ...(registryToken ? { NODE_AUTH_TOKEN: registryToken } : {}),
    CI: '1',
    ASTRO_TELEMETRY_DISABLED: '1',
    NO_COLOR: '1',
    GIT_TERMINAL_PROMPT: '0',
    npm_config_yes: 'true',
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_update_notifier: 'false',
    npm_config_loglevel: options?.npmLogLevel ?? 'silent',
  };
}

/**
 * `true` quando `dir` já tem as dependências do site instaladas o bastante para
 * rodar `astro check` sem prompt: `astro` **e** `@astrojs/check` presentes.
 *
 * Usado como **marcador de cache** de uma entrada do diretório de deps
 * (`<cache>/<hash do lock>/node_modules`): evita `npm ci` a cada publish.
 * `@astrojs/check` é o gatilho do prompt interativo, então sua ausência é
 * exatamente o caso que precisa (re)instalar.
 */
export function isSiteDepsInstalled(dir: string): boolean {
  return (
    existsSync(join(dir, 'node_modules', 'astro', 'package.json')) &&
    existsSync(join(dir, 'node_modules', '@astrojs', 'check', 'package.json'))
  );
}

/** Resultado cru de um comando do toolchain do site (`npm`/`astro`). */
export interface SiteRepoCommandResult {
  stdout: string;
  stderr: string;
}

/**
 * Executor de comandos do toolchain do site, **injetável para testes**. O default
 * usa `execFile` (sem shell), com timeout e `maxBuffer` de 10 MB.
 */
export type SiteRepoCommandRunner = (
  command: string,
  args: string[],
  options: { cwd: string; timeout: number; env: NodeJS.ProcessEnv },
) => Promise<SiteRepoCommandResult>;

const defaultCommandRunner: SiteRepoCommandRunner = async (command, args, options) => {
  const { stdout, stderr } = await execFileAsync(command, args, {
    cwd: options.cwd,
    timeout: options.timeout,
    maxBuffer: 10 * 1024 * 1024,
    env: options.env,
  });
  return { stdout: String(stdout), stderr: String(stderr) };
};

/** Estágio da verificação do publish que falhou (`npm ci` ≠ `astro check`). */
export type PublishStage = 'install' | 'check';

/**
 * Mensagem **acionável** para quando o `npm ci` do clone não consegue autenticar no
 * registry npm privado (`@estudemarxismo/shared` no GitHub Packages) — tanto por
 * **ausência** de credencial quanto por **recusa** dela (403/E401).
 *
 * Nunca um "timeout" genérico — o bug de 17/12 mascarava um `401 Unauthorized` como
 * timeout do `astro check`. O GitHub Packages npm **só** aceita **PAT (classic)** com
 * `read:packages`; o *installation token* do GitHub App **não** autentica no registry
 * npm (ele serve apenas para a API do GitHub — clone/PR). Por isso o hint aponta o PAT
 * como o **único** caminho, em vez de prometer que "Packages: Read-only" no App resolve.
 */
export const MISSING_REGISTRY_TOKEN_HINT =
  'Não foi possível autenticar no registry npm privado (GitHub Packages) ao instalar as ' +
  'dependências do site. O npm só aceita um Personal Access Token (classic) com escopo ' +
  'read:packages em NODE_AUTH_TOKEN — o token de instalação do GitHub App NÃO serve para o ' +
  'registry npm (ele autentica apenas a API do GitHub: clone/PR). Defina NODE_AUTH_TOKEN no ' +
  'ambiente da aplicação e reinicie o container; detalhes em docs/arquitetura-cms.md ' +
  '(§ Motor de publicação endurecido).';

/**
 * Falha de **credencial** do registry npm privado (GitHub Packages): não há token
 * configurado **ou** o token foi recusado no `npm ci` (403/E401).
 *
 * Deliberadamente distinta de `AstroCheckError`: não é erro de conteúdo nem timeout,
 * e sim **configuração de servidor**. A rota de publish a mapeia em **HTTP 503
 * `PUBLISH_REGISTRY_AUTH_MISSING`** com o `hint` acionável; o `detail` (ex.: o tail do
 * stderr do npm ou o corpo devolvido pelo GitHub) é registrado apenas no log.
 */
export class RegistryAuthError extends Error {
  /** Instrução acionável exibida ao operador (estável, sem detalhe volátil). */
  readonly hint: string;
  /** Detalhe técnico da causa (ex.: resposta do GitHub, stderr do npm), para o log. */
  readonly detail?: string;

  constructor(detail?: string) {
    super(MISSING_REGISTRY_TOKEN_HINT);
    this.name = 'RegistryAuthError';
    this.hint = MISSING_REGISTRY_TOKEN_HINT;
    this.detail = detail;
  }
}

/**
 * `true` quando a saída de um `npm ci` indica falha de **credencial/permissão** no
 * registry npm (token ausente, inválido ou sem `read:packages`) — e **não** um erro de
 * conteúdo do projeto (pacote/versão inexistente, erro de tipo, rede).
 *
 * O `403` do npm é ambíguo, então exigimos um sinal forte de autenticação:
 *
 * - **código do npm** `E401`/`E403` (`npm error code E401`) — sozinho já basta: o npm
 *   reserva esses códigos para falha de autenticação/permissão no registry;
 * - `401 Unauthorized` / `403 Forbidden` / `Permission installation not allowed` (o erro
 *   específico do GitHub Packages quando o token não pode ler o pacote) / `unauthenticated`
 *   — **combinados** com o host do registry (`npm.pkg.github.com`) quando o sinal é genérico.
 *
 * Um `404` de pacote inexistente (`npm error code E404 ... npm.pkg.github.com/...`) **não**
 * casa: continua sendo erro de install (422), preservando o contrato anterior.
 *
 * @param output stdout+stderr crus do processo (`npm ci`).
 * @returns `true` se a falha é de credencial do registry.
 * @example
 * ```ts
 * isRegistryAuthFailure('npm error code E403\n403 Forbidden - GET https://npm.pkg.github.com/... - Permission installation not allowed to Read organization package'); // true
 * isRegistryAuthFailure('npm error code E404\n404 Not Found - GET https://npm.pkg.github.com/...'); // false
 * ```
 */
export function isRegistryAuthFailure(output: string): boolean {
  if (!output?.trim()) return false;
  // Código explícito do npm: E401 (não autenticado) / E403 (sem permissão) são sempre
  // falha de credencial — independem do host para não perder o caso sem URL no stderr.
  if (/\bE40[13]\b/.test(output)) return true;
  const authPhrase =
    /\b4(01|03)\s+(unauthorized|forbidden)\b/i.test(output) ||
    /permission installation not allowed/i.test(output) ||
    /unauthenticated/i.test(output);
  return authPhrase && /npm\.pkg\.github\.com/i.test(output);
}

/**
 * Subcódigo estável de uma falha de `git push` do motor de publicação — é o que a
 * rota de publish usa para escolher o **status HTTP** e o `code` do contrato.
 *
 * - `PERMISSION_DENIED` — o GitHub recusou a escrita (**403** / `Write access to
 *   repository not granted`): o App está sem `Contents: Read and write` no repo site.
 * - `BRANCH_CONFLICT` — o push foi rejeitado por divergência (`stale info`,
 *   `rejected`, `fetch first`, `non-fast-forward`): nada foi sobrescrito.
 * - `LEASE_UNAVAILABLE` — não foi possível ler o SHA atual da branch remota
 *   (`git ls-remote`); o publish aborta em vez de cair para um lease implícito.
 * - `TIMEOUT` — o processo `git` excedeu o timeout por comando (`GIT_TIMEOUT_MS`,
 *   default 2 min) e foi encerrado. Vale para **qualquer** comando Git do motor
 *   (`clone`, `fetch`, `ls-remote`, `push`), não só o push: a classificação
 *   existe para a fila do clone não congelar (achado A1 do review de 20/12).
 * - `SECRET_SCANNING_BLOCKED` — o push foi recusado pela **push protection** do
 *   GitHub (GH013, `GITHUB PUSH PROTECTION`/`Push cannot contain secrets`): o
 *   conteúdo tem algo com aparência de segredo. A saída traz a URL de bypass
 *   (`…/security/secret-scanning/unblock-secret/…`), extraída para `bypassUrl`.
 */
export type GitPushSubcode =
  | 'PERMISSION_DENIED'
  | 'BRANCH_CONFLICT'
  | 'LEASE_UNAVAILABLE'
  | 'TIMEOUT'
  | 'SECRET_SCANNING_BLOCKED';

/**
 * Mensagens **acionáveis** por subcódigo de falha de push (estáveis, sem detalhe
 * volátil — o detalhe cru do git vai só para o log/auditoria).
 */
export const GIT_PUSH_HINT: Record<GitPushSubcode, string> = {
  PERMISSION_DENIED:
    'O GitHub recusou a escrita no repositório do site: o GitHub App está sem a permissão ' +
    'Contents: Read and write. Ajuste Repository permissions → Contents do App, aceite a ' +
    'permissão na instalação e publique novamente. Detalhes em docs/arquitetura-cms.md ' +
    '(§ Motor de publicação endurecido).',
  BRANCH_CONFLICT:
    'A branch editorial remota divergiu da versão usada nesta publicação (outra publicação ' +
    'alterou ou removeu o mesmo branch). Nada foi sobrescrito. Publique novamente para refazer ' +
    'o push com o estado atual; se persistir, remova a branch editorial no repositório do site.',
  LEASE_UNAVAILABLE:
    'Não foi possível ler o estado atual da branch remota (git ls-remote) antes do push, então o ' +
    'publish foi abortado para não sobrescrever trabalho alheio. Verifique a conectividade do CMS ' +
    'com o GitHub e publique novamente.',
  TIMEOUT:
    'Um comando Git do publish (clone, fetch, ls-remote ou push) excedeu o tempo limite e foi ' +
    'encerrado — a fila do repositório foi liberada e nada foi sobrescrito. Se for recorrente, ' +
    'verifique a rede do container (DNS, proxy, latência até o GitHub) e ajuste GIT_TIMEOUT_MS; ' +
    'publique novamente.',
  SECRET_SCANNING_BLOCKED: SECRET_SCANNING_BLOCKED_HINT,
};

/**
 * Falha **classificada** de um comando Git do motor de publicação.
 *
 * Distinta de `AstroCheckError` (conteúdo/verificação) e de `RegistryAuthError`
 * (credencial do registry npm): aqui a operação no repositório do site falhou por
 * **permissão** do App, por **conflito de branch**, por **timeout** do processo ou
 * por **push protection** (segredo no conteúdo). A rota de publish mapeia para
 * **502 `PUBLISH_GIT_PUSH_DENIED`** / **502 `PUBLISH_GIT_PUSH_FAILED`** /
 * **409 `PUBLISH_BRANCH_CONFLICT`** / **422 `PUBLISH_SECRET_SCANNING_BLOCKED`**
 * com o `hint` acionável — nunca um 500 genérico.
 */
export class GitPushError extends Error {
  /** Subcódigo estável (ver `GitPushSubcode`). */
  readonly subcode: GitPushSubcode;
  /** Instrução acionável exibida ao operador (estável, sem detalhe volátil). */
  readonly hint: string;
  /** Detalhe técnico (saída crua do git), para o log/auditoria — nunca a resposta. */
  readonly detail?: string;
  /**
   * URL de bypass da push protection (`…/security/secret-scanning/unblock-secret/<token>`)
   * — só em `SECRET_SCANNING_BLOCKED` e quando o GitHub a devolve; `null` nos demais casos.
   */
  readonly bypassUrl: string | null;
  /**
   * Localizações sanitizadas (`arquivo:linha`) do GH013 — só em `SECRET_SCANNING_BLOCKED`
   * (lista vazia nos demais). Nunca carrega o token da URL de bypass nem o valor do segredo.
   */
  readonly locations: string[];

  constructor(
    subcode: GitPushSubcode,
    detail?: string,
    bypassUrl?: string | null,
    locations?: string[],
  ) {
    super(GIT_PUSH_HINT[subcode]);
    this.name = 'GitPushError';
    this.subcode = subcode;
    this.hint = GIT_PUSH_HINT[subcode];
    this.detail = detail;
    this.bypassUrl =
      subcode === 'SECRET_SCANNING_BLOCKED'
        ? (bypassUrl ?? (detail ? extractPushProtectionBypassUrl(detail) : null))
        : null;
    this.locations =
      subcode === 'SECRET_SCANNING_BLOCKED'
        ? (locations ?? (detail ? extractPushProtectionLocations(detail) : []))
        : [];
  }
}

/**
 * Classifica a saída crua de um `git push` falho. Devolve `null` quando não há sinal
 * conhecido (o chamador relança o erro original → 500), para não mascarar falhas
 * desconhecidas como conflito.
 *
 * A ordem importa: a **push protection** (GH013) vem primeiro porque a rejeição
 * termina com `! [remote rejected] … (push declined due to repository rule
 * violations)` — que casaria `rejected` e viraria `BRANCH_CONFLICT`; depois o
 * sinal de permissão (um 403 pode vir acompanhado de `rejected`); por último o
 * conflito de branch.
 *
 * @param output stdout+stderr+mensagem do push.
 * @returns `SECRET_SCANNING_BLOCKED`, `PERMISSION_DENIED`, `BRANCH_CONFLICT` ou `null`.
 * @example
 * ```ts
 * classifyGitPushFailure('! [rejected] HEAD -> editorial/x (stale info)'); // 'BRANCH_CONFLICT'
 * classifyGitPushFailure('remote: Write access to repository not granted.'); // 'PERMISSION_DENIED'
 * classifyGitPushFailure('remote: - GITHUB PUSH PROTECTION'); // 'SECRET_SCANNING_BLOCKED'
 * ```
 */
export function classifyGitPushFailure(
  output: string,
): 'PERMISSION_DENIED' | 'BRANCH_CONFLICT' | 'SECRET_SCANNING_BLOCKED' | null {
  const text = output ?? '';
  if (!text.trim()) return null;

  if (isPushProtectionOutput(text)) return 'SECRET_SCANNING_BLOCKED';

  const permissionDenied =
    /write access to repository not granted/i.test(text) ||
    /the requested url returned error:\s*403/i.test(text) ||
    /remote:\s.*\b403\b/i.test(text);
  if (permissionDenied) return 'PERMISSION_DENIED';

  const conflict =
    /stale info/i.test(text) ||
    /\brejected\b/i.test(text) ||
    /fetch first/i.test(text) ||
    /non-fast-forward/i.test(text) ||
    /failed to push some refs/i.test(text);
  if (conflict) return 'BRANCH_CONFLICT';

  return null;
}

/**
 * Extrai o SHA de `git ls-remote --heads <remote> refs/heads/<branch>`.
 *
 * **Parse seguro:** a saída de um `ls-remote` de branch existente é `<sha>\t<ref>`;
 * sem linha (branch ausente) → `null` (criação). Uma linha cujo primeiro campo não é
 * um SHA de 40 (sha1) ou 64 (sha256 — o repo `site` é sha256) caracteres hex lança —
 * nunca é tratado como "ausente", para não degradar um lease explícito em push cru.
 *
 * @param stdout Saída crua do `git ls-remote`.
 * @returns O SHA atual do remoto, ou `null` se a branch não existe.
 * @throws Error quando há uma linha com SHA inesperado.
 */
export function parseLsRemoteSha(stdout: string): string | null {
  const first = stdout
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!first) return null;

  const sha = first.split(/\s+/)[0] ?? '';
  if (!/^[0-9a-f]{40}$/i.test(sha) && !/^[0-9a-f]{64}$/i.test(sha)) {
    throw new Error(`git ls-remote devolveu um SHA inesperado: "${sha.slice(0, 64)}"`);
  }
  return sha;
}

/**
 * Argumentos de `git push` do motor de publicação (`URL` limpa, sem token).
 *
 * A branch `editorial/*` é **recriada a cada publish** (o worktree parte de
 * `baseBranch`), então o novo commit não é descendente do que já está no remoto → o
 * push precisa de `--force-with-lease`. O lease é **explícito**
 * (`<ref>:<sha-atual>`), com o SHA lido por `git ls-remote` imediatamente antes.
 *
 * Por que explícito e não implícito (bug de 17/12): `--force-with-lease` **sem**
 * expectativa usa a ref de rastreio do remoto, e o push usa uma **URL** (não um
 * remote nomeado) — o git não resolve a expectativa e recusa com
 * `! [rejected] … (stale info)`. Com o lease explícito o retry funciona sem limpeza
 * manual **e** continua sem sobrescrever trabalho alheio: se a branch mudar entre o
 * `ls-remote` e o push, o git rejeita.
 *
 * Branch ausente (`currentRemoteSha === null`) → push simples: criar branch nova não
 * sobrescreve nada, e um `push` comum já recusa `non-fast-forward` se ela aparecer na
 * corrida.
 *
 * @param remoteUrl URL do remoto (limpa, sem token).
 * @param branchName Branch de destino (`editorial/<tipo>-<slug>`).
 * @param currentRemoteSha SHA atual de `refs/heads/<branchName>` (null = ausente).
 * @returns argv de `git push` (sem os args globais de autenticação do `runGitRemote`).
 */
export function buildPushArgs(
  remoteUrl: string,
  branchName: string,
  currentRemoteSha: string | null,
): string[] {
  const refspec = `HEAD:refs/heads/${branchName}`;
  return currentRemoteSha
    ? ['push', `--force-with-lease=refs/heads/${branchName}:${currentRemoteSha}`, remoteUrl, refspec]
    : ['push', remoteUrl, refspec];
}

/**
 * Falha de um estágio da verificação do publish (`npm ci` ou `astro check`).
 *
 * `stage` distingue **install** de **check** no log (`site.deps.install_failed` vs
 * `site.deps.check_failed`) e no corpo do **422**. `outputSummary` carrega um resumo
 * (tail) da saída real do processo para aparecer na mensagem de erro da API sem
 * inundar o cliente com centenas de linhas.
 */
export class AstroCheckError extends Error {
  readonly outputSummary: string;
  readonly timeoutMs: number;
  readonly stage: PublishStage;
  readonly timedOut: boolean;

  constructor(
    outputSummary: string,
    timeoutMs: number,
    stage: PublishStage = 'check',
    timedOut = false,
  ) {
    const label =
      stage === 'install' ? 'instalação de dependências do site (npm ci)' : 'astro check';
    super(
      timedOut
        ? `${label} excedeu o timeout de ${timeoutMs}ms.\n${outputSummary}`
        : `${label} falhou.\n${outputSummary}`,
    );
    this.name = 'AstroCheckError';
    this.outputSummary = outputSummary;
    this.timeoutMs = timeoutMs;
    this.stage = stage;
    this.timedOut = timedOut;
  }
}

/**
 * Resume a saída (stdout+stderr) do check, priorizando as **últimas** linhas.
 *
 * O `astro check` imprime o banner de telemetria/avisos no **início** e os ERROS
 * reais no **fim**; por isso o resumo exposto ao painel é o *tail* do output. Sem
 * isto, o `outputSummary` do 422 mostrava só o ruído de telemetria — exatamente o
 * que o dono viu no bug de 17/12. Um teto de caracteres evita despejar um output
 * gigante (um teste com 2 MB de saída não deve travar o painel).
 */
export function formatAstroCheckOutput(
  stdout: string | undefined,
  stderr: string | undefined,
  fallback: string,
  maxLines = 10,
  maxChars = 4000,
): string {
  const raw = [stdout, stderr]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join('\n')
    .trim();
  const body = raw || fallback;
  const lines = body.split('\n');
  const summarized =
    lines.length <= maxLines
      ? body
      : [`... (${lines.length - maxLines} linhas anteriores omitidas)`, ...lines.slice(-maxLines)].join(
          '\n',
        );
  return summarized.length > maxChars
    ? `... (início do output omitido)\n${summarized.slice(-maxChars)}`
    : summarized;
}

/**
 * Variáveis de ambiente que autenticam o processo Git **sem o token no argv**.
 *
 * `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_n`/`GIT_CONFIG_VALUE_n` entregam ao `git` a
 * mesma configuração que `-c http.extraHeader=…` faria, mas fora da linha de
 * comando: `/proc/<pid>/cmdline` é 0444 (qualquer usuário do host lê, e base64
 * decodifica de volta na credencial), enquanto `/proc/<pid>/environ` é 0400 (só
 * o dono do processo). A URL do remoto continua limpa — nada em `.git/config`
 * nem em log de erro do git (achado A2 do review de 20/12).
 *
 * @param remoteUrl URL do remoto; só HTTPS recebe credencial.
 * @param token *Installation token* do App; ausente → nenhuma configuração.
 * @returns Env a mesclar no `execFile` (vazio quando não há token ou o remoto não é HTTPS).
 * @example
 * ```ts
 * buildGitAuthEnv('https://github.com/estudemarxismo/site.git', 'ghs_token');
 * // { GIT_CONFIG_COUNT: '1',
 * //   GIT_CONFIG_KEY_0: 'http.extraHeader',
 * //   GIT_CONFIG_VALUE_0: 'AUTHORIZATION: basic <base64>' }
 * buildGitAuthEnv('/srv/remote.git', 'ghs_token'); // {} — remoto local
 * ```
 */
export function buildGitAuthEnv(remoteUrl: string, token?: string): Record<string, string> {
  if (!token || !remoteUrl.startsWith('https://')) {
    return {};
  }
  const basic = Buffer.from(`x-access-token:${token}`, 'utf-8').toString('base64');
  return {
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'http.extraHeader',
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
  };
}

/**
 * `true` quando a falha de um `execFile` é o **estouro do timeout** do processo —
 * e não um erro do próprio comando.
 *
 * `killed`/`timedOut` são os sinais que o Node coloca no erro de `execFile` ao
 * matar o filho por tempo (o `code` é `null` no Node 26 e `ETIMEDOUT` em versões
 * antigas, por isso os três são aceitos).
 */
function isGitTimeoutFailure(error: unknown): boolean {
  const err = error as { killed?: boolean; timedOut?: boolean; code?: unknown };
  return (
    err?.timedOut === true ||
    err?.killed === true ||
    (typeof err?.code === 'string' && err.code === 'ETIMEDOUT')
  );
}

/**
 * Reconstrói o comando Git **sem os pares `-c <valor>`**.
 *
 * Defensivo: desde o achado A2 a credencial do remoto vai por `GIT_CONFIG_*` no
 * env (nunca em argv), mas qualquer `-c <valor>` futuro (ex.: `-c core.hooksPath`)
 * continua sendo removido do detalhe enviado ao log/auditoria — imprimir a argv
 * crua ao lado de um `-c http.extraHeader=…` vazaria o *installation token*.
 *
 * @param args argv do `git` como passado ao processo.
 * @returns Até dois termos do comando (ex.: `push <remote>`), sem `-c`.
 * @example
 * ```ts
 * redactedGitCommand(['-c', 'http.extraHeader=AUTHORIZATION: basic ***', 'push', url]);
 * // 'push <url>'
 * ```
 */
function redactedGitCommand(args: string[]): string {
  const terms: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '-c') {
      index += 1;
      continue;
    }
    terms.push(args[index] ?? '');
  }
  return terms.slice(0, 2).join(' ');
}

/**
 * Traduz o estouro de timeout de um comando Git em `GitPushError('TIMEOUT')`.
 *
 * Qualquer **outra** falha devolve `null` (o chamador relança o erro original):
 * classificar um erro desconhecido como timeout mascararia a causa real.
 *
 * @param error Erro cru do `execFile`.
 * @param args argv do comando (para o detalhe auditável, já redigido).
 * @param timeoutMs Timeout efetivo aplicado ao processo.
 * @returns `GitPushError('TIMEOUT')` ou `null` quando não foi timeout.
 * @example
 * ```ts
 * toGitTimeoutError({ killed: true }, ['push', url], 120_000); // GitPushError(TIMEOUT)
 * toGitTimeoutError({ code: 128 }, ['push', url], 120_000);    // null
 * ```
 */
function toGitTimeoutError(error: unknown, args: string[], timeoutMs: number): GitPushError | null {
  if (!isGitTimeoutFailure(error)) return null;
  return new GitPushError(
    'TIMEOUT',
    `git ${redactedGitCommand(args)} excedeu o timeout de ${timeoutMs}ms e foi encerrado.`,
  );
}

/**
 * Mutex por caminho de clone (Issue #45).
 *
 * Operações Git no mesmo repositório (`worktree add`, índice, `fetch`) não são
 * seguras em paralelo. Cada `repoPath` tem sua própria fila de promises: uma
 * operação só começa quando a anterior da MESMA chave termina. Repositórios
 * distintos seguem concorrentes.
 */
const repoOperationQueues = new Map<string, Promise<unknown>>();

/**
 * Serializa operações Git por caminho de clone (mutex in-process).
 *
 * @param repoPath Caminho do clone que define a chave do lock.
 * @param task Operação a executar quando for a vez desta chave.
 * @returns Resultado de `task` (a fila não engole erros — repassa o reject).
 */
export function withRepoLock<T>(repoPath: string, task: () => Promise<T>): Promise<T> {
  const key = repoPath;
  const previous = repoOperationQueues.get(key) ?? Promise.resolve();
  // `then(task, task)` garante que a tarefa roda mesmo se a anterior falhar.
  const result = previous.then(task, task);
  const tail = result.then(
    () => undefined,
    () => undefined,
  );
  repoOperationQueues.set(key, tail);
  tail.then(() => {
    if (repoOperationQueues.get(key) === tail) repoOperationQueues.delete(key);
  });
  return result;
}

/** Resumo de um item de conteúdo lido do clone do site (sem o corpo). */
export interface SiteContentSummary {
  /** Tipo de conteúdo (coleção no site). */
  type: SiteContentType;
  /** Slug canônico derivado do caminho relativo. */
  slug: string;
  /** Título extraído do frontmatter (`titulo`/`termo`/`title`), com fallback no slug. */
  title: string;
  /** Caminho relativo ao clone (POSIX). */
  relativePath: string;
  /** Frontmatter (ou JSON) parseado. */
  data: Record<string, unknown>;
}

/** Item de conteúdo completo (resumo + corpo MDX + texto cru). */
export interface SiteContentEntry extends SiteContentSummary {
  /** Corpo MDX (vazio para coleções em formato `json`). */
  bodyMdx: string;
  /** Conteúdo cru do arquivo. */
  raw: string;
}

/** Configuração da `SiteRepoService`. */
export interface SiteRepoOptions {
  /** Caminho local do clone de `estudemarxismo/site`. */
  repoPath: string;
  /** URL do remoto (limpa, sem token). */
  remoteUrl: string;
  /** Branch base; default `main`. */
  baseBranch?: string;
  /** Token de instalação por requisição (injetado no header HTTP, não na URL). */
  getAuthToken?: () => Promise<string>;
  /** Timeout do `astro check`; default `resolveAstroCheckTimeoutMs()`. */
  astroCheckTimeoutMs?: number;
  /** Timeout de **um comando Git**; default `resolveGitTimeoutMs()` (2 min). */
  gitTimeoutMs?: number;
  /** Timeout do `npm ci` no clone antes do check; default `resolveSiteDepsInstallTimeoutMs()`. */
  siteDepsTimeoutMs?: number;
  /**
   * Diretório **persistente** do cache de deps do site (fora do clone), keyed
   * pelo hash do `package-lock.json`; default `resolveSiteDepsCacheDir(repoPath)`
   * (irmão do clone, sobrescrevível por `SITE_DEPS_CACHE_DIR`).
   */
  siteDepsCacheDir?: string;
  /**
   * Provider da credencial do registry npm privado (GitHub Packages) — tipicamente
   * `createPackagesTokenProvider(...)`. Só é consultado quando `NODE_AUTH_TOKEN` não
   * está no ambiente (ver `resolveRegistryToken`). **Atenção:** o GitHub Packages npm
   * não aceita *installation tokens* — este caminho existe como tentativa e, quando
   * exercido, o `npm ci` falha com 403/E401 → classificada como credencial (503 com o
   * hint do PAT). O caminho suportado é `NODE_AUTH_TOKEN` (PAT classic, `read:packages`).
   */
  registryTokenProvider?: () => Promise<string>;
  /** Ambiente de onde ler `NODE_AUTH_TOKEN` e `GITHUB_APP_ID`; default `process.env` (injetável em testes). */
  authEnv?: NodeJS.ProcessEnv;
  /** Logger estruturado (opcional): distingue install vs check nas falhas. */
  logger?: Logger;
  /** Injeção para testes: substitui a execução real do pipeline de `astro check`. */
  astroCheckRunner?: (cwd: string, timeoutMs: number) => Promise<void>;
  /** Injeção para testes: executor dos comandos `npm`/`astro` do publish. */
  commandRunner?: SiteRepoCommandRunner;
}

/**
 * Parâmetros de `commitAndPushBranch`.
 *
 * **Sem identidade do ator** (ADR-0014 §8.5/D2-c): o autor do commit é sempre o
 * GitHub App, resolvido dentro do serviço. Não existe opção substituta de
 * propósito — um parâmetro de identidade humana reintroduziria a PII que a
 * emenda proíbe no histórico imutável do repositório do site.
 */
export interface CommitBranchOptions {
  /** Branch editorial a criar/atualizar (ex.: `editorial/<slug>`). */
  branchName: string;
  /** Caminho do arquivo dentro do site a escrever. */
  relativePath: string;
  /** Conteúdo serializado do arquivo. */
  fileContent: string;
  /** Mensagem de commit. */
  commitMessage: string;
  /** Executa `astro check` no worktree antes do commit. */
  runAstroCheck?: boolean;
  /**
   * Etapa 0.9 (#44): assets de mídia a materializar no worktree antes do commit.
   * `relativePath` é o caminho dentro do site (ex.: `public/media/<sha>.<ext>`),
   * `sourcePath` o caminho absoluto no armazenamento do CMS. Idempotente: se o
   * arquivo já existir no worktree, não é recopiado.
   */
  assets?: Array<{ relativePath: string; sourcePath: string }>;
}

function collectFilesRecursive(dir: string, extensions: string[]): string[] {
  if (!existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full, extensions));
    } else if (extensions.some((ext) => entry.name.toLowerCase().endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

function extractTitle(data: Record<string, unknown>, fallbackSlug: string): string {
  const candidate = data.titulo ?? data.termo ?? data.title;
  return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : fallbackSlug;
}

/**
 * Motor Git do CMS: sincroniza o clone do `site`, lê as coleções, cria branch
 * isolada via `worktree`, commita (com assets de mídia opcionais) e faz push —
 * tudo serializado por `withRepoLock`, com o token fora da URL.
 *
 * @example
 * ```ts
 * const repo = new SiteRepoService({ repoPath: '/workspace/site', remoteUrl });
 * await repo.sync();
 * const { commitSha, branchName } = await repo.commitAndPushBranch({ … });
 * ```
 */
export class SiteRepoService {
  readonly repoPath: string;
  readonly remoteUrl: string;
  readonly baseBranch: string;
  readonly astroCheckTimeoutMs: number;
  readonly gitTimeoutMs: number;
  readonly siteDepsTimeoutMs: number;
  readonly siteDepsCacheDir: string;
  private readonly getAuthToken?: () => Promise<string>;
  private readonly registryTokenProvider?: () => Promise<string>;
  private readonly authEnv: NodeJS.ProcessEnv;
  private readonly logger?: Logger;
  private readonly astroCheckRunner?: (cwd: string, timeoutMs: number) => Promise<void>;
  private readonly commandRunner: SiteRepoCommandRunner;

  constructor(options: SiteRepoOptions) {
    this.repoPath = options.repoPath;
    this.remoteUrl = options.remoteUrl;
    this.baseBranch = options.baseBranch ?? 'main';
    this.getAuthToken = options.getAuthToken;
    this.astroCheckTimeoutMs = options.astroCheckTimeoutMs ?? resolveAstroCheckTimeoutMs();
    this.gitTimeoutMs = options.gitTimeoutMs ?? resolveGitTimeoutMs();
    this.siteDepsTimeoutMs = options.siteDepsTimeoutMs ?? resolveSiteDepsInstallTimeoutMs();
    this.siteDepsCacheDir = options.siteDepsCacheDir ?? resolveSiteDepsCacheDir(options.repoPath);
    this.registryTokenProvider = options.registryTokenProvider;
    this.authEnv = options.authEnv ?? process.env;
    this.logger = options.logger;
    this.astroCheckRunner = options.astroCheckRunner;
    this.commandRunner = options.commandRunner ?? defaultCommandRunner;
  }

  /**
   * Executa **um** comando Git do motor, com timeout e teto de saída.
   *
   * Todo o caminho remoto (`clone`, `fetch`, `ls-remote`, `push`, `push --delete`)
   * e o local (`worktree add`, `add`, `commit`, `rev-parse`) passam por aqui: sem
   * `timeout`, um processo pendurado congela a fila do clone (`withRepoLock`)
   * para sempre. O estouro de tempo vira `GitPushError('TIMEOUT')` — classificado
   * e auditável, nunca um 500 genérico.
   *
   * @param args argv do `git` (sem o binário).
   * @param cwd Diretório de execução; default o clone do site.
   * @param extraEnv Env adicional desta invocação (ex.: `GIT_CONFIG_*` da credencial
   *   remota); **nunca** carrega o token no argv.
   * @returns stdout do comando, sem espaços nas pontas.
   * @throws {GitPushError} `TIMEOUT` quando o processo excede `gitTimeoutMs`.
   * @throws Error original do `git` (stderr) nas demais falhas.
   */
  private async runGit(
    args: string[],
    cwd = this.repoPath,
    extraEnv: Record<string, string> = {},
  ): Promise<string> {
    try {
      const { stdout } = await execFileAsync('git', args, {
        cwd,
        timeout: this.gitTimeoutMs,
        maxBuffer: GIT_MAX_BUFFER_BYTES,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...extraEnv },
      });
      return stdout.trim();
    } catch (error) {
      const timeoutError = toGitTimeoutError(error, args, this.gitTimeoutMs);
      if (!timeoutError) throw error;
      // `detail` é redigido (nenhum `-c <valor>` vaza): vai para audit_logs e alertas.
      this.logger?.warn('site.git.timeout', {
        command: redactedGitCommand(args),
        timeoutMs: this.gitTimeoutMs,
      });
      throw timeoutError;
    }
  }

  /**
   * Como `runGit`, mas injetando o header de autenticação **pelo env** do processo.
   *
   * O token não entra na URL (nada em `.git/config`) nem no argv
   * (`/proc/<pid>/cmdline` é legível por qualquer usuário do host): vai em
   * `GIT_CONFIG_*`, que só o dono do processo lê (achado A2).
   */
  private async runGitRemote(args: string[], cwd = this.repoPath): Promise<string> {
    const token = this.getAuthToken ? await this.getAuthToken() : undefined;
    return this.runGit(args, cwd, buildGitAuthEnv(this.remoteUrl, token));
  }

  private async syncInternal(): Promise<{ headSha: string }> {
    if (!existsSync(join(this.repoPath, '.git'))) {
      mkdirSync(dirname(this.repoPath), { recursive: true });
      // O remoto clonado é a URL limpa: nenhum token é persistido em .git/config.
      await this.runGitRemote(
        ['clone', '--branch', this.baseBranch, this.remoteUrl, this.repoPath],
        dirname(this.repoPath),
      );
    } else {
      await this.runGitRemote(['fetch', this.remoteUrl, this.baseBranch]);
      await this.runGit(['checkout', this.baseBranch]);
      await this.runGit(['reset', '--hard', 'FETCH_HEAD']);
    }

    const headSha = await this.runGit(['rev-parse', 'HEAD']);
    return { headSha };
  }

  async sync(): Promise<{ headSha: string }> {
    return withRepoLock(this.repoPath, () => this.syncInternal());
  }

  /**
   * `true` quando o clone local já existe (`<repoPath>/.git`).
   *
   * Usado para distinguir o estado "nunca sincronizado" (clone ausente) de um
   * acervo legítimo vazio — sem isto, a listagem de conteúdo não teria como
   * dizer se o vazio é "sem itens" ou "sem clone".
   */
  hasClone(): boolean {
    return existsSync(join(this.repoPath, '.git'));
  }

  listContent(type: SiteContentType): SiteContentSummary[] {
    const collectionDir = join(this.repoPath, 'src', 'content', type);
    const extensions = SITE_CONTENT_FORMAT[type] === 'json' ? ['.json'] : ['.mdx', '.md'];
    const files = collectFilesRecursive(collectionDir, extensions);

    const entries: SiteContentSummary[] = [];
    for (const filePath of files) {
      const entryRel = relative(collectionDir, filePath).replace(/\\/g, '/');
      const slug = normalizeContentSlug(entryRel);
      const raw = readFileSync(filePath, 'utf-8');

      let data: Record<string, unknown>;
      if (SITE_CONTENT_FORMAT[type] === 'json') {
        data = JSON.parse(raw) as Record<string, unknown>;
      } else {
        data = parseMdxDocument(raw).data;
      }

      entries.push({
        type,
        slug,
        title: extractTitle(data, slug),
        relativePath: relative(this.repoPath, filePath).replace(/\\/g, '/'),
        data,
      });
    }

    return entries.sort((a, b) => a.slug.localeCompare(b.slug));
  }

  getContent(type: SiteContentType, slug: string): SiteContentEntry | null {
    const summary = this.listContent(type).find((item) => item.slug === slug);
    if (!summary) return null;

    const fullPath = join(this.repoPath, summary.relativePath);
    const raw = readFileSync(fullPath, 'utf-8');
    const bodyMdx = SITE_CONTENT_FORMAT[type] === 'mdx' ? parseMdxDocument(raw).body : '';

    return {
      ...summary,
      bodyMdx,
      raw,
    };
  }

  /**
   * Resolve a credencial do registry npm privado (GitHub Packages), na ordem de
   * precedência definida pelo PM (Fix P0b de 17/12):
   *
   * 1. **`NODE_AUTH_TOKEN` do ambiente** — o **único** caminho suportado: o GitHub
   *    Packages npm aceita apenas **PAT (classic)** com `read:packages` (o `.npmrc` do
   *    site expande `${NODE_AUTH_TOKEN}`).
   * 2. **Token de instalação do GitHub App** (`packages: read`) via `registryTokenProvider`
   *    — mantido como tentativa, mas **o npm/GitHub Packages recusa installation tokens**
   *    (`403 Permission installation not allowed`); quando é essa a credencial, o `npm ci`
   *    falha e a falha é classificada como credencial (`RegistryAuthError` → 503) com o
   *    hint apontando o PAT. O token do App segue válido para a **API do GitHub** (clone/PR).
   * 3. Nem (1) nem (2) → `RegistryAuthError` com mensagem **acionável** (nunca o
   *    "timeout" genérico que mascarava o 401 do npm ci).
   *
   * @returns O token a injetar como `NODE_AUTH_TOKEN` no child.
   * @throws RegistryAuthError quando não há credencial disponível.
   */
  private async resolveRegistryToken(): Promise<string> {
    const fromEnv = this.authEnv.NODE_AUTH_TOKEN?.trim();
    if (fromEnv) return fromEnv;

    if (this.registryTokenProvider) {
      try {
        const token = await this.registryTokenProvider();
        if (token?.trim()) return token;
      } catch (error) {
        throw new RegistryAuthError(error instanceof Error ? error.message : String(error));
      }
    }

    throw new RegistryAuthError();
  }

  /**
   * Converte a falha de um comando do toolchain em `AstroCheckError`, preservando
   * o **tail** da saída real (stdout/stderr) para o `outputSummary` do 422 e
   * marcando o **estágio** (`install`/`check`) e o timeout efetivo.
   */
  private toAstroCheckError(
    error: unknown,
    timeoutMs: number,
    stage: PublishStage,
  ): AstroCheckError {
    const err = error as {
      stdout?: string;
      stderr?: string;
      message?: string;
      killed?: boolean;
    };
    const timedOut = Boolean(err.killed);
    const fallback = timedOut
      ? `Processo (\`${stage}\`) excedeu o timeout de ${timeoutMs}ms e foi encerrado.`
      : (err.message ?? `Erro desconhecido ao executar \`${stage}\`.`);
    return new AstroCheckError(
      formatAstroCheckOutput(err.stdout, err.stderr, fallback),
      timeoutMs,
      stage,
      timedOut,
    );
  }

  /**
   * Extrai o texto cru (stdout+stderr+mensagem) de uma falha de comando — usado para
   * **classificar** a falha (credencial vs conteúdo) sem sofrer o truncamento do
   * `outputSummary`.
   */
  private rawCommandText(error: unknown): string {
    const err = error as { stdout?: string; stderr?: string; message?: string };
    return [err.stdout, err.stderr, err.message]
      .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
      .join('\n');
  }

  /**
   * Garante as dependências do site instaladas numa entrada **persistente e
   * keyed pelo hash do `package-lock.json`**, fora do clone.
   *
   * O `npm ci` é **idempotente**: se a entrada do cache para o lock atual já tem
   * `node_modules` completo (`isSiteDepsInstalled`), ele é **pulado** (cache hit);
   * caso contrário, `npm ci` roda num diretório limpo (`<cache>/<hash>`) — lock
   * mudou → chave nova → clean install, nunca deps obsoletas.
   *
   * Sem deps instaladas, `astro check` cai no prompt interativo
   * `@astrojs/check ... Continue? Yes/No` e, não-TTY, falha (bug de 17/12).
   *
   * `--include=dev` é obrigatório: o container de produção roda com
   * `NODE_ENV=production` e, sem forçar dev deps, o `npm ci` pularia
   * `@astrojs/check`/`typescript` (que são **devDependencies** no site).
   *
   * @returns `{ installed: true, token, nodeModulesDir }` se instalou agora;
   *   `{ installed: false, nodeModulesDir }` se já havia deps (cache). O `token`
   *   (quando instalou) é reusado no env do `npm run check`.
   * @throws RegistryAuthError quando não há credencial **ou** o registry a recusa
   *   (`E401`/`E403`/`Permission installation not allowed` no `npm ci`) — credencial é
   *   configuração de servidor, não erro de conteúdo (→ 503 acionável, não 422).
   */
  private async installSiteDepsIfNeeded(): Promise<{
    installed: boolean;
    token?: string;
    nodeModulesDir: string;
  }> {
    const lockfilePath = join(this.repoPath, 'package-lock.json');
    const lockfile = existsSync(lockfilePath) ? readFileSync(lockfilePath, 'utf-8') : '';
    const key = computeSiteDepsKey(lockfile || 'no-lockfile');
    const cacheEntryDir = join(this.siteDepsCacheDir, key);
    const nodeModulesDir = join(cacheEntryDir, 'node_modules');

    if (isSiteDepsInstalled(cacheEntryDir)) {
      return { installed: false, nodeModulesDir };
    }

    const timeout = this.siteDepsTimeoutMs;
    // A credencial só é obrigatória quando o `npm ci` PRECISA rodar (deps ausentes):
    // o pacote privado `@estudemarxismo/shared` exige `NODE_AUTH_TOKEN` no registry.
    const token = await this.resolveRegistryToken();

    // Materializa package.json/lock (e `.npmrc` do site, que expande
    // `${NODE_AUTH_TOKEN}`) no diretório do cache — `npm ci` lê do cwd. A cópia é
    // barata e mantém o cache independente do clone (que é reescrito a cada sync).
    mkdirSync(cacheEntryDir, { recursive: true });
    copyFileSync(join(this.repoPath, 'package.json'), join(cacheEntryDir, 'package.json'));
    if (lockfile) copyFileSync(lockfilePath, join(cacheEntryDir, 'package-lock.json'));
    const npmrcPath = join(this.repoPath, '.npmrc');
    if (existsSync(npmrcPath)) copyFileSync(npmrcPath, join(cacheEntryDir, '.npmrc'));

    try {
      await this.commandRunner(
        'npm',
        ['ci', '--no-audit', '--no-fund', '--ignore-scripts', '--include=dev', '--prefer-offline'],
        {
          cwd: cacheEntryDir,
          timeout,
          // `npmLogLevel: 'error'` é OBRIGATÓRIO aqui: com `silent` (default do check) o
          // npm não escreve NADA no stderr e não teríamos o `npm error code E401/E403`
          // para classificar a falha de credencial — foi assim que o 403 escapou como
          // 422 de conteúdo no QA round 2 (verificado contra o npm real).
          env: buildPublishCheckEnv(process.env, token, { npmLogLevel: 'error' }),
        },
      );
    } catch (error) {
      const failure = this.toAstroCheckError(error, timeout, 'install');
      // 403/E401 do npm = credencial (ausente/inválida/sem `read:packages`), não
      // conteúdo: classificar como RegistryAuthError → 503 acionável com o hint do PAT,
      // em vez de cair no 422 genérico de install (bug de classificação do QA round 2).
      if (isRegistryAuthFailure(this.rawCommandText(error))) {
        this.logger?.warn('site.deps.install_auth_failed', {
          reason: failure.outputSummary,
          timeoutMs: timeout,
        });
        throw new RegistryAuthError(failure.outputSummary);
      }
      this.logger?.warn('site.deps.install_failed', {
        reason: failure.outputSummary,
        timeoutMs: timeout,
      });
      throw failure;
    }
    return { installed: true, token, nodeModulesDir };
  }

  /**
   * Cria o symlink `worktree/node_modules` → `<cache>/<hash>/node_modules`.
   *
   * O `git worktree add` NÃO traz `node_modules` (é gitignored): as deps vivem na
   * entrada persistente do cache e são expostas ao worktree por link, evitando
   * reinstalar a árvore inteira a cada publish.
   *
   * @returns O caminho do link criado, ou `null` quando já existia.
   */
  private linkNodeModules(nodeModulesDir: string, worktreeDir: string): string | null {
    const linkPath = join(worktreeDir, 'node_modules');
    if (existsSync(linkPath)) return null;
    const type = process.platform === 'win32' ? 'junction' : 'dir';
    symlinkSync(nodeModulesDir, linkPath, type);
    return linkPath;
  }

  /** Remove **apenas o link** criado (`rm` sem seguir o alvo) — o clone não é tocado. */
  private unlinkNodeModules(linkPath: string | null): void {
    if (!linkPath) return;
    try {
      rmSync(linkPath, { force: true });
    } catch {
      // best-effort: o worktree descartável é removido logo depois.
    }
  }

  /**
   * Executa a verificação do site no worktree, com deps reais instaladas na entrada
   * de cache persistente: `npm ci` idempotente (keyed pelo hash do lock) → link de
   * `node_modules` para o worktree → `npm run check` (binário LOCAL, nunca `npx`
   * remoto) em ambiente não-interativo. Lança `AstroCheckError` (com o tail da saída)
   * em qualquer falha. Emite as durações `deps_install` e `astro_check` (`publish.stage`).
   */
  private async runAstroCheckIn(worktreeDir: string): Promise<void> {
    const timeout = this.astroCheckTimeoutMs;
    if (this.astroCheckRunner) {
      return this.astroCheckRunner(worktreeDir, timeout);
    }

    const { token, nodeModulesDir } = await measureStage(
      this.logger,
      'deps_install',
      () => this.installSiteDepsIfNeeded(),
      (result) => ({ installed: result.installed, cached: !result.installed }),
    );
    const linkPath = this.linkNodeModules(nodeModulesDir, worktreeDir);
    try {
      await measureStage(this.logger, 'astro_check', () =>
        this.commandRunner('npm', ['run', 'check'], {
          cwd: worktreeDir,
          timeout,
          env: buildPublishCheckEnv(process.env, token),
        }),
      );
    } catch (error) {
      const failure = this.toAstroCheckError(error, timeout, 'check');
      this.logger?.warn('site.deps.check_failed', {
        reason: failure.outputSummary,
        timeoutMs: timeout,
      });
      throw failure;
    } finally {
      this.unlinkNodeModules(linkPath);
    }
  }

  /**
   * Pré-instala (best-effort) as dependências do site na entrada persistente do cache.
   *
   * Chamado no boot para que o **primeiro publish** não pague o `npm ci` inteiro
   * dentro da requisição HTTP (evita estourar timeouts de proxy). Serializado por
   * `withRepoLock`, como o resto do motor Git. Nunca é fatal para o boot: o
   * chamador trata a falha como `warn` e o publish reinstala sob demanda.
   *
   * @returns `installed: true` quando as deps do site estão prontas após a chamada
   *   (sempre `true` em sucesso) e `credentialExercised` quando o `npm ci` rodou
   *   **agora** — ou seja, quando a credencial do registry foi de fato exercida.
   *   Quando a entrada do cache já existe (cache hit), o `npm ci` é pulado e a
   *   credencial **não** é exercida (o warm é um no-op, não uma prova de que o
   *   registry autentica).
   */
  async ensureRuntimeDeps(): Promise<{ installed: boolean; credentialExercised: boolean }> {
    return withRepoLock(this.repoPath, async () => {
      if (!existsSync(join(this.repoPath, '.git'))) {
        await this.syncInternal();
      }
      const { installed } = await measureStage(
        this.logger,
        'deps_install',
        () => this.installSiteDepsIfNeeded(),
        (result) => ({ installed: result.installed, cached: !result.installed }),
      );
      return { installed: true, credentialExercised: installed };
    });
  }

  async commitAndPushBranch(options: CommitBranchOptions): Promise<{ commitSha: string; branchName: string }> {
    return withRepoLock(this.repoPath, async () => {
      // Instrumentação "Opção A": mede o preparo do commit ponta a ponta (worktree →
      // deps → check → commit → push) e cada estágio individualmente. Sem isso não há
      // prova de ganho do cache de deps.
      const publishStart = performance.now();
      if (!existsSync(join(this.repoPath, '.git'))) {
        await this.syncInternal();
      }

      const worktreeDir = mkdtempSync(join(tmpdir(), 'estudemarxismo-wt-'));
      try {
        await measureStage(this.logger, 'worktree_add', () =>
          this.runGit(['worktree', 'add', '-B', options.branchName, worktreeDir, this.baseBranch]),
        );

        const targetFullPath = join(worktreeDir, options.relativePath);
        mkdirSync(dirname(targetFullPath), { recursive: true });
        writeFileSync(targetFullPath, options.fileContent, 'utf-8');

        // Etapa 0.9 (#44): materializa os assets de mídia no worktree.
        // - Deduplica por caminho de destino: dois assets com o MESMO sha256/ext apontam
        //   para o mesmo arquivo e são copiados uma única vez (idempotente).
        // - Se o arquivo já existe (ex.: já mesclado em `main`), não recopia.
        const pathsToAdd = [options.relativePath];
        const stagedPaths = new Set<string>([options.relativePath]);
        for (const asset of options.assets ?? []) {
          const assetFullPath = join(worktreeDir, asset.relativePath);
          if (!existsSync(assetFullPath)) {
            mkdirSync(dirname(assetFullPath), { recursive: true });
            copyFileSync(asset.sourcePath, assetFullPath);
          }
          if (!stagedPaths.has(asset.relativePath)) {
            stagedPaths.add(asset.relativePath);
            pathsToAdd.push(asset.relativePath);
          }
        }

        if (options.runAstroCheck) {
          await this.runAstroCheckIn(worktreeDir);
        }

        await measureStage(this.logger, 'git_commit', async () => {
          await this.runGit(['add', '--', ...pathsToAdd], worktreeDir);
          // ADR-0014 §8.5/D2-a: autor e committer são a identidade do GitHub App,
          // resolvida aqui dentro (nunca recebida por opção). `authEnv` é `process.env`
          // por default; a injetável só existe para os testes. A decisão A2 (token
          // fora do argv) vale para o `http.extraHeader` — nome/e-mail do bot não são
          // segredo, então seguem no argv via `-c`.
          const identity = botCommitIdentity(this.authEnv.GITHUB_APP_ID);
          await this.runGit(
            [
              '-c',
              `user.name=${identity.name}`,
              '-c',
              `user.email=${identity.email}`,
              'commit',
              '-m',
              options.commitMessage,
            ],
            worktreeDir,
          );
        });

        const commitSha = await this.runGit(['rev-parse', 'HEAD'], worktreeDir);

        // Push autenticado por header HTTP efêmero — o token NUNCA entra na URL
        // nem é persistido em .git/config (Issue #45). O lease é EXPLÍCITO: o SHA
        // atual do branch remoto é lido por `ls-remote` antes do push (bug de 17/12:
        // `--force-with-lease` implícito recusava retry com `stale info`).
        await measureStage(this.logger, 'git_push', () =>
          this.pushBranch(options.branchName, worktreeDir),
        );

        return { commitSha, branchName: options.branchName };
      } finally {
        try {
          await this.runGit(['worktree', 'remove', '--force', worktreeDir]);
        } catch {
          // Fallback se o worktree já tiver sido limpo ou não criado
        }
        rmSync(worktreeDir, { recursive: true, force: true });
        // Duração total do preparo do commit (worktree → deps → check → commit → push).
        logStage(this.logger, 'repo_total', publishStart);
      }
    });
  }

  /**
   * Lê o SHA atual de `refs/heads/<branch>` no remoto (`git ls-remote --heads`).
   *
   * `null` quando a branch ainda **não existe** (→ criação). Falha do `ls-remote` é
   * **fatal** (`GitPushError` `LEASE_UNAVAILABLE`): sem o SHA não há lease explícito
   * seguro, e cair para um `--force-with-lease` implícito é exatamente o bug de 17/12.
   */
  private async readRemoteBranchSha(branchName: string): Promise<string | null> {
    let stdout: string;
    try {
      stdout = await this.runGitRemote(
        ['ls-remote', '--heads', this.remoteUrl, `refs/heads/${branchName}`],
        this.repoPath,
      );
    } catch (error) {
      // Timeout já vem classificado de `runGit`: não rebaixar para LEASE_UNAVAILABLE.
      if (error instanceof GitPushError) throw error;
      throw new GitPushError('LEASE_UNAVAILABLE', this.rawCommandText(error));
    }
    try {
      return parseLsRemoteSha(stdout);
    } catch (error) {
      throw new GitPushError('LEASE_UNAVAILABLE', this.rawCommandText(error));
    }
  }

  /**
   * Push da branch do worktree para o remoto com **lease explícito** (ver
   * `buildPushArgs`). Uma rejeição classificável vira `GitPushError`
   * (`PERMISSION_DENIED`/`BRANCH_CONFLICT`); uma falha desconhecida relança o erro
   * original (o boundary a trata como 500, sem mascará-la de conflito).
   */
  private async pushBranch(branchName: string, cwd: string): Promise<void> {
    const currentRemoteSha = await this.readRemoteBranchSha(branchName);
    try {
      await this.runGitRemote(buildPushArgs(this.remoteUrl, branchName, currentRemoteSha), cwd);
    } catch (error) {
      // Timeout (e qualquer falha já classificada por `runGit`) não é reinterpretado:
      // `classifyGitPushFailure` procura sinais de saída do git e cairia em UNCLASSIFIED.
      if (error instanceof GitPushError) {
        this.logger?.warn('site.publish.push_failed', {
          branch: branchName,
          subcode: error.subcode,
          remoteBranchExisted: currentRemoteSha !== null,
          reason: (error.detail ?? '').slice(0, 500),
        });
        throw error;
      }
      const output = this.rawCommandText(error);
      const subcode = classifyGitPushFailure(output);
      // P2: no GH013 a localização (`path:`) e a URL ficam além dos 500 chars do `reason` —
      // o extrato sanitizado (`arquivo:linha`, sem o token da URL) vai num campo próprio.
      const locations =
        subcode === 'SECRET_SCANNING_BLOCKED' ? extractPushProtectionLocations(output) : [];
      // Log estruturado com o motivo cru do git (sem credenciais: a URL é limpa).
      this.logger?.warn('site.publish.push_failed', {
        branch: branchName,
        subcode: subcode ?? 'UNCLASSIFIED',
        remoteBranchExisted: currentRemoteSha !== null,
        reason: output.slice(0, 500),
        ...(subcode === 'SECRET_SCANNING_BLOCKED' ? { locations } : {}),
      });
      if (subcode) {
        // A URL de bypass fica no fim do stderr do GH013 (além dos 1000 chars do
        // `detail`) — extrai do output completo para não perdê-la no truncamento.
        const bypassUrl =
          subcode === 'SECRET_SCANNING_BLOCKED'
            ? extractPushProtectionBypassUrl(output)
            : null;
        throw new GitPushError(subcode, output.slice(0, 1000), bypassUrl, locations);
      }
      throw error;
    }
  }

  /**
   * Remove a branch remota `editorial/<slug>` (Issue #45). Nunca toca em branches
   * fora do prefixo `editorial/`. Deve ser chamada APENAS quando já houver merge
   * confirmado — o guard de "somente se merged" mora no chamador (webhook/sync-pr).
   */
  async deleteRemoteBranch(branchName: string): Promise<boolean> {
    if (!branchName.startsWith(EDITORIAL_BRANCH_PREFIX)) {
      return false;
    }
    return withRepoLock(this.repoPath, async () => {
      await this.runGitRemote(['push', this.remoteUrl, '--delete', branchName]);
      return true;
    });
  }
}
