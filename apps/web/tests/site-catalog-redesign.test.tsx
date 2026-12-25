// @vitest-environment jsdom
/**
 * Issue #198 — refinamentos do Acervo Publicado (UX §0.1 tela 06 / R9):
 * slug legível, ações em botões-ícone com tooltip = aria-label, `Abrir no portal
 * (nova aba)`, confirmação inline com nova microcopy, estado vazio com CTA,
 * termo da busca da topbar (`searchRequest`) e banner "nunca sincronizado".
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SiteCatalogView } from '../src/components/SiteCatalogView.js';
import { ToastProvider } from '../src/components/ToastProvider.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const ITEM = {
  type: 'textos',
  slug: 'manifesto',
  title: 'Manifesto Comunista',
  relativePath: 'src/content/textos/pt-br/manifesto.mdx',
  data: { categoria_principal: 'materialismo-historico', status: 'publicado' },
};

function renderView(props: Partial<Parameters<typeof SiteCatalogView>[0]> = {}) {
  return render(
    <ToastProvider>
      <SiteCatalogView
        canSync
        canArchive
        onDraftCreated={() => {}}
        {...props}
      />
    </ToastProvider>,
  );
}

describe('Acervo Publicado — redesign #198', () => {
  it('mostra slug legível /{coleção}/{slug}, link externo e ações de linha como botões-ícone', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ items: [ITEM], synced: true })),
    );

    renderView();

    const row = await screen.findByTestId('catalog-row-manifesto');
    expect(screen.getByTestId('catalog-slug-manifesto')).toHaveTextContent('/textos/manifesto');
    expect(row).not.toHaveTextContent('src/content/textos/pt-br/manifesto.mdx');

    const actions = within(row).getByRole('group', { name: 'Ações para Manifesto Comunista' });
    expect(within(actions).getByRole('button', { name: 'Criar cópia para edição' })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Arquivar' })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Excluir' })).toBeInTheDocument();
    // Tooltip visual acompanha o aria-label (R9).
    expect(within(actions).getByText('Criar cópia para edição')).toHaveAttribute('aria-hidden', 'true');

    const portalLink = within(actions).getByRole('link', { name: 'Abrir no portal (nova aba)' });
    expect(portalLink).toHaveAttribute('href', 'https://estudemarxismo.com.br/textos/manifesto');
    expect(portalLink).toHaveAttribute('target', '_blank');
    expect(portalLink).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('exclusão usa InlineConfirm com a microcopy nova e chama o rascunho de exclusão ao confirmar', async () => {
    const draft = {
      id: 'd-new',
      targetType: 'textos',
      slug: 'manifesto',
      title: 'Manifesto Comunista',
      payload: ITEM.data,
      bodyMdx: 'Corpo.',
      status: 'draft',
      authorId: 'u-1',
      reviewerId: null,
      prNumber: null,
      prUrl: null,
      createdAt: '2026-12-24T00:00:00Z',
      updatedAt: '2026-12-24T00:00:00Z',
    };
    const created: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/site/content/textos') return jsonResponse({ items: [ITEM], synced: true });
        if (s === '/api/site/content/textos/manifesto') {
          return jsonResponse({ entry: { ...ITEM, bodyMdx: 'Corpo.', raw: '' } });
        }
        if (s === '/api/drafts' && init?.method === 'POST') {
          created.push(JSON.parse(String(init.body)));
          return jsonResponse({ draft }, 201);
        }
        if (s.startsWith('/api/drafts')) return jsonResponse({ drafts: [] });
        return jsonResponse({});
      }),
    );

    renderView({ onDraftCreated: () => {} });

    const row = await screen.findByTestId('catalog-row-manifesto');
    fireEvent.click(within(row).getByRole('button', { name: 'Excluir' }));

    const confirmBox = within(row).getByRole('group', { name: /Excluir este conteúdo do portal\?/ });
    expect(confirmBox).toHaveTextContent('Ele sai do ar, mas o histórico é preservado.');
    fireEvent.click(within(confirmBox).getByRole('button', { name: 'Excluir' }));

    await waitFor(() => expect(created).toHaveLength(1));
    const body = created[0] as { payload: Record<string, unknown> };
    expect(body.payload.status).toBe('excluido');
    expect(typeof body.payload.deleted_at).toBe('string');

    // Toast com a microcopy final (sem "Soft Delete"/"Git").
    const toast = await screen.findByRole('region', { name: 'Notificações' });
    expect(toast).toHaveTextContent('Rascunho de exclusão preparado para “Manifesto Comunista”.');
  });

  it('estado vazio mostra "Nenhum conteúdo publicado encontrado..." com o botão Limpar filtros', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ items: [], synced: true })));

    renderView();

    const empty = await screen.findByTestId('catalog-empty');
    expect(empty).toHaveTextContent('Nenhum conteúdo publicado encontrado para os filtros selecionados.');
    // Sem filtro ativo o CTA não aparece; com termo (searchRequest) ele aparece e limpa.
    expect(within(empty).queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument();

    cleanup();
    renderView({ searchRequest: { term: 'manifesto', id: 1 } });
    const emptyWithFilter = await screen.findByTestId('catalog-empty');
    expect(screen.getByLabelText('Buscar no acervo publicado')).toHaveValue('manifesto');
    fireEvent.click(within(emptyWithFilter).getByRole('button', { name: 'Limpar filtros' }));
    expect(screen.getByLabelText('Buscar no acervo publicado')).toHaveValue('');
  });

  it('aplica o termo da busca da topbar (`searchRequest`) ao campo de busca', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ items: [ITEM], synced: true })));

    const { rerender } = renderView({ searchRequest: null });
    await screen.findByTestId('catalog-row-manifesto');

    rerender(
      <ToastProvider>
        <SiteCatalogView
          canSync
          canArchive
          onDraftCreated={() => {}}
          searchRequest={{ term: 'manifesto', id: 7 }}
        />
      </ToastProvider>,
    );

    expect(await screen.findByDisplayValue('manifesto')).toBeInTheDocument();
  });

  it('estado "nunca sincronizado" usa a microcopy nova e orienta conforme canSync', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ items: [], synced: false })),
    );

    renderView({ canSync: true });
    const banner = await screen.findByTestId('catalog-unsynced');
    expect(banner).toHaveAttribute('role', 'status');
    expect(banner).toHaveTextContent('Acervo ainda não sincronizado.');
    expect(banner).toHaveTextContent('Use o botão “Sincronizar acervo” para carregá-lo.');

    cleanup();
    renderView({ canSync: false });
    const bannerNoSync = await screen.findByTestId('catalog-unsynced');
    expect(bannerNoSync).toHaveTextContent(
      'Peça a um revisor ou webmaster para sincronizar.',
    );
    expect(screen.queryByTestId('site-sync-button')).not.toBeInTheDocument();
  });
});
