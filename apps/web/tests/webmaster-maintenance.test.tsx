// @vitest-environment jsdom
/**
 * Issue #198 (R7/B4/D2) — o toggle de Modo manutenção saiu da aba do Webmaster
 * e virou `SidebarMaintenanceToggle` na base da sidebar (só `webmaster`).
 *
 * Cobre: leitura da fonte de verdade (`GET /api/webmaster/maintenance`),
 * `InlineConfirm` obrigatório (clique nunca dispara `POST`), `Esc` cancela,
 * `POST { enabled, confirm: true }` + releitura antes do toast, estado
 * `Indisponível` em `503`/`502`/não configurado com "Tentar de novo", modo
 * trilho (collapsed) e fail-closed para não-webmaster.
 */
import '@testing-library/jest-dom/vitest';
import { installMemoryStorage } from './helpers/storage.js';

installMemoryStorage();
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS, type User } from '@estudemarxismo/shared';
import { App } from '../src/App.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

function mockJson(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeUser(role: User['role']): User {
  return {
    id: `u-${role}`,
    email: `${role}@estudemarxismo.test`,
    name: `Usuária ${role}`,
    role,
    active: true,
    createdAt: '2026-12-15T00:00:00Z',
    updatedAt: '2026-12-15T00:00:00Z',
  };
}

const WEBMASTER = makeUser('webmaster');

interface Call {
  method: string;
  url: string;
  body?: unknown;
}

function stubApi(
  calls: Call[],
  handlers: {
    user?: User;
    getMaintenance?: () => Response | Promise<Response>;
    toggle?: (body: unknown) => Response | Promise<Response>;
  } = {},
) {
  const user = handlers.user ?? WEBMASTER;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      const s = String(url);
      const method = init?.method ?? 'GET';
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, url: s, body });
      if (s === '/api/health') return mockJson({ status: 'ok' });
      if (s === '/api/me') return mockJson({ user, permissions: ROLE_PERMISSIONS[user.role] });
      if (s === '/api/version')
        return mockJson({ version: '0.1.0', commit: null, builtAt: null, env: 'test' });
      if (s === '/api/dashboard/summary') return mockJson({}, 500);
      if (s === '/api/webmaster/maintenance')
        return handlers.getMaintenance
          ? handlers.getMaintenance()
          : mockJson({ enabled: false, configured: true, ruleId: 'rule-1' });
      if (s === '/api/webmaster/maintenance/toggle' && method === 'POST')
        return handlers.toggle
          ? handlers.toggle(body)
          : mockJson({ enabled: true, configured: true, ruleId: 'rule-1' });
      if (s.startsWith('/api/drafts')) return mockJson({ drafts: [] });
      return mockJson({});
    }),
  );
}

async function openSidebarToggle() {
  render(<App />);
  return screen.findByTestId('sidebar-maintenance', {}, { timeout: 5000 });
}

describe('SidebarMaintenanceToggle — Modo manutenção na sidebar (#198 R7)', () => {
  it('só o webmaster vê o bloco; escritor/revisor não montam nem consultam o endpoint', async () => {
    for (const role of ['escritor', 'revisor'] as const) {
      const calls: Call[] = [];
      stubApi(calls, { user: makeUser(role) });
      render(<App />);
      await screen.findByRole('navigation', { name: 'Seções do CMS' });
      expect(screen.queryByTestId('sidebar-maintenance')).not.toBeInTheDocument();
      expect(screen.queryByTestId('sidebar-maintenance-region')).not.toBeInTheDocument();
      expect(calls.some((c) => c.url.startsWith('/api/webmaster/'))).toBe(false);
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  it('lê o estado real e mostra "Site no ar" / switch desligado; clique NUNCA dispara POST (só abre InlineConfirm)', async () => {
    const calls: Call[] = [];
    stubApi(calls);
    await openSidebarToggle();

    const status = await screen.findByTestId('maintenance-status');
    expect(status).toHaveAttribute('data-state', 'ready');
    expect(status).toHaveAttribute('data-enabled', 'false');
    expect(status).toHaveTextContent('Site no ar');

    const toggle = screen.getByTestId('maintenance-toggle');
    expect(toggle).toHaveAttribute('role', 'switch');
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(toggle).toHaveAccessibleName('Modo manutenção');

    fireEvent.click(toggle);
    const confirm = await screen.findByTestId('maintenance-confirm');
    expect(confirm).toHaveAttribute('role', 'alertdialog');
    expect(confirm).toHaveTextContent('Ativar o modo manutenção do site?');
    expect(confirm).toHaveTextContent('Todo o portal público passará a redirecionar para /manutencao.');
    expect(within(confirm).getByRole('button', { name: 'Ativar manutenção' })).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    // Esc fecha a confirmação sem POST (nível 4 da hierarquia do Esc).
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByTestId('maintenance-confirm')).not.toBeInTheDocument(),
    );
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('confirmar envia POST { enabled: true, confirm: true }, relê o GET e só então mostra o toast', async () => {
    const calls: Call[] = [];
    let enabled = false;
    stubApi(calls, {
      getMaintenance: () => mockJson({ enabled, configured: true, ruleId: 'rule-1' }),
      toggle: (body) => {
        enabled = Boolean((body as { enabled?: boolean }).enabled);
        return mockJson({ enabled, configured: true, ruleId: 'rule-1' });
      },
    });
    await openSidebarToggle();
    await screen.findByText('Site no ar');

    fireEvent.click(screen.getByTestId('maintenance-toggle'));
    const confirm = await screen.findByTestId('maintenance-confirm');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Ativar manutenção' }));

    await waitFor(() =>
      expect(calls.filter((c) => c.url === '/api/webmaster/maintenance/toggle')).toHaveLength(1),
    );
    const post = calls.find((c) => c.url === '/api/webmaster/maintenance/toggle')!;
    expect(post.body).toEqual({ enabled: true, confirm: true });

    // Releitura do GET (fonte de verdade) antes do toast de sucesso.
    await waitFor(() =>
      expect(calls.filter((c) => c.url === '/api/webmaster/maintenance')).toHaveLength(2),
    );
    const status = await screen.findByTestId('maintenance-status');
    await waitFor(() => expect(status).toHaveAttribute('data-enabled', 'true'));
    expect(status).toHaveTextContent('Em manutenção');
    expect(screen.getByTestId('maintenance-toggle')).toHaveAttribute('aria-checked', 'true');

    const toast = await screen.findByRole('region', { name: 'Notificações' });
    expect(toast).toHaveTextContent(
      'Modo manutenção ATIVADO. O portal público agora redireciona para /manutencao.',
    );
  });

  it('POST 200 + releitura do GET 503 ⇒ sem toast de sucesso, "Indisponível" e "Tentar de novo" relê até recuperar', async () => {
    const calls: Call[] = [];
    let gets = 0;
    let enabled = false;
    stubApi(calls, {
      getMaintenance: () => {
        gets += 1;
        if (gets === 2) {
          // A releitura pós-POST falha, embora o POST tenha respondido 200.
          return mockJson(
            { error: 'CLOUDFLARE_API_ERROR', message: 'Cloudflare indisponível', cfCode: 1001 },
            503,
          );
        }
        return mockJson({ enabled, configured: true, ruleId: 'rule-1' });
      },
      toggle: (body) => {
        enabled = Boolean((body as { enabled?: boolean }).enabled);
        return mockJson({ enabled, configured: true, ruleId: 'rule-1' });
      },
    });
    await openSidebarToggle();
    await screen.findByText('Site no ar');

    fireEvent.click(screen.getByTestId('maintenance-toggle'));
    const confirm = await screen.findByTestId('maintenance-confirm');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Ativar manutenção' }));

    // POST 200, mas a releitura falhou: estado Indisponível + aviso próprio, sem toast de sucesso.
    const unavailable = await screen.findByTestId('sidebar-maintenance-unavailable');
    expect(unavailable).toHaveTextContent('Indisponível');
    expect(unavailable).toHaveTextContent(
      'A mudança foi enviada, mas não foi possível confirmar o estado agora.',
    );
    expect(unavailable).toHaveTextContent('Use "Tentar de novo" para reler.');
    expect(within(unavailable).queryByTestId('maintenance-toggle')).not.toBeInTheDocument();
    expect(calls.filter((c) => c.url === '/api/webmaster/maintenance')).toHaveLength(2);
    expect(
      calls.filter((c) => c.url === '/api/webmaster/maintenance/toggle' && c.method === 'POST'),
    ).toHaveLength(1);

    const toast = await screen.findByRole('region', { name: 'Notificações' });
    expect(toast).not.toHaveTextContent('Modo manutenção ATIVADO');
    expect(toast.querySelector('[data-toast-tone="success"]')).toBeNull();
    expect(toast.querySelector('[data-toast-tone="error"]')).not.toBeNull();
    expect(toast).toHaveTextContent(
      'A mudança foi enviada, mas não foi possível confirmar o estado agora.',
    );

    // "Tentar de novo" relê o GET (sem novo POST) e mostra o estado real confirmado.
    fireEvent.click(within(unavailable).getByRole('button', { name: 'Tentar de novo' }));
    const status = await screen.findByTestId('maintenance-status');
    await waitFor(() => expect(status).toHaveAttribute('data-state', 'ready'));
    expect(status).toHaveAttribute('data-enabled', 'true');
    expect(status).toHaveTextContent('Em manutenção');
    expect(screen.getByTestId('maintenance-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(calls.filter((c) => c.url === '/api/webmaster/maintenance')).toHaveLength(3);
    expect(
      calls.filter((c) => c.url === '/api/webmaster/maintenance/toggle' && c.method === 'POST'),
    ).toHaveLength(1);
  });

  it('releitura confirma estado diferente do alvo ⇒ sem toast de sucesso e switch no estado real', async () => {
    const calls: Call[] = [];
    stubApi(calls, {
      // A releitura pós-POST devolve o estado anterior (o alvo não foi confirmado).
      getMaintenance: () => mockJson({ enabled: false, configured: true, ruleId: 'rule-1' }),
      toggle: () => mockJson({ enabled: true, configured: true, ruleId: 'rule-1' }),
    });
    await openSidebarToggle();
    await screen.findByText('Site no ar');

    fireEvent.click(screen.getByTestId('maintenance-toggle'));
    const confirm = await screen.findByTestId('maintenance-confirm');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Ativar manutenção' }));

    const toast = await screen.findByRole('region', { name: 'Notificações' });
    await waitFor(() => expect(toast.querySelector('[data-toast-tone="error"]')).not.toBeNull());
    expect(toast).not.toHaveTextContent('Modo manutenção ATIVADO');
    expect(toast.querySelector('[data-toast-tone="success"]')).toBeNull();
    expect(toast).toHaveTextContent(
      'A mudança foi enviada, mas a releitura ainda mostra "Site no ar". Tente novamente.',
    );

    // Sem otimismo: o bloco reflete o estado real da fonte de verdade.
    const status = screen.getByTestId('maintenance-status');
    expect(status).toHaveAttribute('data-state', 'ready');
    expect(status).toHaveAttribute('data-enabled', 'false');
    expect(status).toHaveTextContent('Site no ar');
    expect(screen.getByTestId('maintenance-toggle')).toHaveAttribute('aria-checked', 'false');
  });

  it('não configurado (configured:false) ⇒ estado "Indisponível" com dica de env e sem switch', async () => {
    const calls: Call[] = [];
    stubApi(calls, {
      getMaintenance: () => mockJson({ enabled: null, configured: false }),
    });
    await openSidebarToggle();

    const unavailable = await screen.findByTestId('sidebar-maintenance-unavailable');
    expect(unavailable).toHaveTextContent('Indisponível');
    expect(unavailable).toHaveTextContent('Não foi possível verificar o modo manutenção agora.');
    expect(unavailable).toHaveTextContent('CLOUDFLARE_API_TOKEN');
    expect(screen.queryByTestId('maintenance-toggle')).not.toBeInTheDocument();
    expect(within(unavailable).getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
  });

  it('503 no GET ⇒ "Indisponível" e "Tentar de novo" refaz a leitura até recuperar', async () => {
    let attempts = 0;
    const calls: Call[] = [];
    stubApi(calls, {
      getMaintenance: () => {
        attempts += 1;
        if (attempts === 1) {
          return mockJson(
            {
              error: 'MAINTENANCE_NOT_CONFIGURED',
              message: 'Toggle não configurado',
              hint: 'Configure as três variáveis CLOUDFLARE_* no ambiente.',
            },
            503,
          );
        }
        return mockJson({ enabled: false, configured: true, ruleId: 'rule-1' });
      },
    });
    await openSidebarToggle();

    const unavailable = await screen.findByTestId('sidebar-maintenance-unavailable');
    expect(unavailable).toHaveTextContent('Indisponível');
    expect(unavailable).toHaveTextContent('Configure as três variáveis CLOUDFLARE_* no ambiente.');
    expect(unavailable).not.toHaveTextContent('CLOUDFLARE_API_TOKEN');

    fireEvent.click(within(unavailable).getByRole('button', { name: 'Tentar de novo' }));

    await waitFor(() => expect(screen.getByTestId('maintenance-status')).toHaveAttribute('data-state', 'ready'));
    expect(attempts).toBe(2);
    expect(screen.getByTestId('maintenance-toggle')).toHaveAttribute('aria-checked', 'false');
  });

  it('502 no POST ⇒ detalhe técnico redigido da Cloudflare + toast de erro', async () => {
    const calls: Call[] = [];
    stubApi(calls, {
      toggle: () =>
        mockJson(
          {
            error: 'CLOUDFLARE_API_ERROR',
            message: 'Erro da API da Cloudflare (autenticação)',
            cfCode: 10000,
          },
          502,
        ),
    });
    await openSidebarToggle();
    await screen.findByText('Site no ar');

    fireEvent.click(screen.getByTestId('maintenance-toggle'));
    const confirm = await screen.findByTestId('maintenance-confirm');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Ativar manutenção' }));

    const unavailable = await screen.findByTestId('sidebar-maintenance-unavailable');
    expect(unavailable).toHaveTextContent('Indisponível');
    expect(unavailable).toHaveTextContent(
      'A Cloudflare não respondeu à mudança (falha de comunicação).',
    );
    expect(screen.getByTestId('maintenance-error-detail')).toHaveTextContent(
      'Erro da API da Cloudflare (autenticação) · Código de erro da Cloudflare: 10000',
    );
    const toast = await screen.findByRole('region', { name: 'Notificações' });
    expect(toast).toHaveTextContent('A Cloudflare não respondeu à mudança');
  });

  it('modo trilho (Ctrl+B): mantém o switch e o rótulo acessível no status', async () => {
    const calls: Call[] = [];
    stubApi(calls);
    await openSidebarToggle();
    await screen.findByText('Site no ar');

    fireEvent.keyDown(document, { key: 'b', ctrlKey: true });
    await waitFor(() => expect(screen.getByTestId('app-sidebar')).toHaveAttribute('data-collapsed', 'true'));

    const status = screen.getByTestId('maintenance-status');
    expect(status).toHaveTextContent('Site no ar');
    expect(status.querySelector('.sr-only')).not.toBeNull();

    const toggle = screen.getByTestId('maintenance-toggle');
    expect(toggle).toHaveAccessibleName('Modo manutenção');
    fireEvent.click(toggle);
    expect(await screen.findByTestId('maintenance-confirm')).toBeInTheDocument();
  });
});
