import { describe, expect, it } from 'vitest';
import { CATEGORIES } from '@estudemarxismo/shared';
import {
  buildCategoryMetaStructure,
  serializeCategoryMetaModule,
  validateCategoryMetaStructure,
  type CategoryRow,
} from '../src/services/category-meta-serializer.js';

/**
 * Serializador dos metadados de categoria (issue #14 / Fase 3.3). O foco é a
 * **validação cruzada com o acervo**: nenhum slug referenciado por conteúdo ativo
 * pode desaparecer da publicação.
 */

function row(overrides: Partial<CategoryRow> & { slug: string }): CategoryRow {
  return {
    id: `cat-${overrides.slug}`,
    code: '01',
    title: 'Título',
    shortTitle: 'Curto',
    cssToken: 'materialismo',
    description: 'Descrição.',
    position: 0,
    deletedAt: null,
    ...overrides,
  };
}

/** As 6 linhas canônicas (uma por slug), com número/token válidos. */
function canonicalRows(): CategoryRow[] {
  return CATEGORIES.map((slug, index) =>
    row({
      slug,
      code: String(index + 1).padStart(2, '0'),
      cssToken: ['materialismo', 'economia', 'filosofia', 'historia', 'teoria', 'nacional'][index],
      position: index,
    }),
  );
}

describe('buildCategoryMetaStructure', () => {
  it('ordena por position e ignora linhas arquivadas', () => {
    const structure = buildCategoryMetaStructure([
      row({ slug: 'b', position: 2 }),
      row({ slug: 'a', position: 1 }),
      row({ slug: 'z', position: 0, deletedAt: '2026-01-01T00:00:00.000Z' }),
    ]);
    expect(structure.map((m) => m.slug)).toEqual(['a', 'b']);
  });

  it('mapeia code→number e cssToken→token', () => {
    const [meta] = buildCategoryMetaStructure([row({ slug: 'a', code: '07', cssToken: 'teoria' })]);
    expect(meta.number).toBe('07');
    expect(meta.token).toBe('teoria');
  });
});

describe('validateCategoryMetaStructure', () => {
  it('aceita o conjunto canônico completo', () => {
    const structure = buildCategoryMetaStructure(canonicalRows());
    expect(validateCategoryMetaStructure(structure, [])).toEqual([]);
  });

  it('recusa quando falta uma categoria canônica', () => {
    const structure = buildCategoryMetaStructure(canonicalRows().slice(1));
    const errors = validateCategoryMetaStructure(structure, []);
    expect(errors.some((e) => e.message.includes('canônica') && e.message.includes('ausente'))).toBe(
      true,
    );
  });

  it('recusa slug não canônico', () => {
    const structure = buildCategoryMetaStructure([
      ...canonicalRows(),
      row({ slug: 'extra', code: '09', position: 9 }),
    ]);
    const errors = validateCategoryMetaStructure(structure, []);
    expect(errors.some((e) => e.message.includes('não é canônica'))).toBe(true);
  });

  it('recusa token de cor inválido', () => {
    const structure = buildCategoryMetaStructure(canonicalRows());
    structure[0].token = 'roxo';
    const errors = validateCategoryMetaStructure(structure, []);
    expect(errors.some((e) => e.path.endsWith('.token'))).toBe(true);
  });

  it('recusa número duplicado', () => {
    const structure = buildCategoryMetaStructure(canonicalRows());
    structure[1].number = structure[0].number;
    const errors = validateCategoryMetaStructure(structure, []);
    expect(errors.some((e) => e.message.includes('duplicado'))).toBe(true);
  });

  it('recusa descrição vazia', () => {
    const structure = buildCategoryMetaStructure(canonicalRows());
    structure[0].description = '';
    const errors = validateCategoryMetaStructure(structure, []);
    expect(errors.some((e) => e.path.endsWith('.description'))).toBe(true);
  });

  it('BLOQUEIA remover um slug ainda referenciado pelo acervo (validação cruzada)', () => {
    // Cenário: a categoria canônica foi arquivada, mas o acervo ainda a referencia.
    const structure = buildCategoryMetaStructure(canonicalRows().slice(1)); // sem 'materialismo-historico'
    const errors = validateCategoryMetaStructure(structure, ['materialismo-historico']);
    expect(
      errors.some(
        (e) =>
          e.message.includes('materialismo-historico') &&
          e.message.includes('referenciada por conteúdos'),
      ),
    ).toBe(true);
  });
});

describe('serializeCategoryMetaModule', () => {
  it('gera um módulo tipado e determinístico', () => {
    const structure = buildCategoryMetaStructure(canonicalRows());
    const out = serializeCategoryMetaModule(structure);
    expect(out).toContain('export const CATEGORY_META_DATA');
    expect(out).toContain('export type CategoryToken');
    expect(out).toContain("slug: 'materialismo-historico',");
    expect(out).toContain("token: 'materialismo',");
    expect(serializeCategoryMetaModule(structure)).toBe(out);
  });
});
