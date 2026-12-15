import { describe, expect, it } from 'vitest';
import {
  CATEGORY_META,
  CONTENT_TYPES,
  USER_ROLES,
  WEBMASTER_AREAS,
  formatAuthorsList,
  parseAuthorsFromPayload,
  resolveContentRelativePath,
  validateSiteContentPayload,
} from '../src/index.js';

describe('@estudemarxismo/shared contratos base e schemas do site', () => {
  it('define os 3 papéis editoriais e administrativos esperados', () => {
    expect(USER_ROLES).toEqual(['escritor', 'revisor', 'webmaster']);
  });

  it('cobre todos os tipos de conteúdo e áreas do Webmaster (incluindo cabeçalho e rodapé)', () => {
    expect(CONTENT_TYPES).toEqual(['textos', 'analises', 'glossario', 'trilhas', 'timeline']);
    expect(WEBMASTER_AREAS).toContain('header');
    expect(WEBMASTER_AREAS).toContain('footer');
    expect(Object.keys(CATEGORY_META)).toHaveLength(6);
    expect(CATEGORY_META['questao-nacional-colonial']).toBeDefined();
  });

  it('resolve corretamente caminhos relativos .mdx e .json compatíveis com estudemarxismo/site', () => {
    expect(resolveContentRelativePath('textos', 'manifesto-comunista')).toBe(
      'src/content/textos/pt-br/manifesto-comunista.mdx',
    );
    expect(resolveContentRelativePath('glossario', 'mais-valia')).toBe(
      'src/content/glossario/pt-br/mais-valia.mdx',
    );
    expect(resolveContentRelativePath('trilhas', 'introducao-marxismo')).toBe(
      'src/content/trilhas/pt-br/introducao-marxismo.json',
    );
    expect(resolveContentRelativePath('timeline', '1848-manifesto')).toBe(
      'src/content/timeline/pt-br/1848-manifesto.json',
    );
  });

  it('valida regras de proveniência (MIA + revisão de direitos autorais) e quizzes de trilhas', () => {
    const missingMiaUrl = validateSiteContentPayload('glossario', {
      termo: 'Mais-valia',
      definicao_curta: 'Valor excedente produzido pelo trabalhador não remunerado pelo capital.',
      categoria_principal: 'economia-politica',
      status: 'publicado',
      licenca: 'CC BY-SA 4.0',
      fonte_nome: 'Marxists Internet Archive (MIA)',
      revisao_direitos_autorais: false,
    });

    expect(missingMiaUrl.success).toBe(false);
    if (!missingMiaUrl.success) {
      expect(missingMiaUrl.fieldErrors.revisao_direitos_autorais?.[0]).toContain(
        'revisao_direitos_autorais: true',
      );
      expect(missingMiaUrl.fieldErrors.fonte_url?.[0]).toContain('fonte_url é obrigatória');
    }

    const invalidQuiz = validateSiteContentPayload('trilhas', {
      titulo: 'Trilha Inicial',
      resumo: 'Percurso introdutório ao materialismo histórico.',
      perfil: 'total-iniciante',
      ritmo_sugerido: '15 min/dia',
      tempo_total_min: 45,
      categoria_principal: 'materialismo-historico',
      licenca: 'CC BY-SA 4.0',
      fonte_nome: 'Redação Estude Marxismo',
      revisao_direitos_autorais: true,
      etapas: [
        {
          ordem: 1,
          titulo: 'Etapa 1',
          ref: 'manifesto-comunista',
          tempo_min: 20,
          objetivo: 'Compreender luta de classes.',
          quiz: {
            pergunta: 'Qual é o motor da história segundo o Manifesto?',
            opcoes: ['A luta de classes', 'A geografia'],
            resposta_correta: 3, // índice fora do range
            explicacao: 'A abertura do capítulo I afirma que a história é a história da luta de classes.',
          },
        },
      ],
    });
    expect(invalidQuiz.success).toBe(false);
    if (!invalidQuiz.success) {
      expect(invalidQuiz.fieldErrors['etapas.0.quiz.resposta_correta']?.[0]).toContain(
        'índice válido',
      );
    }

    // Soft Delete no site: aceita status "arquivado" e "excluido" + deleted_at ISO
    const softDeletedSite = validateSiteContentPayload('textos', {
      titulo: 'Obra Despublicada Logicamente',
      resumo: 'Registro preservado no Git com status excluido para nunca haver remoção física.',
      autor: 'Karl Marx',
      autor_slug: 'karl-marx',
      ano: 1848,
      categoria_principal: 'materialismo-historico',
      nivel_leitura: 'iniciante',
      tempo_leitura_min: 10,
      status: 'excluido',
      deleted_at: '2026-12-15T14:00:00.000Z',
      licenca: 'Dominio Publico',
      fonte_nome: 'Redação Estude Marxismo',
      revisao_direitos_autorais: true,
    });
    expect(softDeletedSite.success).toBe(true);

    // Múltiplos autores (#27): formatação, parsing retrocompatível e validação Zod
    expect(
      formatAuthorsList([
        { nome: 'Karl Marx' },
        { nome: 'Friedrich Engels' },
        { nome: 'Vladimir Lenin' },
      ]),
    ).toBe('Karl Marx, Friedrich Engels e Vladimir Lenin');

    expect(
      parseAuthorsFromPayload({
        autor: 'Karl Marx e Friedrich Engels',
        autor_slug: 'marx-engels',
      }),
    ).toEqual([
      { nome: 'Karl Marx', slug: 'karl-marx' },
      { nome: 'Friedrich Engels', slug: 'friedrich-engels' },
    ]);

    const multiAuthorValid = validateSiteContentPayload('textos', {
      titulo: 'Manifesto do Partido Comunista',
      resumo: 'Obra fundadora do materialismo histórico escrita em coautoria em 1848.',
      autor: 'Karl Marx e Friedrich Engels',
      autor_slug: 'karl-marx-friedrich-engels',
      autores: [
        { nome: 'Karl Marx', slug: 'karl-marx' },
        { nome: 'Friedrich Engels', slug: 'friedrich-engels' },
      ],
      ano: 1848,
      categoria_principal: 'materialismo-historico',
      nivel_leitura: 'iniciante',
      tempo_leitura_min: 14,
      status: 'publicado',
      licenca: 'Dominio Publico',
      fonte_nome: 'Redação Estude Marxismo',
      revisao_direitos_autorais: true,
    });
    expect(multiAuthorValid.success).toBe(true);
  });
});
