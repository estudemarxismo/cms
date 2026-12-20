// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS, type User } from '@estudemarxismo/shared';
import { App } from '../src/App.js';
import { ToastProvider } from '../src/components/ToastProvider.js';
import { WebmasterMaintenancePanel } from '../src/components/WebmasterMaintenancePanel.js';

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

function makeUser(role: User['role']): User {
  return {
    id: `u-${role}`,
    email: `${role}@estudemarxismo.test`,
    name: `Usuário ${role}`,
    role,
    active: true,
    createdAt: '2026-12-15T00:00:00Z',
    updatedAt: '2026-12-15T00:00:00Z',
  };
}

/** Navega até a Área do Webmaster a partir do shell autenticado. */
async function openWebmaster(nav: HTMLElement) {
  fireEvent.click(within(nav).getByRole('button', { name: 'Webmaster' }));
  return screen.findByTestId('webmaster-maintenance-panel');
}

describe('Issue #30 — Painel de modo manutenção na Área do Webmaster (RBAC, estado real, confirmação)', () => {
  it('webmaster vê o painel com o estado atual "inativo" e o switch', async () => {
    const webmaster = makeUser('webmaster');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/auth/config')
          return mockJson({ mode: 'cloudflare', logoutUrl: '/cdn-cgi/access/logout' });
        if (s === '/api/me')
          return mockJson({ user: webmaster, permissions: ROLE_PERMISSIONS.webmaster });
        if (s === '/api/webmaster/maintenance')
          return mockJson({ enabled: false, configured: true, ruleId: 'rule-1' });
        if (s.startsWith('/api/drafts')) return mockJson({ drafts: [] });
        return mockJson({});
      }),
    );

    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Navegação do CMS' });
    const panel = await openWebmaster(nav);

    const status = within(panel).getByTestId('maintenance-status');
    expect(status).toHaveAttribute('data-enabled', 'false');
    expect(status).toHaveTextContent('inativo');
    expect(within(panel).getByTestId('maintenance-toggle')).toHaveAttribute('aria-checked', 'false');
    expect(within(panel).queryByTestId('maintenance-not-configured')).not.toBeInTheDocument();
  });

  it('escritor e revisor NÃO veem o painel (seção Webmaster indisponível no RBAC)', async () => {
    for (const role of ['escritor', 'revisor'] as const) {
      const user = makeUser(role);
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string | URL) => {
          const s = String(url);
          if (s === '/api/health') return mockJson({ status: 'ok' });
          if (s === '/api/auth/config')
            return mockJson({ mode: 'cloudflare', logoutUrl: '/cdn-cgi/access/logout' });
          if (s === '/api/me') return mockJson({ user, permissions: ROLE_PERMISSIONS[role] });
          if (s.startsWith('/api/drafts')) return mockJson({ drafts: [] });
          return mockJson({});
        }),
      );

      render(<App />);
      const nav = await screen.findByRole('navigation', { name: 'Navegação do CMS' });
      expect(within(nav).queryByRole('button', { name: 'Webmaster' })).not.toBeInTheDocument();
      expect(screen.queryByTestId('webmaster-maintenance-panel')).not.toBeInTheDocument();
      cleanup();
    }
  });

  it('toggle feliz: confirma, faz POST e relê o estado REAL (inativo → ATIVO)', async () => {
    const webmaster = makeUser('webmaster');
    let enabled = false;
    const toggleSpy = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/auth/config')
          return mockJson({ mode: 'cloudflare', logoutUrl: '/cdn-cgi/access/logout' });
        if (s === '/api/me')
          return mockJson({ user: webmaster, permissions: ROLE_PERMISSIONS.webmaster });
        if (s === '/api/webmaster/maintenance/toggle' && init?.method === 'POST') {
          const body = JSON.parse(String(init.body)) as { enabled: boolean; confirm: boolean };
          toggleSpy(body);
          enabled = body.enabled;
          return mockJson({ enabled, configured: true, ruleId: 'rule-1' });
        }
        if (s === '/api/webmaster/maintenance')
          return mockJson({ enabled, configured: true, ruleId: 'rule-1' });
        if (s.startsWith('/api/drafts')) return mockJson({ drafts: [] });
        return mockJson({});
      }),
    );

    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Navegação do CMS' });
    const panel = await openWebmaster(nav);

    fireEvent.click(within(panel).getByTestId('maintenance-toggle'));
    const confirm = within(panel).getByTestId('maintenance-confirm');
    expect(confirm).toHaveTextContent(/redirecionar para \/manutencao/i);

    fireEvent.click(within(confirm).getByTestId('maintenance-confirm-button'));

    await waitFor(() => expect(toggleSpy).toHaveBeenCalledWith({ enabled: true, confirm: true }));
    // O estado exibido vem da RELEITURA (GET), não do otimismo local.
    await waitFor(() =>
      expect(within(panel).getByTestId('maintenance-status')).toHaveAttribute(
        'data-enabled',
        'true',
      ),
    );
    expect(within(panel).getByTestId('maintenance-status')).toHaveTextContent('ATIVO');
    expect(within(panel).getByTestId('maintenance-toggle')).toHaveAttribute('aria-checked', 'true');
  });

  it('503 MAINTENANCE_NOT_CONFIGURED: mostra aviso acionável e não quebra a tela', async () => {
    const webmaster = makeUser('webmaster');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/auth/config')
          return mockJson({ mode: 'cloudflare', logoutUrl: '/cdn-cgi/access/logout' });
        if (s === '/api/me')
          return mockJson({ user: webmaster, permissions: ROLE_PERMISSIONS.webmaster });
        if (s === '/api/webmaster/maintenance/toggle' && init?.method === 'POST') {
          return mockJson(
            {
              error: 'MAINTENANCE_NOT_CONFIGURED',
              message: 'Toggle de manutenção não configurado neste ambiente.',
              hint: 'Defina CLOUDFLARE_API_TOKEN, CLOUDFLARE_ZONE_ID e CLOUDFLARE_MAINTENANCE_RULE_ID.',
            },
            503,
          );
        }
        if (s === '/api/webmaster/maintenance')
          return mockJson({ enabled: false, configured: true, ruleId: 'rule-1' });
        if (s.startsWith('/api/drafts')) return mockJson({ drafts: [] });
        return mockJson({});
      }),
    );

    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Navegação do CMS' });
    const panel = await openWebmaster(nav);

    fireEvent.click(within(panel).getByTestId('maintenance-toggle'));
    fireEvent.click(within(within(panel).getByTestId('maintenance-confirm')).getByTestId('maintenance-confirm-button'));

    const alert = await within(panel).findByTestId('maintenance-toggle-error');
    expect(alert).toHaveTextContent(/não está configurado neste ambiente/i);
    expect(alert).toHaveTextContent(/CLOUDFLARE_API_TOKEN/i);
    // Nenhum estado foi alterado: continua "inativo" e o painel segue operável.
    expect(within(panel).getByTestId('maintenance-status')).toHaveAttribute('data-enabled', 'false');
    expect(within(panel).getByTestId('maintenance-toggle')).toBeEnabled();
  });

  it('502 CLOUDFLARE_API_ERROR: mantém a mensagem amigável e expõe a message/cfCode reais da Cloudflare (sem vazar token)', async () => {
    const webmaster = makeUser('webmaster');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/auth/config')
          return mockJson({ mode: 'cloudflare', logoutUrl: '/cdn-cgi/access/logout' });
        if (s === '/api/me')
          return mockJson({ user: webmaster, permissions: ROLE_PERMISSIONS.webmaster });
        if (s === '/api/webmaster/maintenance/toggle' && init?.method === 'POST') {
          // Corpo real do backend: message já redigida como `***`, + cfCode.
          return mockJson(
            {
              error: 'CLOUDFLARE_API_ERROR',
              message: 'Ruleset update failed (token *** rejeitado).',
              cfCode: 20015,
            },
            502,
          );
        }
        if (s === '/api/webmaster/maintenance')
          return mockJson({ enabled: false, configured: true, ruleId: 'rule-1' });
        if (s.startsWith('/api/drafts')) return mockJson({ drafts: [] });
        return mockJson({});
      }),
    );

    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Navegação do CMS' });
    const panel = await openWebmaster(nav);

    fireEvent.click(within(panel).getByTestId('maintenance-toggle'));
    fireEvent.click(
      within(within(panel).getByTestId('maintenance-confirm')).getByTestId(
        'maintenance-confirm-button',
      ),
    );

    const alert = await within(panel).findByTestId('maintenance-toggle-error');
    // A manchete amigável permanece; a causa REAL entra como detalhe secundário.
    expect(alert).toHaveTextContent(/não respondeu à mudança/i);
    expect(alert).toHaveTextContent(/20015/);
    const detail = within(alert).getByTestId('maintenance-toggle-error-detail');
    expect(detail).toHaveTextContent(/Ruleset update failed/i);
    expect(alert).toHaveAttribute('aria-describedby', detail.id);
    // O token nunca é exposto: o backend manda `***`, a UI não reintroduz o segredo.
    expect(detail.textContent).toContain('***');
    expect(detail.textContent).not.toContain('CLOUDFLARE_API_TOKEN');
    // Nenhum estado foi alterado: continua "inativo" e o painel segue operável.
    expect(within(panel).getByTestId('maintenance-status')).toHaveAttribute('data-enabled', 'false');
    expect(within(panel).getByTestId('maintenance-toggle')).toBeEnabled();
  });

  it('confirmação é cancelável: fecha sem disparar o POST', async () => {
    const webmaster = makeUser('webmaster');
    const toggleSpy = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/auth/config')
          return mockJson({ mode: 'cloudflare', logoutUrl: '/cdn-cgi/access/logout' });
        if (s === '/api/me')
          return mockJson({ user: webmaster, permissions: ROLE_PERMISSIONS.webmaster });
        if (s === '/api/webmaster/maintenance/toggle' && init?.method === 'POST') {
          toggleSpy();
          return mockJson({ enabled: true, configured: true, ruleId: 'rule-1' });
        }
        if (s === '/api/webmaster/maintenance')
          return mockJson({ enabled: false, configured: true, ruleId: 'rule-1' });
        if (s.startsWith('/api/drafts')) return mockJson({ drafts: [] });
        return mockJson({});
      }),
    );

    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Navegação do CMS' });
    const panel = await openWebmaster(nav);

    fireEvent.click(within(panel).getByTestId('maintenance-toggle'));
    const confirm = within(panel).getByTestId('maintenance-confirm');
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() =>
      expect(within(panel).queryByTestId('maintenance-confirm')).not.toBeInTheDocument(),
    );
    expect(toggleSpy).not.toHaveBeenCalled();
  });

  it('configured:false exibe "não configurado" com instrução de envs (sem switch) e não quebra', async () => {
    const webmaster = makeUser('webmaster');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/auth/config')
          return mockJson({ mode: 'cloudflare', logoutUrl: '/cdn-cgi/access/logout' });
        if (s === '/api/me')
          return mockJson({ user: webmaster, permissions: ROLE_PERMISSIONS.webmaster });
        if (s === '/api/webmaster/maintenance')
          return mockJson({ enabled: null, configured: false });
        if (s.startsWith('/api/drafts')) return mockJson({ drafts: [] });
        return mockJson({});
      }),
    );

    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Navegação do CMS' });
    const panel = await openWebmaster(nav);

    const notice = await within(panel).findByTestId('maintenance-not-configured');
    expect(notice).toHaveTextContent(/não configurado neste ambiente/i);
    expect(notice).toHaveTextContent(/CLOUDFLARE_API_TOKEN/i);
    expect(within(panel).queryByTestId('maintenance-status')).not.toBeInTheDocument();
    expect(within(panel).queryByTestId('maintenance-toggle')).not.toBeInTheDocument();
  });

  it('N-2: sem a prop canManage não renderiza nada (default fail-closed) e não dispara GET', () => {
    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        calls.push(String(url));
        return mockJson({ enabled: false, configured: true, ruleId: 'rule-1' });
      }),
    );
    render(
      <ToastProvider>
        <WebmasterMaintenancePanel />
      </ToastProvider>,
    );
    expect(screen.queryByTestId('webmaster-maintenance-panel')).not.toBeInTheDocument();
    expect(calls.filter((url) => url === '/api/webmaster/maintenance')).toEqual([]);
    expect(calls).toEqual([]);
  });
});
