import type { Context } from 'hono';

/**
 * Parâmetros de paginação normalizados das listas da API (Issue #70 / Fase 6).
 *
 * Contrato único para as quatro listas paginadas (`/api/drafts`, `/api/pages`,
 * `/api/audit-logs`, catálogos): `?limit=<n>&offset=<n>`.
 *
 * - `limit`: default `100`, mínimo `1`, máximo `MAX_LIMIT` (`500`). Valores
 *   inválidos (NaN, 0, negativo) caem no default; acima do teto são cortados.
 * - `offset`: default `0`, mínimo `0`. Valores inválidos caem no default.
 *
 * A resposta preserva o formato anterior (`{ drafts: [...] }`, etc.); `limit` e
 * `offset` NÃO quebram consumidores existentes que não os enviam (recebem o
 * default). Ver `docs/performance-queries.md`.
 */
export interface Pagination {
  /** Máximo de itens retornados (1..500). */
  limit: number;
  /** Itens ignorados a partir do início (>= 0). */
  offset: number;
}

/** Teto rígido de `limit` — protege a API de payloads/consultas ilimitados. */
export const MAX_LIMIT = 500;
/** `limit` padrão quando o parâmetro é ausente ou inválido. */
export const DEFAULT_LIMIT = 100;

/** Normaliza um parâmetro numérico inteiro com limites (default + min/max). */
function normalizeInt(
  raw: string | undefined,
  { fallback, min, max }: { fallback: number; min: number; max?: number },
): number {
  const parsed = Number(raw ?? fallback);
  if (!Number.isFinite(parsed)) return fallback;
  const truncated = Math.trunc(parsed);
  const clampedMin = Math.max(truncated, min);
  return max === undefined ? clampedMin : Math.min(clampedMin, max);
}

/**
 * Lê `limit`/`offset` da query string de um request Hono e devolve valores
 * normalizados (default `100`/`0`; `limit` em `1..500`).
 *
 * @param c Contexto Hono da request.
 * @returns `{ limit, offset }` prontos para `LIMIT`/`OFFSET`.
 * @example
 * ```ts
 * const { limit, offset } = parsePagination(c);
 * ```
 */
export function parsePagination(c: Context): Pagination {
  return {
    limit: normalizeInt(c.req.query('limit'), { fallback: DEFAULT_LIMIT, min: 1, max: MAX_LIMIT }),
    offset: normalizeInt(c.req.query('offset'), { fallback: 0, min: 0 }),
  };
}
