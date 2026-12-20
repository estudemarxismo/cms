// @vitest-environment jsdom
// Issue #153 — Área do Webmaster em abas (spec `docs/specs/webmaster-reorganizacao.md` +
// UX `docs/ux/webmaster-reorganizacao.md`).
//
// Cobre os critérios §7.1/§8: tablist com 5 abas agrupadas (Operação × Conteúdo do site),
// montagem sob demanda 1/5 + keep-alive via `hidden`, deep-link `?wm=<slug>` com
// `replaceState`, RBAC anterior ao parse, teclado (roving tabindex, ←/→/Home/End com
// wrap), foco no h2 ao entrar, `Esc` de InlineConfirm em aba oculta (U2), falha de chunk
// isolada na aba (B3/A1) e axe (U7, WCAG 2.1 A/AA + `wcag22aa`).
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
  // U5 — restaura a URL compartilhada do jsdom entre casos (deep-link ?wm=).
  window.history.replaceState(null, '', '/');
});

// A normalização de `?wm=` no mount acontece em efeito passivo (depois do DOM pintar, e
// `findByTestId` resolve no DOM): asserção síncrona é corrida sob carga — aguarde com
// `waitFor` (teto de 5 s do setup do jsdom).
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

/** Stub de fetch com as rotas do shell + das 5 abas (respostas mínimas e válidas). */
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

/** Renderiza o App autenticado e entra na Área do Webmaster pelo menu. */
async function openWebmaster() {
  render(<App />);
  const nav = await screen.findByRole('navigation', { name: 'Navegação do CMS' });
  fireEvent.click(within(nav).getByRole('button', { name: 'Webmaster' }));
  await screen.findByTestId('webmaster-maintenance-panel', {}, { timeout: 5000 });
}

function getTablist() {
  const tablist = screen.getByRole('tablist', { name: 'Módulos da Área do Webmaster' });
  return { tablist, tabs: within(tablist).getAllByRole('tab') };
}

/** Slugs das 5 abas na ordem congelada da UX §0.2. */
const TAB_SLUGS = ['maintenance', 'header', 'footer', 'categories', 'faq'] as const;

describe('Issue #153 — Área do Webmaster em abas', () => {
  it('B3 (A1) — falha de chunk de uma aba lazy fica isolada na aba: role="alert" + "Tentar de novo", nav/tablist intactos e as outras abas seguem clicáveis', async () => {
    const calls: ApiCall[] = [];
    stubApi(calls);
    await openWebmaster();

    // Cenário real (deploy novo com a aba aberta): o import() do chunk do Rodapé rejeita
    // na 1ª tentativa (ChunkLoadError) e volta a resolver quando o usuário tenta de novo.
    // O `vi.doMock` não é hoisted: é registrado ANTES do import() do painel e o factory
    // devolve o módulo real quando `failFooterChunk` vira false no try/finally — por isso
    // o caso NÃO precisa ser o primeiro do arquivo (medido: B3 por último e seeds de
    // shuffle 1, 7 e 42 passam 13/13).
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
      expect(screen.getByRole('navigation', { name: 'Navegação do CMS' })).toBeInTheDocument();
      const { tabs } = getTablist();
      expect(tabs).toHaveLength(5);
      expect(screen.getByTestId('webmaster-maintenance-panel')).toBeInTheDocument();
      expect(footerTabpanel.hidden).toBe(false);
      expect(within(footerTabpanel).queryByTestId('webmaster-footer-panel')).not.toBeInTheDocument();

      // Outra aba continua saudável e abre normalmente.
      fireEvent.click(screen.getByRole('tab', { name: 'Cabeçalho e menus' }));
      await screen.findByTestId('webmaster-navigation-panel', {}, { timeout: 5000 });
      expect(footerTabpanel.hidden).toBe(true);
      expect(screen.getByTestId('webmaster-maintenance-panel')).toBeInTheDocument();

      // Voltando ao Rodapé o alerta continua lá; "Tentar de novo" recria o lazy e monta o painel.
      fireEvent.click(screen.getByRole('tab', { name: 'Rodapé' }));
      expect(footerTabpanel.hidden).toBe(false);
      const retry = within(footerTabpanel).getByRole('button', { name: 'Tentar de novo' });
      retry.focus();
      expect(retry).toHaveFocus();
      failFooterChunk = false;
      fireEvent.click(retry);
      await within(footerTabpanel).findByTestId('webmaster-footer-panel', {}, { timeout: 5000 });
      // O alerta do boundary é provado pelo testid dele: o painel do rodapé monta o próprio
      // `role=alert` (ValidationSummary) em microtasks, então assert por role colidia com a
      // corrida entre o lazy e o GET (flake observado ao rodar em paralelo com outro arquivo).
      expect(within(footerTabpanel).queryByTestId('wm-tab-load-error')).not.toBeInTheDocument();
      // R2-1: o botão sai do DOM no retry; o foco não pode cair em body — vai para o tabpanel.
      expect(footerTabpanel).toHaveFocus();
    } finally {
      // Mesmo se o caso falhar, os demais testes do arquivo voltam a carregar o painel real.
      failFooterChunk = false;
    }
  });

  it('abre com 5 abas (Operação × Conteúdo do site), ARIA Tabs completa e só a aba padrão montada (1/5)', async () => {
    const calls: ApiCall[] = [];
    stubApi(calls);
    await openWebmaster();

    // Cabeçalho atualizado (sem "Fase 3"), h2 focável ao entrar e lista estática removida.
    const heading = screen.getByRole('heading', { level: 2, name: 'Área do Webmaster' });
    expect(heading).toHaveAttribute('tabindex', '-1');
    expect(heading.className).toContain('scroll-mt-20');
    await waitFor(() => expect(heading).toHaveFocus());
    expect(
      screen.getByText(
        'Edite a operação e a estrutura do portal — manutenção, cabeçalho, rodapé, categorias e FAQ. Cada publicação abre um Pull Request no repositório do site.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/planejados para a Fase 3/)).not.toBeInTheDocument();
    expect(screen.queryByText('Cabeçalho (SiteHeader)')).not.toBeInTheDocument();

    const { tablist, tabs } = getTablist();
    expect(tabs.map((t) => t.textContent)).toEqual([
      'Modo manutenção',
      'Cabeçalho e menus',
      'Rodapé',
      'Categorias',
      'FAQ',
    ]);
    expect(within(tablist).getByText('Operação')).toHaveAttribute('aria-hidden', 'true');
    expect(within(tablist).getByText('Conteúdo do site')).toHaveAttribute('aria-hidden', 'true');

    // Roving tabindex, aria-selected e aria-controls → 5 tabpanels sempre no DOM.
    expect(screen.getAllByRole('tabpanel', { hidden: true })).toHaveLength(5);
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

    // 1/5: só o painel de manutenção monta; nenhum GET dos editores de estrutura.
    const maintenancePanel = document.getElementById('wm-panel-maintenance')!;
    expect(within(maintenancePanel).getByTestId('webmaster-maintenance-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('webmaster-navigation-panel')).not.toBeInTheDocument();
    expect(screen.queryByTestId('webmaster-footer-panel')).not.toBeInTheDocument();
    expect(screen.queryByTestId('webmaster-categories-panel')).not.toBeInTheDocument();
    expect(screen.queryByTestId('webmaster-faq-panel')).not.toBeInTheDocument();
    const lazyEditorCalls = calls.filter(
      (c) =>
        (c.url.startsWith('/api/webmaster/') && c.url !== '/api/webmaster/maintenance') ||
        c.url === '/api/catalog/categories',
    );
    expect(lazyEditorCalls).toEqual([]);

    // URL sincronizada pelo replaceState (sem entrada nova no histórico).
    await expectSearch('?wm=maintenance');
  });

  it('deep-link ?wm=<slug> abre o Webmaster direto na aba alvo montando só 1/5', async () => {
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

      if (slug === 'maintenance') {
        await screen.findByTestId('webmaster-maintenance-panel', {}, { timeout: 5000 });
      } else {
        const panelTestIds: Record<string, string> = {
          header: 'webmaster-navigation-panel',
          footer: 'webmaster-footer-panel',
          categories: 'webmaster-categories-panel',
          faq: 'webmaster-faq-panel',
        };
        await screen.findByTestId(panelTestIds[slug], {}, { timeout: 5000 });
        // Deep-link não monta a aba padrão nem consulta a manutenção.
        expect(screen.queryByTestId('webmaster-maintenance-panel')).not.toBeInTheDocument();
        expect(calls.some((c) => c.url === '/api/webmaster/maintenance')).toBe(false);
      }

      cleanup();
      vi.unstubAllGlobals();
      window.history.replaceState(null, '', '/');
    }
  });

  it('?wm= vazio ou desconhecido cai silenciosamente em Modo manutenção e normaliza a URL', async () => {
    for (const url of ['/?wm=', '/?wm=desconhecido']) {
      window.history.replaceState(null, '', url);
      const calls: ApiCall[] = [];
      stubApi(calls);
      render(<App />);

      await screen.findByTestId('webmaster-maintenance-panel', {}, { timeout: 5000 });
      const { tabs } = getTablist();
      expect(tabs[0]).toHaveTextContent('Modo manutenção');
      expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
      await expectSearch('?wm=maintenance');
      // Fallback silencioso: nenhum banner de erro.
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();

      cleanup();
      vi.unstubAllGlobals();
      window.history.replaceState(null, '', '/');
    }
  });

  it('RBAC antes do parse: ?wm=categories não monta a seção/tablist nem dispara GET de webmaster para escritor, revisor ou não autenticado', async () => {
    for (const role of ['escritor', 'revisor'] as const) {
      window.history.replaceState(null, '', '/?wm=categories');
      const calls: ApiCall[] = [];
      stubApi(calls, { user: makeUser(role) });
      render(<App />);
      const nav = await screen.findByRole('navigation', { name: 'Navegação do CMS' });
      expect(within(nav).queryByRole('button', { name: 'Webmaster' })).not.toBeInTheDocument();
      expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
      expect(screen.queryByTestId('webmaster-maintenance-panel')).not.toBeInTheDocument();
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
    expect(screen.queryByTestId('webmaster-maintenance-panel')).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  });

  it('troca de aba usa replaceState, monta o editor sob demanda e preserva o estado com hidden (keep-alive) sem refetch', async () => {
    const calls: ApiCall[] = [];
    stubApi(calls);
    await openWebmaster();

    const headerTab = screen.getByRole('tab', { name: 'Cabeçalho e menus' });
    fireEvent.click(headerTab);
    expect(window.location.search).toBe('?wm=header');
    expect(headerTab).toHaveAttribute('aria-selected', 'true');
    await screen.findByTestId('webmaster-navigation-panel', {}, { timeout: 5000 });
    await waitFor(() =>
      expect(calls.filter((c) => c.url === '/api/webmaster/navigation/menus')).toHaveLength(1),
    );

    const headerTabpanel = document.getElementById('wm-panel-header')!;
    const maintenanceTabpanel = document.getElementById('wm-panel-maintenance')!;
    expect(headerTabpanel.hidden).toBe(false);
    expect(maintenanceTabpanel.hidden).toBe(true);
    // Keep-alive: a aba de origem continua montada (oculta).
    expect(within(maintenanceTabpanel).getByTestId('webmaster-maintenance-panel')).toBeInTheDocument();
    // Roving tabindex acompanha a aba ativa.
    expect(headerTab).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Modo manutenção' })).toHaveAttribute('tabindex', '-1');

    // Volta para a aba padrão: o editor de cabeçalho continua montado e não refaz o GET.
    fireEvent.click(screen.getByRole('tab', { name: 'Modo manutenção' }));
    expect(window.location.search).toBe('?wm=maintenance');
    expect(headerTabpanel.hidden).toBe(true);
    expect(maintenanceTabpanel.hidden).toBe(false);
    fireEvent.click(headerTab);
    expect(headerTabpanel.hidden).toBe(false);
    expect(calls.filter((c) => c.url === '/api/webmaster/navigation/menus')).toHaveLength(1);
  });

  it('teclado: ←/→/Home/End com wrap-around movem foco e selecionam a aba; Esc não troca de aba', async () => {
    window.history.replaceState(null, '', '/?wm=maintenance');
    const calls: ApiCall[] = [];
    stubApi(calls);
    render(
      <ToastProvider>
        <WebmasterTabs canManage />
      </ToastProvider>,
    );
    await screen.findByTestId('webmaster-maintenance-panel', {}, { timeout: 5000 });
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(5);

    tabs[0].focus();
    expect(tabs[0]).toHaveFocus();
    fireEvent.keyDown(tabs[0], { key: 'ArrowRight' });
    expect(tabs[1]).toHaveFocus();
    expect(tabs[1]).toHaveAttribute('aria-selected', 'true');
    expect(tabs[0]).toHaveAttribute('aria-selected', 'false');
    expect(tabs[1]).toHaveAttribute('tabindex', '0');
    expect(tabs[0]).toHaveAttribute('tabindex', '-1');
    expect(window.location.search).toBe('?wm=header');

    fireEvent.keyDown(tabs[1], { key: 'ArrowLeft' });
    expect(tabs[0]).toHaveFocus();
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');

    // Wrap-around das pontas.
    fireEvent.keyDown(tabs[0], { key: 'ArrowLeft' });
    expect(tabs[4]).toHaveFocus();
    expect(tabs[4]).toHaveAttribute('aria-selected', 'true');
    expect(window.location.search).toBe('?wm=faq');

    fireEvent.keyDown(tabs[4], { key: 'ArrowRight' });
    expect(tabs[0]).toHaveFocus();
    expect(window.location.search).toBe('?wm=maintenance');

    fireEvent.keyDown(tabs[0], { key: 'End' });
    expect(tabs[4]).toHaveFocus();
    expect(tabs[4]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(tabs[4], { key: 'Home' });
    expect(tabs[0]).toHaveFocus();
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');

    // Esc sem confirmação aberta não troca de aba nem fecha a seção.
    fireEvent.keyDown(tabs[0], { key: 'Escape' });
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    expect(window.location.search).toBe('?wm=maintenance');
  });

  it('U2 — InlineConfirm de aba oculta não captura Esc e é fechado ao trocar de aba', async () => {
    const calls: ApiCall[] = [];
    stubApi(calls);
    await openWebmaster();

    const maintenancePanel = screen.getByTestId('webmaster-maintenance-panel');
    fireEvent.click(within(maintenancePanel).getByTestId('maintenance-toggle'));
    expect(within(maintenancePanel).getByTestId('maintenance-confirm')).toBeInTheDocument();

    // Esc na aba ativa cancela a confirmação (comportamento preservado).
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(within(maintenancePanel).queryByTestId('maintenance-confirm')).not.toBeInTheDocument(),
    );

    // Reabre a confirmação e troca de aba sem cancelar.
    fireEvent.click(within(maintenancePanel).getByTestId('maintenance-toggle'));
    expect(within(maintenancePanel).getByTestId('maintenance-confirm')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Cabeçalho e menus' }));
    await waitFor(() =>
      expect(within(maintenancePanel).queryByTestId('maintenance-confirm')).not.toBeInTheDocument(),
    );

    // Esc na aba nova não cancela nada da aba oculta nem troca de aba.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('tab', { name: 'Cabeçalho e menus' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(window.location.search).toBe('?wm=header');
    expect(calls.some((c) => c.url === '/api/webmaster/maintenance/toggle')).toBe(false);

    // Voltando à aba de origem: a confirmação continua fechada e o estado segue intacto.
    fireEvent.click(screen.getByRole('tab', { name: 'Modo manutenção' }));
    expect(within(maintenancePanel).queryByTestId('maintenance-confirm')).not.toBeInTheDocument();
    expect(within(maintenancePanel).getByTestId('maintenance-status')).toHaveAttribute(
      'data-enabled',
      'false',
    );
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

    fireEvent.click(screen.getByRole('tab', { name: 'Cabeçalho e menus' }));
    const panel = await screen.findByTestId('webmaster-navigation-panel', {}, { timeout: 5000 });
    const publishBtn = await within(panel).findByTestId('nav-publish');
    await waitFor(() => expect(publishBtn).toBeEnabled());
    fireEvent.click(publishBtn);
    await waitFor(() => expect(publishBtn).toBeDisabled());

    // Troca de aba no meio do publish: a requisição não é abortada (painel segue montado).
    fireEvent.click(screen.getByRole('tab', { name: 'Modo manutenção' }));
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
    await screen.findByRole('tablist', { name: 'Módulos da Área do Webmaster' });

    const nav = screen.getByRole('navigation', { name: 'Navegação do CMS' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Rascunhos' }));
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

  it('U7 — axe (WCAG 2.1 A/AA + tag wcag22aa) no jsdom: abas + painel ativo sem violações críticas/sérias (a tag 2.2 só tem poder de detecção em navegador real)', async () => {
    // A auditoria usa o WCAG_FILTER do helper (inclui a tag `wcag22aa`), mas no jsdom a
    // tag `wcag22aa` mapeia só `target-size` (2.5.8) e não há layout: o axe dá PASS até
    // para um alvo de 4 px (falso negativo — R2-2). Este caso prova o que o jsdom mede
    // (regras 2.1 e estrutura ARIA); a evidência real de WCAG 2.2 vem do navegador real
    // — e2e `editorial-flow.spec.ts` (Área do Webmaster com `wcag22aa`) — e da
    // verificação manual registrada em `docs/arquitetura-cms.md` (2.4.11, 2.5.7, 2.5.8,
    // 3.2.6, 3.3.7 e 3.3.8).
    expect(WCAG_FILTER).toMatchObject({ values: expect.arrayContaining(['wcag22aa']) });
    const calls: ApiCall[] = [];
    stubApi(calls);
    await openWebmaster();

    const section = screen.getByTestId('webmaster-section');
    const maintenanceReport = await auditA11y(section);
    expect(maintenanceReport.blocking, formatViolations(maintenanceReport.blocking)).toEqual([]);

    // Troca para uma aba lazy (editor de cabeçalho) e repete a auditoria.
    fireEvent.click(screen.getByRole('tab', { name: 'Cabeçalho e menus' }));
    await screen.findByTestId('webmaster-navigation-panel', {}, { timeout: 5000 });
    const headerReport = await auditA11y(section);
    expect(headerReport.blocking, formatViolations(headerReport.blocking)).toEqual([]);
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

    // Inválido: o fallback é normalizado para `?wm=maintenance` e permanece assim.
    window.history.replaceState(null, '', '/?wm=invalido');
    stubApi(calls);
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    await screen.findByTestId('webmaster-maintenance-panel', {}, { timeout: 5000 });
    await expectSearch('?wm=maintenance');
  });
});
