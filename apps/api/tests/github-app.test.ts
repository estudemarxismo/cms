import { generateKeyPairSync } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGitHubAppClient } from '../src/git/github-app.js';

/**
 * Endurecimento do cliente do GitHub App (achados A3/A8/A9 do retro-review de
 * 20/12 — `docs/reviews/publicacao-via-pr-review.md`):
 *
 * - **A3** o *mint* do publicador pede o subconjunto mínimo de permissões
 *   (`contents: write`, `pull_requests: write`) em vez de herdar tudo do App;
 * - **A8** o fallback de 422 só devolve um PR cujo `head.ref`/`base.ref`
 *   conferem com o pedido (um 422 por outro motivo não pode ser mascarado por
 *   um PR qualquer aberto na mesma branch);
 * - **A9** `expires_at` num formato inesperado cai em TTL default (50 min) e
 *   **não** desliga o cache (hoje `NaN` faz todo publish minar token novo).
 */

const OWNER = 'estudemarxismo';
const REPO = 'site';

/** Chave RSA descartável (2048 bits) em PEM PKCS#1 — só para exercitar o JWT do App. */
function ephemeralRsaPem(): string {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
}

interface RecordedRequest {
  url: string;
  method: string;
  body?: unknown;
}

/**
 * `fetch` falso que registra cada requisição e delega a resposta a `handler`.
 *
 * @param handler Resposta a devolver para a requisição (já normalizada).
 * @returns `impl` (para injetar no cliente) e `calls` (requisições na ordem).
 * @example
 * ```ts
 * const { impl, calls } = createFetch(() => new Response('{}', { status: 201 }));
 * ```
 */
function createFetch(handler: (request: RecordedRequest) => Response) {
  const calls: RecordedRequest[] = [];
  const impl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const request: RecordedRequest = {
      url: String(input),
      method: init?.method ?? 'GET',
      ...(typeof init?.body === 'string' ? { body: JSON.parse(init.body) as unknown } : {}),
    };
    calls.push(request);
    return handler(request);
  });
  return { impl: impl as unknown as typeof fetch, calls };
}

/** Resposta 201 do endpoint de *installation token*. */
function tokenResponse(token: string, expiresAt: string): Response {
  return new Response(JSON.stringify({ token, expires_at: expiresAt }), { status: 201 });
}

/** Cria o cliente do publicador com a chave efêmera e o `fetch` injetado. */
function createClient(fetchImpl: typeof fetch) {
  return createGitHubAppClient({
    appId: '12345',
    installationId: '67890',
    privateKeyBase64: ephemeralRsaPem(),
    owner: OWNER,
    repo: REPO,
    fetchImpl,
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('A3 — mint do publicador com permissões mínimas', () => {
  it('pede exatamente contents:write + pull_requests:write (não herda o App)', async () => {
    const { impl, calls } = createFetch(() =>
      tokenResponse('ghs_publisher', new Date(Date.now() + 3_600_000).toISOString()),
    );
    const client = createClient(impl);

    await expect(client.getInstallationToken()).resolves.toBe('ghs_publisher');

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`https://api.github.com/app/installations/67890/access_tokens`);
    expect(calls[0]?.method).toBe('POST');
    // `toEqual` exato de propósito: permissão a mais no body quebra o teste.
    expect(calls[0]?.body).toEqual({
      permissions: { contents: 'write', pull_requests: 'write' },
    });
  });
});

describe('A9 — cache do installation token resiste a expires_at inválido', () => {
  it('expires_at em formato inesperado cai em TTL default (50 min) e continua cacheando', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-20T12:00:00Z'));

    let minted = 0;
    const { impl, calls } = createFetch(() => {
      minted += 1;
      return tokenResponse(`ghs_${minted}`, '20-12-2026 12:00 (formato inesperado)');
    });
    const client = createClient(impl);

    const first = await client.getInstallationToken();
    expect(first).toBe('ghs_1');

    // 47 min depois: dentro do TTL default (50 min) menos a margem de 2 min.
    vi.advanceTimersByTime(47 * 60_000);
    await expect(client.getInstallationToken()).resolves.toBe('ghs_1');
    expect(calls).toHaveLength(1);

    // 49 min: já entrou na margem de renovação → novo mint.
    vi.advanceTimersByTime(2 * 60_000);
    await expect(client.getInstallationToken()).resolves.toBe('ghs_2');
    expect(calls).toHaveLength(2);
  });

  it('com expires_at válido o cache segue o timestamp do GitHub (controle)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-20T12:00:00Z'));

    let minted = 0;
    const { impl, calls } = createFetch(() => {
      minted += 1;
      return tokenResponse(
        `ghs_${minted}`,
        new Date(Date.parse('2026-12-20T12:00:00Z') + 3_600_000).toISOString(),
      );
    });
    const client = createClient(impl);

    await expect(client.getInstallationToken()).resolves.toBe('ghs_1');
    vi.advanceTimersByTime(10 * 60_000);
    await expect(client.getInstallationToken()).resolves.toBe('ghs_1');
    expect(calls).toHaveLength(1);

    vi.advanceTimersByTime(49 * 60_000); // 59 min → falta 1 min: dentro da margem de 2 min
    await expect(client.getInstallationToken()).resolves.toBe('ghs_2');
    expect(calls).toHaveLength(2);
  });
});

describe('A8 — fallback de 422 confere head/base do PR devolvido', () => {
  /**
   * `fetch` falso do fluxo de PR: o *mint* do token sempre responde 201 (o POST
   * de PR também é POST — distinguir pela URL evita um 422 falso no mint) e o
   * POST de PR responde 422; a lista (`GET ?head=`) vem do cenário.
   */
  function createPullRequestScenario(list: unknown[]) {
    return createFetch((request) => {
      if (request.url.endsWith('/access_tokens')) {
        return tokenResponse('ghs_scenario', new Date(Date.now() + 3_600_000).toISOString());
      }
      if (request.method === 'POST') return new Response('Validation Failed', { status: 422 });
      return new Response(JSON.stringify(list), { status: 200 });
    });
  }

  const input = {
    title: '[CMS] glossario: Teste',
    head: 'editorial/glossario-teste',
    base: 'main',
    body: 'Teste',
  };

  it('recusa PR com head.ref diferente do pedido (mantém o erro 422 original)', async () => {
    const { impl, calls } = createPullRequestScenario([
      {
        number: 7,
        html_url: `https://github.com/${OWNER}/${REPO}/pull/7`,
        state: 'open',
        head: { ref: 'editorial/outro-texto' },
        base: { ref: 'main' },
      },
    ]);
    const client = createClient(impl);

    await expect(client.createPullRequest(input)).rejects.toThrow(/422/);

    expect(calls).toHaveLength(3);
    expect(calls[2]?.url).toContain(`head=${encodeURIComponent(`${OWNER}:editorial/glossario-teste`)}`);
  });

  it('devolve o PR que confere head E base, ignorando um anterior com a mesma branch', async () => {
    const { impl } = createPullRequestScenario([
      {
        number: 8,
        html_url: `https://github.com/${OWNER}/${REPO}/pull/8`,
        state: 'open',
        head: { ref: 'editorial/glossario-teste' },
        base: { ref: 'develop' },
      },
      {
        number: 9,
        html_url: `https://github.com/${OWNER}/${REPO}/pull/9`,
        state: 'open',
        head: { ref: 'editorial/glossario-teste' },
        base: { ref: 'main' },
      },
    ]);
    const client = createClient(impl);

    await expect(client.createPullRequest(input)).resolves.toEqual({
      number: 9,
      url: `https://github.com/${OWNER}/${REPO}/pull/9`,
      state: 'open',
    });
  });

  it('sem PR correspondente e lista vazia o erro 422 continua sendo o erro', async () => {
    const { impl } = createPullRequestScenario([]);
    const client = createClient(impl);

    await expect(client.createPullRequest(input)).rejects.toThrow(/422/);
  });
});

describe('site#107 — enableAutoMerge (auto-merge squash do PR de conteúdo)', () => {
  const PR_URL = `https://api.github.com/repos/${OWNER}/${REPO}/pulls/42`;
  const PR_NODE_ID = 'PR_kwDOEstudeMarxismo42';
  const GRAPHQL_URL = 'https://api.github.com/graphql';

  /** Cenário do auto-merge: token 201 → GET do PR (`node_id`) → POST /graphql. */
  function createAutoMergeScenario(
    overrides: {
      pr?: () => Response;
      graphql?: () => Response;
    } = {},
  ) {
    return createFetch((request) => {
      if (request.url.endsWith('/access_tokens')) {
        return tokenResponse('ghs_auto_merge', new Date(Date.now() + 3_600_000).toISOString());
      }
      if (request.url === PR_URL) {
        return overrides.pr
          ? overrides.pr()
          : new Response(JSON.stringify({ number: 42, node_id: PR_NODE_ID }), { status: 200 });
      }
      if (request.url === GRAPHQL_URL) {
        return overrides.graphql
          ? overrides.graphql()
          : new Response(
              JSON.stringify({
                data: {
                  enablePullRequestAutoMerge: {
                    pullRequest: {
                      number: 42,
                      autoMergeRequest: { enabledAt: '2026-12-25T18:00:00Z' },
                    },
                  },
                },
              }),
              { status: 200 },
            );
      }
      throw new Error(`requisição inesperada no cenário: ${request.method} ${request.url}`);
    });
  }

  it('arma o auto-merge: GET do PR (node_id) → POST /graphql com a mutation e mergeMethod SQUASH', async () => {
    const { impl, calls } = createAutoMergeScenario();
    const client = createClient(impl);

    await expect(client.enableAutoMerge(42, 'SQUASH')).resolves.toEqual({ enabled: true });

    const prIndex = calls.findIndex((call) => call.url === PR_URL);
    expect(prIndex).toBeGreaterThanOrEqual(0);
    expect(calls[prIndex]?.method).toBe('GET');
    const graphIndex = calls.findIndex((call) => call.url === GRAPHQL_URL);
    expect(graphIndex).toBeGreaterThan(prIndex);
    expect(calls[graphIndex]?.method).toBe('POST');

    const body = calls[graphIndex]?.body as { query: string; variables: Record<string, unknown> };
    expect(body.query).toContain(
      'mutation EnableAutoMerge($pullRequestId: ID!, $mergeMethod: PullRequestMergeMethod!)',
    );
    expect(body.query).toContain(
      'enablePullRequestAutoMerge(input: {pullRequestId: $pullRequestId, mergeMethod: $mergeMethod})',
    );
    expect(body.query).toContain('autoMergeRequest { enabledAt }');
    // `toEqual` exato: variável a mais (ou pullRequestId errado) quebra o teste.
    expect(body.variables).toEqual({ pullRequestId: PR_NODE_ID, mergeMethod: 'SQUASH' });
  });

  it('sem mergeMethod explícito o default é SQUASH', async () => {
    const { impl, calls } = createAutoMergeScenario();
    const client = createClient(impl);

    await expect(client.enableAutoMerge(42)).resolves.toEqual({ enabled: true });

    const body = calls.find((call) => call.url === GRAPHQL_URL)?.body as {
      variables: Record<string, unknown>;
    };
    expect(body.variables.mergeMethod).toBe('SQUASH');
  });

  it('GraphQL 200 com errors[] → { enabled: false, reason } sem lançar e sem token no reason', async () => {
    const { impl } = createAutoMergeScenario({
      graphql: () =>
        new Response(
          JSON.stringify({
            data: { enablePullRequestAutoMerge: null },
            errors: [{ type: 'UNPROCESSABLE', message: 'Pull request is not mergeable' }],
          }),
          { status: 200 },
        ),
    });
    const client = createClient(impl);

    const result = await client.enableAutoMerge(42);

    expect(result.enabled).toBe(false);
    expect(result.reason).toContain('Pull request is not mergeable');
    expect(result.reason).not.toContain('ghs_auto_merge');
  });

  it('GraphQL HTTP 5xx → { enabled: false, reason } sem lançar', async () => {
    const { impl } = createAutoMergeScenario({
      graphql: () => new Response('upstream error', { status: 502 }),
    });
    const client = createClient(impl);

    const result = await client.enableAutoMerge(42);

    expect(result.enabled).toBe(false);
    expect(result.reason).toContain('502');
  });

  it('GraphQL 200 sem data.enablePullRequestAutoMerge → { enabled: false, reason }', async () => {
    const { impl } = createAutoMergeScenario({
      graphql: () =>
        new Response(JSON.stringify({ data: { enablePullRequestAutoMerge: null } }), {
          status: 200,
        }),
    });
    const client = createClient(impl);

    const result = await client.enableAutoMerge(42);

    expect(result.enabled).toBe(false);
    expect(result.reason).toBeTruthy();
  });

  it('GET do PR falhando (HTTP 404) → { enabled: false, reason } e nenhuma chamada ao /graphql', async () => {
    const { impl, calls } = createAutoMergeScenario({
      pr: () => new Response('Not Found', { status: 404 }),
    });
    const client = createClient(impl);

    const result = await client.enableAutoMerge(42);

    expect(result.enabled).toBe(false);
    expect(result.reason).toContain('404');
    expect(calls.some((call) => call.url === GRAPHQL_URL)).toBe(false);
  });

  it('PR sem node_id na resposta REST → { enabled: false, reason } e nenhuma chamada ao /graphql', async () => {
    const { impl, calls } = createAutoMergeScenario({
      pr: () => new Response(JSON.stringify({ number: 42 }), { status: 200 }),
    });
    const client = createClient(impl);

    const result = await client.enableAutoMerge(42);

    expect(result.enabled).toBe(false);
    expect(result.reason).toContain('node_id');
    expect(calls.some((call) => call.url === GRAPHQL_URL)).toBe(false);
  });

  it('erro de rede no /graphql → { enabled: false, reason } sem lançar', async () => {
    const { impl } = createAutoMergeScenario({
      graphql: () => {
        throw new TypeError('fetch failed');
      },
    });
    const client = createClient(impl);

    const result = await client.enableAutoMerge(42);

    expect(result.enabled).toBe(false);
    expect(result.reason).toContain('fetch failed');
    expect(result.reason).not.toContain('ghs_auto_merge');
  });

  it('createPullRequest sozinho NÃO chama o /graphql (auto-merge é método separado)', async () => {
    const { impl, calls } = createFetch((request) => {
      if (request.url.endsWith('/access_tokens')) {
        return tokenResponse('ghs_pr_only', new Date(Date.now() + 3_600_000).toISOString());
      }
      if (request.url.endsWith(`/repos/${OWNER}/${REPO}/pulls`)) {
        return new Response(
          JSON.stringify({
            number: 42,
            html_url: `https://github.com/${OWNER}/${REPO}/pull/42`,
            state: 'open',
          }),
          { status: 201 },
        );
      }
      throw new Error(`requisição inesperada: ${request.method} ${request.url}`);
    });
    const client = createClient(impl);

    await client.createPullRequest({
      title: '[CMS] glossario: Teste',
      head: 'editorial/glossario-teste',
      base: 'main',
      body: 'Teste',
    });

    expect(calls.some((call) => call.url === GRAPHQL_URL)).toBe(false);
  });
});
