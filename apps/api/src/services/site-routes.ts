/**
 * Espelho (server) do **registro canônico de rotas internas** do portal.
 *
 * A fonte de verdade do registro vive no repositório `site`
 * (`src/lib/site-routes.ts`). Este espelho existe para validar os links internos
 * do cabeçalho/rodapé/FAQ **no momento da edição/publicação** no CMS (issues
 * #12–#14) sem depender de um fetch ao site; o gate autoritativo continua sendo
 * o PR do site (`npm run check` + `tests/unit/navigation-links.test.ts`).
 *
 * Manter as duas listas idênticas — `navigation-serializer.test.ts` trava os
 * valores esperados para detectar drift.
 *
 * A **allowlist de esquema** dos hrefs da estrutura (`classifyHref`) vive aqui
 * porque o CMS é quem escreve os módulos `navigation.ts`/`faq.ts`/`footer.ts`:
 * o portal renderiza esses destinos crus em `<a href={item.href}>`, então um
 * `javascript:`/`data:` publicado é XSS armazenado (achado W3 do review
 * `docs/reviews/webmaster-endpoints-review.md`).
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
 * Classe de destino de um href aceito pela allowlist do portal.
 *
 * - `internal`: caminho do portal (`/…`) — ainda precisa resolver para uma rota;
 * - `anchor`: âncora na própria página (`#…`);
 * - `external`: absoluta com esquema permitido (`https:`, `http:`, `mailto:`, `tel:`).
 */
export type HrefTarget = 'internal' | 'anchor' | 'external';

/**
 * Instrução única (PT-BR) da allowlist de hrefs — usada na mensagem de erro da
 * borda (`VALIDATION_ERROR`) e na dos serializadores, para não divergirem.
 */
export const HREF_POLICY_MESSAGE =
  'Use https://, http://, mailto:, tel:, um caminho interno iniciado por / ou uma âncora iniciada por #.';

/**
 * Esquemas absolutos aceitos: `http(s)://<host>` (host obrigatório), `mailto:` e
 * `tel:` com destino não vazio. Qualquer outro esquema (`javascript:`, `data:`,
 * `vbscript:`, `file:`, `blob:`…) é recusado.
 */
const ALLOWED_ABSOLUTE_HREF = /^(?:https?:\/\/[^/?#]+|(?:mailto|tel):[^?]+)/i;

/**
 * `true` quando a string tem caractere de controle C0/DEL — o parser de URL do
 * browser descarta TAB/CR/LF e normaliza o resto, então `java\tscript:` chega ao
 * atributo como `javascript:` (bypass clássico de allowlist por regex).
 *
 * @param value Valor cru a inspecionar.
 * @returns `true` se houver caractere de controle (código abaixo de 0x20) ou DEL (0x7f).
 * @example
 * ```ts
 * hasControlChar('java\tscript:alert(1)'); // true
 * hasControlChar('/sobre/');               // false
 * ```
 */
function hasControlChar(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Classifica um href contra a **allowlist de esquema** do portal.
 *
 * O parser de URL do browser descarta TAB/CR/LF dentro do atributo e
 * percent-encoda espaço — `java\tscript:` viraria `javascript:` —, então
 * qualquer espaço ou caractere de controle já é motivo de recusa. URL
 * protocol-relative (`//host`) também é recusada: é host externo disfarçado de
 * caminho interno.
 *
 * @param href Valor cru do href.
 * @returns A classe do destino, ou `null` quando o href está fora da allowlist
 * (inclusive vazio, `#` sozinho e absoluta sem destino).
 * @example
 * ```ts
 * classifyHref('https://www.marxists.org/'); // 'external'
 * classifyHref('/sobre/');                  // 'internal'
 * classifyHref('javascript:alert(1)');      // null
 * ```
 */
export function classifyHref(href: string): HrefTarget | null {
  const trimmed = href.trim();
  if (trimmed === '') return null;
  // Espaço cru (deve vir %20) ou controle (descartado pelo parser de URL): recusa.
  if (/\s/.test(trimmed) || hasControlChar(trimmed)) return null;
  if (trimmed.startsWith('#')) return trimmed.length > 1 ? 'anchor' : null;
  if (trimmed.startsWith('//')) return null;
  if (trimmed.startsWith('/')) return 'internal';
  if (ALLOWED_ABSOLUTE_HREF.test(trimmed)) return 'external';
  return null;
}

/**
 * `true` quando o href está **dentro** da allowlist de esquema do portal.
 *
 * Caminho interno ainda precisa passar por {@link normalizeAndValidateInternal}
 * para resolver a uma rota; href vazio conta como "sem destino" (fora da
 * allowlist) — quem trata campo opcional deve checar o vazio antes.
 *
 * @param href Valor cru do href.
 * @returns `true` para `https://`, `http://`, `mailto:`, `tel:`, `/…` e `#…`.
 * @example
 * ```ts
 * isAllowedHref('mailto:contato@estudemarxismo.com.br'); // true
 * isAllowedHref('data:text/html,<script>alert(1)</script>'); // false
 * ```
 */
export function isAllowedHref(href: string): boolean {
  return classifyHref(href) !== null;
}

/**
 * `true` quando o href é um **link externo** (absoluto com esquema permitido),
 * que não precisa resolver para uma rota do portal.
 *
 * Derivado de {@link classifyHref}: âncoras e caminhos internos retornam `false`,
 * e um esquema proibido (`javascript:`) também — ele é **inválido**, não externo.
 *
 * @param href Valor cru do href.
 * @returns `true` só para `https://`, `http://`, `mailto:` e `tel:`.
 * @example
 * ```ts
 * isExternalHref('https://www.marxists.org/'); // true
 * isExternalHref('#conteudo');                 // false
 * ```
 */
export function isExternalHref(href: string): boolean {
  return classifyHref(href) === 'external';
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
