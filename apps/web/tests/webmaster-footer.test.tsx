// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../src/components/ToastProvider.js';
import { WebmasterFooterPanel } from '../src/components/WebmasterFooterPanel.js';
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
    menuId: 'm-footer',
    parentId: null,
    itemKind: 'group',
    href: null,
    isExternal: false,
    openInNewTab: false,
    position: 0,
    isVisible: true,
    workflowStatus: 'draft',
    ...partial,
  };
}

interface SettingsRow {
  key: string;
  groupCode: string;
  valueType: string;
  valueText: string;
  description: string;
  workflowStatus: string;
}

const BASE_SETTINGS: SettingsRow[] = [
  { key: 'brand.tagline', groupCode: 'brand', valueType: 'text', valueText: 'Plataforma livre.', description: '', workflowStatus: 'draft' },
  { key: 'footer.copyright_lead', groupCode: 'footer_legal', valueType: 'text', valueText: 'Estude Marxismo. Textos curados a partir do', description: '', workflowStatus: 'draft' },
  { key: 'footer.copyright_middle', groupCode: 'footer_legal', valueType: 'text', valueText: 'sob licença', description: '', workflowStatus: 'draft' },
  { key: 'footer.archive_label', groupCode: 'footer_legal', valueType: 'text', valueText: 'Marxists Internet Archive', description: '', workflowStatus: 'draft' },
  { key: 'footer.license_label', groupCode: 'footer_legal', valueType: 'text', valueText: 'CC BY-SA 4.0', description: '', workflowStatus: 'draft' },
  { key: 'footer.privacy_notice', groupCode: 'footer_legal', valueType: 'text', valueText: 'Sem cookies de rastreamento.', description: '', workflowStatus: 'draft' },
  { key: 'footer.contribute_label', groupCode: 'footer_legal', valueType: 'text', valueText: 'Sugerir melhoria / contribuir (GitHub)', description: '', workflowStatus: 'draft' },
];

const BASE_ITEMS: NavigationItemDto[] = [
  item({ id: 'g1', label: 'Estudar', position: 0 }),
  item({ id: 'g1l1', parentId: 'g1', itemKind: 'link', label: 'Início', href: '/', position: 0 }),
  item({ id: 'g1l2', parentId: 'g1', itemKind: 'link', label: 'Trilhas de estudo', href: '/trilhas/', position: 1 }),
  item({ id: 'g2', label: 'Projeto', position: 1 }),
  item({ id: 'g2l1', parentId: 'g2', itemKind: 'link', label: 'Feed RSS', href: '/rss.xml', position: 0 }),
];

interface ApiState {
  items: NavigationItemDto[];
  settings: SettingsRow[];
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

      if (s === '/api/webmaster/navigation/menus' && method === 'GET')
        return mockJson({
          menus: [{ id: 'm-footer', code: 'footer_columns', title: 'Colunas do Rodapé', description: null }],
        });
      if (s.startsWith('/api/webmaster/navigation/items') && method === 'GET')
        return mockJson({ items: state.items });
      if (s === '/api/webmaster/navigation/items' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as Partial<NavigationItemDto> & { menuId: string };
        const created = item({ ...body, id: `new-${state.items.length}`, label: body.label ?? 'Novo' });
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
      if (s === '/api/webmaster/settings?group=footer_legal' && method === 'GET')
        return mockJson({ settings: state.settings.filter((x) => x.groupCode === 'footer_legal') });
      if (s === '/api/webmaster/settings?group=brand' && method === 'GET')
        return mockJson({ settings: state.settings.filter((x) => x.groupCode === 'brand') });
      if (s.startsWith('/api/webmaster/settings/') && method === 'PUT') {
        const key = decodeURIComponent(s.split('/').pop()!);
        const body = JSON.parse(String(init?.body)) as { valueText: string; groupCode: string };
        const existing = state.settings.find((x) => x.key === key);
        if (existing) {
          existing.valueText = body.valueText;
          return mockJson({ setting: existing });
        }
        const created: SettingsRow = {
          key,
          groupCode: body.groupCode,
          valueType: 'text',
          valueText: body.valueText,
          description: '',
          workflowStatus: 'draft',
        };
        state.settings.push(created);
        return mockJson({ setting: created }, 201);
      }
      if (s === '/api/webmaster/footer/publish' && method === 'POST') {
        if (state.publishError) return mockJson(state.publishError.body, state.publishError.status);
        return mockJson({
          published: true,
          menuCode: 'footer_columns',
          branchName: 'editorial/footer-footer_columns',
          relativePath: 'src/data/footer.ts',
          commitSha: 'b'.repeat(64),
          pr: { number: 13, url: 'https://github.com/estudemarxismo/site/pull/13' },
        });
      }
      return mockJson({});
    }),
  );
}

function renderPanel() {
  return render(
    <ToastProvider>
      <WebmasterFooterPanel canManage />
    </ToastProvider>,
  );
}

describe('Issue #13 — painel do editor de Rodapé', () => {
  it('carrega colunas, links e textos e mostra a pré-visualização', async () => {
    const state: ApiState = { items: [...BASE_ITEMS], settings: [...BASE_SETTINGS], calls: [] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-footer-panel');
    expect(await within(panel).findByTestId('footer-group-g1')).toBeInTheDocument();
    expect(within(panel).getByDisplayValue('Estudar')).toBeInTheDocument();
    expect(within(within(panel).getByTestId('footer-links-g2')).getByDisplayValue('Feed RSS')).toBeInTheDocument();
    expect(within(panel).getByTestId('footer-text-institutional')).toHaveDisplayValue('Plataforma livre.');
    expect(within(panel).getByTestId('footer-text-privacyNotice')).toHaveDisplayValue(
      'Sem cookies de rastreamento.',
    );

    const preview = within(panel).getByTestId('footer-preview');
    expect(preview).toHaveAttribute('data-device', 'desktop');
    expect(within(preview).getByText('Estudar')).toBeInTheDocument();
    expect(within(preview).getByText('Feed RSS')).toBeInTheDocument();
    expect(within(panel).queryByTestId('footer-validation-summary')).not.toBeInTheDocument();
    expect(within(panel).getByTestId('footer-publish')).toBeEnabled();

    fireEvent.click(within(panel).getByRole('button', { name: 'Mobile' }));
    expect(within(panel).getByTestId('footer-preview')).toHaveAttribute('data-device', 'mobile');
  });

  it('valida link interno inválido e bloqueia a publicação', async () => {
    const items = BASE_ITEMS.map((i) => (i.id === 'g2l1' ? { ...i, href: '/rota-inexistente/' } : i));
    const state: ApiState = { items, settings: [...BASE_SETTINGS], calls: [] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-footer-panel');
    const summary = await within(panel).findByTestId('footer-validation-summary');
    expect(summary).toHaveTextContent(/não corresponde a nenhuma rota/i);
    expect(within(panel).getByTestId('footer-publish')).toBeDisabled();
  });

  it('bloqueia quando um texto obrigatório fica vazio', async () => {
    const state: ApiState = { items: [...BASE_ITEMS], settings: [...BASE_SETTINGS], calls: [] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-footer-panel');
    const field = await within(panel).findByTestId('footer-text-copyrightLead');
    fireEvent.change(field, { target: { value: '   ' } });

    const summary = await within(panel).findByTestId('footer-validation-summary');
    expect(summary).toHaveTextContent(/não pode ficar vazio/i);
    expect(within(panel).getByTestId('footer-publish')).toBeDisabled();
  });

  it('renomeia uma coluna (PATCH), adiciona link (POST) e salva um texto (PUT)', async () => {
    const state: ApiState = { items: [...BASE_ITEMS], settings: [...BASE_SETTINGS], calls: [] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-footer-panel');
    const group = await within(panel).findByTestId('footer-group-g1');

    const titleInput = within(group).getByLabelText('Título da coluna');
    fireEvent.change(titleInput, { target: { value: 'Aprender' } });
    fireEvent.blur(titleInput);
    await waitFor(() =>
      expect(
        state.calls.some((c) => c.method === 'PATCH' && (c.body as { label?: string })?.label === 'Aprender'),
      ).toBe(true),
    );

    fireEvent.click(within(group).getByRole('button', { name: /Link/i }));
    await waitFor(() => expect(state.calls.some((c) => c.method === 'POST' && c.url === '/api/webmaster/navigation/items')).toBe(true));

    const text = within(panel).getByTestId('footer-text-privacyNotice');
    fireEvent.change(text, { target: { value: 'Sem cookies · nada sai do navegador.' } });
    fireEvent.blur(text);
    await waitFor(() =>
      expect(
        state.calls.some(
          (c) => c.method === 'PUT' && c.url === '/api/webmaster/settings/footer.privacy_notice',
        ),
      ).toBe(true),
    );
  });

  it('publica via PR e mostra o link do Pull Request', async () => {
    const state: ApiState = { items: [...BASE_ITEMS], settings: [...BASE_SETTINGS], calls: [] };
    stubApi(state);
    renderPanel();

    const panel = await screen.findByTestId('webmaster-footer-panel');
    fireEvent.click(await within(panel).findByTestId('footer-publish'));

    const outcome = await within(panel).findByTestId('footer-publish-outcome');
    expect(outcome).toHaveTextContent(/Pull Request #13/i);
    const link = within(outcome).getByRole('link', { name: /Ver Pull Request/i });
    expect(link).toHaveAttribute('href', 'https://github.com/estudemarxismo/site/pull/13');
  });

  it('S2: 422 de push protection mostra a mensagem acionável e o bypassUrl nos detalhes do outcome', async () => {
    const bypassUrl =
      'https://github.com/estudemarxismo/site/security/secret-scanning/unblock-secret/AbCdEfGhIjKlMnOpQrStUvWxYz012345';
    const state = {
      items: [...BASE_ITEMS],
      settings: [...BASE_SETTINGS],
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

    const panel = await screen.findByTestId('webmaster-footer-panel');
    fireEvent.click(await within(panel).findByTestId('footer-publish'));

    const outcome = await within(panel).findByTestId('footer-publish-outcome');
    expect(outcome).toHaveTextContent(/aparência de segredo/i);
    expect(outcome).toHaveTextContent(/GitHub App/);
    const details = await within(outcome).findByTestId('footer-publish-outcome-details');
    expect(details).toHaveTextContent(bypassUrl);
    expect(details).toHaveTextContent(/só abre para quem fez o push/);
  });

  it('N-2: sem a prop canManage não renderiza nada (default fail-closed) e não dispara GET', () => {
    const state: ApiState = { items: [...BASE_ITEMS], settings: [...BASE_SETTINGS], calls: [] };
    stubApi(state);
    render(
      <ToastProvider>
        <WebmasterFooterPanel />
      </ToastProvider>,
    );
    expect(screen.queryByTestId('webmaster-footer-panel')).not.toBeInTheDocument();
    expect(state.calls).toEqual([]);
  });
});
