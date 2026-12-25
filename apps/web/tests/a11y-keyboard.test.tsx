// @vitest-environment jsdom
// Issue #54 (Fase 4.4) — testes de teclado.
//
// 1. Drawer de histórico: foco preso enquanto aberto (Tab/Shift+Tab não escapam),
//    foco devolvido ao gatilho ao fechar, Esc fecha.
// 2. ConnectionsGraph: navegação por teclado (foco nos nós, ativação por
//    Enter/Espaço), roles ARIA e anúncio de seleção via live region.
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS, type Draft, type User } from '@estudemarxismo/shared';
import { App } from '../src/App.js';
import { ConnectionsGraph } from '../src/components/ConnectionsGraph.js';
import type { SiteContentSummary } from '../src/lib/api.js';

beforeAll(() => {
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
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const writer: User = {
  id: 'u-1',
  email: 'escritor@estudemarxismo.test',
  name: 'Clara Escritora',
  role: 'escritor',
  active: true,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

const baseDraft: Draft = {
  id: 'd-kb-1',
  targetType: 'textos',
  slug: 'a-guerra-civil-na-franca',
  title: 'A Guerra Civil na França',
  payload: { categoria_principal: 'historia-movimentos', titulo: 'A Guerra Civil na França' },
  bodyMdx: 'Texto de teste.',
  status: 'draft',
  authorId: 'u-1',
  authorName: 'Clara Escritora',
  reviewerId: null,
  prNumber: null,
  prUrl: null,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

describe('Teclado — drawer de histórico (focus-trap) #54', () => {
  it('prende o foco no drawer, devolve ao gatilho e fecha com Esc', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/health') return json({ status: 'ok' });
        if (s === '/api/me') return json({ user: writer, permissions: ROLE_PERMISSIONS.escritor });
        if (s === '/api/drafts/d-kb-1/history') {
          return json({
            draft: baseDraft,
            events: [
              {
                id: 'ev-1',
                kind: 'created',
                action: 'draft.created',
                label: 'Rascunho criado',
                actorId: 'u-1',
                actorName: 'Clara Escritora',
                actorEmail: 'escritor@estudemarxismo.test',
                createdAt: '2026-12-15T09:00:00Z',
              },
            ],
          });
        }
        if (s.startsWith('/api/drafts')) return json({ drafts: [baseDraft] });
        return json({});
      }),
    );

    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Seções do CMS' });
    fireEvent.click(within(nav).getByRole('button', { name: /^Rascunhos/ }));
    const row = await screen.findByTestId('draft-row-d-kb-1');
    const trigger = within(row).getByRole('button', {
      name: 'Ver histórico',
    });

    // Simula o foco do gatilho (em navegador real, o clique foca o botão).
    trigger.focus();
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    const dialog = await screen.findByTestId('draft-history-modal');
    const closeButton = within(dialog).getByRole('button', { name: 'Fechar histórico' });

    // O foco inicial entra no diálogo (1º elemento focável).
    await waitFor(() => expect(closeButton).toHaveFocus());

    // Tab no último (único) elemento focável cicla de volta para dentro.
    fireEvent.keyDown(document.activeElement ?? dialog, { key: 'Tab' });
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Shift+Tab também permanece no container.
    fireEvent.keyDown(document.activeElement ?? dialog, { key: 'Tab', shiftKey: true });
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Esc fecha o drawer e o foco volta ao gatilho.
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('draft-history-modal')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});

describe('Teclado — ConnectionsGraph #54', () => {
  const glossary: SiteContentSummary[] = [
    {
      type: 'glossario',
      slug: 'comuna-de-paris',
      title: 'Comuna de Paris',
      relativePath: 'src/content/glossario/pt-br/comuna-de-paris.mdx',
      data: {},
    },
  ];
  const works: SiteContentSummary[] = [
    {
      type: 'textos',
      slug: 'manifesto-comunista',
      title: 'Manifesto Comunista',
      relativePath: 'src/content/textos/pt-br/manifesto.mdx',
      data: {},
    },
  ];

  function renderGraph() {
    return render(
      <ConnectionsGraph
        centerTitle="A Guerra Civil na França"
        centerSlug="a-guerra-civil-na-franca"
        concepts={['comuna-de-paris']}
        relatedWorks={['manifesto-comunista']}
        glossaryItems={glossary}
        worksItems={works}
      />,
    );
  }

  it('expõe nós como botões focáveis com Enter/Espaço e anúncio de seleção', () => {
    renderGraph();

    const center = screen.getByRole('button', { name: 'Documento central: A Guerra Civil na França' });
    const concept = screen.getByRole('button', {
      name: 'Conceito do glossário: Comuna de Paris (comuna-de-paris)',
    });
    const work = screen.getByRole('button', {
      name: 'Obra relacionada: Manifesto Comunista (manifesto-comunista)',
    });

    // Todos os nós são alcançáveis por Tab (tabIndex programático).
    for (const node of [center, concept, work]) {
      expect(node).toHaveAttribute('tabindex', '0');
      expect(node).toHaveAttribute('role', 'button');
      expect(node).toHaveAttribute('aria-pressed', 'false');
    }

    // Foco por teclado no conceito → estado de foco visível.
    concept.focus();
    expect(concept).toHaveFocus();

    // Enter seleciona o nó: cartão de detalhe + aria-pressed + anúncio no live region.
    fireEvent.keyDown(concept, { key: 'Enter' });
    expect(concept).toHaveAttribute('aria-pressed', 'true');
    const card = screen.getByTestId('graph-selected-node-card');
    expect(card).toHaveTextContent('Comuna de Paris');
    expect(screen.getByTestId('connections-graph-announcement')).toHaveTextContent(
      'Conceito do glossário Comuna de Paris selecionado.',
    );

    // Espaço alterna a seleção de volta para nenhum.
    fireEvent.keyDown(concept, { key: ' ' });
    expect(concept).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByTestId('graph-selected-node-card')).not.toBeInTheDocument();
    expect(screen.getByTestId('connections-graph-announcement')).toHaveTextContent(
      'Seleção removida.',
    );

    // Espaço também seleciona (ativação completa por teclado da obra relacionada).
    fireEvent.keyDown(work, { key: ' ' });
    expect(work).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('graph-selected-node-card')).toHaveTextContent('Manifesto Comunista');
  });

  it('mantém o live region vazio antes de qualquer seleção (sem ruído)', () => {
    renderGraph();
    expect(screen.getByTestId('connections-graph-announcement').textContent).toBe('');
  });
});

describe('Teclado — shell (#198): sidebar colapsável, drawer móvel e contenteditable (B1, B6)', () => {
  function stubShell() {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/health') return json({ status: 'ok' });
        if (s === '/api/me') return json({ user: writer, permissions: ROLE_PERMISSIONS.escritor });
        if (s === '/api/version') return json({ version: '0.15.0', commit: 'abc1234', builtAt: null, env: 'test' });
        if (s === '/api/dashboard/summary') {
          return json({
            generatedAt: '2026-12-24T12:00:00.000Z',
            role: 'escritor',
            kpis: { activeDrafts: 1, activeDraftsDelta7d: 0, inReviewCount: 0, openPrsCount: 0, publishedCatalogCount: 0 },
            sidebarBadges: { drafts: 1, review: 0 },
            actionItems: [],
            recentDrafts: [],
            recentActivity: [],
          });
        }
        if (s.startsWith('/api/drafts')) return json({ drafts: [] });
        return json({});
      }),
    );
  }

  it('D1/B1 — Ctrl+B não colapsa com foco no contenteditable (TipTap); fora dele colapsa e Ctrl+\\ é global', async () => {
    stubShell();
    render(<App />);
    await screen.findByTestId('dashboard-home', {}, { timeout: 5000 });
    const aside = screen.getByTestId('app-sidebar');
    expect(aside).toHaveAttribute('data-collapsed', 'false');

    // Alvo contenteditable (ProseMirror/TipTap): o jsdom não implementa
    // `isContentEditable`, então espelhamos a propriedade que o Chromium expõe no div real.
    const editable = document.createElement('div');
    editable.setAttribute('contenteditable', 'true');
    Object.defineProperty(editable, 'isContentEditable', { value: true, configurable: true });
    document.body.appendChild(editable);

    fireEvent.keyDown(editable, { key: 'b', ctrlKey: true });
    expect(aside).toHaveAttribute('data-collapsed', 'false');

    // Fora de campo editável o Ctrl+B colapsa.
    fireEvent.keyDown(document, { key: 'b', ctrlKey: true });
    expect(aside).toHaveAttribute('data-collapsed', 'true');

    // Ctrl+\ é global: alterna mesmo com o alvo no contenteditable.
    fireEvent.keyDown(editable, { key: '\\', ctrlKey: true });
    expect(aside).toHaveAttribute('data-collapsed', 'false');
    editable.remove();
  });

  it('B6 — drawer móvel: useFocusTrap prende o foco no dialog e Esc fecha devolvendo o foco ao ☰', async () => {
    stubShell();
    render(<App />);
    await screen.findByTestId('dashboard-home', {}, { timeout: 5000 });
    const trigger = screen.getByTestId('mobile-nav-toggle');
    trigger.focus();
    fireEvent.click(trigger);

    const drawer = await screen.findByTestId('sidebar-drawer');
    expect(drawer).toHaveAttribute('role', 'dialog');
    expect(drawer).toHaveAttribute('aria-modal', 'true');
    const close = screen.getByTestId('sidebar-drawer-close');
    await waitFor(() => expect(close).toHaveFocus());

    // Tab e Shift+Tab não escapam do drawer.
    fireEvent.keyDown(close, { key: 'Tab' });
    expect(drawer.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement ?? drawer, { key: 'Tab', shiftKey: true });
    expect(drawer.contains(document.activeElement)).toBe(true);

    // Esc fecha o drawer e devolve o foco ao gatilho ☰.
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('sidebar-drawer')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });
});
