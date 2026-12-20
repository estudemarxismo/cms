import { describe, expect, it } from 'vitest';
import {
  buildFaqStructure,
  serializeFaqModule,
  validateFaqStructure,
  type FaqGroupRow,
  type FaqItemRow,
} from '../src/services/faq-serializer.js';

/**
 * Serializador do FAQ (issue #14 / Fase 3.3): montagem, validação e geração
 * determinística do módulo `src/data/faq.ts` do site.
 */

function group(overrides: Partial<FaqGroupRow> & { id: string; slug: string }): FaqGroupRow {
  return {
    eyebrow: '01 // Grupo',
    title: 'Título do grupo',
    position: 0,
    ...overrides,
  };
}

function item(overrides: Partial<FaqItemRow> & { id: string; groupId: string }): FaqItemRow {
  return {
    question: 'Pergunta?',
    answer: 'Resposta.',
    linkLabel: null,
    linkHref: null,
    position: 0,
    ...overrides,
  };
}

describe('buildFaqStructure', () => {
  it('ordena grupos e perguntas por position e usa o slug como id', () => {
    const structure = buildFaqStructure(
      [
        group({ id: 'g2', slug: 'segundo', position: 2 }),
        group({ id: 'g1', slug: 'primeiro', position: 1 }),
      ],
      [
        item({ id: 'i2', groupId: 'g1', position: 2, question: 'Segunda?' }),
        item({ id: 'i1', groupId: 'g1', position: 1, question: 'Primeira?' }),
        item({ id: 'i3', groupId: 'g2', position: 1 }),
      ],
    );

    expect(structure.map((g) => g.id)).toEqual(['primeiro', 'segundo']);
    expect(structure[0].items.map((i) => i.question)).toEqual(['Primeira?', 'Segunda?']);
  });

  it('descarta grupos sem perguntas', () => {
    const structure = buildFaqStructure(
      [group({ id: 'g1', slug: 'vazio' }), group({ id: 'g2', slug: 'cheio', position: 1 })],
      [item({ id: 'i1', groupId: 'g2' })],
    );
    expect(structure.map((g) => g.id)).toEqual(['cheio']);
  });

  it('só inclui o par rótulo+destino quando ambos existem', () => {
    const structure = buildFaqStructure(
      [group({ id: 'g1', slug: 'g' })],
      [
        item({ id: 'i1', groupId: 'g1', linkLabel: 'Ler', linkHref: '/sobre/' }),
        item({ id: 'i2', groupId: 'g1', position: 1, linkLabel: 'Órfão', linkHref: null }),
      ],
    );
    expect(structure[0].items[0].linkLabel).toBe('Ler');
    expect(structure[0].items[0].linkHref).toBe('/sobre/');
    expect(structure[0].items[1].linkLabel).toBeUndefined();
    expect(structure[0].items[1].linkHref).toBeUndefined();
  });
});

describe('validateFaqStructure', () => {
  const valid = buildFaqStructure(
    [group({ id: 'g1', slug: 'g' })],
    [item({ id: 'i1', groupId: 'g1' })],
  );

  it('aceita uma estrutura válida', () => {
    expect(validateFaqStructure(valid)).toEqual([]);
  });

  it('recusa FAQ vazio', () => {
    const errors = validateFaqStructure([]);
    expect(errors.some((e) => e.path === 'groups')).toBe(true);
  });

  it('recusa pergunta sem resposta', () => {
    const structure = buildFaqStructure(
      [group({ id: 'g1', slug: 'g' })],
      [item({ id: 'i1', groupId: 'g1', answer: '' })],
    );
    const errors = validateFaqStructure(structure);
    expect(errors.some((e) => e.path.endsWith('.answer'))).toBe(true);
  });

  it('recusa rótulo sem destino (par incompleto)', () => {
    const structure = buildFaqStructure(
      [group({ id: 'g1', slug: 'g' })],
      [item({ id: 'i1', groupId: 'g1', linkLabel: 'Ler', linkHref: null })],
    );
    // buildFaqStructure descarta o rótulo órfão; forçamos o par inválido à mão.
    structure[0].items[0].linkLabel = 'Ler';
    const errors = validateFaqStructure(structure);
    expect(errors.some((e) => e.path.endsWith('.link'))).toBe(true);
  });

  it('recusa link interno que não corresponde a nenhuma rota', () => {
    const structure = buildFaqStructure(
      [group({ id: 'g1', slug: 'g' })],
      [item({ id: 'i1', groupId: 'g1', linkLabel: 'Ler', linkHref: '/rota-inexistente/' })],
    );
    const errors = validateFaqStructure(structure);
    expect(errors.some((e) => e.message.includes('não corresponde a nenhuma rota'))).toBe(true);
  });

  it('aceita link externo', () => {
    const structure = buildFaqStructure(
      [group({ id: 'g1', slug: 'g' })],
      [item({ id: 'i1', groupId: 'g1', linkLabel: 'Site', linkHref: 'https://example.org/' })],
    );
    expect(validateFaqStructure(structure)).toEqual([]);
  });

  it('achado W3 — recusa esquema não permitido no link de aprofundamento', () => {
    const structure = buildFaqStructure(
      [group({ id: 'g1', slug: 'g' })],
      [
        item({ id: 'i1', groupId: 'g1', linkLabel: 'Clique', linkHref: 'javascript:alert(1)' }),
        item({
          id: 'i2',
          groupId: 'g1',
          position: 1,
          linkLabel: 'Dados',
          linkHref: 'data:text/html,<script>alert(1)</script>',
        }),
      ],
    );
    const errors = validateFaqStructure(structure);
    const blocked = errors.filter((e) => e.message.includes('não é permitido'));
    expect(blocked).toHaveLength(2);
    expect(blocked.map((e) => e.path)).toEqual(['groups.0.items.0.linkHref', 'groups.0.items.1.linkHref']);
    expect(blocked[0].message).toContain('javascript:');
  });

  it('achado W3 — aceita https, mailto, tel, rota interna e âncora', () => {
    const structure = buildFaqStructure(
      [group({ id: 'g1', slug: 'g' })],
      [
        item({ id: 'i1', groupId: 'g1', linkLabel: 'MIA', linkHref: 'https://www.marxists.org/' }),
        item({
          id: 'i2',
          groupId: 'g1',
          position: 1,
          linkLabel: 'E-mail',
          linkHref: 'mailto:contato@estudemarxismo.com.br',
        }),
        item({
          id: 'i3',
          groupId: 'g1',
          position: 2,
          linkLabel: 'Telefone',
          linkHref: 'tel:+5511999999999',
        }),
        item({ id: 'i4', groupId: 'g1', position: 3, linkLabel: 'Sobre', linkHref: '/sobre/' }),
        item({ id: 'i5', groupId: 'g1', position: 4, linkLabel: 'Atalho', linkHref: '#conteudo' }),
      ],
    );
    expect(validateFaqStructure(structure)).toEqual([]);
  });
});

describe('serializeFaqModule', () => {
  it('gera um módulo tipado e determinístico', () => {
    const structure = buildFaqStructure(
      [group({ id: 'g1', slug: 'comecar', eyebrow: '01 // Início', title: 'Começo' })],
      [
        item({
          id: 'i1',
          groupId: 'g1',
          question: 'Pergunta?',
          answer: 'Resposta.',
          linkLabel: 'Ler',
          linkHref: '/sobre/',
        }),
      ],
    );
    const out = serializeFaqModule(structure);
    expect(out).toContain('export const FAQ_GROUPS');
    expect(out).toContain("id: 'comecar',");
    expect(out).toContain("question: 'Pergunta?',");
    expect(out).toContain("linkHref: '/sobre/',");
    expect(serializeFaqModule(structure)).toBe(out);
  });

  it("escapa apóstrofos no texto", () => {
    const structure = buildFaqStructure(
      [group({ id: 'g1', slug: 'g' })],
      [item({ id: 'i1', groupId: 'g1', question: "O que é 'mais-valia'?" })],
    );
    const out = serializeFaqModule(structure);
    expect(out).toContain("question: 'O que é \\'mais-valia\\'?',");
  });
});
