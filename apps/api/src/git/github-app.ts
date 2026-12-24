import { createPrivateKey } from 'node:crypto';
import { importPKCS8, SignJWT } from 'jose';
import { parsePushProtectionApiBody } from './push-protection.js';

/** Resultado de uma operação de Pull Request na API do GitHub. */
export interface PullRequestResult {
  /** Número do PR no repositório. */
  number: number;
  /** URL (`html_url`) do PR. */
  url: string;
  /** Estado (`open`/`closed`). */
  state: string;
  /** Presente em consultas: se já foi mergeado. */
  merged?: boolean;
}

/**
 * Bloqueio de **secret scanning push protection** devolvido pela API do GitHub
 * (`secret_scanning` no corpo de um 409/422 — ex.: endpoints de commit/conteúdo).
 *
 * Distinto de uma falha genérica de API: o publish o traduz para
 * **422 `PUBLISH_SECRET_SCANNING_BLOCKED`** com a instrução acionável e a URL de
 * bypass (quando o corpo a traz). O caminho normal do CMS empurra a branch por
 * `git push` (ver `GitPushError` `SECRET_SCANNING_BLOCKED`); esta classe cobre o
 * contrato de resposta da API.
 */
export class SecretScanningBlockedError extends Error {
  /** Status HTTP devolvido pelo GitHub (409 ou 422). */
  readonly status: number;
  /** URL de bypass, quando o corpo a traz; `null` caso contrário. */
  readonly bypassUrl: string | null;
  /** Ids de `bypass_placeholders` (criam o bypass via API), quando presentes. */
  readonly placeholderIds: string[];
  /** Corpo cru (truncado) para log/auditoria — nunca vai para a resposta. */
  readonly detail?: string;

  /**
   * @param info.status Status HTTP da resposta do GitHub.
   * @param info.bypassUrl URL de bypass encontrada no corpo, se houver.
   * @param info.placeholderIds Ids de placeholder de bypass, se houver.
   * @param info.detail Corpo cru (truncado) para log/auditoria.
   * @example
   * ```ts
   * new SecretScanningBlockedError({ status: 422, bypassUrl: null, placeholderIds: ['p1'] });
   * ```
   */
  constructor(info: {
    status: number;
    bypassUrl?: string | null;
    placeholderIds?: string[];
    detail?: string;
  }) {
    super('O GitHub bloqueou a escrita na API por secret scanning push protection.');
    this.name = 'SecretScanningBlockedError';
    this.status = info.status;
    this.bypassUrl = info.bypassUrl ?? null;
    this.placeholderIds = info.placeholderIds ?? [];
    this.detail = info.detail;
  }
}

/** Contrato do cliente GitHub (mínimo necessário ao fluxo editorial). */
export interface GitHubPublisherClient {
  /** Devolve um installation token válido (com cache até perto de expirar). */
  getInstallationToken(): Promise<string>;
  /** Abre (ou reutiliza) um PR para a branch `head`. */
  createPullRequest(input: {
    title: string;
    head: string;
    base: string;
    body: string;
  }): Promise<PullRequestResult>;
  /** Consulta o PR pelo número. */
  getPullRequest(prNumber: number): Promise<PullRequestResult>;
  /**
   * Fecha o PR **sem** mesclar (`state: 'closed'`).
   *
   * Usado pela **compensação** do publish abortado por staleness (Errata 2 do
   * ADR-0010): o push/PR já ocorreram quando o CAS é reavaliado dentro da
   * transação final e detecta uma edição concorrente, então o par branch/PR
   * precisa ser desfeito para não deixar conteúdo velho publicável.
   */
  closePullRequest(prNumber: number): Promise<PullRequestResult>;
}

/** Configuração do GitHub App (credenciais + repositório-alvo). */
export interface GitHubAppConfig {
  /** `GITHUB_APP_ID`. */
  appId: string;
  /** `GITHUB_APP_INSTALLATION_ID`. */
  installationId: string;
  /** Chave privada do App (PEM ou base64 de PEM). */
  privateKeyBase64: string;
  /** Org dona do repositório-alvo. */
  owner: string;
  /** Nome do repositório-alvo (ex.: `site`). */
  repo: string;
  /** Base da API do GitHub (default: `https://api.github.com`). */
  apiBaseUrl?: string;
  /** `fetch` injetável para testes. */
  fetchImpl?: typeof fetch;
}

function decodePrivateKeyPem(base64OrPem: string): string {
  const trimmed = base64OrPem.trim();
  const decoded = trimmed.includes('BEGIN ')
    ? trimmed
    : Buffer.from(trimmed, 'base64').toString('utf-8');

  // Converte PKCS#1 (RSA PRIVATE KEY do GitHub) para PKCS#8 aceito por jose.importPKCS8
  const keyObj = createPrivateKey(decoded);
  return keyObj.export({ type: 'pkcs8', format: 'pem' }).toString();
}

/**
 * Assina o JWT RS256 do App (validade ~9 min, com 60s de folga no `iat`) — base
 * para trocar por um *installation token* em `/app/installations/:id/access_tokens`.
 */
async function signAppJwt(config: {
  appId: string;
  privateKeyBase64: string;
  now: () => number;
}): Promise<string> {
  const pkcs8Pem = decodePrivateKeyPem(config.privateKeyBase64);
  const privateKey = await importPKCS8(pkcs8Pem, 'RS256');
  const nowSec = Math.floor(config.now() / 1000);

  return new SignJWT({})
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(config.appId.trim())
    .setIssuedAt(nowSec - 60)
    .setExpirationTime(nowSec + 9 * 60)
    .sign(privateKey);
}

/** Opções da fonte de installation token (compartilhada entre publicador e registry). */
interface InstallationTokenSourceOptions {
  appId: string;
  installationId: string;
  privateKeyBase64: string;
  apiBaseUrl: string;
  fetchImpl: typeof fetch;
  /** Relógio injetável (default `Date.now`) — testes determinísticos. */
  now: () => number;
  /** Permissões a restringir no token; ausente → todas as concedidas ao App. */
  permissions?: Record<string, string>;
  /** Antecedência mínima para renovar antes de `expires_at` (ms). */
  refreshMarginMs: number;
}

/**
 * Cria a fonte de *installation token* do GitHub App, com **cache em memória**:
 * reusa o token enquanto faltar mais que `refreshMarginMs` para `expires_at`,
 * renovando (novo JWT → novo token) só quando ele está perto de expirar.
 *
 * @throws Error quando a API do GitHub recusa o token (ex.: 422 por falta da
 *   permissão pedida) — a mensagem preserva o status e o detalhe devolvido.
 */
function createInstallationTokenSource(
  options: InstallationTokenSourceOptions,
): () => Promise<string> {
  let cachedToken: { token: string; expiresAtMs: number } | null = null;

  return async function getInstallationToken(): Promise<string> {
    const nowMs = options.now();
    if (cachedToken && cachedToken.expiresAtMs - nowMs > options.refreshMarginMs) {
      return cachedToken.token;
    }

    const appJwt = await signAppJwt({
      appId: options.appId,
      privateKeyBase64: options.privateKeyBase64,
      now: options.now,
    });
    const res = await options.fetchImpl(
      `${options.apiBaseUrl}/app/installations/${options.installationId.trim()}/access_tokens`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${appJwt}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        // `permissions` ausente → o token herda TODAS as permissões do App; quando
        // pedimos um subconjunto (`packages: read`), o GitHub valida a concessão.
        ...(options.permissions
          ? { body: JSON.stringify({ permissions: options.permissions }) }
          : {}),
      },
    );

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Falha ao gerar token do GitHub App (${res.status}): ${detail}`);
    }

    const data = (await res.json()) as { token: string; expires_at: string };
    const parsedExpiryMs = Date.parse(data.expires_at);
    cachedToken = {
      token: data.token,
      // `expires_at` em formato inesperado (`NaN`) desligaria o cache por completo —
      // `NaN - now > margin` é sempre falso e cada publish minaria um token novo
      // (latência + rate limit). Cai no TTL de reserva (50 min; o GitHub emite ~1 h).
      expiresAtMs: Number.isFinite(parsedExpiryMs)
        ? parsedExpiryMs
        : options.now() + INSTALLATION_TOKEN_FALLBACK_TTL_MS,
    };
    return data.token;
  };
}

/** Antecedência de renovação do token do publicador (2 min antes de expirar). */
const PUBLISHER_TOKEN_REFRESH_MARGIN_MS = 120_000;

/**
 * TTL de reserva do *installation token* quando `expires_at` vem num formato
 * inesperado — 50 min (o GitHub emite tokens de ~1 h).
 */
const INSTALLATION_TOKEN_FALLBACK_TTL_MS = 50 * 60 * 1000;

/**
 * Permissões mínimas do token do publicador (achado A3): o token serve para
 * **ler/escrever o conteúdo do site e abrir/fechar PRs** — nada além disso.
 * Declarar o subconjunto impede que o token herde, hoje ou amanhã, qualquer
 * permissão extra concedida ao App (o GitHub valida a concessão no *mint*).
 */
const PUBLISHER_TOKEN_PERMISSIONS: Record<string, string> = {
  contents: 'write',
  pull_requests: 'write',
};

/**
 * Cria o cliente do GitHub App (JWT RS256 → installation token → API de PRs).
 *
 * @param config Credenciais do App, repositório-alvo e injeções (`apiBaseUrl`/`fetchImpl`).
 * @returns `GitHubPublisherClient` com cache de installation token (renova a ~2min de expirar).
 * @throws Error ao gerar token ou operar PR quando a API responde com erro.
 */
export function createGitHubAppClient(config: GitHubAppConfig): GitHubPublisherClient {
  const apiBase = (config.apiBaseUrl ?? 'https://api.github.com').replace(/\/+$/, '');
  const fetchFn = config.fetchImpl ?? fetch;
  const getInstallationToken = createInstallationTokenSource({
    appId: config.appId,
    installationId: config.installationId,
    privateKeyBase64: config.privateKeyBase64,
    apiBaseUrl: apiBase,
    fetchImpl: fetchFn,
    now: () => Date.now(),
    permissions: PUBLISHER_TOKEN_PERMISSIONS,
    refreshMarginMs: PUBLISHER_TOKEN_REFRESH_MARGIN_MS,
  });

  async function createPullRequest(input: {
    title: string;
    head: string;
    base: string;
    body: string;
  }): Promise<PullRequestResult> {
    const token = await getInstallationToken();
    const res = await fetchFn(`${apiBase}/repos/${config.owner}/${config.repo}/pulls`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify(input),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      // Push protection pode vir como 409/422 com `secret_scanning` no corpo
      // (contrato dos endpoints de commit/conteúdo da API): erro tipado, nunca o
      // 422 genérico com o JSON cru dentro da mensagem.
      const blocked = parsePushProtectionApiBody(res.status, detail);
      if (blocked) {
        throw new SecretScanningBlockedError({
          status: res.status,
          bypassUrl: blocked.bypassUrl,
          placeholderIds: blocked.placeholderIds,
          detail: detail.slice(0, 1000),
        });
      }
      if (res.status === 422) {
        // 422 pode ser "já existe PR para esta branch" — ou qualquer outra recusa da
        // API (ex.: validação). Só reusar um PR cujo `head.ref`/`base.ref` confiram
        // com o pedido: devolver `list[0]` de outra branch/base mascararia o erro real.
        const listRes = await fetchFn(
          `${apiBase}/repos/${config.owner}/${config.repo}/pulls?state=open&head=${encodeURIComponent(`${config.owner}:${input.head}`)}`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: 'application/vnd.github+json',
              'X-GitHub-Api-Version': '2022-11-28',
            },
          },
        );
        if (listRes.ok) {
          const list = (await listRes.json()) as {
            number: number;
            html_url: string;
            state: string;
            head?: { ref?: string };
            base?: { ref?: string };
          }[];
          const existing = list.find(
            (pr) => pr.head?.ref === input.head && pr.base?.ref === input.base,
          );
          if (existing) {
            return {
              number: existing.number,
              url: existing.html_url,
              state: existing.state,
            };
          }
        }
      }
      throw new Error(`Falha ao abrir Pull Request no GitHub (${res.status}): ${detail}`);
    }

    const pr = (await res.json()) as { number: number; html_url: string; state: string };
    return {
      number: pr.number,
      url: pr.html_url,
      state: pr.state,
    };
  }

  async function getPullRequest(prNumber: number): Promise<PullRequestResult> {
    const token = await getInstallationToken();
    const res = await fetchFn(
      `${apiBase}/repos/${config.owner}/${config.repo}/pulls/${prNumber}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      },
    );

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Falha ao consultar PR #${prNumber} (${res.status}): ${detail}`);
    }

    const pr = (await res.json()) as {
      number: number;
      html_url: string;
      state: string;
      merged?: boolean;
    };
    return {
      number: pr.number,
      url: pr.html_url,
      state: pr.state,
      merged: Boolean(pr.merged),
    };
  }

  async function closePullRequest(prNumber: number): Promise<PullRequestResult> {
    const token = await getInstallationToken();
    const res = await fetchFn(`${apiBase}/repos/${config.owner}/${config.repo}/pulls/${prNumber}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ state: 'closed' }),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Falha ao fechar PR #${prNumber} (${res.status}): ${detail}`);
    }

    const pr = (await res.json()) as {
      number: number;
      html_url: string;
      state: string;
      merged?: boolean;
    };
    return {
      number: pr.number,
      url: pr.html_url,
      state: pr.state,
      merged: Boolean(pr.merged),
    };
  }

  return {
    getInstallationToken,
    createPullRequest,
    getPullRequest,
    closePullRequest,
  };
}

/** Opções do provider de token para o registry npm privado (GitHub Packages). */
export interface PackagesTokenProviderOptions {
  /** `GITHUB_APP_ID`. */
  appId: string;
  /** `GITHUB_APP_INSTALLATION_ID`. */
  installationId: string;
  /** Chave privada do App (PEM ou base64 de PEM). */
  privateKeyBase64: string;
  /** Base da API do GitHub (default: `https://api.github.com`). */
  apiBaseUrl?: string;
  /** `fetch` injetável para testes. */
  fetchImpl?: typeof fetch;
  /** Antecedência de renovação antes de `expires_at` (default 5 min). */
  refreshMarginMs?: number;
  /** Relógio injetável (default `Date.now`) — testes determinísticos. */
  now?: () => number;
}

/** Antecedência padrão antes de `expires_at` para renovar o token do registry. */
export const DEFAULT_PACKAGES_TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000;

/**
 * Cria um *provider* de credencial para o **registry npm privado** (GitHub Packages).
 *
 * Minta um *installation token* do App **restrito a `packages: read`** (menor
 * privilégio — não usa as demais permissões do App) e o mantém em **cache em
 * memória** até ~5 min antes de `expires_at`.
 *
 * ⚠️ **O npm/GitHub Packages NÃO autentica *installation tokens*.** O mint responde
 * `201`, mas o `npm ci` recusa com `403 ... Permission installation not allowed to Read
 * organization package` — o GitHub Packages só aceita **PAT (classic)** com
 * `read:packages`. Ou seja: conceder *Packages: Read-only* ao App **não** desbloqueia o
 * registry npm. Esta função existe para uso na **API do GitHub** (menor privilégio) e
 * como tentativa no `npm ci`; quando o registry a recusa, a falha é classificada como
 * credencial (`RegistryAuthError` → **503 `PUBLISH_REGISTRY_AUTH_MISSING`**) com o hint
 * apontando o PAT (ver `docs/arquitetura-cms.md`).
 *
 * @param options Credenciais do App, base da API e injetáveis (`fetchImpl`/`now`).
 * @returns Função assíncrona que devolve o token (do cache quando ainda válido).
 * @throws Error quando a API recusa o token (ex.: 422 por falta da permissão `packages: read`).
 */
export function createPackagesTokenProvider(
  options: PackagesTokenProviderOptions,
): () => Promise<string> {
  return createInstallationTokenSource({
    appId: options.appId,
    installationId: options.installationId,
    privateKeyBase64: options.privateKeyBase64,
    apiBaseUrl: (options.apiBaseUrl ?? 'https://api.github.com').replace(/\/+$/, ''),
    fetchImpl: options.fetchImpl ?? fetch,
    now: options.now ?? (() => Date.now()),
    permissions: { packages: 'read' },
    refreshMarginMs: options.refreshMarginMs ?? DEFAULT_PACKAGES_TOKEN_REFRESH_MARGIN_MS,
  });
}
