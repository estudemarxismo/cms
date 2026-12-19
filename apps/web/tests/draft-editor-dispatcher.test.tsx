// @vitest-environment jsdom
//
// Issue #41 — testes do dispatcher de editores por `targetType` (`DraftEditor`).
//
// O roteamento é decidido pela função pura `resolveDraftEditorKind` (testada
// direto) e o componente é verificado com os editores concretos substituídos por
// stubs — aqui interessa a escolha do editor e o repasse do contrato comum, não
// o conteúdo de cada editor (que tem suíte própria).
import '@testing-library/jest-dom/vitest';
import { Suspense } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Draft, DraftTargetType, User } from '@estudemarxismo/shared';
import { DraftEditor } from '../src/components/DraftEditor.js';
import { resolveDraftEditorKind } from '../src/lib/draft-editor-routing.js';

vi.mock('../src/components/TextAnalysisEditor.js', () => ({
  TextAnalysisEditor: ({ onBack }: { onBack: () => void }) => (
    <button type="button" data-testid="mdx-editor-stub" onClick={onBack}>
      editor MDX
    </button>
  ),
}));

vi.mock('../src/components/StructureDraftEditor.js', () => ({
  StructureDraftEditor: ({ draft }: { draft: Draft }) => (
    <div data-testid="structure-editor-stub">editor estruturado: {draft.targetType}</div>
  ),
}));

afterEach(() => {
  cleanup();
});

const writer: User = {
  id: 'u-1',
  email: 'escritor@estudemarxismo.test',
  name: 'Escritor Teste',
  role: 'escritor',
  active: true,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

function makeDraft(targetType: DraftTargetType): Draft {
  return {
    id: `d-${targetType}`,
    targetType,
    slug: `slug-${targetType}`,
    title: `Título ${targetType}`,
    payload: { titulo: `Título ${targetType}` },
    bodyMdx: '',
    status: 'draft',
    authorId: 'u-1',
    reviewerId: null,
    prNumber: null,
    prUrl: null,
    createdAt: '2026-12-15T00:00:00Z',
    updatedAt: '2026-12-15T00:00:00Z',
  };
}

describe('resolveDraftEditorKind', () => {
  it('roteia cada targetType para o editor correto', () => {
    expect(resolveDraftEditorKind('textos')).toBe('mdx');
    expect(resolveDraftEditorKind('analises')).toBe('mdx');
    expect(resolveDraftEditorKind('trilhas')).toBe('structured');
    expect(resolveDraftEditorKind('glossario')).toBe('structured');
    expect(resolveDraftEditorKind('timeline')).toBe('structured');
  });

  it('marca como unsupported os tipos ainda sem editor dedicado', () => {
    for (const targetType of ['header', 'footer', 'faq'] as const) {
      expect(resolveDraftEditorKind(targetType)).toBe('unsupported');
    }
  });
});

describe('DraftEditor — dispatcher', () => {
  function renderEditor(targetType: DraftTargetType, onBack = vi.fn()) {
    render(
      <Suspense fallback={<p>carregando…</p>}>
        <DraftEditor
          draft={makeDraft(targetType)}
          currentUser={writer}
          onBack={onBack}
          onDraftUpdated={vi.fn()}
        />
      </Suspense>,
    );
    return onBack;
  }

  it('abre o editor MDX para textos e análises', async () => {
    renderEditor('textos');
    expect(await screen.findByTestId('mdx-editor-stub')).toBeInTheDocument();
  });

  it('abre o editor estruturado para trilhas', async () => {
    renderEditor('trilhas');
    expect(await screen.findByTestId('structure-editor-stub')).toHaveTextContent('trilhas');
  });

  it('abre o editor estruturado para a linha do tempo', async () => {
    renderEditor('timeline');
    expect(await screen.findByTestId('structure-editor-stub')).toHaveTextContent('timeline');
  });

  it('não abre formulário parcial para tipos sem editor: mostra aviso e permite voltar', () => {
    const onBack = renderEditor('header');

    const notice = screen.getByTestId('draft-editor-unsupported');
    expect(notice).toHaveAttribute('role', 'note');
    expect(notice).toHaveTextContent('Editor dedicado em construção');
    expect(notice).toHaveTextContent('header');
    expect(screen.queryByTestId('mdx-editor-stub')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Voltar para a listagem/i }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
