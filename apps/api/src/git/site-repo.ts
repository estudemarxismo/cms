import { execFile } from 'node:child_process';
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
import type { Logger } from '../observability/logger.js';

const execFileAsync = promisify(execFile);

/** Timeout padrão do `astro check` (2 min) — sobrescrevível via `ASTRO_CHECK_TIMEOUT_MS`. */
export const DEFAULT_ASTRO_CHECK_TIMEOUT_MS = 120_000;

/**
 * Timeout padrão do `npm ci` no clone do site (10 min) — sobrescrevível via
 * `SITE_DEPS_INSTALL_TIMEOUT_MS`. Generoso de propósito: a primeira instalação
 * (clone limpo) baixa a árvore inteira do site; nas seguintes as deps já estão
 * no clone (cache) e o passo é pulado.
 */
export const DEFAULT_SITE_DEPS_INSTALL_TIMEOUT_MS = 600_000;

/** Prefixo canônico das branches editoriais criadas pelo CMS. */
export const EDITORIAL_BRANCH_PREFIX = 'editorial/';

/** resolve o timeout do `astro check`, ignorando valores inválidos (<= 0 / não numéricos). */
export function resolveAstroCheckTimeoutMs(
  raw: string | undefined = process.env.ASTRO_CHECK_TIMEOUT_MS,
): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0
    ? Math.floor(parsed)
    : DEFAULT_ASTRO_CHECK_TIMEOUT_MS;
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
 * Usado como marcador de cache — evita `npm ci` a cada publish. `@astrojs/check`
 * é o gatilho do prompt interativo, então sua ausência é exatamente o caso que
 * precisa (re)instalar.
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
 * Argumentos globais de autenticação Git SEM embutir o token na URL.
 *
 * A URL do remoto permanece limpa (`https://github.com/...`), então o token
 * nunca é persistido em `.git/config` nem aparece em logs de erro do git
 * (que imprimem a URL). O header HTTP `AUTHORIZATION` é passado por `-c`
 * apenas nesta invocação do processo git.
 */
export function buildGitAuthArgs(remoteUrl: string, token?: string): string[] {
  if (!token || !remoteUrl.startsWith('https://')) {
    return [];
  }
  const basic = Buffer.from(`x-access-token:${token}`, 'utf-8').toString('base64');
  return ['-c', `http.extraHeader=AUTHORIZATION: basic ${basic}`];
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
  /** Timeout do `npm ci` no clone antes do check; default `resolveSiteDepsInstallTimeoutMs()`. */
  siteDepsTimeoutMs?: number;
  /**
   * Provider da credencial do registry npm privado (GitHub Packages) — tipicamente
   * `createPackagesTokenProvider(...)`. Só é consultado quando `NODE_AUTH_TOKEN` não
   * está no ambiente (ver `resolveRegistryToken`). **Atenção:** o GitHub Packages npm
   * não aceita *installation tokens* — este caminho existe como tentativa e, quando
   * exercido, o `npm ci` falha com 403/E401 → classificada como credencial (503 com o
   * hint do PAT). O caminho suportado é `NODE_AUTH_TOKEN` (PAT classic, `read:packages`).
   */
  registryTokenProvider?: () => Promise<string>;
  /** Ambiente de onde ler `NODE_AUTH_TOKEN`; default `process.env` (injetável em testes). */
  authEnv?: NodeJS.ProcessEnv;
  /** Logger estruturado (opcional): distingue install vs check nas falhas. */
  logger?: Logger;
  /** Injeção para testes: substitui a execução real do pipeline de `astro check`. */
  astroCheckRunner?: (cwd: string, timeoutMs: number) => Promise<void>;
  /** Injeção para testes: executor dos comandos `npm`/`astro` do publish. */
  commandRunner?: SiteRepoCommandRunner;
}

/** Parâmetros de `commitAndPushBranch`. */
export interface CommitBranchOptions {
  /** Branch editorial a criar/atualizar (ex.: `editorial/<slug>`). */
  branchName: string;
  /** Caminho do arquivo dentro do site a escrever. */
  relativePath: string;
  /** Conteúdo serializado do arquivo. */
  fileContent: string;
  /** Mensagem de commit. */
  commitMessage: string;
  /** Autor do commit (name). */
  authorName: string;
  /** Autor do commit (email). */
  authorEmail: string;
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
  readonly siteDepsTimeoutMs: number;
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
    this.siteDepsTimeoutMs = options.siteDepsTimeoutMs ?? resolveSiteDepsInstallTimeoutMs();
    this.registryTokenProvider = options.registryTokenProvider;
    this.authEnv = options.authEnv ?? process.env;
    this.logger = options.logger;
    this.astroCheckRunner = options.astroCheckRunner;
    this.commandRunner = options.commandRunner ?? defaultCommandRunner;
  }

  private async runGit(args: string[], cwd = this.repoPath): Promise<string> {
    const { stdout } = await execFileAsync('git', args, {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
    return stdout.trim();
  }

  /** Como `runGit`, mas injetando o header de autenticação (token fora da URL). */
  private async runGitRemote(args: string[], cwd = this.repoPath): Promise<string> {
    const token = this.getAuthToken ? await this.getAuthToken() : undefined;
    const authArgs = buildGitAuthArgs(this.remoteUrl, token);
    return this.runGit([...authArgs, ...args], cwd);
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
   * Garante as dependências do site instaladas em `depsDir` (clone persistente),
   * de forma **idempotente** (pula quando já instalado — cache entre publishes).
   *
   * Sem deps instaladas, `astro check` cai no prompt interativo
   * `@astrojs/check ... Continue? Yes/No` e, não-TTY, falha (bug de 17/12).
   *
   * `--include=dev` é obrigatório: o container de produção roda com
   * `NODE_ENV=production` e, sem forçar dev deps, o `npm ci` pularia
   * `@astrojs/check`/`typescript` (que são **devDependencies** no site).
   *
   * @returns `{ installed: true, token }` se instalou agora; `{ installed: false }`
   *   se já havia deps (cache). O `token` é reusado no env do `npm run check`.
   * @throws RegistryAuthError quando não há credencial **ou** o registry a recusa
   *   (`E401`/`E403`/`Permission installation not allowed` no `npm ci`) — credencial é
   *   configuração de servidor, não erro de conteúdo (→ 503 acionável, não 422).
   */
  private async installSiteDepsIfNeeded(
    depsDir: string,
  ): Promise<{ installed: boolean; token?: string }> {
    if (isSiteDepsInstalled(depsDir)) return { installed: false };
    const timeout = this.siteDepsTimeoutMs;
    // A credencial só é obrigatória quando o `npm ci` PRECISA rodar (deps ausentes):
    // o pacote privado `@estudemarxismo/shared` exige `NODE_AUTH_TOKEN` no registry.
    const token = await this.resolveRegistryToken();
    try {
      await this.commandRunner(
        'npm',
        ['ci', '--no-audit', '--no-fund', '--ignore-scripts', '--include=dev', '--prefer-offline'],
        {
          cwd: depsDir,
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
    return { installed: true, token };
  }

  /**
   * Cria o symlink `worktree/node_modules` → `depsDir/node_modules`.
   *
   * O `git worktree add` NÃO traz `node_modules` (é gitignored): as deps vivem no
   * clone persistente e são expostas ao worktree por link, evitando reinstalar a
   * árvore inteira a cada publish.
   *
   * @returns O caminho do link criado, ou `null` quando já existia.
   */
  private linkNodeModulesInto(depsDir: string, worktreeDir: string): string | null {
    const linkPath = join(worktreeDir, 'node_modules');
    if (existsSync(linkPath)) return null;
    const type = process.platform === 'win32' ? 'junction' : 'dir';
    symlinkSync(join(depsDir, 'node_modules'), linkPath, type);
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
   * Executa a verificação do site no worktree, com deps reais instaladas no clone:
   * `npm ci` idempotente no clone → link de `node_modules` para o worktree →
   * `npm run check` (binário LOCAL, nunca `npx` remoto) em ambiente não-interativo.
   * Lança `AstroCheckError` (com o tail da saída) em qualquer falha.
   */
  private async runAstroCheckIn(worktreeDir: string): Promise<void> {
    const timeout = this.astroCheckTimeoutMs;
    if (this.astroCheckRunner) {
      return this.astroCheckRunner(worktreeDir, timeout);
    }

    const { token } = await this.installSiteDepsIfNeeded(this.repoPath);
    const linkPath = this.linkNodeModulesInto(this.repoPath, worktreeDir);
    try {
      await this.commandRunner('npm', ['run', 'check'], {
        cwd: worktreeDir,
        timeout,
        env: buildPublishCheckEnv(process.env, token),
      });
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
   * Pré-instala (best-effort) as dependências do site no clone persistente.
   *
   * Chamado no boot para que o **primeiro publish** não pague o `npm ci` inteiro
   * dentro da requisição HTTP (evita estourar timeouts de proxy). Serializado por
   * `withRepoLock`, como o resto do motor Git. Nunca é fatal para o boot: o
   * chamador trata a falha como `warn` e o publish reinstala sob demanda.
   *
   * @returns `installed: true` quando as deps do site estão prontas no clone após a
   *   chamada (sempre `true` em sucesso) e `credentialExercised` quando o `npm ci`
   *   rodou **agora** — ou seja, quando a credencial do registry foi de fato exercida.
   *   Quando as deps já existem (cache), o `npm ci` é pulado e a credencial **não** é
   *   exercida (o warm é um no-op, não uma prova de que o registry autentica).
   */
  async ensureRuntimeDeps(): Promise<{ installed: boolean; credentialExercised: boolean }> {
    return withRepoLock(this.repoPath, async () => {
      if (!existsSync(join(this.repoPath, '.git'))) {
        await this.syncInternal();
      }
      const { installed } = await this.installSiteDepsIfNeeded(this.repoPath);
      return { installed: true, credentialExercised: installed };
    });
  }

  async commitAndPushBranch(options: CommitBranchOptions): Promise<{ commitSha: string; branchName: string }> {
    return withRepoLock(this.repoPath, async () => {
      if (!existsSync(join(this.repoPath, '.git'))) {
        await this.syncInternal();
      }

      const worktreeDir = mkdtempSync(join(tmpdir(), 'estudemarxismo-wt-'));
      try {
        await this.runGit(['worktree', 'add', '-B', options.branchName, worktreeDir, this.baseBranch]);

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

        await this.runGit(['add', '--', ...pathsToAdd], worktreeDir);
        await this.runGit(
          [
            '-c',
            `user.name=${options.authorName}`,
            '-c',
            `user.email=${options.authorEmail}`,
            'commit',
            '-m',
            options.commitMessage,
          ],
          worktreeDir,
        );

        const commitSha = await this.runGit(['rev-parse', 'HEAD'], worktreeDir);

        // Push autenticado por header HTTP efêmero — o token NUNCA entra na URL
        // nem é persistido em .git/config (Issue #45).
        await this.runGitRemote(
          ['push', '--force-with-lease', this.remoteUrl, `HEAD:refs/heads/${options.branchName}`],
          worktreeDir,
        );

        return { commitSha, branchName: options.branchName };
      } finally {
        try {
          await this.runGit(['worktree', 'remove', '--force', worktreeDir]);
        } catch {
          // Fallback se o worktree já tiver sido limpo ou não criado
        }
        rmSync(worktreeDir, { recursive: true, force: true });
      }
    });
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
