/**
 * Stub do cliente GitHub App usado APENAS pelas suítes E2E (Issue #53).
 *
 * Por que existe: o fluxo editorial termina em `POST /api/drafts/:id/publish`,
 * que abre um Pull Request real em `estudemarxismo/site`. Os testes E2E precisam
 * percorrer esse caminho sem credencial real, sem rede e sem tocar o remoto.
 *
 * Como é ligado: variável de ambiente `E2E_MOCK_GITHUB=1` troca o cliente real
 * pelo stub no boot da API (`src/index.ts`). O guard de boot
 * (`config/boot-guard.ts`) RECUSA esse modo com `NODE_ENV=production`, então ele
 * nunca é alcançável fora de dev/E2E.
 *
 * O que continua real no E2E: o motor Git (`SiteRepoService`) — commit/branch são
 * feitos de verdade, mas contra um repositório bare descartável por
 * `SITE_REPO_PATH`/`SITE_REPO_REMOTE`. Somente a metade "GitHub" (token + PR) é
 * simulada aqui.
 */
import type { GitHubPublisherClient, PullRequestResult } from './github-app.js';

/** Primeiro número de PR entregue pelo stub (fora da faixa de PRs reais do repo). */
export const E2E_MOCK_PR_START_NUMBER = 9000;

/** Cliente do stub E2E: além do contrato real, expõe os PRs "abertos". */
export interface E2EMockGitHubClient extends GitHubPublisherClient {
  /** PRs "abertos" pelo stub, em ordem de criação (para asserções). */
  readonly openedPullRequests: ReadonlyArray<PullRequestResult & { title: string; head: string }>;
}

/**
 * Cria o stub de `GitHubPublisherClient` (sem rede) usado nos E2E.
 *
 * @param startNumber Primeiro número de PR; default `E2E_MOCK_PR_START_NUMBER`.
 * @returns Cliente que registra PRs em memória (idempotente por `head`).
 * @example
 * ```ts
 * const mock = createE2EMockGitHubClient();
 * await mock.createPullRequest({ title: 'x', head: 'cms/abc', base: 'main', body: '' });
 * mock.openedPullRequests; // → [{ number: 9000, … }]
 * ```
 */
export function createE2EMockGitHubClient(
  startNumber: number = E2E_MOCK_PR_START_NUMBER,
): E2EMockGitHubClient {
  const opened: Array<PullRequestResult & { title: string; head: string }> = [];
  let nextNumber = startNumber;

  return {
    get openedPullRequests() {
      return opened;
    },

    async getInstallationToken(): Promise<string> {
      return 'e2e-mock-installation-token';
    },

    async createPullRequest(input: {
      title: string;
      head: string;
      base: string;
      body: string;
    }): Promise<PullRequestResult> {
      // Mesmo `head` reabre o mesmo PR — espelha o comportamento idempotente do
      // cliente real (que consulta PRs abertos quando o GitHub responde 422).
      const existing = opened.find((pr) => pr.head === input.head);
      if (existing) {
        return { number: existing.number, url: existing.url, state: existing.state };
      }

      const number = nextNumber++;
      const pr = {
        number,
        url: `https://github.com/estudemarxismo/site/pull/${number}`,
        state: 'open',
        title: input.title,
        head: input.head,
      };
      opened.push(pr);
      return { number: pr.number, url: pr.url, state: pr.state };
    },

    async getPullRequest(prNumber: number): Promise<PullRequestResult> {
      const found = opened.find((pr) => pr.number === prNumber);
      if (!found) {
        throw new Error(`[e2e-mock-github] PR #${prNumber} não foi aberto por este stub.`);
      }
      return { number: found.number, url: found.url, state: found.state, merged: false };
    },

    async closePullRequest(prNumber: number): Promise<PullRequestResult> {
      const found = opened.find((pr) => pr.number === prNumber);
      if (!found) {
        throw new Error(`[e2e-mock-github] PR #${prNumber} não foi aberto por este stub.`);
      }
      // Espelha o efeito do cliente real (`PATCH … { state: 'closed' }`).
      found.state = 'closed';
      return { number: found.number, url: found.url, state: 'closed', merged: false };
    },

    async enableAutoMerge(): Promise<{ enabled: boolean; reason?: string }> {
      // O stub E2E espelha o caminho de sucesso (PR aberto + auto-merge armado).
      return { enabled: true };
    },
  };
}
