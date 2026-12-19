// @vitest-environment jsdom
//
// Issue #49 — Fase 2.4.2: editor de **trilhas** (etapas ordenáveis + quiz) e
// pré-visualização do player.
//
// Cobre o que a issue pede além da fundação (#41): o **construtor de quiz** do
// schema (`quiz` da etapa: 2–4 alternativas, exatamente uma correta, explicação),
// a **ordenação** das etapas de verdade (`ordem` acompanha a posição na lista — o
// site ordena o roteiro por esse campo) e o **preview** na forma do aluno.
import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateSiteContentPayload } from '@estudemarxismo/shared';
import { StructureEditor } from '../src/components/StructureEditor.js';
import { StructureDraftEditor } from '../src/components/StructureDraftEditor.js';
import { ToastProvider } from '../src/components/ToastProvider.js';
import { TRILHA_STRUCTURE_SPEC } from '../src/lib/structure-specs.js';
import { structureValidationItems } from '../src/lib/structure-editor.js';
import { auditA11y, formatViolations } from './helpers/a11y.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const QUIZ_VALIDO = {
  pergunta: 'Qual é a base material da história?',
  opcoes: ['As condições materiais de produção', 'As ideias dominantes'],
  resposta_correta: 0,
  explicacao: 'A produção material antecede as formas de consciência.',
};

function etapa(titulo: string, ordem: number, extra: Record<string, unknown> = {}) {
  return {
    ordem,
    titulo,
    ref: `${titulo.toLowerCase().replace(/\s+/g, '-')}-slug`,
    tempo_min: 30,
    objetivo: `Estudar ${titulo}`,
    ...extra,
  };
}

function Harness({
  initial,
  showErrors = false,
  onChangeSpy,
}: {
  initial: Record<string, unknown>;
  showErrors?: boolean;
  onChangeSpy?: (next: Record<string, unknown>) => void;
}) {
  const [value, setValue] = useState<Record<string, unknown>>(initial);
  return (
    <StructureEditor
      spec={TRILHA_STRUCTURE_SPEC}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChangeSpy?.(next);
      }}
      validate={(candidate) => validateSiteContentPayload('trilhas', candidate)}
      showErrors={showErrors}
      idPrefix="structure"
      ariaLabel="Campos da trilha"
      testId="structure-editor"
    />
  );
}

function quizBlock(index = 0) {
  return within(screen.getByTestId(`structure-editor-etapas-${index}-quiz`));
}

describe('descritor de trilhas — quiz e preview', () => {
  it('declara o campo quiz da etapa com os limites de alternativas do schema', () => {
    const etapas = TRILHA_STRUCTURE_SPEC.fields.find((field) => field.key === 'etapas');
    const quiz = etapas?.itemFields?.find((field) => field.key === 'quiz');

    expect(quiz?.kind).toBe('quiz');
    expect(quiz?.minOptions).toBe(2);
    expect(quiz?.maxOptions).toBe(4);
    // Ritmo da trilha continua declarado (campo do schema).
    expect(TRILHA_STRUCTURE_SPEC.fields.map((field) => field.key)).toContain('ritmo_sugerido');
  });

  it('declara a pré-visualização do player e a resolve pelo registro', () => {
    expect(TRILHA_STRUCTURE_SPEC.preview?.kind).toBe('trilha-player');
    expect(TRILHA_STRUCTURE_SPEC.preview?.label).toMatch(/pré-visualizar/i);
  });
});

describe('StructureEditor — construtor de quiz', () => {
  it('adiciona a verificação com duas alternativas e uma correta por padrão', () => {
    const onChangeSpy = vi.fn();
    render(<Harness initial={{ etapas: [etapa('Primeira', 1)] }} onChangeSpy={onChangeSpy} />);

    fireEvent.click(screen.getByTestId('structure-editor-etapas-0-quiz-add'));

    const next = onChangeSpy.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    const quiz = (next.etapas as Record<string, unknown>[])[0].quiz;
    expect(quiz).toEqual({ pergunta: '', opcoes: ['', ''], resposta_correta: 0, explicacao: '' });
    // Anúncio acessível no aria-live do editor.
    expect(screen.getByRole('status')).toHaveTextContent('Verificação rápida adicionada');
  });

  it('limita as alternativas entre 2 e 4 pelo descritor e mantém exatamente uma correta', () => {
    const onChangeSpy = vi.fn();
    render(
      <Harness
        initial={{ etapas: [etapa('Primeira', 1, { quiz: QUIZ_VALIDO })] }}
        onChangeSpy={onChangeSpy}
      />,
    );

    // Duas alternativas: não dá para remover (mínimo do schema).
    expect(quizBlock().getByRole('button', { name: 'Remover alternativa A' })).toBeDisabled();

    // Adiciona até o máximo (4) e então o botão fica desabilitado.
    fireEvent.click(screen.getByTestId('structure-editor-etapas-0-quiz-add-opcao'));
    fireEvent.click(screen.getByTestId('structure-editor-etapas-0-quiz-add-opcao'));
    expect(screen.getByTestId('structure-editor-etapas-0-quiz-add-opcao')).toBeDisabled();
    expect(quizBlock().getByTestId('structure-editor-etapas-0-quiz-opcao-3')).toBeInTheDocument();

    // Só um radio marcado (exatamente uma correta) e é o índice 0.
    const radios = quizBlock().getAllByRole('radio');
    expect(radios).toHaveLength(4);
    expect(radios[0]).toBeChecked();
    expect(radios.filter((radio) => (radio as HTMLInputElement).checked)).toHaveLength(1);

    fireEvent.click(radios[2]);
    expect(radios[2]).toBeChecked();
    expect(radios.filter((radio) => (radio as HTMLInputElement).checked)).toHaveLength(1);
    const next = onChangeSpy.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect((next.etapas as Record<string, unknown>[])[0].quiz).toMatchObject({
      resposta_correta: 2,
    });
  });

  it('remove a verificação somente após confirmação inline', () => {
    const onChangeSpy = vi.fn();
    render(
      <Harness
        initial={{ etapas: [etapa('Primeira', 1, { quiz: QUIZ_VALIDO })] }}
        onChangeSpy={onChangeSpy}
      />,
    );

    fireEvent.click(screen.getByTestId('structure-editor-etapas-0-quiz-remove'));
    expect(
      quizBlock().getByRole('button', { name: 'Remover quiz' }),
    ).toBeInTheDocument();

    fireEvent.click(quizBlock().getByRole('button', { name: 'Remover quiz' }));

    const next = onChangeSpy.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    expect((next.etapas as Record<string, unknown>[])[0].quiz).toBeUndefined();
    expect(screen.getByRole('status')).toHaveTextContent('Verificação rápida removida');
  });

  it('mostra os erros do schema por parte do quiz (inline e no resumo)', () => {
    const items = structureValidationItems(
      TRILHA_STRUCTURE_SPEC,
      {
        'etapas.0.quiz.explicacao': ['Too small: expected string to have >=10 characters'],
        'etapas.0.quiz.opcoes.1': ['Too small: expected string to have >=2 characters'],
        'etapas.0.quiz.resposta_correta': [
          'resposta_correta deve apontar para um índice válido em opcoes.',
        ],
      },
      'structure',
    );

    // Cada erro aponta a **parte** do quiz (não três linhas idênticas) e leva ao controle certo.
    expect(items).toEqual([
      {
        fieldKey: 'etapas.0.quiz.explicacao',
        fieldId: 'structure-etapas-0-quiz-explicacao',
        label: 'Etapa 1 — Explicação do quiz',
        message: 'Preencha este campo.',
      },
      {
        fieldKey: 'etapas.0.quiz.opcoes.1',
        fieldId: 'structure-etapas-0-quiz-opcao-1',
        label: 'Etapa 1 — Alternativa 2',
        message: 'Preencha este campo.',
      },
      {
        fieldKey: 'etapas.0.quiz.resposta_correta',
        fieldId: 'structure-etapas-0-quiz-resposta-correta',
        label: 'Etapa 1 — Resposta correta',
        message: 'resposta_correta deve apontar para um índice válido em opcoes.',
      },
    ]);
  });

  it('aponta o campo inválido do quiz com aria-invalid quando os erros são exibidos', () => {
    render(
      <Harness
        initial={{
          etapas: [
            etapa('Primeira', 1, {
              quiz: { pergunta: 'Pergunta?', opcoes: ['a', 'b'], resposta_correta: 0, explicacao: 'x' },
            }),
          ],
        }}
        showErrors
      />,
    );

    const explicacao = screen.getByLabelText('Explicação da resposta');
    expect(explicacao).toHaveAttribute('aria-invalid', 'true');
    expect(explicacao.getAttribute('aria-describedby')).toContain(
      'structure-etapas-0-quiz-explicacao-error',
    );
    // Alternativa curta (< 2 caracteres) marca o próprio input da alternativa.
    const alternativaA = screen.getByTestId('structure-editor-etapas-0-quiz-opcao-0');
    expect(alternativaA).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('StructureEditor — etapas ordenáveis', () => {
  it('mantém `ordem` igual à posição ao mover (o site ordena o roteiro por ela)', () => {
    const onChangeSpy = vi.fn();
    render(
      <Harness
        initial={{ etapas: [etapa('Primeira', 1), etapa('Segunda', 2), etapa('Terceira', 3)] }}
        onChangeSpy={onChangeSpy}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Mover etapa 1 para baixo' }));

    const etapas = (onChangeSpy.mock.calls.at(-1)?.[0] as Record<string, unknown>)
      .etapas as Record<string, unknown>[];
    expect(etapas.map((item) => item.titulo)).toEqual(['Segunda', 'Primeira', 'Terceira']);
    expect(etapas.map((item) => item.ordem)).toEqual([1, 2, 3]);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Etapa 1 movida para a posição 2 de 3.',
    );
  });

  it('renumera `ordem` ao remover uma etapa intermediária', () => {
    const onChangeSpy = vi.fn();
    render(
      <Harness
        initial={{ etapas: [etapa('Primeira', 1), etapa('Segunda', 2), etapa('Terceira', 3)] }}
        onChangeSpy={onChangeSpy}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Remover etapa 2' }));
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Remover etapa 2?' })).getByRole('button', {
        name: 'Remover',
      }),
    );

    const etapas = (onChangeSpy.mock.calls.at(-1)?.[0] as Record<string, unknown>)
      .etapas as Record<string, unknown>[];
    expect(etapas.map((item) => item.titulo)).toEqual(['Primeira', 'Terceira']);
    expect(etapas.map((item) => item.ordem)).toEqual([1, 2]);
  });
});

describe('StructureDraftEditor — preview do player da trilha', () => {
  const writer = {
    id: 'u-1',
    email: 'escritor@estudemarxismo.test',
    name: 'Escritor Teste',
    role: 'escritor' as const,
    active: true,
    createdAt: '2026-12-15T00:00:00Z',
    updatedAt: '2026-12-15T00:00:00Z',
  };

  const fazenda = {
    id: 'virtual:new:trilha',
    targetType: 'trilhas' as const,
    slug: 'trilha-materialismo',
    title: 'Introdução ao Materialismo Histórico',
    payload: {
      titulo: 'Introdução ao Materialismo Histórico',
      resumo: 'Trilha introdutória com leituras comentadas.',
      perfil: 'total-iniciante',
      ritmo_sugerido: '2 encontros de 40 minutos por semana',
      tempo_total_min: 40,
      idioma: 'pt-br',
      categoria_principal: 'materialismo-historico',
      pre_requisitos: [],
      etapas: [etapa('O que é materialismo histórico', 1, { quiz: QUIZ_VALIDO })],
      licenca: 'CC BY-SA 4.0',
      fonte_nome: 'Redação Estude Marxismo',
      tradutores: [],
      revisao_direitos_autorais: true,
    },
    bodyMdx: '',
    status: 'draft' as const,
    authorId: 'u-1',
    reviewerId: null,
    prNumber: null,
    prUrl: null,
    createdAt: '2026-12-15T00:00:00Z',
    updatedAt: '2026-12-15T00:00:00Z',
  };

  it('abre a pré-visualização do player (somente leitura) sob demanda', async () => {
    render(
      <ToastProvider>
        <StructureDraftEditor
          draft={fazenda}
          currentUser={writer}
          isVirtualDraft
          virtualOrigin="new"
          onBack={vi.fn()}
          onDraftUpdated={vi.fn()}
          onVirtualDraftPromoted={vi.fn()}
        />
      </ToastProvider>,
    );

    const toggle = screen.getByTestId('structure-preview-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent('Pré-visualizar trilha');

    fireEvent.click(toggle);
    expect(screen.getByTestId('structure-preview-toggle')).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    const preview = await screen.findByTestId('trilha-player-preview');
    expect(within(preview).getByText('Introdução ao Materialismo Histórico')).toBeInTheDocument();
    expect(within(preview).getByText('2 encontros de 40 minutos por semana')).toBeInTheDocument();
    expect(within(preview).getByText('Roteiro passo a passo')).toBeInTheDocument();
    expect(within(preview).getByText('O que é materialismo histórico')).toBeInTheDocument();
    // Quiz exibido como o aluno vê: uma alternativa correta marcada + explicação.
    expect(within(preview).getByText(QUIZ_VALIDO.pergunta)).toBeInTheDocument();
    expect(within(preview).getByText(QUIZ_VALIDO.explicacao)).toBeInTheDocument();
    // Somente leitura: o preview não traz controles de resposta.
    expect(within(preview).queryByRole('button')).toBeNull();
  });
});

describe('editor de trilhas — acessibilidade', () => {
  it('não tem violações WCAG A/AA críticas (axe) com quiz e erros visíveis', async () => {
    const { container } = render(
      <Harness
        initial={{
          etapas: [
            etapa('Primeira', 1, {
              quiz: { pergunta: 'Pergunta curta?', opcoes: ['a', 'b'], resposta_correta: 0, explicacao: 'x' },
            }),
          ],
        }}
        showErrors
      />,
    );

    const report = await auditA11y(container);
    expect(report.blocking, formatViolations(report.blocking)).toHaveLength(0);
  });
});
