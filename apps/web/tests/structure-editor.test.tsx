// @vitest-environment jsdom
//
// Issue #41 — testes do `StructureEditor` (editor JSON estruturado reutilizável).
//
// Cobre o que a fundação da Fase 2.4 promete: lista de itens tipados com
// adicionar/remover/reordenar, validação pelo schema Zod do `@estudemarxismo/shared`
// com erro por campo (a11y) e preservação de campos desconhecidos do payload.
import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateSiteContentPayload } from '@estudemarxismo/shared';
import { StructureEditor } from '../src/components/StructureEditor.js';
import { TRILHA_STRUCTURE_SPEC, GLOSSARIO_STRUCTURE_SPEC, getStructureSpec } from '../src/lib/structure-specs.js';
import { structureValidationItems } from '../src/lib/structure-editor.js';
import { auditA11y, formatViolations } from './helpers/a11y.js';

afterEach(() => {
  cleanup();
});

interface HarnessProps {
  initial: Record<string, unknown>;
  showErrors?: boolean;
  onChangeSpy?: (next: Record<string, unknown>) => void;
  extraFields?: boolean;
}

function Harness({ initial, showErrors = false, onChangeSpy }: HarnessProps) {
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

function etapa(titulo: string, ordem: number): Record<string, unknown> {
  return {
    ordem,
    titulo,
    ref: `${titulo.toLowerCase()}-slug`,
    tempo_min: 30,
    objetivo: `Estudar ${titulo}`,
  };
}

function itemField(index: number, label: string | RegExp) {
  const item = screen.getByTestId(`structure-editor-etapas-item-${index}`);
  return within(item).getByLabelText(label);
}

describe('StructureEditor — lista de itens (trilhas)', () => {
  it('adiciona itens tipados com o campo ordinal preenchido automaticamente', () => {
    render(<Harness initial={{ etapas: [] }} />);

    expect(screen.getByText('Nenhuma etapa ainda — adicione a primeira.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar etapa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar etapa' }));

    expect(screen.getByTestId('structure-editor-etapas-item-0')).toBeInTheDocument();
    expect(screen.getByTestId('structure-editor-etapas-item-1')).toBeInTheDocument();
    expect(itemField(0, 'Posição')).toHaveValue(1);
    expect(itemField(1, 'Posição')).toHaveValue(2);
    // Anúncio para leitores de tela (aria-live), sem roubar o foco.
    expect(screen.getByRole('status')).toHaveTextContent('Etapa 2 adicionada');
  });

  it('remove um item somente após confirmação inline', () => {
    render(<Harness initial={{ etapas: [etapa('Primeira', 1)] }} />);

    fireEvent.click(screen.getByRole('button', { name: 'Remover etapa 1' }));

    // Nada foi removido ainda: o painel de confirmação está aberto.
    expect(screen.getByRole('group', { name: 'Remover etapa 1?' })).toBeInTheDocument();
    expect(screen.getByTestId('structure-editor-etapas-item-0')).toBeInTheDocument();

    fireEvent.click(
      within(screen.getByRole('group', { name: 'Remover etapa 1?' })).getByRole('button', {
        name: 'Remover',
      }),
    );

    expect(screen.queryByTestId('structure-editor-etapas-item-0')).not.toBeInTheDocument();
    expect(screen.getByText('Nenhuma etapa ainda — adicione a primeira.')).toBeInTheDocument();
  });

  it('reordena itens com os botões Subir/Descer e anuncia a mudança', () => {
    render(<Harness initial={{ etapas: [etapa('Primeira', 1), etapa('Segunda', 2)] }} />);

    expect(itemField(0, 'Título da etapa')).toHaveValue('Primeira');

    fireEvent.click(screen.getByRole('button', { name: 'Mover etapa 2 para cima' }));

    expect(itemField(0, 'Título da etapa')).toHaveValue('Segunda');
    expect(itemField(1, 'Título da etapa')).toHaveValue('Primeira');
    expect(screen.getByRole('status')).toHaveTextContent(
      'Etapa 2 movida para a posição 1 de 2.',
    );

    // Nos extremos os botões ficam desabilitados (sem reordenação inválida).
    expect(screen.getByRole('button', { name: 'Mover etapa 1 para cima' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mover etapa 2 para baixo' })).toBeDisabled();
  });

  it('preserva campos do payload ausentes do descritor (ex.: quiz da etapa)', () => {
    const onChangeSpy = vi.fn();
    render(
      <Harness
        initial={{
          etapas: [
            {
              ...etapa('Com quiz', 1),
              quiz: { pergunta: 'Pergunta?', opcoes: ['a', 'b'], resposta_correta: 0, explicacao: 'x' },
            },
          ],
        }}
        onChangeSpy={onChangeSpy}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar etapa' }));

    const next = onChangeSpy.mock.calls.at(-1)?.[0] as Record<string, unknown>;
    const etapas = next.etapas as Record<string, unknown>[];
    expect(etapas[0].quiz).toEqual({
      pergunta: 'Pergunta?',
      opcoes: ['a', 'b'],
      resposta_correta: 0,
      explicacao: 'x',
    });
    expect(etapas[1].titulo).toBe('');
  });
});

describe('StructureEditor — validação pelo schema', () => {
  it('mostra erro por campo com aria-invalid e aria-describedby ligados ao texto do erro', () => {
    render(<Harness initial={{ etapas: [] }} showErrors />);

    const titulo = screen.getByLabelText('Título da trilha');
    expect(titulo).toHaveAttribute('aria-invalid', 'true');
    expect(titulo.getAttribute('aria-describedby')).toContain('structure-titulo-error');
    expect(document.getElementById('structure-titulo-error')).toHaveTextContent(
      'Preencha este campo.',
    );

    // Erro do item da lista também aparece no campo correspondente.
    const etapaTitulo = screen.queryByLabelText('Título da etapa');
    expect(etapaTitulo).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar etapa' }));
    const novoTitulo = itemField(0, 'Título da etapa');
    expect(novoTitulo).toHaveAttribute('aria-invalid', 'true');
  });

  it('não mostra erros antes de o campo ser tocado (validação progressiva)', () => {
    render(<Harness initial={{ etapas: [] }} />);

    const titulo = screen.getByLabelText('Título da trilha');
    expect(titulo).toHaveAttribute('aria-invalid', 'false');

    fireEvent.blur(titulo);
    expect(titulo).toHaveAttribute('aria-invalid', 'true');
  });

  it('traduz o erro do Zod e monta o caminho amigável do item no resumo', () => {
    const items = structureValidationItems(
      TRILHA_STRUCTURE_SPEC,
      {
        'etapas.0.titulo': ['Invalid input: expected string, received undefined'],
        'etapas.1.ref': ['Invalid input: expected string, received undefined'],
      },
      'structure',
    );

    expect(items).toEqual([
      {
        fieldKey: 'etapas.0.titulo',
        fieldId: 'structure-etapas-0-titulo',
        label: 'Etapa 1 — Título da etapa',
        message: 'Preencha este campo.',
      },
      {
        fieldKey: 'etapas.1.ref',
        fieldId: 'structure-etapas-1-ref',
        label: 'Etapa 2 — Conteúdo (slug)',
        message: 'Preencha este campo.',
      },
    ]);
  });

  it('expõe o erro de um item de tags (slug inválido) no resumo, apontando o campo', () => {
    const items = structureValidationItems(
      GLOSSARIO_STRUCTURE_SPEC,
      {
        'relacionados.0': ['Use apenas slug em minúsculas com hífens (ex.: o-capital).'],
      },
      'structure',
    );

    expect(items).toEqual([
      {
        fieldKey: 'relacionados',
        fieldId: 'structure-relacionados',
        label: 'Termos relacionados',
        message: 'Use apenas slug em minúsculas com hífens (ex.: o-capital).',
      },
    ]);
  });
});

describe('getStructureSpec', () => {
  it('só devolve descritor para tipos com editor estrutural publicado', () => {
    expect(getStructureSpec('trilhas')).toBe(TRILHA_STRUCTURE_SPEC);
    expect(getStructureSpec('glossario')).toBe(GLOSSARIO_STRUCTURE_SPEC);
    expect(getStructureSpec('textos')).toBeNull();
    expect(getStructureSpec('timeline')).toBeNull();
  });
});

describe('StructureEditor — acessibilidade', () => {
  it('não tem violações WCAG A/AA críticas (axe) com erros visíveis e itens na lista', async () => {
    const { container } = render(
      <Harness
        initial={{
          titulo: 'Trilha',
          etapas: [etapa('Primeira', 1), etapa('Segunda', 2)],
        }}
        showErrors
      />,
    );

    const report = await auditA11y(container);
    expect(report.blocking, formatViolations(report.blocking)).toHaveLength(0);
  });
});
