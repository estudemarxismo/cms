// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../src/components/ToastProvider.js';
import { WebmasterCategoriesPanel } from '../src/components/WebmasterCategoriesPanel.js';
import type { CategoryDto } from '../src/lib/category-meta-editor.js';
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

function category(overrides: Partial<CategoryDto> & { slug: string; code: string; title: string }): CategoryDto {
  return {
    id: `cat-${overrides.slug}`,
    shortTitle: overrides.title.split(' ')[0],
    cssToken: 'materialismo',
    colorHex: '#8E1B2B',
    description: 'Descrição.',
    position: 0,
    deletedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

const BASE_CATEGORIES: CategoryDto[] = [
  category({ slug: 'materialismo-historico', code: '01', title: 'Materialismo Histórico', position: 0, cssToken: 'materialismo' }),
  category({ slug: 'economia-politica', code: '02', title: 'Economia Política', position: 1, cssToken: 'economia' }),
  category({ slug: 'filosofia-dialetica', code: '03', title: 'Filosofia & Dialética', position: 2, cssToken: 'filosofia' }),
  category({ slug: 'historia-movimentos', code: '04', title: 'História & Movimentos', position: 3, cssToken: 'historia' }),
  category({ slug: 'teoria-critica', code: '05', title: 'Teoria Crítica', position: 4, cssToken: 'teoria' }),
  category({ slug: 'questao-nacional-colonial', code: '06', title: 'Questão Nacional & Colonial', position: 5, cssToken: 'nacional' }),
];

interface ApiState {
  categories: CategoryDto[];
  calls: { method: string; url: string; body?: unknown }[];
  publishError?: { status: number; body: unknown };
}

function stubApi(state: ApiState) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      const s = String(url);
      const method = init?.method ?? 'GET';
      state.calls.push({ method, url: s, body: init?.body ? JSON.parse(String(init.body)) : undefined });

      if (s === '/api/catalog/categories' && method === 'GET')
        return mockJson({ categories: state.categories });
      if (s.includes('/api/catalog/categories/') && method === 'PATCH') {
        const id = s.split('/').pop()!;
        const patch = JSON.parse(String(init?.body)) as Partial<CategoryDto>;
        state.categories = state.categories.map((c) => (c.id === id ? { ...c, ...patch } : c));
        return mockJson({ category: state.categories.find((c) => c.id === id) });
      }
      if (s === '/api/webmaster/categories/publish' && method === 'POST') {
        if (state.publishError) return mockJson(state.publishError.body, state.publishError.status);
        return mockJson({
          published: true,
          branchName: 'editorial/categories-atlas',
          relativePath: 'src/data/category-meta.ts',
          commitSha: 'd'.repeat(64),
          pr: { number: 14, url: 'https://github.com/estudemarxismo/site/pull/14' },
        });
      }
      return mockJson({});
    }),
  );
}

function renderPanel() {
  return render(
    <ToastProvider>
      <WebmasterCategoriesPanel canManage />
    </ToastProvider>,
  );
}

describe('Issue #14 — painel do editor de Categorias', () => {
  it('carrega as 6 categorias e mostra a pré-visualização', async () => {
    const state: ApiState = { categories: [...BASE_CATEGORIES], calls: [] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-categories-panel');
    expect(await within(panel).findByTestId('category-materialismo-historico')).toBeInTheDocument();
    expect(within(panel).getByDisplayValue('Materialismo Histórico')).toBeInTheDocument();

    const preview = within(panel).getByTestId('categories-preview');
    expect(within(preview).getByText('Materialismo Histórico')).toBeInTheDocument();
    expect(within(preview).getByText('Questão Nacional & Colonial')).toBeInTheDocument();
    expect(within(panel).queryByTestId('categories-validation-summary')).not.toBeInTheDocument();
    expect(within(panel).getByTestId('categories-publish')).toBeEnabled();
  });

  it('edita o título de uma categoria (PATCH)', async () => {
    const state: ApiState = { categories: [...BASE_CATEGORIES], calls: [] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-categories-panel');
    const card = await within(panel).findByTestId('category-materialismo-historico');
    const titleInput = within(card).getByLabelText('Título');
    fireEvent.change(titleInput, { target: { value: 'Materialismo Histórico e Social' } });
    fireEvent.blur(titleInput);

    await waitFor(() =>
      expect(
        state.calls.some(
          (c) => c.method === 'PATCH' && (c.body as { title?: string })?.title === 'Materialismo Histórico e Social',
        ),
      ).toBe(true),
    );
  });

  it('bloqueia a publicação quando uma descrição fica vazia', async () => {
    const state: ApiState = { categories: [...BASE_CATEGORIES], calls: [] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-categories-panel');
    const card = await within(panel).findByTestId('category-materialismo-historico');
    const description = within(card).getByLabelText('Descrição');
    fireEvent.change(description, { target: { value: '   ' } });
    fireEvent.blur(description);

    const summary = await within(panel).findByTestId('categories-validation-summary');
    expect(summary).toHaveTextContent(/sem descrição/i);
    expect(within(panel).getByTestId('categories-publish')).toBeDisabled();
  });

  it('publica via PR e mostra o link do Pull Request', async () => {
    const state: ApiState = { categories: [...BASE_CATEGORIES], calls: [] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-categories-panel');
    fireEvent.click(await within(panel).findByTestId('categories-publish'));

    const outcome = await within(panel).findByTestId('categories-publish-outcome');
    expect(outcome).toHaveTextContent(/Pull Request #14/i);
    const link = within(outcome).getByRole('link', { name: /Ver Pull Request/i });
    expect(link).toHaveAttribute('href', 'https://github.com/estudemarxismo/site/pull/14');
  });

  it('S2: 422 de push protection mostra a mensagem acionável e o bypassUrl nos detalhes do outcome', async () => {
    const bypassUrl =
      'https://github.com/estudemarxismo/site/security/secret-scanning/unblock-secret/AbCdEfGhIjKlMnOpQrStUvWxYz012345';
    const state: ApiState = {
      categories: [...BASE_CATEGORIES],
      calls: [],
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

    const panel = await screen.findByTestId('webmaster-categories-panel');
    fireEvent.click(await within(panel).findByTestId('categories-publish'));

    const outcome = await within(panel).findByTestId('categories-publish-outcome');
    expect(outcome).toHaveTextContent(/aparência de segredo/i);
    expect(outcome).toHaveTextContent(/GitHub App/);
    const details = await within(outcome).findByTestId('categories-publish-outcome-details');
    expect(details).toHaveTextContent(bypassUrl);
    expect(details).toHaveTextContent(/só abre para quem fez o push/);
  });

  it('N-2: sem a prop canManage não renderiza nada (default fail-closed) e não dispara GET', () => {
    const state: ApiState = { categories: [...BASE_CATEGORIES], calls: [] };
    stubApi(state);
    render(
      <ToastProvider>
        <WebmasterCategoriesPanel />
      </ToastProvider>,
    );
    expect(screen.queryByTestId('webmaster-categories-panel')).not.toBeInTheDocument();
    expect(state.calls).toEqual([]);
  });
});
