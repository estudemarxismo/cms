/**
 * Modelo/auxiliares do editor de **Categorias do Atlas** do Webmaster (issue #14
 * / Fase 3.3).
 *
 * Espelha, no cliente, o contrato do serializador do backend
 * (`apps/api/src/services/category-meta-serializer.ts`): monta os metadados de
 * apresentação a partir das linhas de `categories` e valida antes de publicar. A
 * **validação cruzada com o acervo** (nenhum slug em uso pode desaparecer) é
 * feita no servidor — a UI antecipa as regras de campo/unicidade/cobertura.
 */
import { CATEGORIES } from '@estudemarxismo/shared';

/** Categoria como devolvida pela API (`mapCategory` de `/api/catalog/categories`). */
export interface CategoryDto {
  id: string;
  slug: string;
  code: string;
  title: string;
  shortTitle: string;
  cssToken: string;
  colorHex: string;
  description: string;
  position: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Corpo aceito ao atualizar uma categoria (`PATCH /api/catalog/categories/:id`). */
export interface UpdateCategoryInput {
  slug?: string;
  code?: string;
  title?: string;
  shortTitle?: string;
  cssToken?: string;
  colorHex?: string;
  description?: string;
  position?: number;
}

/** Metadados de apresentação de uma categoria (formato do site). */
export interface CategoryMetaPreview {
  id: string;
  slug: string;
  number: string;
  title: string;
  shortTitle: string;
  token: string;
  description: string;
}

/** Problema de validação (caminho + mensagem) para o `ValidationSummary`. */
export interface CategoryMetaIssue {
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

/** Conjunto canônico de slugs (fonte: `@estudemarxismo/shared`). */
export const CANONICAL_CATEGORY_SLUGS: readonly string[] = CATEGORIES;

/** Rótulos PT-BR dos tokens de cor (para os `<select>` do editor). */
export const CATEGORY_TOKEN_LABELS: Readonly<Record<string, string>> = {
  materialismo: 'Materialismo (vermelho)',
  economia: 'Economia (azul)',
  filosofia: 'Filosofia (âmbar)',
  historia: 'História (verde)',
  teoria: 'Teoria (roxo)',
  nacional: 'Nacional (terracota)',
};

/**
 * Monta a pré-visualização dos metadados a partir das categorias não arquivadas,
 * ordenadas por `position`.
 *
 * @param categories Linhas de `categories`.
 * @returns Metadados na ordem de exibição do site.
 */
export function buildCategoryMetaPreview(
  categories: readonly CategoryDto[],
): CategoryMetaPreview[] {
  return [...categories]
    .filter((category) => category.deletedAt === null)
    .sort((a, b) => a.position - b.position || a.slug.localeCompare(b.slug))
    .map((category) => ({
      id: category.id,
      slug: category.slug.trim(),
      number: category.code.trim(),
      title: category.title.trim(),
      shortTitle: category.shortTitle.trim(),
      token: category.cssToken.trim(),
      description: category.description.trim(),
    }));
}

/**
 * Valida a pré-visualização dos metadados (campos obrigatórios, unicidade,
 * domínio dos tokens e cobertura exata do conjunto canônico). A checagem de
 * referências do acervo é feita **no servidor** no momento do publish.
 *
 * @param preview Metadados montados por `buildCategoryMetaPreview`.
 * @returns Lista de problemas (vazia quando válida).
 */
export function validateCategoryMetaPreview(preview: readonly CategoryMetaPreview[]): CategoryMetaIssue[] {
  const issues: CategoryMetaIssue[] = [];

  if (preview.length === 0) {
    issues.push({ path: 'categories', message: 'Não há categorias para publicar.' });
  }

  const seenSlugs = new Set<string>();
  const seenNumbers = new Set<string>();
  preview.forEach((meta, index) => {
    const path = `categories.${index}`;
    if (meta.slug === '') {
      issues.push({ path: `${path}.slug`, message: 'Há uma categoria sem slug.' });
    } else if (seenSlugs.has(meta.slug)) {
      issues.push({ path: `${path}.slug`, message: `O slug "${meta.slug}" está duplicado.` });
    }
    seenSlugs.add(meta.slug);

    if (meta.number === '') {
      issues.push({ path: `${path}.number`, message: `A categoria "${meta.slug}" está sem número.` });
    } else if (seenNumbers.has(meta.number)) {
      issues.push({
        path: `${path}.number`,
        message: `O número "${meta.number}" está duplicado entre categorias.`,
      });
    }
    seenNumbers.add(meta.number);

    if (meta.title === '') {
      issues.push({ path: `${path}.title`, message: `A categoria "${meta.slug}" está sem título.` });
    }
    if (meta.shortTitle === '') {
      issues.push({ path: `${path}.shortTitle`, message: `A categoria "${meta.slug}" está sem título curto.` });
    }
    if (meta.description === '') {
      issues.push({ path: `${path}.description`, message: `A categoria "${meta.slug}" está sem descrição.` });
    }
    if (!CATEGORY_TOKENS.includes(meta.token)) {
      issues.push({ path: `${path}.token`, message: `O token "${meta.token}" não é válido.` });
    }
  });

  for (const slug of CANONICAL_CATEGORY_SLUGS) {
    if (!seenSlugs.has(slug)) {
      issues.push({
        path: `categories.${slug}`,
        message: `A categoria canônica "${slug}" está ausente — o portal depende dela.`,
      });
    }
  }

  return issues;
}
