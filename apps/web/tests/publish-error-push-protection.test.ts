import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, cmsApi, describePublishError } from '../src/lib/api.js';
import {
  PUSH_PROTECTION_BYPASS_URL,
  SECRET_SCANNING_HINT,
  SECRET_SCANNING_PR_COMPENSATED_HINT,
  SECRET_SCANNING_PR_HINT,
} from './helpers/push-protection.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * Push protection do GitHub → `422 PUBLISH_SECRET_SCANNING_BLOCKED` (card `t_3a447d62`).
 *
 * A mensagem do 422 é **do servidor e varia por `stage`** (`apps/api/src/git/push-protection.ts`,
 * `apps/api/src/observability/errors.ts`): `stage: 'pr'` com a branch compensada, `stage: 'pr'`
 * sem compensação e `stage: 'push'`. A UI repassa esse texto (é ele que diz o estado da branch)
 * e só cai na microcopy própria quando o servidor não manda `message` (S1 do review do PR #186,
 * card `t_2362c07f`; o fallback lê o corpo cru — `details.message` —, não o placeholder
 * `Erro HTTP <status>` do `requestJson`: S2, card `t_c955c595`). Um 422 genérico
 * (`ASTRO_CHECK_FAILED`) continua exatamente como era.
 */
describe('describePublishError — PUBLISH_SECRET_SCANNING_BLOCKED', () => {
  /** Monta o `ApiError` como o `requestJson` o cria a partir do corpo `{ error, message, …extra }`. */
  function blockedError(
    message: string,
    stage: 'push' | 'pr',
    bypassUrl: string | null = PUSH_PROTECTION_BYPASS_URL,
  ) {
    return new ApiError(422, 'PUBLISH_SECRET_SCANNING_BLOCKED', message, undefined, {
      error: 'PUBLISH_SECRET_SCANNING_BLOCKED',
      message,
      stage,
      subcode: 'SECRET_SCANNING_BLOCKED',
      bypassUrl,
    });
  }

  it('stage "pr" com a branch compensada: mostra a mensagem do servidor ("o CMS removeu a branch")', () => {
    const info = describePublishError(
      blockedError(SECRET_SCANNING_PR_COMPENSATED_HINT, 'pr'),
    );

    expect(info.message).toBe(SECRET_SCANNING_PR_COMPENSATED_HINT);
    expect(info.message).toMatch(/o CMS removeu a branch e nenhum Pull Request foi aberto/i);
    expect(info.details).toHaveLength(1);
    expect(info.details[0]).toContain('só abre para quem fez o push');
    expect(info.details[0]).toContain(PUSH_PROTECTION_BYPASS_URL);
  });

  it('stage "pr" sem compensação: mostra que a branch NÃO foi removida (instrução de limpeza)', () => {
    const info = describePublishError(blockedError(SECRET_SCANNING_PR_HINT, 'pr'));

    expect(info.message).toBe(SECRET_SCANNING_PR_HINT);
    expect(info.message).toMatch(/ela NÃO foi removida: remova a branch editorial manualmente/);
    expect(info.message).toMatch(/Nenhum Pull Request foi aberto/);
  });

  it('stage "push": a mensagem do servidor ("nada foi enviado") vence a microcopy fixa da UI', () => {
    const info = describePublishError(blockedError(SECRET_SCANNING_HINT, 'push'));

    expect(info.message).toBe(SECRET_SCANNING_HINT);
    expect(info.message).toMatch(/Nada foi enviado ao repositório/);
    expect(info.details).toEqual([
      `URL de bypass (GitHub — só abre para quem fez o push): ${PUSH_PROTECTION_BYPASS_URL}`,
    ]);
  });

  it('sem mensagem do servidor (resposta antiga/vazia) cai na microcopy da UI — que não manda abrir a URL do push do App', () => {
    for (const message of ['', '   ']) {
      const info = describePublishError(blockedError(message, 'push'));

      expect(info.message).not.toMatch(/URL abaixo/i);
      expect(info.message).not.toMatch(/Nada foi enviado ao repositório/);
      expect(info.message).toMatch(/Nenhum Pull Request foi aberto/);
      expect(info.message).toMatch(/GitHub App/);
      expect(info.message).toMatch(/própria identidade/);
      expect(info.details[0]).toContain('só abre para quem fez o push');
      expect(info.details[0]).toContain(PUSH_PROTECTION_BYPASS_URL);
    }
  });

  it('corpo sem a chave `message` (requestJson → "Erro HTTP 422") cai na microcopy da UI, não no placeholder', async () => {
    // Formato real do corpo do 422 sem `message`: o `requestJson` preenche
    // `error.message` com o placeholder `Erro HTTP <status>` — que não é texto do servidor.
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              error: 'PUBLISH_SECRET_SCANNING_BLOCKED',
              stage: 'push',
              subcode: 'SECRET_SCANNING_BLOCKED',
              bypassUrl: PUSH_PROTECTION_BYPASS_URL,
            }),
            { status: 422, headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    );

    const caught = await cmsApi.publishDraft('draft-1', 3).catch((error: unknown) => error);

    expect(caught).toBeInstanceOf(ApiError);
    const error = caught as ApiError;
    expect(error.message).toBe('Erro HTTP 422');
    expect(error.details?.message).toBeUndefined();

    const info = describePublishError(error);
    expect(info.message).not.toBe('Erro HTTP 422');
    expect(info.message).not.toMatch(/URL abaixo/i);
    expect(info.message).toMatch(/Nenhum Pull Request foi aberto/);
    expect(info.message).toMatch(/GitHub App/);
    expect(info.message).toMatch(/própria identidade/);
    expect(info.details).toEqual([
      `URL de bypass (GitHub — só abre para quem fez o push): ${PUSH_PROTECTION_BYPASS_URL}`,
    ]);
  });

  it('sem bypassUrl no corpo não inventa detalhe de URL (contrato estável)', () => {
    const info = describePublishError(blockedError(SECRET_SCANNING_HINT, 'push', null));

    expect(info.message).toBe(SECRET_SCANNING_HINT);
    expect(info.details).toEqual([]);
  });

  it('422 genérico (ASTRO_CHECK_FAILED) continua como antes', () => {
    const error = new ApiError(422, 'ASTRO_CHECK_FAILED', 'astro falhou', undefined, {
      error: 'ASTRO_CHECK_FAILED',
      outputSummary: 'linha de erro do astro',
    });

    const info = describePublishError(error);
    expect(info.message).toMatch(/astro check/i);
    expect(info.details).toEqual(['linha de erro do astro']);
  });
});
