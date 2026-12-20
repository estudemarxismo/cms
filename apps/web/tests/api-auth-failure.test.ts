/**
 * R9 — sessão inválida no front (spec `docs/specs/autenticacao-e-rbac.md` §8):
 * `401` e `403 USER_INACTIVE`/`USER_NOT_PROVISIONED` limpam a sessão e
 * redirecionam para `/login` via `onAuthFailure`; `403 FORBIDDEN_ROLE` é falta
 * de permissão pontual e **não** derruba a sessão.
 *
 * Este arquivo prova os dois lados do contrato (`apps/web/src/lib/api.ts`):
 * o predicado `isSessionInvalidError` e o disparo real de `onAuthFailure`
 * através do `cmsApi` (o caminho que a UI usa).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, cmsApi, isSessionInvalidError, onAuthFailure } from '../src/lib/api.js';

/** Resposta de erro JSON crua, no formato do contrato `{ error, message }`. */
function mockErrorResponse(status: number, error: string): Response {
  return new Response(
    JSON.stringify({ error, message: `erro de teste ${error}` }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('R9 — isSessionInvalidError (predicado de sessão inválida)', () => {
  it('trata 401 como sessão inválida para qualquer código', () => {
    expect(isSessionInvalidError(new ApiError(401, 'MISSING_ACCESS_TOKEN', 'sem token'))).toBe(true);
    expect(isSessionInvalidError(new ApiError(401, 'INVALID_ACCESS_TOKEN', 'token ruim'))).toBe(true);
    expect(isSessionInvalidError(new ApiError(401, 'LOGGED_OUT', 'saiu'))).toBe(true);
  });

  it('trata 403 USER_INACTIVE e USER_NOT_PROVISIONED como sessão inválida', () => {
    expect(isSessionInvalidError(new ApiError(403, 'USER_INACTIVE', 'inativo'))).toBe(true);
    expect(isSessionInvalidError(new ApiError(403, 'USER_NOT_PROVISIONED', 'não cadastrado'))).toBe(
      true,
    );
  });

  it('não derruba a sessão em 403 FORBIDDEN_ROLE', () => {
    expect(isSessionInvalidError(new ApiError(403, 'FORBIDDEN_ROLE', 'sem permissão'))).toBe(false);
  });

  it('não derruba a sessão em erros que não são de autenticação', () => {
    expect(isSessionInvalidError(new ApiError(403, 'FORBIDDEN_DRAFT', 'rascunho de outro'))).toBe(false);
    expect(isSessionInvalidError(new ApiError(409, 'STALE_DRAFT', 'versão velha'))).toBe(false);
    expect(isSessionInvalidError(new ApiError(500, 'INTERNAL_ERROR', 'falha'))).toBe(false);
  });
});

describe('R9 — onAuthFailure dispara apenas em sessão inválida (via cmsApi)', () => {
  it.each([
    [401, 'MISSING_ACCESS_TOKEN'],
    [401, 'INVALID_ACCESS_TOKEN'],
    [403, 'USER_INACTIVE'],
    [403, 'USER_NOT_PROVISIONED'],
  ])('dispara onAuthFailure para %i %s', async (status, code) => {
    vi.stubGlobal('fetch', vi.fn(async () => mockErrorResponse(status, code)));
    const received: ApiError[] = [];
    const unsubscribe = onAuthFailure((error) => received.push(error));
    try {
      await expect(cmsApi.me()).rejects.toMatchObject({ status, code });
      expect(received).toHaveLength(1);
      expect(received[0].status).toBe(status);
      expect(received[0].code).toBe(code);
    } finally {
      unsubscribe();
    }
  });

  it('não dispara onAuthFailure para 403 FORBIDDEN_ROLE, mas ainda lança o ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => mockErrorResponse(403, 'FORBIDDEN_ROLE')));
    const received: ApiError[] = [];
    const unsubscribe = onAuthFailure((error) => received.push(error));
    try {
      await expect(cmsApi.listUsers()).rejects.toMatchObject({
        status: 403,
        code: 'FORBIDDEN_ROLE',
      });
      expect(received).toHaveLength(0);
    } finally {
      unsubscribe();
    }
  });

  it('não dispara onAuthFailure em falha do dev-login (evita loop de logout em dev)', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => mockErrorResponse(403, 'USER_INACTIVE')));
    const received: ApiError[] = [];
    const unsubscribe = onAuthFailure((error) => received.push(error));
    try {
      await expect(cmsApi.devLogin('inativo@estudemarxismo.test')).rejects.toMatchObject({
        status: 403,
        code: 'USER_INACTIVE',
      });
      expect(received).toHaveLength(0);
    } finally {
      unsubscribe();
    }
  });

  it('o retorno de onAuthFailure remove o listener', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => mockErrorResponse(401, 'MISSING_ACCESS_TOKEN')));
    const received: ApiError[] = [];
    const unsubscribe = onAuthFailure((error) => received.push(error));
    unsubscribe();

    await expect(cmsApi.me()).rejects.toMatchObject({ status: 401 });
    expect(received).toHaveLength(0);
  });
});
