/**
 * Metadados de versão da API (`GET /api/version`) — issue #64.
 *
 * ## Objetivo
 * Responder, dentro do próprio painel, **qual commit está no ar**. O site já expõe
 * a mesma informação (`refs #64`); aqui o CMS ganha o espelho para diagnóstico
 * rápido pós-deploy sem precisar abrir o GitHub.
 *
 * ## Contrato (público, não sensível)
 * ```json
 * { "version": "0.7.0", "commit": "1577e3d", "builtAt": "2026-12-16T15:42:00.000Z", "env": "production" }
 * ```
 *
 * ## Decisão: por que `commit` é público
 * `commit`/`builtAt` são injetados no **build Docker** (`APP_COMMIT_SHA` /
 * `APP_BUILT_AT`, ver `Dockerfile`/`docker-compose.yml`). É apenas o SHA curto e o
 * instante de build — dado de rastreabilidade, não segredo, sem PII. A rota fica
 * **sem autenticação por design** (ao lado de `/api/health`), com `Cache-Control`
 * curto (`max-age=60`) para não virar alvo de polling.
 *
 * ## Nunca inventar valor
 * Sem `APP_VERSION` → cai no `version` do `package.json` do pacote da API. Sem
 * `APP_COMMIT_SHA`/`APP_BUILT_AT` (ou com valor inválido) → `null`, jamais um valor
 * fabricado: um SHA inventado seria pior que a ausência do dado.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Ambiente de execução exposto no contrato público de versão. */
export type RuntimeEnv = 'production' | 'development';

/** Contrato de `GET /api/version` — metadados de build/rastreabilidade (não sensíveis). */
export interface VersionInfo {
  version: string;
  /** SHA curto (7 hex) ou `null` quando o build não injetou `APP_COMMIT_SHA`. */
  commit: string | null;
  /** Instante de build em ISO-8601 ou `null` quando ausente/ inválido. */
  builtAt: string | null;
  env: RuntimeEnv;
}

/** Fonte das variáveis — injetável para testes determinísticos. */
export interface VersionEnvSource {
  APP_VERSION?: string;
  APP_COMMIT_SHA?: string;
  APP_BUILT_AT?: string;
  NODE_ENV?: string;
}

const FALLBACK_VERSION = '0.0.0';
const COMMIT_SHORT_LENGTH = 7;
/** SHA-1 hex (7–40) em minúsculo: aceita o completo e recorta para 7. */
const COMMIT_PATTERN = /^[0-9a-f]{7,40}$/;

/**
 * Lê `version` do `package.json` do pacote da API **uma única vez** (cache no
 * módulo). `version.ts` fica em `src/` (dev) ou `dist/` (prod), sempre um nível
 * abaixo de `apps/api/` — onde o `package.json` é copiado no runner do Docker.
 */
function readPackageVersion(): string {
  try {
    const moduleDir = dirname(fileURLToPath(import.meta.url));
    const raw = readFileSync(resolve(moduleDir, '..', 'package.json'), 'utf8');
    const parsed = JSON.parse(raw) as { version?: unknown };
    if (typeof parsed.version === 'string' && parsed.version.trim()) {
      return parsed.version.trim();
    }
  } catch {
    // `package.json` ausente/inválido (ex.: dist recortado) — usa o fallback.
  }
  return FALLBACK_VERSION;
}

const PACKAGE_VERSION = readPackageVersion();

/** `APP_VERSION` (trim) tem precedência; ausente/vazio cai no `package.json`. */
export function resolveVersion(raw?: string): string {
  const value = raw?.trim();
  return value ? value : PACKAGE_VERSION;
}

/**
 * Sanitiza `APP_COMMIT_SHA`: só aceita hex (7–40, minúsculo) e devolve os 7
 * primeiros. Qualquer outra coisa (vazio, tag, "unknown", hex curto) → `null`.
 */
export function resolveCommit(raw?: string): string | null {
  const value = raw?.trim().toLowerCase();
  if (!value || !COMMIT_PATTERN.test(value)) return null;
  return value.slice(0, COMMIT_SHORT_LENGTH);
}

/**
 * Sanitiza `APP_BUILT_AT`: só aceita data parseável e normaliza para ISO-8601.
 * Valor ausente ou não-parseável → `null`.
 */
export function resolveBuiltAt(raw?: string): string | null {
  const value = raw?.trim();
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

/** Sanitiza `NODE_ENV` para o contrato público (`production` | `development`). */
export function resolveRuntimeEnv(raw?: string): RuntimeEnv {
  return raw?.trim().toLowerCase() === 'production' ? 'production' : 'development';
}

/**
 * Monta o `VersionInfo` a partir das variáveis de build (todas sanitizadas;
 * valores ausentes/inválidos viram `null`, nunca um valor inventado).
 *
 * @param source Fonte das variáveis; default: `process.env`.
 * @returns `{ version, commit, builtAt, env }` para o endpoint `/api/version`.
 * @example
 * ```ts
 * buildVersionInfo({ APP_COMMIT_SHA: '1577e3d9f…' });
 * // → { version: '0.7.0', commit: '1577e3d', builtAt: null, env: 'development' }
 * ```
 */
export function buildVersionInfo(source: VersionEnvSource = process.env): VersionInfo {
  return {
    version: resolveVersion(source.APP_VERSION),
    commit: resolveCommit(source.APP_COMMIT_SHA),
    builtAt: resolveBuiltAt(source.APP_BUILT_AT),
    env: resolveRuntimeEnv(source.NODE_ENV),
  };
}
