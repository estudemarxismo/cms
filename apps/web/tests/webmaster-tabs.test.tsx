// @vitest-environment jsdom
// Issue #153 → reorganizado pela #198 — Área do Webmaster em abas (spec
// `docs/specs/redesign-shell-dashboard.md` R11 + UX §2.2).
//
// Cobre: tablist com 4 abas estruturais (`Cabeçalho e menus` padrão; `Modo
// manutenção` saiu do tablist e vive na sidebar), montagem sob demanda 1/4 +
// keep-alive via `hidden`, deep-link `?wm=<slug>` com `replaceState`, `?wm=`
// vazio/desconhecido/`maintenance` → `header` (D2), RBAC anterior ao parse,
// teclado (roving tabindex, ←/→/Home/End com wrap), foco no h1 ao entrar,
// falha de chunk isolada na aba (B3/A1) e axe (U7).
import '@testing-library/jest-dom/vitest';
import { StrictMode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS, type MeResponse, type User } from '@estudemarxismo/shared';
import { App } from '../src/App.js';
import { ToastProvider } from '../src/components/ToastProvider.js';
import { WebmasterTabs } from '../src/components/WebmasterTabs.js';
import { auditA11y, formatViolations, WCAG_FILTER } from './helpers/a11y.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

async function expectSearch(expected: string): Promise<void> {
  await waitFor(() => expect(window.location.search).toBe(expected));
}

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

/** Cabeçalho válido (link + grupo com filho + CTA) usado no keep-alive do publish. */
const HEADER_ITEMS = [
  { id: 'nav-h', menuId: 'm-header', parentId: null, itemKind: 'link', label: 'Início', href: '/', isExternal: false, openInNewTab: false, position: 0, isVisible: true, workflowStatus: 'draft' },
  { id: 'nav-c', menuId: 'm-header', parentId: null, itemKind: 'group', label: 'Conteúdos', href: '/textos/', isExternal: false, openInNewTab: false, position: 1, isVisible: true, workflowStatus: 'draft' },
  { id: 'nav-c1', menuId: 'm-header', parentId: 'nav-c', itemKind: 'link', label: 'Autores', href: '/textos/autores/', isExternal: false, openInNewTab: false, position: 0, isVisible: true, workflowStatus: 'draft' },
  { id: 'nav-cta', menuId: 'm-header', parentId: null, itemKind: 'cta', label: 'Comece aqui', href: '/trilhas/', isExternal: false, openInNewTab: false, position: 2, isVisible: true, workflowStatus: 'draft' },
];

interface ApiCall {
  method: string;
  url: string;
}

/** Stub de fetch com as rotas do shell + das 4 abas (respostas mínimas e válidas). */
function stubApi(
  calls: ApiCall[],
  options: {
    user?: User;
    permissions?: MeResponse['permissions'];
    publish?: () => Promise<Response>;
  } = {},
) {
  const user = options.user ?? WEBMASTER;
  const permissions = options.permissions ?? ROLE_PERMISSIONS[user.role];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      const s = String(url);
      const method = init?.method ?? 'GET';
      calls.push({ method, url: s });
      if (s === '/api/health') return mockJson({ status: 'ok' });
      if (s === '/api/auth/config')
        return mockJson({ mode: 'cloudflare', logoutUrl: '/cdn-cgi/access/logout' });
      if (s === '/api/me') return mockJson({ user, permissions });
      if (s === '/api/drafts' || s.startsWith('/api/drafts?')) return mockJson({ drafts: [] });
      if (s === '/api/webmaster/maintenance')
        return mockJson({ enabled: false, configured: true, ruleId: 'rule-1' });
      if (s === '/api/webmaster/navigation/menus')
        return mockJson({
          menus: [
            { id: 'm-header', code: 'header_main', title: 'Cabeçalho principal', description: null },
            { id: 'm-footer', code: 'footer_columns', title: 'Colunas do rodapé', description: null },
          ],
        });
      if (s.startsWith('/api/webmaster/navigation/items'))
        return mockJson({ items: s.includes('menuId=m-header') ? HEADER_ITEMS : [] });
      if (s.startsWith('/api/webmaster/settings')) return mockJson({ settings: [] });
      if (s === '/api/catalog/categories') return mockJson({ categories: [] });
      if (s === '/api/webmaster/faq/groups') return mockJson({ groups: [] });
      if (s.startsWith('/api/webmaster/faq/items')) return mockJson({ items: [] });
      if (s === '/api/webmaster/navigation/publish' && method === 'POST' && options.publish)
        return options.publish();
      return mockJson({});
    }),
  );
}

/** Renderiza o App autenticado e entra na Área do Webmaster pela sidebar. */
async function openWebmaster() {
  render(<App />);
  const nav = await screen.findByRole('navigation', { name: 'Seções do CMS' });
  fireEvent.click(within(nav).getByRole('button', { name: 'Webmaster' }));
  // #198/R11 — a aba padrão agora é `header` (Cabeçalho e menus).
  await screen.findByTestId('webmaster-navigation-panel', {}, { timeout: 5000 });
}

function getTablist() {
  const tablist = screen.getByRole('tablist', { name: 'Módulos da Área do Webmaster' });
  return { tablist, tabs: within(tablist).getAllByRole('tab') };
}

/** Slugs das 4 abas estruturais na ordem congelada (UX #198 §2.2). */
const TAB_SLUGS = ['header', 'footer', 'categories', 'faq'] as const;

const PANEL_TEST_IDS: Record<(typeof TAB_SLUGS)[number], string> = {
  header: 'webmaster-navigation-panel',
  footer: 'webmaster-footer-panel',
  categories: 'webmaster-categories-panel',
  faq: 'webmaster-faq-panel',
};

describe('Área do Webmaster em abas — #153 reorganizada pela #198 (4 abas estruturais)', () => {
  it('B3 (A1) — falha de chunk de uma aba lazy fica isolada na aba: role="alert" + "Tentar de novo", nav/tablist intactos e as outras abas seguem clicáveis', async () => {
    const calls: ApiCall[] = [];
    stubApi(calls);
    await openWebmaster();

    let failFooterChunk = true;
    vi.doMock('../src/components/WebmasterFooterPanel.js', async () => {
      if (failFooterChunk) {
        throw new Error('ChunkLoadError (teste): Loading chunk WebmasterFooterPanel failed');
      }
      return vi.importActual<typeof import('../src/components/WebmasterFooterPanel.js')>(
        '../src/components/WebmasterFooterPanel.js',
      );
    });

    try {
      fireEvent.click(screen.getByRole('tab', { name: 'Rodapé' }));
      const footerTabpanel = document.getElementById('wm-panel-footer')!;
      const alert = await within(footerTabpanel).findByRole('alert', {}, { timeout: 5000 });
      expect(alert).toHaveTextContent('Falha ao carregar o editor de rodapé.');
      expect(within(alert).getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
      expect(within(alert).getByRole('button', { name: 'Recarregar a página' })).toBeInTheDocument();

      // A falha fica isolada: nav, tablist e o painel da aba de origem (keep-alive) intactos.
      expect(screen.getByRole('navigation', { name: 'Seções do CMS' })).toBeInTheDocument();
      const { tabs } = getTablist();
      expect(tabs).toHaveLength(4);
      expect(screen.getByTestId('webmaster-navigation-panel')).toBeInTheDocument();
      expect(footerTabpanel.hidden).toBe(false);
      expect(within(footerTabpanel).queryByTestId('webmaster-footer-panel')).not.toBeInTheDocument();

      // Outra aba continua saudável e abre normalmente.
      fireEvent.click(screen.getByRole('tab', { name: 'Cabeçalho e menus' }));
      await waitFor(() => expect(footerTabpanel.hidden).toBe(true));
      expect(screen.getByTestId('webmaster-navigation-panel')).toBeInTheDocument();

      // Voltando ao Rodapé o alerta continua lá; "Tentar de novo" recria o lazy e monta o painel.
      fireEvent.click(screen.getByRole('tab', { name: 'Rodapé' }));
      expect(footerTabpanel.hidden).toBe(false);
      const retry = within(footerTabpanel).getByRole('button', { name: 'Tentar de novo' });
      retry.focus();
      expect(retry).toHaveFocus();
      failFooterChunk = false;
      fireEvent.click(retry);
      await within(footerTabpanel).findByTestId('webmaster-footer-panel', {}, { timeout: 5000 });
      expect(within(footerTabpanel).queryByTestId('wm-tab-load-error')).not.toBeInTheDocument();
      // R2-1: o botão sai do DOM no retry; o foco não pode cair em body — vai para o tabpanel.
      expect(footerTabpanel).toHaveFocus();
    } finally {
      failFooterChunk = false;
    }
  });

  it('abre com 4 abas estruturais (padrão: Cabeçalho e menus), h1 focável, ARIA Tabs completa e só a aba padrão montada (1/4)', async () => {
    const calls: ApiCall[] = [];
    stubApi(calls);
    await openWebmaster();

    // Cabeçalho (#198): h1 focável ao entrar, subtítulo e aviso role=note do controle de manutenção.
    const heading = screen.getByRole('heading', { level: 1, name: 'Área do Webmaster' });
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(heading.className).toContain('scroll-mt-20');
    await waitFor(() => expect(heading).toHaveFocus());
    expect(
      screen.getByText('Configurações de estrutura, navegação e páginas institucionais do portal.'),
    ).toBeInTheDocument();
    const note = screen.getByTestId('wm-maintenance-moved-note');
    expect(note).toHaveAttribute('role', 'note');
    expect(note).toHaveTextContent(
      'O controle rápido de Modo manutenção agora fica na barra lateral (abaixo dos menus), acessível de qualquer tela.',
    );
    expect(screen.queryByText('Cabeçalho (SiteHeader)')).not.toBeInTheDocument();

    const { tabs } = getTablist();
    expect(tabs.map((t) => t.textContent)).toEqual([
      'Cabeçalho e menus',
      'Rodapé',
      'Categorias',
      'FAQ',
    ]);
    // `Modo manutenção` não é mais aba (vive na sidebar — R11).
    expect(screen.queryByRole('tab', { name: /Modo manutenção/i })).not.toBeInTheDocument();

    // Roving tabindex, aria-selected e aria-controls → 4 tabpanels sempre no DOM.
    expect(screen.getAllByRole('tabpanel', { hidden: true })).toHaveLength(4);
    tabs.forEach((tab, index) => {
      const selected = index === 0;
      expect(tab).toHaveAttribute('id', `wm-tab-${TAB_SLUGS[index]}`);
      expect(tab).toHaveAttribute('aria-selected', String(selected));
      expect(tab).toHaveAttribute('tabindex', selected ? '0' : '-1');
      const panel = document.getElementById(`wm-panel-${TAB_SLUGS[index]}`);
      expect(panel).not.toBeNull();
      expect(tab).toHaveAttribute('aria-controls', panel!.id);
      expect(panel).toHaveAttribute('role', 'tabpanel');
      expect(panel).toHaveAttribute('aria-labelledby', tab.id);
      expect(panel).toHaveAttribute('tabindex', '0');
      expect(panel!.hidden).toBe(!selected);
    });

    // 1/4: só o painel de cabeçalho monta; nenhum GET das outras abas.
    const headerPanel = document.getElementById('wm-panel-header')!;
    expect(within(headerPanel).getByTestId('webmaster-navigation-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('webmaster-footer-panel')).not.toBeInTheDocument();
    expect(screen.queryByTestId('webmaster-categories-panel')).not.toBeInTheDocument();
    expect(screen.queryByTestId('webmaster-faq-panel')).not.toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/catalog/categories')).toBe(false);
    expect(calls.some((c) => c.url === '/api/webmaster/faq/groups')).toBe(false);
    expect(calls.some((c) => c.url.startsWith('/api/webmaster/settings'))).toBe(false);
    // O toggle de manutenção da sidebar é o único consumidor de /api/webmaster/maintenance.
    expect(calls.filter((c) => c.url === '/api/webmaster/maintenance')).toHaveLength(1);

    // URL sincronizada pelo replaceState (sem entrada nova no histórico).
    await expectSearch('?wm=header');
  });

  it('deep-link ?wm=<slug> abre o Webmaster direto na aba alvo montando só 1/4', async () => {
    for (const slug of TAB_SLUGS) {
      window.history.replaceState(null, '', `/?wm=${slug}`);
      const calls: ApiCall[] = [];
      stubApi(calls);
      render(<App />);

      const tabs = within(
        await screen.findByRole('tablist', { name: 'Módulos da Área do Webmaster' }),
      ).getAllByRole('tab');
      const index = TAB_SLUGS.indexOf(slug);
      expect(tabs[index]).toHaveAttribute('aria-selected', 'true');
      await expectSearch(`?wm=${slug}`);

      const visiblePanels = TAB_SLUGS.filter(
        (s) => document.getElementById(`wm-panel-${s}`)!.hidden === false,
      );
      expect(visiblePanels).toEqual([slug]);

      await screen.findByTestId(PANEL_TEST_IDS[slug], {}, { timeout: 5000 });
      const mountedPanels = TAB_SLUGS.filter((s) =>
        within(document.getElementById(`wm-panel-${s}`)!).queryByTestId(PANEL_TEST_IDS[s]),
      );
      expect(mountedPanels).toEqual([slug]);
      // O foco vai para o h1 da seção (o deep-link não foca o toggle da sidebar).
      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Área do Webmaster' })).toHaveFocus());

      cleanup();
      vi.unstubAllGlobals();
      window.history.replaceState(null, '', '/');
    }
  });

  it('?wm= vazio ou desconhecido cai silenciosamente em Cabeçalho e normaliza a URL para ?wm=header', async () => {
    for (const url of ['/?wm=', '/?wm=desconhecido']) {
      window.history.replaceState(null, '', url);
      const calls: ApiCall[] = [];
      stubApi(calls);
      render(<App />);

      await screen.findByTestId('webmaster-navigation-panel', {}, { timeout: 5000 });
      const { tabs } = getTablist();
      expect(tabs[0]).toHaveTextContent('Cabeçalho e menus');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
      await expectSearch('?wm=header');
      // Fallback silencioso: nenhum banner de erro.
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();

      cleanup();
      vi.unstubAllGlobals();
      window.history.replaceState(null, '', '/');
    }
  });

  it('D2 — ?wm=maintenance (bookmark legado) abre Webmaster em header, anuncia e foca o toggle da sidebar (não o h1)', async () => {
    window.history.replaceState(null, '', '/?wm=maintenance');
    const calls: ApiCall[] = [];
    stubApi(calls);
    render(<App />);

    await screen.findByTestId('webmaster-navigation-panel', {}, { timeout: 5000 });
    const { tabs } = getTablist();
    expect(tabs[0]).toHaveTextContent('Cabeçalho e menus');
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    await expectSearch('?wm=header');

    // Anúncio polite + foco no bloco de manutenção da sidebar.
    const announcement = screen.getByTestId('wm-maintenance-announcement');
    expect(announcement).toHaveAttribute('role', 'status');
    expect(announcement).toHaveTextContent(
      'Modo manutenção: controle movido para a barra lateral.',
    );
    await screen.findByTestId('sidebar-maintenance', {}, { timeout: 5000 });
    await waitFor(() => expect(screen.getByTestId('sidebar-maintenance-region')).toHaveFocus());
    expect(screen.getByRole('heading', { level: 1, name: 'Área do Webmaster' })).not.toHaveFocus();
  });

  it('RBAC antes do parse: ?wm=categories não monta a seção/tablist nem dispara GET de webmaster para escritor, revisor ou não autenticado', async () => {
    for (const role of ['escritor', 'revisor'] as const) {
      window.history.replaceState(null, '', '/?wm=categories');
      const calls: ApiCall[] = [];
      stubApi(calls, { user: makeUser(role) });
      render(<App />);
      const nav = await screen.findByRole('navigation', { name: 'Seções do CMS' });
      expect(within(nav).queryByRole('button', { name: 'Webmaster' })).not.toBeInTheDocument();
      expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
      expect(screen.queryByTestId('webmaster-section')).not.toBeInTheDocument();
      expect(screen.queryByTestId('sidebar-maintenance')).not.toBeInTheDocument();
      expect(
        calls.some(
          (c) => c.url.startsWith('/api/webmaster/') || c.url === '/api/catalog/categories',
        ),
      ).toBe(false);
      cleanup();
      vi.unstubAllGlobals();
      window.history.replaceState(null, '', '/');
    }

    // Não autenticado: /api/me 401 → tela de login; nada da seção monta.
    window.history.replaceState(null, '', '/?wm=categories');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/auth/config')
          return mockJson({ mode: 'cloudflare', logoutUrl: '/cdn-cgi/access/logout' });
        if (s === '/api/me')
          return mockJson(
            { error: 'MISSING_ACCESS_TOKEN', message: 'Autenticação obrigatória.' },
            401,
          );
        return mockJson({});
      }),
    );
    render(<App />);
    await screen.findByRole('heading', { name: 'Entrar no Painel Editorial' });
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByTestId('webmaster-section')).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  });

  it('troca de aba usa replaceState, monta o editor sob demanda e preserva o estado com hidden (keep-alive) sem refetch', async () => {
    const calls: ApiCall[] = [];
    stubApi(calls);
    await openWebmaster();

    const headerTab = screen.getByRole('tab', { name: 'Cabeçalho e menus' });
    const footerTab = screen.getByRole('tab', { name: 'Rodapé' });
    fireEvent.click(footerTab);
    expect(window.location.search).toBe('?wm=footer');
    expect(footerTab).toHaveAttribute('aria-selected', 'true');
    await screen.findByTestId('webmaster-footer-panel', {}, { timeout: 5000 });
    await waitFor(() =>
      expect(calls.filter((c) => c.url.includes('/api/webmaster/navigation/items') && c.url.includes('menuId=m-header'))).toHaveLength(1),
    );

    const headerTabpanel = document.getElementById('wm-panel-header')!;
    const footerTabpanel = document.getElementById('wm-panel-footer')!;
    expect(footerTabpanel.hidden).toBe(false);
    expect(headerTabpanel.hidden).toBe(true);
    // Keep-alive: a aba de origem continua montada (oculta).
    expect(within(headerTabpanel).getByTestId('webmaster-navigation-panel')).toBeInTheDocument();
    // Roving tabindex acompanha a aba ativa.
    expect(footerTab).toHaveAttribute('tabindex', '0');
    expect(headerTab).toHaveAttribute('tabindex', '-1');

    // Volta para a aba padrão: o editor de cabeçalho continua montado e não refaz o GET.
    fireEvent.click(headerTab);
    expect(window.location.search).toBe('?wm=header');
    expect(footerTabpanel.hidden).toBe(true);
    expect(headerTabpanel.hidden).toBe(false);
    expect(calls.filter((c) => c.url.includes('/api/webmaster/navigation/items') && c.url.includes('menuId=m-header'))).toHaveLength(1);
  });

  it('teclado: ←/→/Home/End com wrap-around movem foco e selecionam a aba; Esc não troca de aba', async () => {
    window.history.replaceState(null, '', '/?wm=header');
    const calls: ApiCall[] = [];
    stubApi(calls);
    render(
      <ToastProvider>
        <WebmasterTabs canManage />
      </ToastProvider>,
    );
    await screen.findByTestId('webmaster-navigation-panel', {}, { timeout: 5000 });
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(4);

    tabs[0].focus();
    expect(tabs[0]).toHaveFocus();
    fireEvent.keyDown(tabs[0], { key: 'ArrowRight' });
    expect(tabs[1]).toHaveFocus();
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[0]).toHaveAttribute('aria-selected', 'false');
    expect(tabs[1]).toHaveAttribute('tabindex', '0');
    expect(tabs[0]).toHaveAttribute('tabindex', '-1');
    expect(window.location.search).toBe('?wm=footer');

    fireEvent.keyDown(tabs[1], { key: 'ArrowLeft' });
    expect(tabs[0]).toHaveFocus();
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');

    // Wrap-around das pontas.
    fireEvent.keyDown(tabs[0], { key: 'ArrowLeft' });
    expect(tabs[3]).toHaveFocus();
    expect(tabs[3]).toHaveAttribute('aria-selected', 'true');
    expect(window.location.search).toBe('?wm=faq');

    fireEvent.keyDown(tabs[3], { key: 'ArrowRight' });
    expect(tabs[0]).toHaveFocus();
    expect(window.location.search).toBe('?wm=header');

    fireEvent.keyDown(tabs[0], { key: 'End' });
    expect(tabs[3]).toHaveFocus();
    expect(tabs[3]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(tabs[3], { key: 'Home' });
    expect(tabs[0]).toHaveFocus();
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');

    // Esc sem confirmação aberta não troca de aba nem fecha a seção.
    fireEvent.keyDown(tabs[0], { key: 'Escape' });
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(window.location.search).toBe('?wm=header');
  });

  it('B5 — publicação em andamento na aba de origem sobrevive à troca de aba e o desfecho espera o usuário', async () => {
    let releasePublish!: (res: Response) => void;
    const calls: ApiCall[] = [];
    stubApi(calls, {
      publish: () =>
        new Promise<Response>((resolve) => {
          releasePublish = resolve;
        }),
    });
    await openWebmaster();

    const panel = await screen.findByTestId('webmaster-navigation-panel', {}, { timeout: 5000 });
    const publishBtn = await within(panel).findByTestId('nav-publish');
    await waitFor(() => expect(publishBtn).toBeEnabled());
    fireEvent.click(publishBtn);
    await waitFor(() => expect(publishBtn).toBeDisabled());

    // Troca de aba no meio do publish: a requisição não é abortada (painel segue montado).
    fireEvent.click(screen.getByRole('tab', { name: 'FAQ' }));
    expect(document.getElementById('wm-panel-header')!.hidden).toBe(true);
    releasePublish(
      mockJson({
        published: true,
        menuCode: 'header_main',
        branchName: 'editorial/navigation-header_main',
        relativePath: 'src/data/navigation.ts',
        commitSha: 'a'.repeat(64),
        pr: { number: 42, url: 'https://github.com/estudemarxismo/site/pull/42' },
      }),
    );
    await waitFor(() =>
      expect(within(panel).getByTestId('nav-publish-outcome')).toHaveTextContent(
        'Pull Request #42 aberto para o cabeçalho.',
      ),
    );

    // Ao voltar, o banner de sucesso com o link do PR está lá.
    fireEvent.click(screen.getByRole('tab', { name: 'Cabeçalho e menus' }));
    expect(within(panel).getByTestId('nav-publish-outcome')).toBeVisible();
    expect(within(panel).getByRole('link', { name: 'Ver Pull Request' })).toHaveAttribute(
      'href',
      'https://github.com/estudemarxismo/site/pull/42',
    );
  });

  it('sair da seção Webmaster remove ?wm= da URL via replaceState preservando os demais parâmetros', async () => {
    window.history.replaceState(null, '', '/?wm=footer&aba=2');
    const calls: ApiCall[] = [];
    stubApi(calls);
    render(<App />);
    await screen.findByTestId('webmaster-footer-panel', {}, { timeout: 5000 });

    const nav = screen.getByRole('navigation', { name: 'Seções do CMS' });
    fireEvent.click(within(nav).getByRole('button', { name: /^Rascunhos/ }));
    await waitFor(() => expect(window.location.search).toBe('?aba=2'));
    expect(window.location.search).not.toContain('wm=');
    expect(window.location.pathname).toBe('/');
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  it('M1 — WebmasterTabs sem a prop canManage não renderiza nada (default fail-closed)', () => {
    const calls: ApiCall[] = [];
    stubApi(calls);
    const { container } = render(<WebmasterTabs />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(calls).toEqual([]);
    expect(window.location.search).toBe('');
  });

  it('U7 — axe (WCAG 2.1 A/AA + tag wcag22aa) no jsdom: abas + painel ativo sem violações críticas/sérias', async () => {
    expect(WCAG_FILTER).toMatchObject({ values: expect.arrayContaining(['wcag22aa']) });
    const calls: ApiCall[] = [];
    stubApi(calls);
    await openWebmaster();

    const section = screen.getByTestId('webmaster-section');
    const headerReport = await auditA11y(section);
    expect(headerReport.blocking, formatViolations(headerReport.blocking)).toEqual([]);

    // Troca para uma aba lazy (rodapé) e repete a auditoria.
    fireEvent.click(screen.getByRole('tab', { name: 'Rodapé' }));
    await screen.findByTestId('webmaster-footer-panel', {}, { timeout: 5000 });
    const footerReport = await auditA11y(section);
    expect(footerReport.blocking, formatViolations(footerReport.blocking)).toEqual([]);
  });

  it('StrictMode (como o main.tsx): ?wm= sobrevive ao double-invoke dos efeitos de URL', async () => {
    // Válido: a URL sincronizada não é apagada pelo cleanup simulado do StrictMode.
    window.history.replaceState(null, '', '/?wm=footer');
    const calls: ApiCall[] = [];
    stubApi(calls);
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    await screen.findByTestId('webmaster-footer-panel', {}, { timeout: 5000 });
    await expectSearch('?wm=footer');
    cleanup();
    vi.unstubAllGlobals();

    // Inválido (inclusive o legado `maintenance`): normalizado para `?wm=header` e permanece assim.
    window.history.replaceState(null, '', '/?wm=invalido');
    stubApi(calls);
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    await screen.findByTestId('webmaster-navigation-panel', {}, { timeout: 5000 });
    await expectSearch('?wm=header');
  });
});
