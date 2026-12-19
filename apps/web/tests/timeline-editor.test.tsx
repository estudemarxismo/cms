// @vitest-environment jsdom
//
// Issue #50 — Fase 2.4.3: editor da **linha do tempo** (marcos) e o construtor
// **ISOTYPE** (workday/polarity/sequence) + pré-visualização do marco.
//
// Cobre o que a issue pede além da fundação (#41): o editor dos marcos
// (ano/período, trilha teórico/histórico, conceito, impacto) e, principalmente,
// o objeto **ISOTYPE** — uma **união discriminada** do schema em que o conjunto
// de campos muda com o discriminador `variant`.
import '@testing-library/jest-dom/vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateSiteContentPayload } from '@estudemarxismo/shared';
import { StructureEditor } from '../src/components/StructureEditor.js';
import { TimelineIsotypePreview } from '../src/components/TimelineIsotypePreview.js';
import { TIMELINE_STRUCTURE_SPEC } from '../src/lib/structure-specs.js';
import { structureValidationItems } from '../src/lib/structure-editor.js';
import { auditA11y, formatViolations } from './helpers/a11y.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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
      spec={TIMELINE_STRUCTURE_SPEC}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChangeSpy?.(next);
      }}
      validate={(candidate) => validateSiteContentPayload('timeline', candidate)}
      showErrors={showErrors}
      idPrefix="structure"
      ariaLabel="Campos do marco"
      testId="structure-editor"
    />
  );
}

const ISOTYPE_ROOT = 'structure-editor-explorador_isotype';

function lastIsotype(spy: ReturnType<typeof vi.fn>): Record<string, unknown> {
  const next = spy.mock.calls.at(-1)?.[0] as Record<string, unknown>;
  return next.explorador_isotype as Record<string, unknown>;
}

describe('descritor da linha do tempo', () => {
  it('declara o explorador ISOTYPE com os limites da lista `sequence`', () => {
    const isotype = TIMELINE_STRUCTURE_SPEC.fields.find(
      (field) => field.key === 'explorador_isotype',
    );
    expect(isotype?.kind).toBe('isotype');
    expect(isotype?.minItems).toBe(3);
    expect(isotype?.maxItems).toBe(4);
  });

  it('declara a trilha temporal (teórico/histórico) e a pré-visualização do marco', () => {
    const trilha = TIMELINE_STRUCTURE_SPEC.fields.find(
      (field) => field.key === 'trilha_temporal',
    );
    expect(trilha?.kind).toBe('enum');
    expect(trilha?.options?.map((option) => option.value)).toEqual(['teorico', 'historico']);

    expect(TIMELINE_STRUCTURE_SPEC.preview?.kind).toBe('timeline-isotype');
    expect(TIMELINE_STRUCTURE_SPEC.preview?.label).toMatch(/pré-visualizar marco/i);
    // Campos do escopo da issue presentes no descritor.
    const keys = TIMELINE_STRUCTURE_SPEC.fields.map((field) => field.key);
    for (const key of ['ano', 'ano_fim', 'conceito_destaque', 'impacto', 'local_publicacao']) {
      expect(keys).toContain(key);
    }
  });
});

describe('StructureEditor — construtor ISOTYPE', () => {
  it('adiciona a síntese visual como variante `workday` (jornada) por padrão', () => {
    const onChangeSpy = vi.fn();
    render(<Harness initial={{}} onChangeSpy={onChangeSpy} />);

    fireEvent.click(screen.getByTestId(`${ISOTYPE_ROOT}-add`));

    const isotype = lastIsotype(onChangeSpy);
    expect(isotype.variant).toBe('workday');
    expect(isotype.total_horas).toBe(12);
    expect(isotype.horas_necessarias).toBe(6);
    expect(screen.getByRole('status')).toHaveTextContent('Síntese visual adicionada');
  });

  it('troca a variante substituindo o objeto pela forma da união discriminada', () => {
    const onChangeSpy = vi.fn();
    render(<Harness initial={{}} onChangeSpy={onChangeSpy} />);
    fireEvent.click(screen.getByTestId(`${ISOTYPE_ROOT}-add`));

    fireEvent.click(screen.getByTestId(`${ISOTYPE_ROOT}-variant-sequence`));
    let isotype = lastIsotype(onChangeSpy);
    expect(isotype.variant).toBe('sequence');
    expect((isotype.etapas as unknown[]).length).toBe(3);
    // Campos da variante anterior não sobrevivem (união discriminada).
    expect(isotype.total_horas).toBeUndefined();

    fireEvent.click(screen.getByTestId(`${ISOTYPE_ROOT}-variant-polarity`));
    isotype = lastIsotype(onChangeSpy);
    expect(isotype.variant).toBe('polarity');
    expect(isotype.polo_a).toBeDefined();
    expect(isotype.polo_b).toBeDefined();
    expect(isotype.etapas).toBeUndefined();
  });

  it('limita as etapas da sequência entre 3 e 4 e renumera ao remover', () => {
    const onChangeSpy = vi.fn();
    render(<Harness initial={{}} onChangeSpy={onChangeSpy} />);
    fireEvent.click(screen.getByTestId(`${ISOTYPE_ROOT}-add`));
    fireEvent.click(screen.getByTestId(`${ISOTYPE_ROOT}-variant-sequence`));

    // Mínimo: não dá para remover abaixo de 3.
    expect(screen.getByRole('button', { name: 'Remover etapa 1' })).toBeDisabled();

    fireEvent.click(screen.getByTestId(`${ISOTYPE_ROOT}-etapas-add`));
    expect((lastIsotype(onChangeSpy).etapas as unknown[]).length).toBe(4);
    expect(screen.getByTestId(`${ISOTYPE_ROOT}-etapas-add`)).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Remover etapa 4' }));
    expect((lastIsotype(onChangeSpy).etapas as unknown[]).length).toBe(3);
    expect(screen.getByRole('status')).toHaveTextContent('Etapa 4 removida');
  });

  it('edita campos aninhados do polo preservando o restante do objeto', () => {
    const onChangeSpy = vi.fn();
    render(<Harness initial={{}} onChangeSpy={onChangeSpy} />);
    fireEvent.click(screen.getByTestId(`${ISOTYPE_ROOT}-add`));
    fireEvent.click(screen.getByTestId(`${ISOTYPE_ROOT}-variant-polarity`));

    fireEvent.change(screen.getByTestId(`${ISOTYPE_ROOT}-polo-a-rotulo`), {
      target: { value: 'Forças produtivas' },
    });

    const isotype = lastIsotype(onChangeSpy);
    expect((isotype.polo_a as Record<string, unknown>).rotulo).toBe('Forças produtivas');
    // O polo B continua intacto.
    expect((isotype.polo_b as Record<string, unknown>).icone).toBe('factory');
    // O discriminador não se perde na edição aninhada.
    expect(isotype.variant).toBe('polarity');
  });

  it('remove a síntese visual somente após confirmação inline', () => {
    const onChangeSpy = vi.fn();
    render(<Harness initial={{}} onChangeSpy={onChangeSpy} />);
    fireEvent.click(screen.getByTestId(`${ISOTYPE_ROOT}-add`));

    fireEvent.click(screen.getByTestId(`${ISOTYPE_ROOT}-remove`));
    fireEvent.click(
      within(screen.getByRole('group', { name: /Remover a síntese visual/ })).getByRole('button', {
        name: 'Remover síntese',
      }),
    );

    expect(lastIsotype(onChangeSpy)).toBeUndefined();
    expect(screen.getByRole('status')).toHaveTextContent('Síntese visual removida');
  });
});

describe('erros do ISOTYPE — resumo por parte', () => {
  it('aponta a parte do objeto (polo/etapa) e o controle certo', () => {
    const items = structureValidationItems(
      TIMELINE_STRUCTURE_SPEC,
      {
        'explorador_isotype.polo_a.rotulo': ['Too small: expected string to have >=2 characters'],
        'explorador_isotype.etapas.0.nota': ['Too small: expected string to have >=5 characters'],
        'explorador_isotype.horas_necessarias': [
          'horas_necessarias deve ser menor que total_horas no diagrama ISOTYPE de jornada.',
        ],
      },
      'structure',
    );

    expect(items).toEqual([
      {
        fieldKey: 'explorador_isotype.etapas.0.nota',
        fieldId: 'structure-explorador_isotype-etapas-0-nota',
        label: 'Síntese visual (ISOTYPE) — Etapa 1 — Nota',
        message: 'Preencha este campo.',
      },
      {
        fieldKey: 'explorador_isotype.horas_necessarias',
        fieldId: 'structure-explorador_isotype-horas-necessarias',
        label: 'Síntese visual (ISOTYPE) — Horas necessárias',
        message: 'horas_necessarias deve ser menor que total_horas no diagrama ISOTYPE de jornada.',
      },
      {
        fieldKey: 'explorador_isotype.polo_a.rotulo',
        fieldId: 'structure-explorador_isotype-polo-a-rotulo',
        label: 'Síntese visual (ISOTYPE) — Polo A — Rótulo',
        message: 'Preencha este campo.',
      },
    ]);
  });
});

describe('TimelineIsotypePreview — pré-visualização do marco', () => {
  const payload = {
    ano: 1867,
    titulo: 'Publicação de O Capital, Livro I',
    titulo_curto: 'O Capital Vol. I',
    subtitulo: 'Karl Marx',
    local_publicacao: 'Hamburgo, 1867',
    conceito_destaque: 'Mais-Valia Absoluta & Relativa',
    impacto: 'Crítica da Economia Política',
    trilha_temporal: 'teorico',
    categoria_principal: 'economia-politica',
    resumo:
      'A análise da produção da mais-valia demonstra como a jornada de trabalho se divide entre tempo necessário e tempo excedente.',
    explorador_isotype: {
      variant: 'workday',
      titulo_explorador: '1867 · O Capital — Jornada de Trabalho e Mais-Valia',
      total_horas: 12,
      horas_necessarias: 6,
      rotulo_necessario: 'Trabalho Necessário',
      subrotulo_necessario: '6h · Reprodução da força de trabalho',
      rotulo_excedente: 'Trabalho Excedente / Mais-Valia',
      subrotulo_excedente: '6h · Valor apropriado',
      legenda_pago: '6h · Trabalho Pago',
      legenda_nao_pago: '6h · Trabalho Não-Pago (Total: 12h)',
    },
  };

  it('mostra os metadados do marco e a síntese ISOTYPE (somente leitura)', () => {
    render(<TimelineIsotypePreview payload={payload} />);

    const preview = screen.getByTestId('timeline-isotype-preview');
    expect(within(preview).getByText('Publicação de O Capital, Livro I')).toBeInTheDocument();
    expect(within(preview).getByText('1867')).toBeInTheDocument();
    expect(within(preview).getByText('Marco Teórico')).toBeInTheDocument();
    expect(within(preview).getByText('Karl Marx')).toBeInTheDocument();
    expect(within(preview).getByText('Mais-Valia Absoluta & Relativa')).toBeInTheDocument();
    // Síntese visual: título do explorador + rótulos das metades.
    expect(
      within(preview).getAllByText('1867 · O Capital — Jornada de Trabalho e Mais-Valia').length,
    ).toBeGreaterThan(0);
    expect(within(preview).getByText('Trabalho Necessário')).toBeInTheDocument();
    // Somente leitura: nenhum controle no preview.
    expect(within(preview).queryByRole('button')).toBeNull();
    expect(within(preview).queryByRole('textbox')).toBeNull();
  });

  it('avisa quando o marco ainda não tem síntese visual', () => {
    render(<TimelineIsotypePreview payload={{ titulo: 'Sem ISOTYPE', ano: 1848 }} />);
    expect(
      screen.getByText(/ainda não tem síntese visual/i),
    ).toBeInTheDocument();
  });

  it('renderiza a variante `sequence` como uma lista de etapas', () => {
    render(
      <TimelineIsotypePreview
        payload={{
          titulo: 'Revoluções de 1848',
          ano: 1848,
          trilha_temporal: 'historico',
          explorador_isotype: {
            variant: 'sequence',
            titulo_explorador: '1848 · Movimento revolucionário',
            etapas: [
              { rotulo: 'Fevereiro', subrotulo: 'Paris', icone: 'barricade', nota: 'Proclamação da República.' },
              { rotulo: 'Março', subrotulo: 'Viena', icone: 'assembly', nota: 'Levante urbano.' },
              { rotulo: 'Junho', subrotulo: 'Berlim', icone: 'worker', nota: 'Repressão e refluxo.' },
            ],
          },
        }}
      />,
    );

    expect(screen.getByText('1848 · Movimento revolucionário')).toBeInTheDocument();
    expect(screen.getByTestId('timeline-preview-step-0')).toHaveTextContent('Fevereiro');
    expect(screen.getByTestId('timeline-preview-step-2')).toHaveTextContent('Junho');
  });
});

describe('editor da linha do tempo — acessibilidade', () => {
  it('não tem violações WCAG A/AA críticas (axe) com ISOTYPE e erros visíveis', async () => {
    const { container } = render(
      <Harness
        initial={{
          ano: 1867,
          titulo: 'Publicação de O Capital',
          trilha_temporal: 'teorico',
          explorador_isotype: {
            variant: 'workday',
            titulo_explorador: 'Jornada',
            total_horas: 12,
            horas_necessarias: 12,
            rotulo_necessario: 'x',
            subrotulo_necessario: 'y',
            rotulo_excedente: 'z',
            subrotulo_excedente: 'w',
            legenda_pago: 'p',
            legenda_nao_pago: 'q',
          },
        }}
        showErrors
      />,
    );

    const report = await auditA11y(container);
    expect(report.blocking, formatViolations(report.blocking)).toHaveLength(0);
  });
});
