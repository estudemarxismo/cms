// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../src/components/ToastProvider.js';
import { WebmasterNavigationPanel } from '../src/components/WebmasterNavigationPanel.js';
import type { NavigationItemDto } from '../src/lib/navigation-editor.js';
import { SECRET_SCANNING_HINT } from './helpers/push-protection.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockJson(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function item(partial: Partial<NavigationItemDto> & { id: string; label: string }): NavigationItemDto {
  return {
    menuId: 'm1',
    parentId: null,
    itemKind: 'link',
    href: '/',
    isExternal: false,
    openInNewTab: false,
    position: 0,
    isVisible: true,
    workflowStatus: 'draft',
    ...partial,
  };
}

/** Instala um mock de fetch cobrindo menus/itens/publish. */
function stubApi(state: {
  items: NavigationItemDto[];
  calls: { method: string; url: string; body?: unknown }[];
  publishError?: { status: number; body: unknown };
}) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      const s = String(url);
      const method = init?.method ?? 'GET';
      state.calls.push({ method, url: s, body: init?.body ? JSON.parse(String(init.body)) : undefined });

      if (s === '/api/webmaster/navigation/menus' && method === 'GET')
        return mockJson({ menus: [{ id: 'm1', code: 'header_main', title: 'Cabeçalho Principal', description: null }] });
      if (s.startsWith('/api/webmaster/navigation/items') && method === 'GET')
        return mockJson({ items: state.items });
      if (s === '/api/webmaster/navigation/items' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as NavigationItemDto & { menuId: string };
        const created = item({ ...body, id: `new-${state.items.length}` });
        state.items = [...state.items, created];
        return mockJson({ item: created }, 201);
      }
      if (s.includes('/api/webmaster/navigation/items/') && method === 'PATCH') {
        const id = s.split('/').pop()!;
        const patch = JSON.parse(String(init?.body)) as Partial<NavigationItemDto>;
        state.items = state.items.map((i) => (i.id === id ? { ...i, ...patch } : i));
        return mockJson({ item: state.items.find((i) => i.id === id) });
      }
      if (s.includes('/api/webmaster/navigation/items/') && method === 'DELETE') {
        const id = s.split('/').pop()!;
        state.items = state.items.filter((i) => i.id !== id);
        return mockJson({ deleted: true, softDeleted: true, id });
      }
      if (s === '/api/webmaster/navigation/publish' && method === 'POST') {
        if (state.publishError) return mockJson(state.publishError.body, state.publishError.status);
        return mockJson({
          published: true,
          menuCode: 'header_main',
          branchName: 'editorial/navigation-header_main',
          relativePath: 'src/data/navigation.ts',
          commitSha: 'a'.repeat(64),
          pr: { number: 42, url: 'https://github.com/estudemarxismo/site/pull/42' },
        });
      }
      return mockJson({});
    }),
  );
}

function renderPanel() {
  return render(
    <ToastProvider>
      <WebmasterNavigationPanel canManage />
    </ToastProvider>,
  );
}

const BASE_ITEMS: NavigationItemDto[] = [
  item({ id: 'h', label: 'Início', href: '/', position: 0 }),
  item({ id: 'c', label: 'Conteúdos', href: '/textos/', itemKind: 'group', position: 1 }),
  item({ id: 'c1', label: 'Autores', href: '/textos/autores/', parentId: 'c', position: 0 }),
  item({ id: 'cta', label: 'Comece aqui', href: '/trilhas/', itemKind: 'cta', position: 2 }),
];

describe('Issue #12 — painel do editor de Cabeçalho/Menus', () => {
  it('carrega os itens, mostra submenu e o CTA na pré-visualização', async () => {
    const state = { items: [...BASE_ITEMS], calls: [] as { method: string; url: string }[] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-navigation-panel');
    expect(await within(panel).findByTestId('nav-item-h')).toBeInTheDocument();
    expect(within(within(panel).getByTestId('nav-children-c')).getByDisplayValue('Autores')).toBeInTheDocument();
    expect(within(within(panel).getByTestId('nav-cta-editor')).getByDisplayValue('Comece aqui')).toBeInTheDocument();
    // Cabeçalho válido → sem pendências e publicar habilitado.
    expect(within(panel).queryByTestId('nav-validation-summary')).not.toBeInTheDocument();
    expect(within(panel).getByTestId('nav-publish')).toBeEnabled();

    // Pré-visualização desktop mostra os itens; alterna para mobile.
    const preview = within(panel).getByTestId('nav-header-preview');
    expect(preview).toHaveAttribute('data-device', 'desktop');
    fireEvent.click(within(panel).getByRole('button', { name: 'Mobile' }));
    expect(within(panel).getByTestId('nav-header-preview')).toHaveAttribute('data-device', 'mobile');
  });

  it('valida link interno inválido e bloqueia a publicação', async () => {
    const state = { items: [item({ id: 'bad', label: 'Quebrado', href: '/rota-inexistente/' }), ...BASE_ITEMS], calls: [] as { method: string; url: string }[] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-navigation-panel');
    const summary = await within(panel).findByTestId('nav-validation-summary');
    expect(summary).toHaveTextContent(/não corresponde a nenhuma rota/i);
    expect(within(panel).getByTestId('nav-publish')).toBeDisabled();
  });

  it('renomeia um item (PATCH) e adiciona um item de menu (POST)', async () => {
    const state = { items: [...BASE_ITEMS], calls: [] as { method: string; url: string; body?: unknown }[] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-navigation-panel');
    const row = await within(panel).findByTestId('nav-item-h');

    const labelInput = within(row).getByLabelText('Rótulo');
    fireEvent.change(labelInput, { target: { value: 'Home' } });
    fireEvent.blur(labelInput);
    await waitFor(() =>
      expect(state.calls.some((c) => c.method === 'PATCH' && (c.body as { label?: string })?.label === 'Home')).toBe(true),
    );

    fireEvent.click(within(panel).getByTestId('nav-add-item'));
    await waitFor(() => expect(state.calls.some((c) => c.method === 'POST' && c.url === '/api/webmaster/navigation/items')).toBe(true));
  });

  it('publica via PR e mostra o link do Pull Request', async () => {
    const state = { items: [...BASE_ITEMS], calls: [] as { method: string; url: string }[] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-navigation-panel');
    fireEvent.click(await within(panel).findByTestId('nav-publish'));

    const outcome = await within(panel).findByTestId('nav-publish-outcome');
    expect(outcome).toHaveTextContent(/Pull Request #42/i);
    const link = within(outcome).getByRole('link', { name: /Ver Pull Request/i });
    expect(link).toHaveAttribute('href', 'https://github.com/estudemarxismo/site/pull/42');
  });

  it('S2: 422 de push protection mostra a mensagem acionável e o bypassUrl nos detalhes do outcome', async () => {
    const bypassUrl =
      'https://github.com/estudemarxismo/site/security/secret-scanning/unblock-secret/AbCdEfGhIjKlMnOpQrStUvWxYz012345';
    const state = {
      items: [...BASE_ITEMS],
      calls: [] as { method: string; url: string }[],
      publishError: {
        status: 422,
        body: {
          error: 'PUBLISH_SECRET_SCANNING_BLOCKED',
          message: SECRET_SCANNING_HINT,
          stage: 'push',
          subcode: 'SECRET_SCANNING_BLOCKED',
          bypassUrl,
        },
      },
    };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-navigation-panel');
    fireEvent.click(await within(panel).findByTestId('nav-publish'));

    const outcome = await within(panel).findByTestId('nav-publish-outcome');
    expect(outcome).toHaveTextContent(/aparência de segredo/i);
    expect(outcome).toHaveTextContent(/GitHub App/);
    const details = await within(outcome).findByTestId('nav-publish-outcome-details');
    expect(details).toHaveTextContent(bypassUrl);
    expect(details).toHaveTextContent(/só abre para quem fez o push/);
  });

  it('N-2: sem a prop canManage não renderiza nada (default fail-closed) e não dispara GET', () => {
    const state = { items: [...BASE_ITEMS], calls: [] as { method: string; url: string }[] };
    stubApi(state);
    render(
      <ToastProvider>
        <WebmasterNavigationPanel />
      </ToastProvider>,
    );
    expect(screen.queryByTestId('webmaster-navigation-panel')).not.toBeInTheDocument();
    expect(state.calls).toEqual([]);
  });
});
