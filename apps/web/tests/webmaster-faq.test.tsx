// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../src/components/ToastProvider.js';
import { WebmasterFaqPanel } from '../src/components/WebmasterFaqPanel.js';
import type { FaqGroupDto, FaqItemDto } from '../src/lib/faq-editor.js';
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

const BASE_GROUPS: FaqGroupDto[] = [
  { id: 'g1', slug: 'comecar', eyebrow: '01 // Início', title: 'Por onde começar', position: 0, workflowStatus: 'draft' },
  { id: 'g2', slug: 'mitos', eyebrow: '02 // Mitos', title: 'Mitos comuns', position: 1, workflowStatus: 'draft' },
];

const BASE_ITEMS: FaqItemDto[] = [
  { id: 'i1', groupId: 'g1', question: 'Por onde começar?', answer: 'Pela trilha Primeiros Passos.', linkLabel: 'Abrir trilha', linkHref: '/trilhas/', position: 0, workflowStatus: 'draft' },
  { id: 'i2', groupId: 'g2', question: 'É gratuito?', answer: 'Sim, 100% gratuito.', linkLabel: null, linkHref: null, position: 0, workflowStatus: 'draft' },
];

interface ApiState {
  groups: FaqGroupDto[];
  items: FaqItemDto[];
  calls: { method: string; url: string; body?: unknown }[];
  publishError?: { status: number; body: unknown };
}

function stubApi(state: ApiState) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      const s = String(url);
      const method = init?.method ?? 'GET';
      state.calls.push({
        method,
        url: s,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });

      if (s === '/api/webmaster/faq/groups' && method === 'GET') return mockJson({ groups: state.groups });
      if (s === '/api/webmaster/faq/items' && method === 'GET') return mockJson({ items: state.items });
      if (s === '/api/webmaster/faq/items' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as FaqItemDto;
        const created: FaqItemDto = { ...body, id: `new-${state.items.length}`, linkLabel: body.linkLabel ?? null, linkHref: body.linkHref ?? null, workflowStatus: 'draft' };
        state.items = [...state.items, created];
        return mockJson({ item: created }, 201);
      }
      if (s.includes('/api/webmaster/faq/items/') && method === 'PATCH') {
        const id = s.split('/').pop()!;
        const patch = JSON.parse(String(init?.body)) as Partial<FaqItemDto>;
        state.items = state.items.map((i) => (i.id === id ? { ...i, ...patch } : i));
        return mockJson({ item: state.items.find((i) => i.id === id) });
      }
      if (s.includes('/api/webmaster/faq/items/') && method === 'DELETE') {
        const id = s.split('/').pop()!;
        state.items = state.items.filter((i) => i.id !== id);
        return mockJson({ deleted: true, softDeleted: true, id });
      }
      if (s.includes('/api/webmaster/faq/groups/') && method === 'PATCH') {
        const id = s.split('/').pop()!;
        const patch = JSON.parse(String(init?.body)) as Partial<FaqGroupDto>;
        state.groups = state.groups.map((g) => (g.id === id ? { ...g, ...patch } : g));
        return mockJson({ group: state.groups.find((g) => g.id === id) });
      }
      if (s === '/api/webmaster/faq/publish' && method === 'POST') {
        if (state.publishError) return mockJson(state.publishError.body, state.publishError.status);
        return mockJson({
          published: true,
          branchName: 'editorial/faq-pagina',
          relativePath: 'src/data/faq.ts',
          commitSha: 'c'.repeat(64),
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
      <WebmasterFaqPanel canManage />
    </ToastProvider>,
  );
}

describe('Issue #14 — painel do editor de FAQ', () => {
  it('carrega grupos e perguntas e mostra a pré-visualização', async () => {
    const state: ApiState = { groups: [...BASE_GROUPS], items: [...BASE_ITEMS], calls: [] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-faq-panel');
    expect(await within(panel).findByTestId('faq-group-g1')).toBeInTheDocument();
    expect(within(panel).getByDisplayValue('Por onde começar')).toBeInTheDocument();
    expect(within(panel).getByDisplayValue('Por onde começar?')).toBeInTheDocument();

    const preview = within(panel).getByTestId('faq-preview');
    expect(preview).toHaveAttribute('data-device', 'desktop');
    expect(within(preview).getByText('Por onde começar?')).toBeInTheDocument();
    expect(within(panel).queryByTestId('faq-validation-summary')).not.toBeInTheDocument();
    expect(within(panel).getByTestId('faq-publish')).toBeEnabled();

    fireEvent.click(within(panel).getByRole('button', { name: 'Mobile' }));
    expect(within(panel).getByTestId('faq-preview')).toHaveAttribute('data-device', 'mobile');
  });

  it('valida link interno inválido e bloqueia a publicação', async () => {
    const items = BASE_ITEMS.map((i) => (i.id === 'i1' ? { ...i, linkHref: '/rota-inexistente/' } : i));
    const state: ApiState = { groups: [...BASE_GROUPS], items, calls: [] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-faq-panel');
    const summary = await within(panel).findByTestId('faq-validation-summary');
    expect(summary).toHaveTextContent(/não corresponde a nenhuma rota/i);
    expect(within(panel).getByTestId('faq-publish')).toBeDisabled();
  });

  it('renomeia um grupo (PATCH), adiciona uma pergunta (POST)', async () => {
    const state: ApiState = { groups: [...BASE_GROUPS], items: [...BASE_ITEMS], calls: [] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-faq-panel');
    const group = await within(panel).findByTestId('faq-group-g1');

    const titleInput = within(group).getByLabelText('Título');
    fireEvent.change(titleInput, { target: { value: 'Comece aqui' } });
    fireEvent.blur(titleInput);
    await waitFor(() =>
      expect(
        state.calls.some((c) => c.method === 'PATCH' && (c.body as { title?: string })?.title === 'Comece aqui'),
      ).toBe(true),
    );

    fireEvent.click(within(group).getByRole('button', { name: 'Pergunta' }));
    await waitFor(() =>
      expect(state.calls.some((c) => c.method === 'POST' && c.url === '/api/webmaster/faq/items')).toBe(true),
    );
  });

  it('publica via PR e mostra o link do Pull Request', async () => {
    const state: ApiState = { groups: [...BASE_GROUPS], items: [...BASE_ITEMS], calls: [] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-faq-panel');
    fireEvent.click(await within(panel).findByTestId('faq-publish'));

    const outcome = await within(panel).findByTestId('faq-publish-outcome');
    expect(outcome).toHaveTextContent(/Pull Request #14/i);
    const link = within(outcome).getByRole('link', { name: /Ver Pull Request/i });
    expect(link).toHaveAttribute('href', 'https://github.com/estudemarxismo/site/pull/14');
  });

  it('S2: 422 de push protection mostra a mensagem acionável e o bypassUrl nos detalhes do outcome', async () => {
    const bypassUrl =
      'https://github.com/estudemarxismo/site/security/secret-scanning/unblock-secret/AbCdEfGhIjKlMnOpQrStUvWxYz012345';
    const state = {
      groups: [...BASE_GROUPS],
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

    const panel = await screen.findByTestId('webmaster-faq-panel');
    fireEvent.click(await within(panel).findByTestId('faq-publish'));

    const outcome = await within(panel).findByTestId('faq-publish-outcome');
    expect(outcome).toHaveTextContent(/aparência de segredo/i);
    expect(outcome).toHaveTextContent(/GitHub App/);
    const details = await within(outcome).findByTestId('faq-publish-outcome-details');
    expect(details).toHaveTextContent(bypassUrl);
    expect(details).toHaveTextContent(/só abre para quem fez o push/);
  });

  it('N-2: sem a prop canManage não renderiza nada (default fail-closed) e não dispara GET', () => {
    const state: ApiState = { groups: [...BASE_GROUPS], items: [...BASE_ITEMS], calls: [] };
    stubApi(state);
    render(
      <ToastProvider>
        <WebmasterFaqPanel />
      </ToastProvider>,
    );
    expect(screen.queryByTestId('webmaster-faq-panel')).not.toBeInTheDocument();
    expect(state.calls).toEqual([]);
  });
});
