/**
 * Espelho (server) do **registro canônico de rotas internas** do portal.
 *
 * A fonte de verdade vive no repositório `site`
 * (`src/lib/site-routes.ts`). Este espelho existe para validar os links internos
 * do cabeçalho **no momento da edição/publicação** no CMS (issue #12) sem
 * depender de um fetch ao site; o gate autoritativo continua sendo o PR do site
 * (`npm run check` + `tests/unit/navigation-links.test.ts`).
 *
 * Manter as duas listas idênticas — `navigation-serializer.test.ts` trava os
 * valores esperados para detectar drift.
 */

/** Rotas **estáticas** do portal (caminho público, com barra final). */
export const STATIC_SITE_ROUTES: readonly string[] = [
  '/',
  '/acessibilidade/',
  '/analises/',
  '/apoie/',
  '/classicos/',
  '/cursos/',
  '/estudantes/',
  '/estudantes/faq/',
  '/estudo/',
  '/faq/',
  '/glossario/',
  '/linha-do-tempo/',
  '/manutencao/',
  '/mapa-do-conhecimento/',
  '/offline/',
  '/privacidade/',
  // Feed público (rota de build, não uma página) — usado no rodapé (issue #13).
  '/rss.xml',
  '/sobre/',
  '/textos/',
  '/textos/autores/',
  '/textos/periodos/',
  '/textos/temas/',
  '/trilhas/',
];

/** Prefixos de rotas **dinâmicas** (`[...slug]` / `[slug]`). */
export const DYNAMIC_SITE_ROUTE_PREFIXES: readonly string[] = ['/analises/', '/estudo/', '/trilhas/'];

/**
 * `true` quando o href é um **link externo** (absoluto ou não-interno), que não
 * precisa resolver para uma rota do portal.
 *
 * @param href Valor cru do href.
 * @returns `true` para `http(s)://`, `mailto:`, `tel:` ou caminhos sem `/` inicial.
 */
export function isExternalHref(href: string): boolean {
  const trimmed = href.trim();
  if (trimmed === '') return false;
  return /^[a-z][a-z0-9+.-]*:/i.test(trimmed) || !trimmed.startsWith('/');
}

/**
 * Remove query/âncora e normaliza a barra final de um caminho interno.
 *
 * @param href Caminho cru.
 * @returns Caminho normalizado (`/x/`).
 */
export function normalizeInternalPath(href: string): string {
  const withoutSuffix = href.split(/[?#]/, 1)[0] ?? '';
  const trimmed = withoutSuffix.trim();
  if (trimmed === '' || trimmed === '/') return '/';
  // Arquivos com extensão (ex.: `/rss.xml`) não recebem barra final.
  const lastSegment = trimmed.split('/').pop() ?? '';
  if (lastSegment.includes('.')) return trimmed;
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

/**
 * Valida um **link interno** contra o registro de rotas do portal.
 *
 * @param href Caminho interno.
 * @returns O caminho normalizado quando válido; `null` caso contrário.
 */
export function normalizeAndValidateInternal(href: string): string | null {
  const normalized = normalizeInternalPath(href);
  if (STATIC_SITE_ROUTES.includes(normalized)) return normalized;
  for (const prefix of DYNAMIC_SITE_ROUTE_PREFIXES) {
    if (normalized.startsWith(prefix) && normalized.length > prefix.length) return normalized;
  }
  return null;
}
