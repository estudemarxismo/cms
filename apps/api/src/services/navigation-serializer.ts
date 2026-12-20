import { classifyHref, HREF_POLICY_MESSAGE, normalizeAndValidateInternal } from './site-routes.js';

/**
 * Serializador **seguro** entre o modelo de navegação do CMS
 * (`navigation_menus`/`navigation_items`) e o módulo `src/data/navigation.ts` do
 * repositório `site` (issue #12 — editor de Cabeçalho/Menus).
 *
 * - `buildNavigationTree` monta a árvore ordenada (itens visíveis, com submenus);
 * - `validateNavigationTree` valida rótulos, hrefs internos (contra o registro de
 *   rotas do portal), profundidade e o CTA único;
 * - `serializeNavigationModule` gera o **texto do arquivo** de forma determinística,
 *   com um preâmbulo fixo (tipos + `CONTENT_PREFIXES` + `isCurrent`) que reproduz o
 *   contrato consumido por `src/components/SiteHeader.astro`.
 *
 * O publish (`routes/webmaster-navigation.ts`) executa `astro check` no worktree
 * antes de abrir o PR, então um módulo gerado que não compile é barrado.
 */

/** Linha de `navigation_items` relevante para a serialização (subconjunto). */
export interface NavigationItemRow {
  id: string;
  parentId: string | null;
  itemKind: string;
  label: string;
  href: string | null;
  isExternal: boolean;
  position: number;
  isVisible: boolean;
}

/** Nó da árvore de navegação usado pela validação/serialização. */
export interface NavNode {
  id: string;
  kind: 'link' | 'group' | 'cta';
  label: string;
  href: string;
  isExternal: boolean;
  children: NavNode[];
}

/** Problema de validação da árvore de navegação (caminho + mensagem PT-BR). */
export interface NavigationValidationError {
  path: string;
  message: string;
}

/** Resultado de `buildNavigationTree`. */
export interface NavigationTree {
  /** Itens de topo (sem o CTA). */
  items: NavNode[];
  /** CTA principal (botão `Comece aqui`/`Por onde começar?`), ou `null`. */
  cta: NavNode | null;
}

function isKind(value: string): value is 'link' | 'group' | 'cta' {
  return value === 'link' || value === 'group' || value === 'cta';
}

/**
 * Monta a árvore de navegação a partir das linhas do menu: descarta itens
 * invisíveis, ordena por `position` e anexa os filhos aos pais.
 *
 * @param rows Linhas de `navigation_items` do menu.
 * @returns `{ items, cta }` — itens de topo (sem CTA) e o CTA principal.
 */
export function buildNavigationTree(rows: readonly NavigationItemRow[]): NavigationTree {
  const visible = rows.filter((row) => row.isVisible && isKind(row.itemKind));

  const byId = new Map<string, NavNode>();
  for (const row of visible) {
    byId.set(row.id, {
      id: row.id,
      kind: row.itemKind as 'link' | 'group' | 'cta',
      label: row.label.trim(),
      href: (row.href ?? '').trim(),
      isExternal: row.isExternal || classifyHref(row.href ?? '') === 'external',
      children: [],
    });
  }

  const ordered = [...visible].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const topLevel: NavNode[] = [];
  const ctas: NavNode[] = [];

  for (const row of ordered) {
    const node = byId.get(row.id);
    if (!node) continue;
    if (row.parentId && byId.has(row.parentId)) {
      byId.get(row.parentId)!.children.push(node);
    } else if (node.kind === 'cta') {
      ctas.push(node);
    } else {
      topLevel.push(node);
    }
  }

  return { items: topLevel, cta: ctas[0] ?? null };
}

/** Valida o href de um nó; devolve a mensagem de erro ou `null`. */
function validateHref(node: NavNode, path: string): NavigationValidationError | null {
  if (node.href === '') {
    return { path, message: `O item "${node.label || path}" não tem destino (href).` };
  }
  const target = classifyHref(node.href);
  if (target === null) {
    return {
      path,
      message: `O destino "${node.href}" de "${node.label}" não é permitido. ${HREF_POLICY_MESSAGE}`,
    };
  }
  if (target !== 'internal') return null;
  const normalized = normalizeAndValidateInternal(node.href);
  if (normalized === null) {
    return {
      path,
      message: `O link interno "${node.href}" de "${node.label}" não corresponde a nenhuma rota do portal.`,
    };
  }
  return null;
}

/** Valida recursivamente um nó e seus filhos (profundidade máxima = 2). */
function validateNode(
  node: NavNode,
  path: string,
  depth: number,
  errors: NavigationValidationError[],
): void {
  if (node.label.trim() === '') {
    errors.push({ path, message: `Há um item sem rótulo em "${path}".` });
  }
  if (node.kind === 'cta' && depth > 0) {
    errors.push({ path, message: 'O CTA não pode ser um subitem de menu.' });
  }
  const hrefError = validateHref(node, path);
  if (hrefError) errors.push(hrefError);

  if (node.children.length > 0 && depth >= 1) {
    errors.push({
      path,
      message: `O item "${node.label}" tem subitens abaixo de um submenu — apenas um nível de submenu é permitido.`,
    });
  }

  node.children.forEach((child, index) => validateNode(child, `${path}.${index}`, depth + 1, errors));
}

/**
 * Valida a árvore de navegação completa. Regras:
 *
 * - todo item tem rótulo e destino (`href`);
 * - o destino respeita a allowlist de esquema (`https:`, `http:`, `mailto:`,
 *   `tel:`, caminho interno `/…` e âncora `#…`);
 * - links internos (começam com `/`) resolvem para rotas do portal;
 * - o CTA principal existe e é único;
 * - no máximo **um nível** de submenu.
 *
 * @param tree Árvore montada por `buildNavigationTree`.
 * @returns Lista de problemas (vazia quando válida).
 */
export function validateNavigationTree(tree: NavigationTree): NavigationValidationError[] {
  const errors: NavigationValidationError[] = [];

  if (!tree.cta) {
    errors.push({ path: 'cta', message: 'Defina o CTA principal do cabeçalho (ex.: "Comece aqui").' });
  } else {
    validateNode(tree.cta, 'cta', 0, errors);
  }

  tree.items.forEach((item, index) => validateNode(item, `${index}`, 0, errors));

  if (tree.items.length === 0) {
    errors.push({ path: 'items', message: 'O cabeçalho precisa de pelo menos um item de menu.' });
  }

  return errors;
}

/**
 * Valida a **integridade da hierarquia** das linhas do menu antes de montar a
 * árvore: todo `parentId` precisa apontar para um item do próprio conjunto (o
 * publish já filtra por menu, então pai de outro menu/inexistente/soft-deletado
 * cai aqui) e a cadeia de pais não pode formar ciclo.
 *
 * `buildNavigationTree` é tolerante por design (item órfão sobe para o topo e
 * ciclo some da árvore), então sem esta checagem uma linha corrompida — legada,
 * gravada antes da validação do `PATCH` (review W1) ou escrita direto no banco —
 * publicaria uma navegação **diferente** da que o webmaster vê no CMS, em
 * silêncio. Aqui o publish reprova com erro claro.
 *
 * @param rows Linhas de `navigation_items` do menu (inclui itens invisíveis).
 * @returns Problemas encontrados (`path` = id do item; vazio quando íntegra).
 * @example
 * ```ts
 * const errors = validateNavigationHierarchy(rows.map(toSerializerRow));
 * if (errors.length > 0) return c.json({ error: 'NAVIGATION_VALIDATION_ERROR', errors }, 400);
 * ```
 */
export function validateNavigationHierarchy(
  rows: readonly NavigationItemRow[],
): NavigationValidationError[] {
  const errors: NavigationValidationError[] = [];
  const parents = new Map(rows.map((row) => [row.id, row.parentId ?? null]));

  for (const row of rows) {
    const seen = new Set<string>([row.id]);
    let cursor = row.parentId ?? null;
    while (cursor !== null) {
      if (!parents.has(cursor)) {
        errors.push({
          path: row.id,
          message: `O item "${row.label}" aponta para um pai que não pertence a este menu (ou foi excluído).`,
        });
        break;
      }
      if (seen.has(cursor)) {
        errors.push({
          path: row.id,
          message: `O item "${row.label}" está em um ciclo de hierarquia (é subitem de si mesmo ou de um descendente).`,
        });
        break;
      }
      seen.add(cursor);
      cursor = parents.get(cursor) ?? null;
    }
  }

  return errors;
}

/** Escapa um literal de string TypeScript (aspas simples). */
function quote(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/** Formata um nó como objeto TS (uma ou múltiplas linhas, se tiver filhos). */
function formatNode(node: NavNode, indent: string): string {
  const inner = `${indent}  `;
  const label = `label: ${quote(node.label)}`;
  const href = `href: ${quote(node.href)}`;
  if (node.children.length === 0) {
    return `${indent}{ ${label}, ${href} },`;
  }
  const children = node.children.map((child) => formatNode(child, `${inner}  `)).join('\n');
  return [`${indent}{`, `${inner}${label},`, `${inner}${href},`, `${inner}children: [`, children, `${inner}],`, `${indent}},`].join('\n');
}

/** Preâmbulo fixo do módulo gerado (tipos + helpers consumidos pelo `SiteHeader`). */
const MODULE_PREAMBLE = `/**
 * Estrutura do cabeçalho do portal (\`SiteHeader\`).
 *
 * ARQUIVO GERADO PELO CMS (issue #12 — editor de Cabeçalho/Menus).
 * Edite o cabeçalho na Área do Webmaster do CMS; alterações manuais aqui serão
 * sobrepostas na próxima publicação estrutural.
 */

export interface NavItem {
  label: string;
  href: string;
  /** Submenu (opcional): itens exibidos ao abrir o item pai. */
  children?: readonly NavItem[];
}
`;

/** Rodapé fixo do módulo gerado (`CONTENT_PREFIXES` + `isCurrent`). */
const MODULE_FOOTER = `const CONTENT_PREFIXES = [
  '/textos/',
  '/classicos/',
  '/estudo/',
  '/analises/',
  '/trilhas/',
  '/glossario/',
] as const;

export function isCurrent(itemHref: string, pathname: string): boolean {
  if (itemHref === '/') return pathname === '/';
  if (itemHref === '/textos/') {
    return CONTENT_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
  }
  return pathname === itemHref || pathname.startsWith(itemHref);
}
`;

/**
 * Serializa a árvore de navegação no **texto completo** de
 * `src/data/navigation.ts`, determinístico (mesma árvore → mesmo arquivo).
 *
 * @param tree Árvore montada por `buildNavigationTree`.
 * @returns Conteúdo do arquivo (termina com uma quebra de linha).
 */
export function serializeNavigationModule(tree: NavigationTree): string {
  const navItems = tree.items.map((item) => formatNode(item, '  ')).join('\n');
  const cta = tree.cta
    ? tree.cta
    : { id: '', kind: 'cta' as const, label: '', href: '', isExternal: false, children: [] };

  return [
    MODULE_PREAMBLE,
    `export const NAV_ITEMS: readonly NavItem[] = [\n${navItems}\n] as const;\n`,
    `export const START_CTA: NavItem = { label: ${quote(cta.label)}, href: ${quote(cta.href)} };\n`,
    MODULE_FOOTER,
  ].join('\n');
}

/** Caminho relativo, no repositório `site`, do módulo de navegação. */
export const NAVIGATION_MODULE_PATH = 'src/data/navigation.ts';

/** Prefixo de branch editorial para publicações estruturais de navegação. */
export const NAVIGATION_BRANCH_PREFIX = 'editorial/navigation-';
