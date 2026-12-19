import { CATEGORIES } from '@estudemarxismo/shared';

/**
 * Serializador **seguro** entre o modelo de categorias do CMS (`categories`) e o
 * módulo `src/data/category-meta.ts` do repositório `site` (issue #14 — editor de
 * Categorias do Atlas / Fase 3.3).
 *
 * - `buildCategoryMetaStructure` ordena as categorias não arquivadas por
 *   `position` e mapeia para os metadados de apresentação do site;
 * - `validateCategoryMetaStructure` valida campos obrigatórios, unicidade de
 *   slug/número, o domínio dos tokens de cor **e** — o ponto de **segurança** —
 *   a cobertura exata do conjunto canônico de categorias e a presença de todo
 *   slug ainda referenciado pelo acervo (validação cruzada com o conteúdo);
 * - `serializeCategoryMetaModule` gera o **texto do arquivo** de forma
 *   determinística, com um preâmbulo fixo (tipos) que reproduz o contrato
 *   consumido por `src/lib/catalog.ts`.
 *
 * O publish (`routes/webmaster-categories.ts`) executa `astro check` no worktree
 * antes de abrir o PR, então um módulo gerado que não compile é barrado.
 */

/** Linha de `categories` relevante para a serialização (subconjunto). */
export interface CategoryRow {
  id: string;
  slug: string;
  code: string;
  title: string;
  shortTitle: string;
  cssToken: string;
  description: string;
  position: number;
  deletedAt: string | null;
}

/** Metadados de apresentação de uma categoria (formato do site). */
export interface CategoryMetaNode {
  slug: string;
  number: string;
  title: string;
  shortTitle: string;
  token: string;
  description: string;
}

/** Problema de validação das categorias (caminho + mensagem PT-BR). */
export interface CategoryMetaValidationError {
  path: string;
  message: string;
}

/** Tokens de cor válidos (espelha `CategoryToken` do site). */
export const CATEGORY_TOKENS: readonly string[] = [
  'materialismo',
  'economia',
  'filosofia',
  'historia',
  'teoria',
  'nacional',
];

/** Caminho relativo, no repositório `site`, do módulo de categorias. */
export const CATEGORY_META_MODULE_PATH = 'src/data/category-meta.ts';

/** Prefixo de branch editorial para publicações estruturais das categorias. */
export const CATEGORY_META_BRANCH_PREFIX = 'editorial/categories-';

/**
 * Monta a estrutura de metadados a partir das linhas de `categories` (já
 * filtradas para as não arquivadas), ordenadas por `position`.
 *
 * @param rows Linhas de `categories` (não deletadas).
 * @returns Metadados na ordem de exibição do site.
 */
export function buildCategoryMetaStructure(rows: readonly CategoryRow[]): CategoryMetaNode[] {
  return [...rows]
    .filter((row) => row.deletedAt === null)
    .sort((a, b) => a.position - b.position || a.slug.localeCompare(b.slug))
    .map((row) => ({
      slug: row.slug.trim(),
      number: row.code.trim(),
      title: row.title.trim(),
      shortTitle: row.shortTitle.trim(),
      token: row.cssToken.trim(),
      description: row.description.trim(),
    }));
}

/**
 * Valida a estrutura de metadados das categorias. Regras:
 *
 * - não vazia; cada campo textual obrigatório;
 * - `token` dentro de {@link CATEGORY_TOKENS};
 * - slug e número únicos;
 * - **cobertura exata** do conjunto canônico `CATEGORIES` do shared (o site
 *   depende dos 6 slugs canônicos em `CATEGORY_META`);
 * - **validação cruzada (segurança):** todo slug referenciado por conteúdo ativo
 *   do acervo precisa estar presente — remover acidentalmente um slug em uso é
 *   bloqueado aqui, não só na UX.
 *
 * @param structure Estrutura montada por `buildCategoryMetaStructure`.
 * @param referencedSlugs Slugs de categoria referenciados por conteúdo ativo.
 * @returns Lista de problemas (vazia quando válida).
 */
export function validateCategoryMetaStructure(
  structure: readonly CategoryMetaNode[],
  referencedSlugs: readonly string[],
): CategoryMetaValidationError[] {
  const errors: CategoryMetaValidationError[] = [];

  if (structure.length === 0) {
    errors.push({ path: 'categories', message: 'Não há categorias para publicar.' });
  }

  const seenSlugs = new Set<string>();
  const seenNumbers = new Set<string>();
  structure.forEach((meta, index) => {
    const path = `categories.${index}`;
    if (meta.slug === '') {
      errors.push({ path: `${path}.slug`, message: 'Há uma categoria sem slug.' });
    } else if (seenSlugs.has(meta.slug)) {
      errors.push({
        path: `${path}.slug`,
        message: `O slug "${meta.slug}" está duplicado — use slugs únicos.`,
      });
    }
    seenSlugs.add(meta.slug);

    if (meta.number === '') {
      errors.push({ path: `${path}.number`, message: `A categoria "${meta.slug}" está sem número.` });
    } else if (seenNumbers.has(meta.number)) {
      errors.push({
        path: `${path}.number`,
        message: `O número "${meta.number}" está duplicado entre categorias.`,
      });
    }
    seenNumbers.add(meta.number);

    if (meta.title === '') {
      errors.push({ path: `${path}.title`, message: `A categoria "${meta.slug}" está sem título.` });
    }
    if (meta.shortTitle === '') {
      errors.push({
        path: `${path}.shortTitle`,
        message: `A categoria "${meta.slug}" está sem título curto.`,
      });
    }
    if (meta.description === '') {
      errors.push({
        path: `${path}.description`,
        message: `A categoria "${meta.slug}" está sem descrição.`,
      });
    }
    if (!CATEGORY_TOKENS.includes(meta.token)) {
      errors.push({
        path: `${path}.token`,
        message: `O token "${meta.token}" da categoria "${meta.slug}" não é válido (use: ${CATEGORY_TOKENS.join(', ')}).`,
      });
    }
  });

  // Cobertura exata do conjunto canônico (o site tipa CATEGORY_META por ele).
  const canonical = new Set<string>(CATEGORIES);
  for (const slug of CATEGORIES) {
    if (!seenSlugs.has(slug)) {
      errors.push({
        path: `categories.${slug}`,
        message: `A categoria canônica "${slug}" está ausente — o portal depende dela e não pode publicar sem este slug.`,
      });
    }
  }
  for (const meta of structure) {
    if (meta.slug !== '' && !canonical.has(meta.slug)) {
      errors.push({
        path: `categories.${meta.slug}`,
        message: `A categoria "${meta.slug}" não é canônica — adicionar categorias exige release do pacote compartilhado e ajuste do site.`,
      });
    }
  }

  // Validação cruzada com o acervo: nenhum slug em uso pode desaparecer.
  for (const slug of referencedSlugs) {
    if (!seenSlugs.has(slug)) {
      errors.push({
        path: `categories.${slug}`,
        message: `A categoria "${slug}" ainda é referenciada por conteúdos do acervo e não pode ser removida da publicação.`,
      });
    }
  }

  return errors;
}

/** Escapa um literal de string TypeScript (aspas simples). */
function quote(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/** Formata uma categoria como objeto TS multi-linha. */
function formatMeta(meta: CategoryMetaNode): string {
  return [
    '  {',
    `    slug: ${quote(meta.slug)},`,
    `    number: ${quote(meta.number)},`,
    `    title: ${quote(meta.title)},`,
    `    shortTitle: ${quote(meta.shortTitle)},`,
    `    token: ${quote(meta.token)},`,
    `    description: ${quote(meta.description)},`,
    '  },',
  ].join('\n');
}

/** Preâmbulo fixo do módulo gerado (tipos consumidos por `src/lib/catalog.ts`). */
const MODULE_PREAMBLE = `/**
 * Metadados de apresentação das **categorias do Atlas Dialético**.
 *
 * ARQUIVO GERADO PELO CMS (issue #14 — editor de Categorias). Edite título,
 * subtítulo, número, token e descrição na Área do Webmaster do CMS; alterações
 * manuais aqui serão sobrepostas na próxima publicação estrutural.
 *
 * Consumido por \`src/lib/catalog.ts\`, que remonta o mapa \`CATEGORY_META\`
 * indexado pelo slug. A lista precisa cobrir exatamente \`CATEGORIAS_PRINCIPAIS\`
 * (trava em \`tests/unit/category-meta-data.test.ts\`).
 */

export type CategoryToken =
  | 'materialismo'
  | 'economia'
  | 'filosofia'
  | 'historia'
  | 'teoria'
  | 'nacional';

export interface CategoryMeta {
  slug: string;
  number: string;
  title: string;
  shortTitle: string;
  token: CategoryToken;
  description: string;
}
`;

/**
 * Serializa a estrutura no **texto completo** de `src/data/category-meta.ts`,
 * determinístico (mesma estrutura → mesmo arquivo).
 *
 * @param structure Estrutura montada por `buildCategoryMetaStructure`.
 * @returns Conteúdo do arquivo (termina com uma quebra de linha).
 */
export function serializeCategoryMetaModule(structure: readonly CategoryMetaNode[]): string {
  const body = structure.map(formatMeta).join('\n');
  return [
    MODULE_PREAMBLE,
    `export const CATEGORY_META_DATA: readonly CategoryMeta[] = [\n${body}\n];\n`,
  ].join('\n');
}
