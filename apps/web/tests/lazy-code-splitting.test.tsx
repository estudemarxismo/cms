// @vitest-environment jsdom
//
// Fase 4.7 / issue #57 — prova de componente do code-splitting.
//
// Objetivo do caso: garantir que os editores pesados deste arquivo são mesmo carregados
// SOB DEMANDA (`React.lazy` + `DeferredBoundary`) e que o `import()` dinâmico resolve —
// ou seja, que o lazy não quebrou os imports nem deixou a tela presa no fallback.
//
// Por que um arquivo próprio: o registro de módulos do Vitest é isolado por arquivo de
// teste, então este é o único lugar onde a primeira renderização ainda encontra o
// boundary pendente (nos demais arquivos o chunk já resolveu em casos anteriores).
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Draft, User } from '@estudemarxismo/shared';
import { TextAnalysisEditor } from '../src/components/TextAnalysisEditor.js';
import { ToastProvider } from '../src/components/ToastProvider.js';

beforeAll(() => {
  // jsdom não implementa getClientRects/getBoundingClientRect em Range/HTMLElement/Text
  // (usado pelo ProseMirror) — mesmo stub dos demais testes do editor.
  const emptyRectList = {
    length: 0,
    item: () => null,
    [Symbol.iterator]: function* () {},
  } as unknown as DOMRectList;
  const emptyRect = {
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    bottom: 0,
    right: 0,
    width: 0,
    height: 0,
    toJSON: () => ({}),
  } as DOMRect;

  if (!Range.prototype.getClientRects) Range.prototype.getClientRects = () => emptyRectList;
  if (!Range.prototype.getBoundingClientRect) Range.prototype.getBoundingClientRect = () => emptyRect;
  if (!HTMLElement.prototype.getClientRects) HTMLElement.prototype.getClientRects = () => emptyRectList;
  if (typeof Text !== 'undefined' && !(Text.prototype as unknown as { getClientRects?: unknown }).getClientRects) {
    (Text.prototype as unknown as { getClientRects: () => DOMRectList }).getClientRects = () => emptyRectList;
  }
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockJson(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const writer: User = {
  id: 'u-1',
  email: 'escritor@estudemarxismo.test',
  name: 'Escritor Teste',
  role: 'escritor',
  active: true,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

const draft: Draft = {
  id: 'd-lazy-1',
  targetType: 'textos',
  slug: 'manifesto-comunista',
  title: 'Manifesto Comunista',
  payload: {
    titulo: 'Manifesto Comunista',
    resumo: 'Documento programático de Karl Marx e Friedrich Engels publicado originalmente em 1848.',
    autor: 'Karl Marx',
    autor_slug: 'karl-marx',
    ano: 1848,
    categoria_principal: 'materialismo-historico',
    nivel_leitura: 'iniciante',
    tempo_leitura_min: 20,
    idioma: 'pt-br',
    licenca: 'Dominio Publico',
    fonte_nome: 'Redação Estude Marxismo',
    revisao_direitos_autorais: false,
  },
  bodyMdx: 'Um espectro ronda a Europa — o espectro do comunismo.',
  status: 'draft',
  authorId: 'u-1',
  reviewerId: null,
  prNumber: null,
  prUrl: null,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

describe('Fase 4.7 (#57) — carregamento sob demanda dos editores pesados', () => {
  it('mostra o boundary de carregamento e só então resolve RichMdxEditor/MdxPreview', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => mockJson({ items: [], comments: [] })),
    );

    render(
      <ToastProvider>
        <TextAnalysisEditor draft={draft} currentUser={writer} onBack={vi.fn()} onDraftUpdated={vi.fn()} />
      </ToastProvider>,
    );

    // 1) Primeiro commit: o chunk do editor rico ainda NÃO chegou — o boundary aparece
    //    no lugar do conteúdo (prova de que ele não está no grafo síncrono inicial).
    //    São dois blocos sob demanda nesse commit (editor rico + preview), então há
    //    mais de um fallback na árvore.
    const fallbacks = screen.getAllByTestId('deferred-boundary-fallback');
    expect(fallbacks.length).toBeGreaterThan(0);
    for (const fallback of fallbacks) {
      expect(fallback).toHaveAttribute('role', 'status');
      expect(fallback.textContent).toMatch(/Carregando/i);
    }

    // 2) O `import()` dinâmico resolve e o editor rico real assume o lugar do fallback.
    const editor = await screen.findByRole(
      'textbox',
      { name: 'Editor rico do conteúdo' },
      // Timeout explícito: o default (1000ms) estoura sob carga paralela (#71).
      { timeout: 5000 },
    );
    expect(editor).toBeInTheDocument();
    expect(document.querySelector('.ProseMirror')).not.toBeNull();
    expect(screen.queryByTestId('deferred-boundary-fallback')).not.toBeInTheDocument();

    // 3) O preview MDX (também sob demanda) renderiza normalmente ao lado do editor.
    expect(await screen.findByTestId('mdx-preview-surface')).toBeInTheDocument();
  });

  it('carrega a aba de conexões do grafo sob demanda, sem quebrar o painel', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => mockJson({ items: [], comments: [] })),
    );

    render(
      <ToastProvider>
        <TextAnalysisEditor draft={draft} currentUser={writer} onBack={vi.fn()} onDraftUpdated={vi.fn()} />
      </ToastProvider>,
    );

    const graphTab = await screen.findByRole('tab', { name: /Conexões do Grafo/i });
    fireEvent.click(graphTab);

    // O painel aparece e o grafo (chunk próprio) resolve sem erro de import.
    expect(await screen.findByTestId('graph-panel')).toBeInTheDocument();
    expect(await screen.findByTestId('connections-graph-visual')).toBeInTheDocument();
  });
});
