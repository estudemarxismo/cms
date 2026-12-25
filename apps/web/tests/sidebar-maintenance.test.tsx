// @vitest-environment jsdom
/**
 * Issue #198 (D2/B4) — `SidebarMaintenanceToggle` isolado:
 * fail-closed sem `canManage` (não busca nada) e hierarquia do `Esc`
 * (InlineConfirm da sidebar dentro do drawer fecha primeiro; o drawer só fecha
 * no `Esc` seguinte — nível 4 antes do 5b).
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS, type User } from '@estudemarxismo/shared';
import { SidebarMaintenanceToggle } from '../src/components/shell/SidebarMaintenanceToggle.js';
import { ToastProvider } from '../src/components/ToastProvider.js';
import { App } from '../src/App.js';
import { installMemoryStorage } from './helpers/storage.js';

installMemoryStorage();

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

const mockJson = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

const webmaster: User = {
  id: 'u-wm', email: 'wm@estudemarxismo.test', name: 'Wanda Webmaster', role: 'webmaster',
  active: true, createdAt: '2026-12-15T00:00:00Z', updatedAt: '2026-12-15T00:00:00Z',
};

describe('SidebarMaintenanceToggle — fail-closed e hierarquia do Esc no drawer (#198)', () => {
  it('sem canManage não renderiza nada e não dispara GET /api/webmaster/maintenance', () => {
    const fetchMock = vi.fn(async () => mockJson({}));
    vi.stubGlobal('fetch', fetchMock);
    render(
      <ToastProvider>
        <SidebarMaintenanceToggle />
      </ToastProvider>,
    );
    expect(screen.queryByTestId('sidebar-maintenance')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('no drawer móvel: Esc fecha primeiro o InlineConfirm (nível 4) e só depois o drawer', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
      const s = String(url);
      if (s === '/api/health') return mockJson({ status: 'ok' });
      if (s === '/api/me') return mockJson({ user: webmaster, permissions: ROLE_PERMISSIONS.webmaster });
      if (s === '/api/version') return mockJson({ version: '0.15.0', commit: null, builtAt: null, env: 'test' });
      if (s === '/api/dashboard/summary') return mockJson({}, 500);
      if (s === '/api/webmaster/maintenance') return mockJson({ enabled: false, configured: true, ruleId: 'r1' });
      return mockJson({});
    }));

    render(<App />);
    fireEvent.click(await screen.findByTestId('mobile-nav-toggle'));
    const drawer = await screen.findByTestId('sidebar-drawer');
    const toggle = await within(drawer).findByTestId('maintenance-toggle', {}, { timeout: 5000 });
    expect(drawer.contains(toggle)).toBe(true);

    fireEvent.click(toggle);
    expect(await screen.findByTestId('maintenance-confirm')).toHaveAttribute('role', 'alertdialog');

    // 1º Esc: fecha o alertdialog; o drawer permanece aberto.
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByTestId('maintenance-confirm')).not.toBeInTheDocument(),
    );
    expect(screen.getByTestId('sidebar-drawer')).toBeInTheDocument();

    // 2º Esc: fecha o drawer.
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('sidebar-drawer')).not.toBeInTheDocument());
  });
});
