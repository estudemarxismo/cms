// @vitest-environment jsdom
/** Issue #198 — shell: sidebar colapsável (256↔64), Ctrl+B/Ctrl+\, drawer móvel e topbar. */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS, type Draft, type User } from '@estudemarxismo/shared';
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

const summary = {
  generatedAt: '2026-12-24T12:00:00.000Z', role: 'webmaster',
  kpis: { activeDrafts: 4, activeDraftsDelta7d: 2, inReviewCount: 2, openPrsCount: 1, publishedCatalogCount: 9 },
  sidebarBadges: { drafts: 3, review: 2 },
  actionItems: [], recentDrafts: [], recentActivity: [],
};

const draft: Draft = {
  id: 'd-1', targetType: 'textos', slug: 'manifesto', title: 'Manifesto Comunista',
  payload: { titulo: 'Manifesto Comunista', categoria_principal: 'materialismo-historico' },
  bodyMdx: 'Um espectro ronda a Europa.', status: 'draft', authorId: 'u-wm', reviewerId: null,
  prNumber: null, prUrl: null, createdAt: '2026-12-15T00:00:00Z', updatedAt: '2026-12-15T00:00:00Z',
};

function stub() {
  vi.stubGlobal('fetch', vi.fn(async (url: string | URL) => {
    const s = String(url);
    if (s === '/api/health') return mockJson({ status: 'ok' });
    if (s === '/api/me') return mockJson({ user: webmaster, permissions: ROLE_PERMISSIONS.webmaster });
    if (s === '/api/version') return mockJson({ version: '0.15.0', commit: 'abc1234', builtAt: null, env: 'test' });
    if (s === '/api/dashboard/summary') return mockJson(summary);
    if (s === '/api/webmaster/maintenance') return mockJson({ enabled: false, configured: true, ruleId: 'r1' });
    if (s === '/api/site/content/textos') return mockJson({ items: [], synced: true });
    if (s.startsWith('/api/drafts/')) return mockJson({ draft, comments: [] });
    if (s.startsWith('/api/drafts')) return mockJson({ drafts: [draft] });
    return mockJson({});
  }));
}

async function boot() {
  stub();
  render(<App />);
  await screen.findByTestId('dashboard-home', {}, { timeout: 5000 });
}

describe('Sidebar colapsável + topbar (#198)', () => {
  it('256px ↔ 64px pelo botão, persiste em localStorage e restaura no reload', async () => {
    await boot();
    const aside = screen.getByTestId('app-sidebar');
    expect(aside).toHaveAttribute('data-collapsed', 'false');
    expect(aside.className).toContain('w-64');

    const toggle = screen.getByTestId('sidebar-collapse-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAccessibleName('Recolher menu lateral');
    fireEvent.click(toggle);

    expect(aside).toHaveAttribute('data-collapsed', 'true');
    expect(aside.className).toContain('w-16');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAccessibleName('Expandir menu lateral');
    expect(window.localStorage.getItem('cms.sidebar.collapsed')).toBe('true');

    cleanup();
    await boot();
    expect(screen.getByTestId('app-sidebar')).toHaveAttribute('data-collapsed', 'true');
  });

  it('D1 — Ctrl+B fora de campo editável colapsa; dentro de input não; Ctrl+\\ funciona sempre', async () => {
    await boot();
    const aside = screen.getByTestId('app-sidebar');

    fireEvent.keyDown(document, { key: 'b', ctrlKey: true });
    expect(aside).toHaveAttribute('data-collapsed', 'true');
    fireEvent.keyDown(document, { key: 'b', ctrlKey: true });
    expect(aside).toHaveAttribute('data-collapsed', 'false');

    const search = screen.getByLabelText('Buscar no acervo ou rascunhos');
    fireEvent.keyDown(search, { key: 'b', ctrlKey: true });
    expect(aside).toHaveAttribute('data-collapsed', 'false');

    fireEvent.keyDown(search, { key: '\\', ctrlKey: true });
    expect(aside).toHaveAttribute('data-collapsed', 'true');
  });

  it('R3 — auto-colapso ao abrir o editor sem sobrescrever a preferência; restaura ao fechar', async () => {
    await boot();
    const aside = screen.getByTestId('app-sidebar');
    const nav = screen.getByRole('navigation', { name: 'Seções do CMS' });
    fireEvent.click(within(nav).getByRole('button', { name: /^Rascunhos/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Manifesto Comunista' }));
    await screen.findByLabelText('Título');

    expect(aside).toHaveAttribute('data-collapsed', 'true');
    expect(window.localStorage.getItem('cms.sidebar.collapsed')).toBeNull();
    // Item ativo deixa de ser aria-current com o editor aberto.
    expect(within(nav).getByRole('button', { name: /^Rascunhos/ })).not.toHaveAttribute('aria-current');

    fireEvent.click(screen.getByTestId('editor-close-button'));
    await waitFor(() => expect(aside).toHaveAttribute('data-collapsed', 'false'));
    expect(window.localStorage.getItem('cms.sidebar.collapsed')).toBeNull();
  });

  it('badges da sidebar: contagem > 0 aparece no nome acessível e no chip; editor e resumo carregado', async () => {
    await boot();
    const nav = screen.getByRole('navigation', { name: 'Seções do CMS' });
    expect(await within(nav).findByRole('button', { name: 'Rascunhos (3)' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Revisão (2)' })).toBeInTheDocument();
    expect(screen.getByTestId('sidebar-badge-drafts')).toHaveTextContent('3');
    expect(within(nav).getByRole('group', { name: 'CONTEÚDO' })).toBeInTheDocument();
    expect(within(nav).getByRole('group', { name: 'ADMINISTRAÇÃO' })).toBeInTheDocument();
  });

  it('drawer móvel (<768px): dialog modal, foco preso, Esc fecha e devolve o foco ao ☰, coluna inerte', async () => {
    await boot();
    const trigger = screen.getByTestId('mobile-nav-toggle');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveAccessibleName('Abrir menu de navegação');
    trigger.focus();
    fireEvent.click(trigger);

    const drawer = await screen.findByTestId('sidebar-drawer');
    expect(drawer).toHaveAttribute('role', 'dialog');
    expect(drawer).toHaveAttribute('aria-modal', 'true');
    expect(drawer).toHaveAttribute('aria-label', 'Menu de navegação');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('app-topbar').parentElement).toHaveAttribute('inert');

    const close = screen.getByTestId('sidebar-drawer-close');
    await waitFor(() => expect(close).toHaveFocus());

    // Tab dentro do drawer permanece no drawer.
    fireEvent.keyDown(close, { key: 'Tab' });
    expect(drawer.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('sidebar-drawer')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    expect(screen.getByTestId('app-topbar').parentElement).not.toHaveAttribute('inert');
  });

  it('drawer: clicar no overlay fecha; clicar em item navega e fecha o drawer', async () => {
    await boot();
    fireEvent.click(screen.getByTestId('mobile-nav-toggle'));
    await screen.findByTestId('sidebar-drawer');
    fireEvent.click(screen.getByTestId('sidebar-drawer-overlay'));
    await waitFor(() => expect(screen.queryByTestId('sidebar-drawer')).not.toBeInTheDocument());

    fireEvent.click(screen.getByTestId('mobile-nav-toggle'));
    const drawer = await screen.findByTestId('sidebar-drawer');
    const drawerNav = within(drawer).getByRole('navigation', { name: 'Seções do CMS' });
    fireEvent.click(within(drawerNav).getByRole('button', { name: 'Arquivos' }));
    await waitFor(() => expect(screen.queryByTestId('sidebar-drawer')).not.toBeInTheDocument());
    expect(screen.getByTestId('topbar-section-title')).toHaveTextContent('Arquivos e Mídia');
  });

  it('topbar: trilha de navegação, busca (Enter) filtra Rascunhos/Acervo e botão único + Novo Conteúdo', async () => {
    await boot();
    expect(screen.getByRole('navigation', { name: 'Trilha de navegação' })).toBeInTheDocument();
    expect(screen.getByTestId('topbar-section-title')).toHaveTextContent('Início');

    // Busca na Home → redireciona para Rascunhos com o termo no FilterBar.
    const search = screen.getByLabelText('Buscar no acervo ou rascunhos');
    fireEvent.change(search, { target: { value: 'manifesto' } });
    fireEvent.submit(search.closest('form')!);
    await waitFor(() => expect(screen.getByLabelText('Status editorial')).toBeInTheDocument());
    expect(screen.getByTestId('topbar-section-title')).toHaveTextContent('Meus Rascunhos');
    expect(screen.getByLabelText('Buscar')).toHaveValue('manifesto');

    // Busca no Acervo → aplica ao campo do Acervo sem trocar de seção.
    const nav = screen.getByRole('navigation', { name: 'Seções do CMS' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Acervo' }));
    await screen.findByLabelText('Buscar no acervo publicado');
    const search2 = screen.getByLabelText('Buscar no acervo ou rascunhos');
    fireEvent.change(search2, { target: { value: 'capital' } });
    fireEvent.submit(search2.closest('form')!);
    await waitFor(() =>
      expect(screen.getByLabelText('Buscar no acervo publicado')).toHaveValue('capital'),
    );
    expect(screen.getByTestId('topbar-section-title')).toHaveTextContent('Acervo Publicado');

    // Botão único de criação na topbar (não há segundo botão na listagem).
    expect(screen.getByTestId('topbar-new-content')).toHaveAccessibleName('Novo Conteúdo');
  });
});
