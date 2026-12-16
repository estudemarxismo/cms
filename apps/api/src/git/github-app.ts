import { createPrivateKey } from 'node:crypto';
import { importPKCS8, SignJWT } from 'jose';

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
 * Cria o cliente do GitHub App (JWT RS256 → installation token → API de PRs).
 *
 * @param config Credenciais do App, repositório-alvo e injeções (`apiBaseUrl`/`fetchImpl`).
 * @returns `GitHubPublisherClient` com cache de installation token (renova a ~2min de expirar).
 * @throws Error ao gerar token ou operar PR quando a API responde com erro.
 */
export function createGitHubAppClient(config: GitHubAppConfig): GitHubPublisherClient {
  const apiBase = (config.apiBaseUrl ?? 'https://api.github.com').replace(/\/+$/, '');
  const fetchFn = config.fetchImpl ?? fetch;
  let cachedToken: { token: string; expiresAtMs: number } | null = null;

  async function signAppJwt(): Promise<string> {
    const pkcs8Pem = decodePrivateKeyPem(config.privateKeyBase64);
    const privateKey = await importPKCS8(pkcs8Pem, 'RS256');
    const nowSec = Math.floor(Date.now() / 1000);

    return new SignJWT({})
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(config.appId.trim())
      .setIssuedAt(nowSec - 60)
      .setExpirationTime(nowSec + 9 * 60)
      .sign(privateKey);
  }

  async function getInstallationToken(): Promise<string> {
    if (cachedToken && cachedToken.expiresAtMs - Date.now() > 120_000) {
      return cachedToken.token;
    }

    const appJwt = await signAppJwt();
    const res = await fetchFn(
      `${apiBase}/app/installations/${config.installationId.trim()}/access_tokens`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${appJwt}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      },
    );

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`Falha ao gerar token do GitHub App (${res.status}): ${detail}`);
    }

    const data = (await res.json()) as { token: string; expires_at: string };
    cachedToken = {
      token: data.token,
      expiresAtMs: Date.parse(data.expires_at),
    };
    return data.token;
  }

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

    if (res.status === 422) {
      // Se já existir PR aberto para a mesma branch, retorna o PR existente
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
        }[];
        if (list.length > 0) {
          return { number: list[0].number, url: list[0].html_url, state: list[0].state };
        }
      }
    }

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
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

  return {
    getInstallationToken,
    createPullRequest,
    getPullRequest,
  };
}
