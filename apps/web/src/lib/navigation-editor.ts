/**
 * Modelo/auxiliares do editor de **Cabeçalho/Menus** do Webmaster (issue #12).
 *
 * Espelha, no cliente, o contrato do serializador do backend
 * (`apps/api/src/services/navigation-serializer.ts`): monta a árvore de itens a
 * partir das linhas de `navigation_items` e a valida **antes** de publicar, para
 * dar feedback imediato na UI (o gate autoritativo continua sendo a API + o PR do
 * site). O registro de rotas internas é um espelho de `src/lib/site-routes.ts` do
 * repositório `site`.
 */

/** Tipo de um item de navegação (espelha o `CHECK` de `navigation_items.item_kind`). */
export type NavigationItemKind = 'link' | 'group' | 'cta';

/** Item de navegação como devolvido pela API (`mapNavigationItem`). */
export interface NavigationItemDto {
  id: string;
  menuId: string;
  parentId: string | null;
  itemKind: NavigationItemKind;
  label: string;
  href: string | null;
  isExternal: boolean;
  openInNewTab: boolean;
  position: number;
  isVisible: boolean;
  workflowStatus: string;
}

/** Menu de navegação como devolvido pela API (`mapNavigationMenu`). */
export interface NavigationMenuDto {
  id: string;
  code: string;
  title: string;
  description: string | null;
}

/** Corpo aceito ao criar um item (`POST /api/webmaster/navigation/items`). */
export interface CreateNavigationItemInput {
  menuId: string;
  parentId?: string | null;
  itemKind: NavigationItemKind;
  label: string;
  href?: string | null;
  isExternal?: boolean;
  openInNewTab?: boolean;
  position?: number;
  isVisible?: boolean;
}

/** Corpo aceito ao atualizar um item (`PATCH /api/webmaster/navigation/items/:id`). */
export type UpdateNavigationItemInput = Partial<Omit<CreateNavigationItemInput, 'menuId'>>;

/** Nó da árvore usada pela pré-visualização e pela validação. */
export interface NavigationPreviewNode {
  id: string;
  kind: NavigationItemKind;
  label: string;
  href: string;
  isExternal: boolean;
  children: NavigationPreviewNode[];
}

/** Árvore de pré-visualização: itens de topo (sem o CTA) + o CTA principal. */
export interface NavigationPreviewTree {
  items: NavigationPreviewNode[];
  cta: NavigationPreviewNode | null;
}

/** Problema de validação (rótulo + item) para o `ValidationSummary`. */
export interface NavigationIssue {
  path: string;
  message: string;
}

/** Rotas estáticas do portal (espelho de `src/lib/site-routes.ts` do site). */
const STATIC_ROUTES = [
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
  // Feed público (rota de build, não uma página) — link de "Feed RSS" do rodapé (#13).
  '/rss.xml',
  '/sobre/',
  '/textos/',
  '/textos/autores/',
  '/textos/periodos/',
  '/textos/temas/',
  '/trilhas/',
];

/** Prefixos de rotas dinâmicas do portal. */
const DYNAMIC_PREFIXES = ['/analises/', '/estudo/', '/trilhas/'];

/** Classe de destino de um href aceito pela allowlist do portal. */
export type HrefTarget = 'internal' | 'anchor' | 'external';

/** Instrução única (PT-BR) da allowlist — mesma mensagem do backend. */
export const HREF_POLICY_MESSAGE =
  'Use https://, http://, mailto:, tel:, um caminho interno iniciado por / ou uma âncora iniciada por #.';

/** Esquemas absolutos aceitos (host/endereço obrigatório). */
const ALLOWED_ABSOLUTE_HREF = /^(?:https?:\/\/[^/?#]+|(?:mailto|tel):[^?]+)/i;

/** `true` quando a string tem caractere de controle C0/DEL (o parser de URL os descarta). */
function hasControlChar(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Classifica um href contra a **allowlist de esquema** do portal (espelho de
 * `apps/api/src/services/site-routes.ts`): `https:`, `http:`, `mailto:`, `tel:`,
 * caminho interno (`/…`) e âncora (`#…`). Qualquer outro esquema é recusado.
 *
 * @param href Valor cru do href.
 * @returns A classe do destino, ou `null` quando está fora da allowlist
 * (inclusive vazio, `#` sozinho, protocol-relative `//host` e absoluta sem destino).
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
 * `true` para hrefs **externos** (absolutos com esquema permitido), que não
 * precisam resolver para uma rota do portal. Derivado de {@link classifyHref}.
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

/** Normaliza um caminho interno (barra final, sem query/âncora). */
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
 * Valida um link interno contra o registro de rotas do portal.
 *
 * @param href Caminho interno.
 * @returns `true` quando resolve para uma rota conhecida (estática ou dinâmica).
 */
export function isValidInternalRoute(href: string): boolean {
  const normalized = normalizeInternalPath(href);
  if (STATIC_ROUTES.includes(normalized)) return true;
  return DYNAMIC_PREFIXES.some((prefix) => normalized.startsWith(prefix) && normalized.length > prefix.length);
}

/**
 * Monta a árvore de pré-visualização (itens visíveis, ordenados por `position`).
 *
 * @param items Linhas de `navigation_items` do menu.
 * @returns `{ items, cta }` — topo sem o CTA e o CTA principal.
 */
export function buildPreviewTree(items: readonly NavigationItemDto[]): NavigationPreviewTree {
  const visible = items.filter((item) => item.isVisible).sort((a, b) => a.position - b.position);

  const byId = new Map<string, NavigationPreviewNode>();
  for (const item of visible) {
    byId.set(item.id, {
      id: item.id,
      kind: item.itemKind,
      label: item.label.trim(),
      href: (item.href ?? '').trim(),
      isExternal: item.isExternal || isExternalHref(item.href ?? ''),
      children: [],
    });
  }

  const topLevel: NavigationPreviewNode[] = [];
  let cta: NavigationPreviewNode | null = null;
  for (const item of visible) {
    const node = byId.get(item.id);
    if (!node) continue;
    if (item.parentId && byId.has(item.parentId)) {
      byId.get(item.parentId)!.children.push(node);
    } else if (item.itemKind === 'cta' && !cta) {
      cta = node;
    } else if (item.itemKind !== 'cta') {
      topLevel.push(node);
    }
  }

  return { items: topLevel, cta };
}

function validateNode(
  node: NavigationPreviewNode,
  path: string,
  depth: number,
  issues: NavigationIssue[],
): void {
  if (node.label === '') {
    issues.push({ path, message: `Há um item sem rótulo em "${path}".` });
  }
  if (node.href === '') {
    issues.push({ path, message: `O item "${node.label || path}" não tem destino (href).` });
  } else {
    const target = classifyHref(node.href);
    if (target === null) {
      issues.push({
        path,
        message: `O destino "${node.href}" de "${node.label}" não é permitido. ${HREF_POLICY_MESSAGE}`,
      });
    } else if (target === 'internal' && !isValidInternalRoute(node.href)) {
      issues.push({
        path,
        message: `O link interno "${node.href}" de "${node.label}" não corresponde a nenhuma rota do portal.`,
      });
    }
  }
  if (node.children.length > 0 && depth >= 1) {
    issues.push({ path, message: `"${node.label}" tem subitens abaixo de um submenu — só um nível é permitido.` });
  }
  node.children.forEach((child, index) => validateNode(child, `${path}.${index}`, depth + 1, issues));
}

/**
 * Valida a árvore de pré-visualização (rótulos, destinos, links internos,
 * profundidade e CTA único).
 *
 * @param tree Árvore montada por `buildPreviewTree`.
 * @returns Lista de problemas (vazia quando válida).
 */
export function validatePreviewTree(tree: NavigationPreviewTree): NavigationIssue[] {
  const issues: NavigationIssue[] = [];
  if (!tree.cta) {
    issues.push({ path: 'cta', message: 'Defina o CTA principal do cabeçalho.' });
  } else {
    validateNode(tree.cta, 'cta', 0, issues);
  }
  tree.items.forEach((item, index) => validateNode(item, `${index}`, 0, issues));
  if (tree.items.length === 0) {
    issues.push({ path: 'items', message: 'O cabeçalho precisa de pelo menos um item de menu.' });
  }
  return issues;
}

/** Código do menu de cabeçalho gerenciado por este editor. */
export const HEADER_MENU_CODE = 'header_main';

/** Teto de itens de topo (guarda de UX; a regra de negócio é do schema). */
export const MAX_TOP_LEVEL_ITEMS = 8;
