/**
 * Issue #64 — `GET /api/version` + resolução dos metadados de build.
 *
 * Prova que o handler (a) devolve todos os campos quando o build injetou
 * `APP_VERSION`/`APP_COMMIT_SHA`/`APP_BUILT_AT`, (b) devolve `null` (nunca um
 * valor inventado) quando as envs de build estão ausentes, (c) sanitiza valores
 * inválidos e (d) responde com `Cache-Control` curto. As funções puras de
 * resolução também são exercitadas isoladamente para travar regressão.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/observability/logger.js';
import {
  buildVersionInfo,
  resolveBuiltAt,
  resolveCommit,
  resolveRuntimeEnv,
  resolveVersion,
} from '../src/version.js';

const quietLogger = () => createLogger({ sink: () => {} });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Issue #64 — resolução dos metadados de versão', () => {
  it('usa APP_VERSION quando presente e cai no package.json quando ausente', () => {
    expect(resolveVersion('2.3.4')).toBe('2.3.4');
    expect(resolveVersion('  2.3.4  ')).toBe('2.3.4');
    // Sem env → versão do package.json do pacote da API (0.15.0).
    expect(resolveVersion(undefined)).toBe('0.15.0');
    expect(resolveVersion('')).toBe('0.15.0');
  });

  it('recorta o SHA para 7 hex e rejeita valores inválidos com null', () => {
    expect(resolveCommit('1577e3d1234567890abcdef1234567890abcdef')).toBe('1577e3d');
    expect(resolveCommit('1577E3D')).toBe('1577e3d'); // normaliza para minúsculo
    expect(resolveCommit(undefined)).toBeNull();
    expect(resolveCommit('')).toBeNull();
    expect(resolveCommit('abc')).toBeNull(); // curto demais
    expect(resolveCommit('zzzzzzz')).toBeNull(); // não é hex
    expect(resolveCommit('v1.2.3')).toBeNull(); // tag, não SHA
    expect(resolveCommit('unknown')).toBeNull();
  });

  it('normaliza builtAt para ISO e rejeita valores inválidos com null', () => {
    expect(resolveBuiltAt('2026-12-16T15:42:00.000Z')).toBe('2026-12-16T15:42:00.000Z');
    expect(resolveBuiltAt('2026-12-16T15:42:00Z')).toBe('2026-12-16T15:42:00.000Z');
    expect(resolveBuiltAt(undefined)).toBeNull();
    expect(resolveBuiltAt('')).toBeNull();
    expect(resolveBuiltAt('ontem')).toBeNull();
  });

  it('sanitiza NODE_ENV para production|development', () => {
    expect(resolveRuntimeEnv('production')).toBe('production');
    expect(resolveRuntimeEnv('PRODUCTION')).toBe('production');
    expect(resolveRuntimeEnv('development')).toBe('development');
    expect(resolveRuntimeEnv('test')).toBe('development');
    expect(resolveRuntimeEnv('staging')).toBe('development');
    expect(resolveRuntimeEnv(undefined)).toBe('development');
  });

  it('buildVersionInfo monta os quatro campos a partir da fonte injetada', () => {
    expect(
      buildVersionInfo({
        APP_VERSION: '0.15.0',
        APP_COMMIT_SHA: 'abcdef1234567890abcdef1234567890abcdef12',
        APP_BUILT_AT: '2026-12-16T15:42:00Z',
        NODE_ENV: 'production',
      }),
    ).toEqual({
      version: '0.15.0',
      commit: 'abcdef1',
      builtAt: '2026-12-16T15:42:00.000Z',
      env: 'production',
    });
  });

  it('buildVersionInfo devolve null para commit/builtAt sem as envs de build', () => {
    const info = buildVersionInfo({ NODE_ENV: 'development' });
    expect(info.commit).toBeNull();
    expect(info.builtAt).toBeNull();
    expect(info.env).toBe('development');
    expect(info.version).toBe('0.15.0');
  });
});

describe('Issue #64 — rota GET /api/version', () => {
  function versionApp() {
    return createApp({ logger: quietLogger() });
  }

  it('responde 200 com os campos injetados e Cache-Control curto', async () => {
    vi.stubEnv('APP_VERSION', '1.2.3');
    vi.stubEnv('APP_COMMIT_SHA', '1577e3d1234567890abcdef1234567890abcdef');
    vi.stubEnv('APP_BUILT_AT', '2026-12-16T15:42:00Z');

    const res = await versionApp().request('/api/version');

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=60');
    expect(await res.json()).toEqual({
      version: '1.2.3',
      commit: '1577e3d',
      builtAt: '2026-12-16T15:42:00.000Z',
      env: 'development',
    });
  });

  it('devolve commit/builtAt null quando o build não injetou as envs', async () => {
    vi.stubEnv('APP_VERSION', '');
    vi.stubEnv('APP_COMMIT_SHA', '');
    vi.stubEnv('APP_BUILT_AT', '');

    const res = await versionApp().request('/api/version');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      version: '0.15.0',
      commit: null,
      builtAt: null,
      env: 'development',
    });
  });

  it('não exige autenticação (rota pública, ao lado de /api/health)', async () => {
    const res = await versionApp().request('/api/version');
    expect(res.status).not.toBe(401);
    expect(res.status).not.toBe(403);
  });
});
