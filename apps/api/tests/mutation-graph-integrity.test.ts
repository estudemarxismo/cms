import { describe, expect, it } from 'vitest';
import {
  detectPrerequisiteCycles,
  graphRefsFromPayload,
  resolveGraphLanguage,
  validateGraphIntegrity,
  GRAPH_TYPE_LABELS,
  type GraphNodeInput,
  type GraphNodeRefs,
} from '../src/services/graph-integrity.js';

/**
 * Issue #72 (Fase 6) — testes adicionais para matar mutantes sobreviventes do
 * validador puro do Grafo de Conhecimento (`graph-integrity.ts`): normalização de
 * payloads, idioma, DFS determinístico e substituição do draft no catálogo.
 */

function refs(overrides: Partial<GraphNodeRefs> = {}): GraphNodeRefs {
  return {
    preRequisitos: [],
    proximoTopico: null,
    conceitosChave: [],
    relacionados: [],
    etapas: [],
    ...overrides,
  };
}

describe('#72 — graphRefsFromPayload (tolerância a tipos)', () => {
  it('retorna vazios quando os campos não são arrays', () => {
    expect(
      graphRefsFromPayload({ pre_requisitos: 'x', conceitos_chave: 1, relacionados: null }),
    ).toEqual(refs());
  });

  it('filtra itens não-string e em branco, aplicando trim', () => {
    expect(
      graphRefsFromPayload({
        pre_requisitos: ['a', 5, '', '  ', ' b '] as unknown[],
        conceitos_chave: ['c', null] as unknown[],
        relacionados: [' d '],
      }),
    ).toEqual(refs({ preRequisitos: ['a', 'b'], conceitosChave: ['c'], relacionados: ['d'] }));
  });

  it('normaliza proximo_topico (string com trim; demais tipos → null)', () => {
    expect(graphRefsFromPayload({ proximo_topico: '  c  ' }).proximoTopico).toBe('c');
    expect(graphRefsFromPayload({ proximo_topico: 7 }).proximoTopico).toBeNull();
    expect(graphRefsFromPayload({ proximo_topico: '   ' }).proximoTopico).toBeNull();
  });

  it('extrai etapas[].ref apenas de objetos com ref string não vazia', () => {
    expect(
      graphRefsFromPayload({
        etapas: [{ ref: 'f' }, { ref: '  ' }, { ordem: 1 }, null, 'x', { ref: ' g ' }],
      }).etapas,
    ).toEqual(['f', 'g']);
  });
});

describe('#72 — resolveGraphLanguage', () => {
  it('aceita es/en e cai para pt-br em qualquer outro valor', () => {
    expect(resolveGraphLanguage({ idioma: 'es' })).toBe('es');
    expect(resolveGraphLanguage({ idioma: 'en' })).toBe('en');
    expect(resolveGraphLanguage({ idioma: 'pt-br' })).toBe('pt-br');
    expect(resolveGraphLanguage({ idioma: 'fr' })).toBe('pt-br');
    expect(resolveGraphLanguage({})).toBe('pt-br');
  });
});

describe('#72 — detectPrerequisiteCycles (determinismo e tipos de aresta)', () => {
  it('ignora arestas que não são pre_requisito', () => {
    expect(
      detectPrerequisiteCycles([
        { source: 'a', target: 'b', type: 'relacionado' },
        { source: 'b', target: 'a', type: 'proximo_topico' },
      ]),
    ).toEqual([]);
  });

  it('percorre vizinhos em ordem determinística (pt-BR)', () => {
    // a aponta primeiro para c e depois para b; a DFS ordena para [b, c] e o
    // primeiro ciclo encontrado é a→b→a.
    expect(
      detectPrerequisiteCycles([
        { source: 'a', target: 'c', type: 'pre_requisito' },
        { source: 'a', target: 'b', type: 'pre_requisito' },
        { source: 'b', target: 'a', type: 'pre_requisito' },
        { source: 'c', target: 'a', type: 'pre_requisito' },
      ]),
    ).toEqual([
      ['a', 'b', 'a'],
      ['a', 'c', 'a'],
    ]);
  });

  it('recorta o ciclo a partir do nó de entrada (não inclui o caminho até ele)', () => {
    expect(
      detectPrerequisiteCycles([
        { source: 'a', target: 'b', type: 'pre_requisito' },
        { source: 'b', target: 'c', type: 'pre_requisito' },
        { source: 'c', target: 'b', type: 'pre_requisito' },
      ]),
    ).toEqual([['b', 'c', 'b']]);
  });
});

describe('#72 — validateGraphIntegrity (substituição do draft e mensagens)', () => {
  const catalog: GraphNodeInput[] = [
    { slug: 'mais-valia', type: 'glossario', refs: refs() },
    { slug: 'dup', type: 'textos', refs: refs() },
    { slug: 'dup', type: 'glossario', refs: refs() },
  ];

  it('o draft substitui a entrada de mesmo slug+tipo no catálogo', () => {
    const comReferenciaQuebrada: GraphNodeInput[] = [
      // No catálogo, `x` referencia um slug inexistente → quebrado.
      { slug: 'x', type: 'textos', refs: refs({ preRequisitos: ['fantasma'] }) },
      { slug: 'mais-valia', type: 'glossario', refs: refs() },
    ];
    // O draft corrige `x` (mesmo slug+tipo) e remove a versão quebrada do catálogo.
    const report = validateGraphIntegrity(comReferenciaQuebrada, {
      slug: 'x',
      type: 'textos',
      refs: refs(),
    });
    expect(report.ok).toBe(true);
    expect(report.errors).toEqual([]);
  });

  it('o draft NÃO descarta os demais nós do catálogo (referência quebrada de terceiro é reportada)', () => {
    const outros: GraphNodeInput[] = [
      { slug: 'quebrado', type: 'textos', refs: refs({ preRequisitos: ['fantasma'] }) },
    ];
    const report = validateGraphIntegrity(outros, { slug: 'z', type: 'textos', refs: refs() });
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.code === 'BROKEN_REFERENCE' && e.sourceSlug === 'quebrado')).toBe(
      true,
    );
  });

  it('lista quebradas em pre_requisitos com mensagem citando o campo e o slug', () => {
    const report = validateGraphIntegrity(catalog, {
      slug: 'novo',
      type: 'textos',
      refs: refs({ preRequisitos: ['inexistente'] }),
    });
    expect(report.ok).toBe(false);
    const issue = report.errors.find((e) => e.code === 'BROKEN_REFERENCE');
    expect(issue?.message).toContain('Pré-requisitos');
    expect(issue?.message).toContain('inexistente');
    expect(report.brokenReferences[0]).toMatchObject({
      sourceSlug: 'novo',
      field: 'pre_requisitos',
      targetSlug: 'inexistente',
    });
  });

  it('conceito-chave fora do glossário cita o tipo real encontrado', () => {
    const comTexto: GraphNodeInput[] = [
      { slug: 'mais-valia', type: 'glossario', refs: refs() },
      { slug: 'texto-alvo', type: 'textos', refs: refs() },
    ];
    const report = validateGraphIntegrity(comTexto, {
      slug: 'novo',
      type: 'textos',
      refs: refs({ conceitosChave: ['texto-alvo'] }),
    });
    const issue = report.errors.find((e) => e.code === 'NON_GLOSSARY_KEY_CONCEPT');
    expect(issue?.message).toContain(GRAPH_TYPE_LABELS.textos);
    expect(issue?.message).toContain('Glossário');
  });

  it('duplicados entre coleções são listados em ordem pt-BR', () => {
    const report = validateGraphIntegrity([
      { slug: 'zzz', type: 'textos', refs: refs() },
      { slug: 'zzz', type: 'glossario', refs: refs() },
      { slug: 'aaa', type: 'trilhas', refs: refs() },
      { slug: 'aaa', type: 'timeline', refs: refs() },
    ]);
    expect(report.duplicateSlugs).toEqual(['aaa', 'zzz']);
    const dupIssue = report.errors.find((e) => e.code === 'DUPLICATE_SLUG');
    expect(dupIssue?.message).toContain('aaa');
  });

  it('registera o ciclo e expõe o slug de origem', () => {
    const report = validateGraphIntegrity([
      { slug: 'a', type: 'textos', refs: refs({ preRequisitos: ['b'] }) },
      { slug: 'b', type: 'textos', refs: refs({ preRequisitos: ['a'] }) },
    ]);
    expect(report.prerequisiteCycles).toEqual([['a', 'b', 'a']]);
    const cycleIssue = report.errors.find((e) => e.code === 'PREREQUISITE_CYCLE');
    expect(cycleIssue?.slug).toBe('a');
    expect(cycleIssue?.message).toContain('→');
  });
});
