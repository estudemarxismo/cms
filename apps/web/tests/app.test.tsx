// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { installMemoryStorage } from './helpers/storage.js';

installMemoryStorage();
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS, type Draft, type User } from '@estudemarxismo/shared';
import { App } from '../src/App.js';

beforeAll(() => {
  const emptyRectList = {
    length: 0,
    item: () => null,
    [Symbol.iterator]: function* () {},
  } as unknown as DOMRectList;
  const emptyRect = {
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    bottom: 0,
    right: 0,
    width: 0,
    height: 0,
    toJSON: () => ({}),
  } as DOMRect;
  if (!Range.prototype.getClientRects) Range.prototype.getClientRects = () => emptyRectList;
  if (!Range.prototype.getBoundingClientRect) Range.prototype.getBoundingClientRect = () => emptyRect;
  if (typeof Text !== 'undefined' && !(Text.prototype as unknown as { getClientRects?: unknown }).getClientRects) {
    (Text.prototype as unknown as { getClientRects: () => DOMRectList }).getClientRects = () =>
      emptyRectList;
  }
});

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

/** Clica num item da sidebar (`Seções do CMS`) — issue #198. */
async function clickSidebar(label: string): Promise<HTMLElement> {
  const nav = await screen.findByRole('navigation', { name: 'Seções do CMS' });
  fireEvent.click(within(nav).getByRole('button', { name: new RegExp(`^${label}`) }));
  return nav;
}

/** Vai para a seção Rascunhos pela sidebar (seção inicial agora é a Home — R1). */
async function openDrafts(): Promise<void> {
  await clickSidebar('Rascunhos');
}

describe('Fase 2.1, #19 e #20 (Conceito 3) — Navegação lateral, RBAC, filtros e Toasts (#198)', () => {
  it('bloqueia qualquer conteúdo do CMS e redireciona para /login quando sem sessão (#35 / R1)', async () => {
    window.history.replaceState(null, '', '/');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        if (String(url) === '/api/health') return mockJson({ status: 'ok' });
        if (String(url) === '/api/auth/config') {
          return mockJson({ mode: 'cloudflare', logoutUrl: '/cdn-cgi/access/logout' });
        }
        return mockJson(
          { error: 'MISSING_ACCESS_TOKEN', message: 'Autenticação obrigatória via Cloudflare Access.' },
          401,
        );
      }),
    );

    render(<App />);
    const loginScreen = await screen.findByTestId('cms-login-screen');
    expect(loginScreen).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
    expect(screen.getByText(/Autenticação necessária/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Entrar via Cloudflare Access/i })).toBeInTheDocument();

    // R1 — antes da autenticação NENHUM componente do shell é montado.
    expect(screen.queryByRole('navigation', { name: 'Seções do CMS' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('app-sidebar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('app-topbar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('dashboard-home')).not.toBeInTheDocument();
    expect(screen.queryByText(/Área Editorial/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Cabeçalho \(SiteHeader\)/i)).not.toBeInTheDocument();
  });

  it('com sessão, a seção inicial é a Home (Início) — R1', async () => {
    const escritor: User = {
      id: 'u-1',
      email: 'escritor@estudemarxismo.test',
      name: 'Clara Escritora',
      role: 'escritor',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/me') return mockJson({ user: escritor, permissions: ROLE_PERMISSIONS.escritor });
        if (s === '/api/dashboard/summary') {
          return mockJson({
            generatedAt: '2026-12-24T12:00:00.000Z',
            role: 'escritor',
            kpis: { activeDrafts: 0, activeDraftsDelta7d: 0, inReviewCount: 0, openPrsCount: 0, publishedCatalogCount: 0 },
            sidebarBadges: { drafts: 0, review: 0 },
            actionItems: [],
            recentDrafts: [],
            recentActivity: [],
          });
        }
        return mockJson({ drafts: [] });
      }),
    );

    render(<App />);

    expect(await screen.findByTestId('dashboard-home', {}, { timeout: 5000 })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Seções do CMS' });
    expect(within(nav).getByRole('button', { name: 'Início' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('topbar-section-title')).toHaveTextContent('Início');
    expect(screen.getByTestId('app-topbar')).toBeInTheDocument();
  });

  it('oculta seções restritas na sidebar para escritor e aplica filtros de busca/tipo', async () => {
    const escritor: User = {
      id: 'u-1',
      email: 'escritor@estudemarxismo.test',
      name: 'Clara Escritora',
      role: 'escritor',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    const drafts: Draft[] = [
      {
        id: 'd-1',
        targetType: 'textos',
        slug: 'o-capital-cap-1',
        title: 'O Capital — Capítulo 1',
        payload: {
          categoria_principal: 'economia-politica',
          autor: 'Karl Marx e Friedrich Engels',
          autores: [
            { nome: 'Karl Marx', slug: 'karl-marx' },
            { nome: 'Friedrich Engels', slug: 'friedrich-engels' },
          ],
        },
        bodyMdx: 'A riqueza das sociedades...',
        status: 'draft',
        authorId: 'u-1',
        authorName: 'Clara Escritora',
        lastEditorId: 'u-1',
        lastEditorName: 'Clara Escritora',
        lastEditedAt: '2026-12-15T10:30:00Z',
        reviewerId: 'u-rev',
        reviewerName: 'Rosa Revisora',
        lastReviewedAt: '2026-12-15T11:00:00Z',
        prNumber: null,
        prUrl: null,
        createdAt: '2026-12-15T00:00:00Z',
        updatedAt: '2026-12-15T00:00:00Z',
      },
      {
        id: 'd-2',
        targetType: 'analises',
        slug: 'dossie-brasil',
        title: 'Dossiê Brasil',
        payload: { categoria_principal: 'questao-nacional-colonial' },
        bodyMdx: 'Dependência e desenvolvimento.',
        status: 'in_review',
        authorId: 'u-1',
        reviewerId: null,
        prNumber: null,
        prUrl: null,
        createdAt: '2026-12-15T00:00:00Z',
        updatedAt: '2026-12-15T00:00:00Z',
      },
    ];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/me') return mockJson({ user: escritor, permissions: ROLE_PERMISSIONS.escritor });
        if (s === '/api/drafts/d-1/history') {
          return mockJson({
            draft: drafts[0],
            events: [
              {
                id: 'ev-2',
                kind: 'edited',
                action: 'draft.updated',
                label: 'Conteúdo editado',
                actorId: 'u-1',
                actorName: 'Clara Escritora',
                actorEmail: 'escritor@estudemarxismo.test',
                createdAt: '2026-12-15T10:30:00Z',
              },
              {
                id: 'ev-1',
                kind: 'created',
                action: 'draft.created',
                label: 'Rascunho criado',
                actorId: 'u-1',
                actorName: 'Clara Escritora',
                actorEmail: 'escritor@estudemarxismo.test',
                createdAt: '2026-12-15T09:00:00Z',
              },
            ],
          });
        }
        if (s.startsWith('/api/drafts')) return mockJson({ drafts });
        return mockJson({});
      }),
    );

    render(<App />);
    const nav = await clickSidebar('Rascunhos');

    await waitFor(() => expect(screen.getByText('O Capital — Capítulo 1')).toBeInTheDocument());
    expect(screen.getByText('Dossiê Brasil')).toBeInTheDocument();

    // Issue #22 e #27: autores da obra, metadados editoriais e ícones contextuais (incluindo Histórico)
    const draftRow = screen.getByTestId('draft-row-d-1');
    expect(draftRow).toHaveTextContent('Karl Marx e Friedrich Engels');
    const draftMeta = within(draftRow).getByTestId('draft-meta-d-1');
    expect(draftMeta).toHaveTextContent(/Criado por:\s*Clara Escritora/i);
    expect(draftMeta).toHaveTextContent(/Última edição:\s*Clara Escritora/i);
    expect(draftMeta).toHaveTextContent(/Última revisão:\s*Rosa Revisora/i);

    // Ícone de Histórico abre linha do tempo vertical e fecha com Escape (#27)
    fireEvent.click(within(draftRow).getByRole('button', { name: 'Ver histórico' }));
    const historyTimeline = await screen.findByTestId('draft-history-timeline');
    expect(historyTimeline).toHaveTextContent('Conteúdo editado');
    expect(historyTimeline).toHaveTextContent('Rascunho criado');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('draft-history-modal')).not.toBeInTheDocument());

    // R9 — ações de linha em botões-ícone com tooltip = aria-label (grupo com contexto por linha).
    const actionGroup = within(draftRow).getByRole('group', { name: 'Ações para O Capital — Capítulo 1' });
    expect(within(actionGroup).getByRole('button', { name: 'Editar rascunho' })).toBeInTheDocument();
    expect(within(actionGroup).getByRole('button', { name: 'Enviar para revisão' })).toBeInTheDocument();
    expect(within(actionGroup).getByRole('button', { name: 'Arquivar' })).toBeInTheDocument();
    expect(within(actionGroup).getByRole('button', { name: 'Mover para a lixeira' })).toBeInTheDocument();
    expect(within(actionGroup).queryByRole('button', { name: 'Abrir revisão' })).not.toBeInTheDocument();
    expect(within(actionGroup).queryByRole('button', { name: 'Recusar e solicitar ajustes' })).not.toBeInTheDocument();
    expect(within(actionGroup).queryByRole('button', { name: 'Publicar via PR' })).not.toBeInTheDocument();
    // Tooltip visual acompanha o aria-label (R9 / WCAG 2.5.3).
    expect(within(actionGroup).getByText('Editar rascunho')).toHaveAttribute('aria-hidden', 'true');

    // Em revisão: escritor vê apenas Visualizar (somente leitura)
    const inReviewRow = screen.getByTestId('draft-row-d-2');
    expect(within(inReviewRow).getByRole('button', { name: 'Visualizar' })).toBeInTheDocument();
    expect(within(inReviewRow).queryByRole('button', { name: 'Editar rascunho' })).not.toBeInTheDocument();
    expect(within(inReviewRow).queryByRole('button', { name: 'Enviar para revisão' })).not.toBeInTheDocument();
    expect(within(inReviewRow).queryByRole('button', { name: 'Arquivar' })).not.toBeInTheDocument();
    expect(within(inReviewRow).queryByRole('button', { name: 'Mover para a lixeira' })).not.toBeInTheDocument();

    // Sidebar respeita o RBAC de escritor (inclui Arquivos; sem Revisão/Webmaster/Equipe)
    expect(within(nav).getByRole('button', { name: /^Rascunhos/ })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('button', { name: 'Acervo' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Arquivos' })).toBeInTheDocument();
    expect(within(nav).queryByRole('button', { name: 'Revisão' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('button', { name: 'Webmaster' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('button', { name: 'Equipe' })).not.toBeInTheDocument();

    // Filtro por tipo oculta textos quando seleciona analises
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'analises' } });
    expect(screen.queryByText('O Capital — Capítulo 1')).not.toBeInTheDocument();
    expect(screen.getByText('Dossiê Brasil')).toBeInTheDocument();

    // Título do rascunho é clicável para abrir o editor diretamente (#21)
    fireEvent.click(screen.getByRole('button', { name: 'Dossiê Brasil' }));
    await waitFor(
      () => expect(screen.getByRole('tab', { name: /Editor & Preview/i })).toBeInTheDocument(),
      { timeout: 5000 },
    );
  });

  it('exibe confirmação de ações de equipe via Toast e permite clonar acervo para o Estúdio', async () => {
    const webmaster: User = {
      id: 'u-wm',
      email: 'wm@estudemarxismo.test',
      name: 'Pedro Webmaster',
      role: 'webmaster',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    const clonedDraft: Draft = {
      id: 'd-clone',
      targetType: 'textos',
      slug: 'manifesto',
      title: 'Manifesto Comunista',
      payload: {
        titulo: 'Manifesto Comunista',
        resumo: 'Texto histórico de 1848.',
        autor: 'Marx e Engels',
        autor_slug: 'marx-engels',
        ano: 1848,
        categoria_principal: 'materialismo-historico',
        nivel_leitura: 'iniciante',
        tempo_leitura_min: 14,
        licenca: 'Dominio Publico',
        fonte_nome: 'Redação',
        revisao_direitos_autorais: true,
      },
      bodyMdx: 'Um espectro ronda a Europa.',
      status: 'draft',
      authorId: 'u-wm',
      reviewerId: null,
      prNumber: null,
      prUrl: null,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/me') return mockJson({ user: webmaster, permissions: ROLE_PERMISSIONS.webmaster });
        if (s === '/api/users' && init?.method === 'POST') {
          return mockJson(
            {
              user: {
                id: 'u-new',
                email: 'novo@estudemarxismo.test',
                name: 'Novo Editor',
                role: 'revisor',
                active: true,
                createdAt: '2026-12-15T00:00:00Z',
                updatedAt: '2026-12-15T00:00:00Z',
              },
            },
            201,
          );
        }
        if (s === '/api/users') return mockJson({ users: [webmaster] });
        if (s === '/api/site/content/textos') {
          return mockJson({
            items: [
              {
                type: 'textos',
                slug: 'manifesto',
                title: 'Manifesto Comunista',
                relativePath: 'src/content/textos/pt-br/manifesto.mdx',
                data: { categoria_principal: 'materialismo-historico' },
              },
            ],
          });
        }
        if (s === '/api/site/content/textos/manifesto') {
          return mockJson({
            entry: {
              type: 'textos',
              slug: 'manifesto',
              title: 'Manifesto Comunista',
              relativePath: 'src/content/textos/pt-br/manifesto.mdx',
              data: clonedDraft.payload,
              bodyMdx: clonedDraft.bodyMdx,
              raw: '',
            },
          });
        }
        if (s === '/api/site/content/glossario') return mockJson({ items: [] });
        if (s.startsWith('/api/media')) {
          return mockJson({
            assets: [
              {
                id: 'm-1',
                filename: '2026-12-15-caderno.pdf',
                originalName: 'caderno-marxismo.pdf',
                mimeType: 'application/pdf',
                extension: 'pdf',
                kind: 'document',
                sizeBytes: 245760,
                altText: 'Caderno',
                url: '/api/media/files/2026-12-15-caderno.pdf',
                uploadedBy: 'u-wm',
                createdAt: '2026-12-15T12:00:00Z',
              },
            ],
          });
        }
        if (s === '/api/drafts' && init?.method === 'POST') return mockJson({ draft: clonedDraft }, 201);
        if (s.startsWith('/api/drafts')) return mockJson({ drafts: [] });
        return mockJson({});
      }),
    );

    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Seções do CMS' });
    expect(within(nav).getByRole('button', { name: 'Equipe' })).toBeInTheDocument();

    // Testa criação de usuário pelo Webmaster + exibição em Toast flutuante
    fireEvent.click(within(nav).getByRole('button', { name: 'Equipe' }));
    await waitFor(() => expect(screen.getByText('Equipe cadastrada')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('E-mail'), {
      target: { value: 'novo@estudemarxismo.test' },
    });
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Novo Editor' } });
    fireEvent.click(
      within(screen.getByRole('radiogroup', { name: 'Papel' })).getByRole('radio', {
        name: 'Revisor / Editor',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar usuário' }));
    await waitFor(() => expect(screen.getByText('novo@estudemarxismo.test')).toBeInTheDocument());

    const toastRegion = screen.getByRole('region', { name: 'Notificações' });
    expect(
      within(toastRegion).getByText(
        /Usuário novo@estudemarxismo.test cadastrado como Revisor \/ Editor/i,
      ),
    ).toBeInTheDocument();

    // Fecha o toast pelo botão acessível
    fireEvent.click(within(toastRegion).getByRole('button', { name: 'Fechar notificação' }));
    expect(within(toastRegion).queryByTestId('cms-toast')).not.toBeInTheDocument();

    // Testa novo menu Arquivos (#11)
    fireEvent.click(within(nav).getByRole('button', { name: 'Arquivos' }));
    await waitFor(() => expect(screen.getByText('caderno-marxismo.pdf')).toBeInTheDocument());

    // Testa clique direto no título do Acervo + ícones contextuais (#21 e #22 / R9)
    fireEvent.click(within(nav).getByRole('button', { name: 'Acervo' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Manifesto Comunista' })).toBeInTheDocument(),
    );
    const catalogActions = screen.getByRole('group', { name: 'Ações para Manifesto Comunista' });
    expect(within(catalogActions).getByRole('button', { name: 'Criar cópia para edição' })).toBeInTheDocument();
    // Link externo da rota pública do item (nova aba, noopener).
    const portalLink = within(catalogActions).getByRole('link', { name: 'Abrir no portal (nova aba)' });
    expect(portalLink).toHaveAttribute('href', 'https://estudemarxismo.com.br/textos/manifesto');
    expect(portalLink).toHaveAttribute('target', '_blank');
    expect(portalLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(catalogActions).getByRole('button', { name: 'Arquivar' })).toBeInTheDocument();
    expect(within(catalogActions).getByRole('button', { name: 'Excluir' })).toBeInTheDocument();
    expect(within(catalogActions).queryByRole('button', { name: 'Aprovar' })).not.toBeInTheDocument();
    // Slug legível no lugar do caminho físico (R9).
    expect(screen.getByTestId('catalog-slug-manifesto').textContent).toBe('/textos/manifesto');

    fireEvent.click(screen.getByRole('button', { name: 'Manifesto Comunista' }));
    await waitFor(() => expect(screen.getByRole('tab', { name: /Editor & Preview/i })).toBeInTheDocument());
  });

  it('executa ações rápidas na lista de rascunhos (publicar via PR, arquivar e excluir com confirmação inline) (#22)', async () => {
    const reviewer: User = {
      id: 'u-rev',
      email: 'revisor@estudemarxismo.test',
      name: 'Rosa Revisora',
      role: 'revisor',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    const reviewDraft: Draft = {
      id: 'd-rev-1',
      // ADR-0010a — o publish envia a versão da revisão carregada (`expectedVersion`).
      version: 1,
      targetType: 'textos',
      slug: 'teses-sobre-feuerbach',
      title: 'Teses sobre Feuerbach',
      payload: {
        titulo: 'Teses sobre Feuerbach',
        resumo: 'Onze teses filosóficas redigidas por Karl Marx em 1845 sobre a práxis.',
        autor: 'Karl Marx',
        autor_slug: 'karl-marx',
        ano: 1845,
        categoria_principal: 'materialismo-historico',
        nivel_leitura: 'iniciante',
        tempo_leitura_min: 6,
        licenca: 'Dominio Publico',
        fonte_nome: 'Redação Estude Marxismo',
        revisao_direitos_autorais: true,
      },
      bodyMdx: 'Os filósofos apenas interpretaram o mundo.',
      status: 'in_review',
      authorId: 'u-writer',
      reviewerId: null,
      prNumber: null,
      prUrl: null,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    const deleteSpy = vi.fn();
    const restoreDeletedSpy = vi.fn();
    const statusSpy = vi.fn();
    const publishSpy = vi.fn();
    // Estado do rascunho simulado. A UI agora mapeia o filtro "Status editorial"
    // para o parâmetro `status` do servidor (resolveDraftsStatusParam), então os
    // GETs de `/api/drafts` precisam respeitar esse filtro — não é mais só client-side.
    let currentStatus: Draft['status'] = 'in_review';
    let deletedAt: string | null = null;
    let currentPrNumber: number | null = null;
    let currentPrUrl: string | null = null;
    const ACTIVE_DRAFT_STATUSES = new Set<Draft['status']>([
      'draft',
      'in_review',
      'changes_requested',
    ]);
    const currentItem = () => ({
      ...reviewDraft,
      status: currentStatus,
      deletedAt,
      prNumber: currentPrNumber,
      prUrl: currentPrUrl,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/me') return mockJson({ user: reviewer, permissions: ROLE_PERMISSIONS.revisor });
        if (s === '/api/drafts/d-rev-1/publish' && init?.method === 'POST') {
          publishSpy();
          currentStatus = 'pr_open';
          currentPrNumber = 9007;
          currentPrUrl = 'https://github.com/estudemarxismo/site/pull/9007';
          return mockJson({
            published: true,
            branchName: 'editorial/textos-teses-sobre-feuerbach',
            relativePath: 'src/content/textos/pt-br/teses-sobre-feuerbach.mdx',
            commitSha: 'a'.repeat(40),
            pr: { number: currentPrNumber, url: currentPrUrl },
          });
        }
        if (s === '/api/drafts/d-rev-1/status' && init?.method === 'POST') {
          const body = JSON.parse(String(init.body)) as { status: Draft['status'] };
          statusSpy(body);
          currentStatus = body.status;
          return mockJson({ draft: currentItem() });
        }
        if (s === '/api/drafts/d-rev-1/restore' && init?.method === 'POST') {
          restoreDeletedSpy();
          deletedAt = null;
          return mockJson({ draft: currentItem() });
        }
        if (s === '/api/drafts/d-rev-1' && init?.method === 'DELETE') {
          deleteSpy();
          deletedAt = '2026-12-15T15:00:00Z';
          return mockJson({
            deleted: true,
            softDeleted: true,
            id: 'd-rev-1',
            deletedAt,
          });
        }
        if (s.startsWith('/api/drafts')) {
          const parsed = new URL(s, 'http://localhost');
          if (parsed.searchParams.get('onlyDeleted') === 'true') {
            return mockJson({ drafts: deletedAt ? [currentItem()] : [] });
          }
          const statusParam = parsed.searchParams.get('status');
          const visible =
            !deletedAt &&
            (statusParam ? currentStatus === statusParam : ACTIVE_DRAFT_STATUSES.has(currentStatus));
          return mockJson({ drafts: visible ? [currentItem()] : [] });
        }
        return mockJson({});
      }),
    );

    render(<App />);
    await openDrafts();
    const row = await screen.findByTestId('draft-row-d-rev-1');

    // Revisor em in_review vê Editar, Abrir revisão, Publicar via PR, Arquivar, Mover para a lixeira
    // — mas não Enviar para revisão.
    expect(within(row).getByRole('button', { name: 'Editar rascunho' })).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Abrir revisão' })).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Publicar via PR' })).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Arquivar' })).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Mover para a lixeira' })).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Enviar para revisão' })).not.toBeInTheDocument();
    // O antigo "Aprovar" (publicava DIRETO no SQLite, sem PR) deixa de existir na lista.
    expect(within(row).queryByRole('button', { name: 'Aprovar' })).not.toBeInTheDocument();

    // Publicar via PR na lista → POST /publish, estado pr_open (link do PR + somente leitura)
    fireEvent.click(within(row).getByRole('button', { name: 'Publicar via PR' }));
    await waitFor(() => expect(publishSpy).toHaveBeenCalledTimes(1));

    const prLink = await within(row).findByTestId('draft-pr-link-d-rev-1');
    expect(prLink).toHaveAttribute('href', 'https://github.com/estudemarxismo/site/pull/9007');
    expect(screen.getByTestId('publish-success-banner')).toBeInTheDocument();

    // Em pr_open: edição bloqueada (Visualizar), Excluir indisponível; "Atualizar PR" + Arquivar presentes
    await waitFor(() =>
      expect(within(row).getByRole('button', { name: 'Atualizar PR' })).toBeInTheDocument(),
    );
    expect(within(row).queryByRole('button', { name: 'Editar rascunho' })).not.toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Visualizar' })).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Mover para a lixeira' })).not.toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Arquivar' })).toBeInTheDocument();
    expect(within(row).getByTestId('draft-readonly-d-rev-1')).toHaveTextContent('Em PR — aguardando merge');

    // Arquivar oculta da listagem padrão ("Todos os status"); selecionar filtro Arquivado exibe Restaurar e Excluir
    fireEvent.click(within(row).getByRole('button', { name: 'Arquivar' }));
    await waitFor(() => expect(statusSpy).toHaveBeenCalledWith({ status: 'archived' }));
    await waitFor(() => expect(screen.queryByTestId('draft-row-d-rev-1')).not.toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Status editorial'), { target: { value: 'archived' } });
    const archivedRow = await screen.findByTestId('draft-row-d-rev-1');
    expect(within(archivedRow).getByRole('button', { name: 'Restaurar rascunho' })).toBeInTheDocument();

    // Excluir com confirmação inline (lixeira; pode ser restaurado)
    fireEvent.click(within(archivedRow).getByRole('button', { name: 'Mover para a lixeira' }));
    expect(within(archivedRow).getByText('Mover para a lixeira?')).toBeInTheDocument();
    fireEvent.click(within(archivedRow).getByRole('button', { name: 'Mover para a lixeira' }));
    await waitFor(() => expect(deleteSpy).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('draft-row-d-rev-1')).not.toBeInTheDocument();

    // Selecionar filtro "Excluídos (Lixeira)" exibe o item excluído logicamente e permite restaurar (#25)
    fireEvent.change(screen.getByLabelText('Status editorial'), { target: { value: 'deleted' } });
    const trashedRow = await screen.findByTestId('draft-row-d-rev-1');
    fireEvent.click(within(trashedRow).getByRole('button', { name: 'Restaurar da lixeira' }));
    await waitFor(() => expect(restoreDeletedSpy).toHaveBeenCalledTimes(1));
  });

  it('permite ao editor recusar com motivo na listagem e exibe a orientação no status Ajustes solicitados (#23)', async () => {
    const reviewer: User = {
      id: 'u-rev',
      email: 'revisor@estudemarxismo.test',
      name: 'Rosa Revisora',
      role: 'revisor',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    const reviewDraft: Draft = {
      id: 'd-rej-1',
      targetType: 'textos',
      slug: 'ideologia-alema',
      title: 'A Ideologia Alemã',
      payload: {
        titulo: 'A Ideologia Alemã',
        categoria_principal: 'materialismo-historico',
      },
      bodyMdx: 'Texto em revisão.',
      status: 'in_review',
      authorId: 'u-writer',
      reviewerId: null,
      prNumber: null,
      prUrl: null,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    const statusSpy = vi.fn();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/me') return mockJson({ user: reviewer, permissions: ROLE_PERMISSIONS.revisor });
        if (s === '/api/drafts/d-rej-1/status' && init?.method === 'POST') {
          const body = JSON.parse(String(init.body)) as { status: Draft['status']; comment?: string };
          statusSpy(body);
          const comment = body.comment
            ? {
                id: 'c-1',
                draftId: 'd-rej-1',
                authorId: reviewer.id,
                authorName: reviewer.name,
                body: body.comment,
                createdAt: '2026-12-15T14:00:00Z',
              }
            : null;
          return mockJson({
            draft: {
              ...reviewDraft,
              status: body.status,
              reviewerId: reviewer.id,
              latestReviewComment: comment,
            },
            comment,
          });
        }
        if (s.startsWith('/api/drafts')) return mockJson({ drafts: [reviewDraft] });
        return mockJson({});
      }),
    );

    render(<App />);
    await openDrafts();
    const row = await screen.findByTestId('draft-row-d-rej-1');

    // Abre painel inline de recusa com motivo (#23 e #24: Enter não envia; Ctrl+Enter confirma recusa)
    fireEvent.click(within(row).getByRole('button', { name: 'Recusar e solicitar ajustes' }));
    const panel = within(row).getByTestId('list-reject-panel-d-rej-1');
    const reasonTextarea = within(panel).getByLabelText(
      /Motivo da recusa \/ orientações para o escritor/i,
    );
    fireEvent.change(reasonTextarea, {
      target: { value: 'Incluir nota de rodapé sobre Feuerbach\ne revisar o resumo.' },
    });
    fireEvent.keyDown(reasonTextarea, { key: 'Enter' });
    expect(statusSpy).not.toHaveBeenCalled();

    fireEvent.keyDown(reasonTextarea, { key: 'Enter', ctrlKey: true });

    await waitFor(() =>
      expect(statusSpy).toHaveBeenCalledWith({
        status: 'changes_requested',
        comment: 'Incluir nota de rodapé sobre Feuerbach\ne revisar o resumo.',
      }),
    );

    // Status muda para Ajustes solicitados e o motivo fica visível na linha com o nome da revisora
    const reasonBox = await within(row).findByTestId('draft-review-reason-d-rej-1');
    expect(reasonBox).toHaveTextContent(/Rosa Revisora/i);
    expect(reasonBox).toHaveTextContent(
      /Incluir nota de rodapé sobre Feuerbach\s+e revisar o resumo\./i,
    );
    expect(
      within(row).queryByRole('button', { name: 'Recusar e solicitar ajustes' }),
    ).not.toBeInTheDocument();
  });

  it('permite sair pelo botão Sair da sidebar e entrar como outro papel em modo desenvolvimento (#26)', async () => {
    const webmaster: User = {
      id: 'u-wm',
      email: 'wm@estudemarxismo.test',
      name: 'Pedro Webmaster',
      role: 'webmaster',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    const escritor: User = {
      id: 'u-esc',
      email: 'clara@estudemarxismo.test',
      name: 'Clara Escritora',
      role: 'escritor',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/auth/config') {
          return mockJson({
            mode: 'development',
            logoutUrl: '/api/auth/logout',
            devUsers: [
              { id: webmaster.id, email: webmaster.email, name: webmaster.name, role: webmaster.role },
              { id: escritor.id, email: escritor.email, name: escritor.name, role: escritor.role },
            ],
          });
        }
        if (s === '/api/me') return mockJson({ user: webmaster, permissions: ROLE_PERMISSIONS.webmaster });
        if (s === '/api/auth/logout' && init?.method === 'POST') {
          return mockJson({ loggedOut: true, mode: 'development', logoutUrl: '/api/auth/logout' });
        }
        if (s === '/api/auth/dev-login' && init?.method === 'POST') {
          return mockJson({ user: escritor, permissions: ROLE_PERMISSIONS.escritor });
        }
        if (s === '/api/webmaster/maintenance')
          return mockJson({ enabled: false, configured: true, ruleId: 'rule-1' });
        if (s.startsWith('/api/drafts')) return mockJson({ drafts: [] });
        return mockJson({});
      }),
    );

    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Seções do CMS' });
    expect(within(nav).getByRole('button', { name: 'Equipe' })).toBeInTheDocument();

    // Clica em Sair no rodapé da sidebar
    fireEvent.click(screen.getByRole('button', { name: 'Sair do CMS' }));

    // Exibe seletor de usuários em modo dev
    const switcher = await screen.findByTestId('dev-user-switcher');
    expect(within(switcher).getByText('Clara Escritora')).toBeInTheDocument();

    // Entra como escritora e confirma atualização do RBAC (Equipe some do menu)
    fireEvent.click(within(switcher).getByRole('button', { name: 'Entrar como Clara Escritora' }));
    const nextNav = await screen.findByRole('navigation', { name: 'Seções do CMS' });
    expect(within(nextNav).queryByRole('button', { name: 'Equipe' })).not.toBeInTheDocument();
    expect(within(nextNav).queryByRole('button', { name: 'Webmaster' })).not.toBeInTheDocument();
  });

  it('abre item do Acervo sem criar rascunho imediato e reutiliza rascunho aberto existente (#31)', async () => {
    const escritor: User = {
      id: 'u-esc',
      email: 'clara@estudemarxismo.test',
      name: 'Clara Escritora',
      role: 'escritor',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    const existingOpenDraft: Draft = {
      id: 'd-open-existing',
      targetType: 'textos',
      slug: 'o-capital',
      title: 'O Capital — Rascunho em andamento',
      payload: {
        titulo: 'O Capital — Rascunho em andamento',
        resumo: 'Resumo do livro I.',
        autor: 'Karl Marx',
        autor_slug: 'karl-marx',
        ano: 1867,
        categoria_principal: 'economia-politica',
        nivel_leitura: 'avancado',
        tempo_leitura_min: 30,
        licenca: 'Dominio Publico',
        fonte_nome: 'Redação',
        revisao_direitos_autorais: true,
      },
      bodyMdx: 'A riqueza das sociedades...',
      status: 'draft',
      authorId: 'u-esc',
      reviewerId: null,
      prNumber: null,
      prUrl: null,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    const createDraftSpy = vi.fn();

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/me') return mockJson({ user: escritor, permissions: ROLE_PERMISSIONS.escritor });
        if (s === '/api/site/content/textos') {
          return mockJson({
            items: [
              {
                type: 'textos',
                slug: 'manifesto',
                title: 'Manifesto Comunista',
                relativePath: 'src/content/textos/pt-br/manifesto.mdx',
                data: { categoria_principal: 'materialismo-historico' },
              },
              {
                type: 'textos',
                slug: 'o-capital',
                title: 'O Capital',
                relativePath: 'src/content/textos/pt-br/o-capital.mdx',
                data: { categoria_principal: 'economia-politica' },
              },
            ],
          });
        }
        if (s === '/api/site/content/textos/manifesto') {
          return mockJson({
            entry: {
              type: 'textos',
              slug: 'manifesto',
              title: 'Manifesto Comunista',
              relativePath: 'src/content/textos/pt-br/manifesto.mdx',
              data: {
                titulo: 'Manifesto Comunista',
                resumo: 'Texto de 1848.',
                autor: 'Karl Marx e Friedrich Engels',
                autor_slug: 'karl-marx-friedrich-engels',
                ano: 1848,
                categoria_principal: 'materialismo-historico',
                nivel_leitura: 'iniciante',
                tempo_leitura_min: 14,
                licenca: 'Dominio Publico',
                fonte_nome: 'Redação',
                revisao_direitos_autorais: true,
              },
              bodyMdx: 'Um espectro ronda a Europa.',
              raw: '',
            },
          });
        }
        if (s === '/api/site/content/glossario') return mockJson({ items: [] });
        if (s === '/api/drafts' && init?.method === 'POST') {
          createDraftSpy(JSON.parse(String(init.body)));
          return mockJson({ draft: { ...existingOpenDraft, id: 'd-new-manifesto', slug: 'manifesto' } }, 201);
        }
        if (s.endsWith(`/api/drafts/${existingOpenDraft.id}`)) {
          return mockJson({ draft: existingOpenDraft, comments: [] });
        }
        if (s.startsWith('/api/drafts')) {
          return mockJson({ drafts: [existingOpenDraft] });
        }
        return mockJson({});
      }),
    );

    render(<App />);
    const nav = await clickSidebar('Acervo');

    // 1. Abrir Manifesto Comunista não cria cópia no backend
    fireEvent.click(await screen.findByRole('button', { name: 'Manifesto Comunista' }));
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Acervo Publicado' })).toBeInTheDocument(),
    );
    expect(createDraftSpy).not.toHaveBeenCalled();

    // Fechar sem alterar retorna ao Acervo sem criar cópia
    fireEvent.click(screen.getByTestId('editor-close-button'));
    await waitFor(() =>
      expect(screen.getByRole('heading', { level: 1, name: 'Acervo Publicado' })).toBeInTheDocument(),
    );
    expect(createDraftSpy).not.toHaveBeenCalled();

    // 2. Abrir O Capital reutiliza o rascunho já aberto em andamento sem criar outro
    expect(nav).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'O Capital' }));
    await waitFor(() =>
      expect(screen.getByDisplayValue('O Capital — Rascunho em andamento')).toBeInTheDocument(),
    );
    expect(createDraftSpy).not.toHaveBeenCalled();
  });

  it('limpa sessão e redireciona imediatamente para /login ao receber 401 durante o uso (#35)', async () => {
    window.history.replaceState(null, '', '/');
    const webmaster: User = {
      id: 'u-wm',
      email: 'webmaster@estudemarxismo.test',
      name: 'Webmaster Inicial',
      role: 'webmaster',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };
    const draft: Draft = {
      id: 'd-sec-1',
      targetType: 'textos',
      slug: 'a-guerra-civil-na-franca',
      title: 'A Guerra Civil na França',
      payload: { categoria_principal: 'historia-movimentos', autor: 'Karl Marx' },
      bodyMdx: 'Texto.',
      status: 'draft',
      authorId: 'u-wm',
      reviewerId: null,
      prNumber: null,
      prUrl: null,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    let sessionExpired = false;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/auth/config') {
          return mockJson({ mode: 'cloudflare', logoutUrl: '/cdn-cgi/access/logout' });
        }
        if (sessionExpired) {
          return mockJson(
            {
              error: 'MISSING_ACCESS_TOKEN',
              message: 'Autenticação obrigatória via Cloudflare Access.',
            },
            401,
          );
        }
        if (s === '/api/me') return mockJson({ user: webmaster, permissions: ROLE_PERMISSIONS.webmaster });
        if (s === '/api/webmaster/maintenance')
          return mockJson({ enabled: false, configured: true, ruleId: 'rule-1' });
        if (s.startsWith('/api/drafts')) return mockJson({ drafts: [draft] });
        return mockJson({});
      }),
    );

    render(<App />);
    await openDrafts();
    expect(await screen.findByText('A Guerra Civil na França')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Seções do CMS' });

    // Sessão expira no servidor: próxima chamada autenticada retorna 401
    sessionExpired = true;
    fireEvent.click(within(nav).getByRole('button', { name: 'Equipe' }));

    // Deve limpar tudo imediatamente e exibir apenas a tela de login em /login
    expect(await screen.findByTestId('cms-login-screen')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
    expect(screen.queryByText('A Guerra Civil na França')).not.toBeInTheDocument();
    expect(screen.queryByText('Webmaster Inicial')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Seções do CMS' })).not.toBeInTheDocument();
    expect(screen.getByText(/Autenticação obrigatória via Cloudflare Access/i)).toBeInTheDocument();
  });

  it('mapeia o filtro "Status editorial" para o servidor: "Publicado" refaz a consulta com status=published', async () => {
    const escritor: User = {
      id: 'u-esc',
      email: 'clara@estudemarxismo.test',
      name: 'Clara Escritora',
      role: 'escritor',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };
    const activeDraft: Draft = {
      id: 'd-active',
      targetType: 'textos',
      slug: 'rascunho-ativo',
      title: 'Rascunho Ativo',
      payload: { categoria_principal: 'materialismo-historico' },
      bodyMdx: 'Em preparação.',
      status: 'draft',
      authorId: 'u-esc',
      reviewerId: null,
      prNumber: null,
      prUrl: null,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };
    const publishedDraft: Draft = {
      ...activeDraft,
      id: 'd-published',
      slug: 'texto-publicado',
      title: 'Texto Publicado',
      status: 'published',
    };
    const listUrls: string[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/me') return mockJson({ user: escritor, permissions: ROLE_PERMISSIONS.escritor });
        if (s.startsWith('/api/drafts')) {
          listUrls.push(s);
          const status = new URL(s, 'http://localhost').searchParams.get('status');
          if (status === 'published') return mockJson({ drafts: [publishedDraft] });
          if (status === 'archived') return mockJson({ drafts: [] });
          return mockJson({ drafts: [activeDraft] });
        }
        return mockJson({});
      }),
    );

    render(<App />);
    await openDrafts();

    // Default ("Todos os ativos"): consulta SEM `status` (default ativos do backend)
    // e o publicado NÃO aparece — ele só vem com filtro explícito.
    await screen.findByText('Rascunho Ativo');
    expect(screen.queryByText('Texto Publicado')).not.toBeInTheDocument();
    expect(
      listUrls.some((u) => new URL(u, 'http://localhost').searchParams.get('status') === null),
    ).toBe(true);

    // Selecionar "Publicado" no dropdown refaz a consulta com `status=published`.
    fireEvent.change(screen.getByLabelText('Status editorial'), { target: { value: 'published' } });
    expect(await screen.findByText('Texto Publicado')).toBeInTheDocument();
    expect(
      listUrls.some((u) => new URL(u, 'http://localhost').searchParams.get('status') === 'published'),
    ).toBe(true);
  });

  it('retoma do Acervo uma revisão aberta em pr_open (não recria rascunho) — pós-default de status ativos', async () => {
    const escritor: User = {
      id: 'u-esc',
      email: 'clara@estudemarxismo.test',
      name: 'Clara Escritora',
      role: 'escritor',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };
    const prOpenDraft: Draft = {
      id: 'd-pr-open',
      targetType: 'textos',
      slug: 'o-capital',
      title: 'O Capital — Revisão em PR',
      payload: {
        titulo: 'O Capital — Revisão em PR',
        resumo: 'Resumo do livro I.',
        autor: 'Karl Marx',
        autor_slug: 'karl-marx',
        ano: 1867,
        categoria_principal: 'economia-politica',
        nivel_leitura: 'avancado',
        tempo_leitura_min: 30,
        licenca: 'Dominio Publico',
        fonte_nome: 'Redação',
        revisao_direitos_autorais: true,
      },
      bodyMdx: 'A riqueza das sociedades...',
      status: 'pr_open',
      authorId: 'u-esc',
      reviewerId: null,
      prNumber: 1234,
      prUrl: 'https://github.com/estudemarxismo/site/pull/1234',
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };
    const createDraftSpy = vi.fn();
    const draftListUrls: string[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/me') return mockJson({ user: escritor, permissions: ROLE_PERMISSIONS.escritor });
        if (s === '/api/site/content/textos') {
          return mockJson({
            items: [
              {
                type: 'textos',
                slug: 'o-capital',
                title: 'O Capital',
                relativePath: 'src/content/textos/pt-br/o-capital.mdx',
                data: { categoria_principal: 'economia-politica' },
              },
            ],
          });
        }
        if (s === '/api/site/content/glossario') return mockJson({ items: [] });
        if (s === '/api/drafts' && init?.method === 'POST') {
          createDraftSpy(JSON.parse(String(init.body)));
          return mockJson({ draft: { ...prOpenDraft, id: 'd-new' } }, 201);
        }
        if (s.endsWith(`/api/drafts/${prOpenDraft.id}`)) {
          return mockJson({ draft: prOpenDraft, comments: [] });
        }
        if (s.startsWith('/api/drafts')) {
          draftListUrls.push(s);
          const parsed = new URL(s, 'http://localhost');
          // O default do backend (sem status) NÃO devolve `pr_open`; só a visão
          // `includeDeleted` (que ignora o default de ativos) o encontra.
          if (parsed.searchParams.get('includeDeleted') === 'true') {
            return mockJson({ drafts: [prOpenDraft] });
          }
          return mockJson({ drafts: [] });
        }
        return mockJson({});
      }),
    );

    render(<App />);
    await clickSidebar('Acervo');

    fireEvent.click(await screen.findByRole('button', { name: 'O Capital' }));
    await waitFor(() =>
      expect(screen.getByDisplayValue('O Capital — Revisão em PR')).toBeInTheDocument(),
    );
    expect(createDraftSpy).not.toHaveBeenCalled();
    expect(
      draftListUrls.some(
        (u) => new URL(u, 'http://localhost').searchParams.get('includeDeleted') === 'true',
      ),
    ).toBe(true);
  });

  it('publica via PR: 422 do astro check exibe detalhes, mantém o item em revisão e sinaliza aria-busy (#42)', async () => {
    const reviewer: User = {
      id: 'u-rev2',
      email: 'revisor2@estudemarxismo.test',
      name: 'Rosa Revisora',
      role: 'revisor',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };
    const draft: Draft = {
      id: 'd-pr-422',
      // ADR-0010a — o publish envia a versão da revisão carregada (`expectedVersion`).
      version: 1,
      targetType: 'textos',
      slug: 'manifesto',
      title: 'Manifesto Comunista',
      payload: {
        titulo: 'Manifesto Comunista',
        resumo: 'Manifesto de 1848.',
        autor: 'Karl Marx',
        autor_slug: 'karl-marx',
        ano: 1848,
        categoria_principal: 'materialismo-historico',
        nivel_leitura: 'iniciante',
        tempo_leitura_min: 8,
        licenca: 'Dominio Publico',
        fonte_nome: 'Redação',
        revisao_direitos_autorais: true,
      },
      bodyMdx: 'Um espectro ronda a Europa.',
      status: 'in_review',
      authorId: 'u-writer',
      reviewerId: null,
      prNumber: null,
      prUrl: null,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    const publishSpy = vi.fn();
    let releasePublish: () => void = () => {};
    const publishGate = new Promise<void>((resolve) => {
      releasePublish = resolve;
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/me') return mockJson({ user: reviewer, permissions: ROLE_PERMISSIONS.revisor });
        if (s.endsWith('/publish') && init?.method === 'POST') {
          publishSpy();
          await publishGate;
          return mockJson(
            {
              error: 'ASTRO_CHECK_FAILED',
              message: 'O `astro check` falhou no conteúdo a publicar.',
              outputSummary: 'src/content/textos/pt-br/manifesto.mdx: erro A\nerror B: segunda linha',
            },
            422,
          );
        }
        if (s.startsWith('/api/drafts')) return mockJson({ drafts: [draft] });
        return mockJson({});
      }),
    );

    render(<App />);
    await openDrafts();
    const row = await screen.findByTestId(`draft-row-${draft.id}`);
    const actionGroup = () =>
      within(row).getByRole('group', { name: `Ações para ${draft.title}` });
    expect(actionGroup()).toHaveAttribute('aria-busy', 'false');

    fireEvent.click(within(row).getByRole('button', { name: 'Publicar via PR' }));
    await waitFor(() => expect(publishSpy).toHaveBeenCalledTimes(1));
    // Enquanto o POST /publish está pendente, o grupo de ações anuncia aria-busy.
    await waitFor(() => expect(actionGroup()).toHaveAttribute('aria-busy', 'true'));

    releasePublish();

    const errorBanner = await screen.findByTestId('publish-error-banner');
    expect(errorBanner).toHaveTextContent('astro check');
    const details = screen.getByTestId('publish-error-details');
    expect(details).toHaveTextContent('erro A');
    expect(details).toHaveTextContent('segunda linha');
    // Nada foi publicado: o item continua em revisão e sem link de PR.
    expect(within(row).getByRole('button', { name: 'Publicar via PR' })).toBeInTheDocument();
    expect(within(row).queryByTestId(`draft-pr-link-${draft.id}`)).not.toBeInTheDocument();
    await waitFor(() => expect(actionGroup()).toHaveAttribute('aria-busy', 'false'));
  });

  it('bloqueia edição de conteúdo publicado na listagem e exibe o aviso "Publicado" (#42)', async () => {
    const reviewer: User = {
      id: 'u-rev3',
      email: 'revisor3@estudemarxismo.test',
      name: 'Rosa Revisora',
      role: 'revisor',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };
    const publishedDraft: Draft = {
      id: 'd-published-1',
      targetType: 'textos',
      slug: 'o-capital',
      title: 'O Capital',
      payload: {
        titulo: 'O Capital',
        resumo: 'Crítica da economia política.',
        autor: 'Karl Marx',
        autor_slug: 'karl-marx',
        ano: 1867,
        categoria_principal: 'economia-politica',
        nivel_leitura: 'avancado',
        tempo_leitura_min: 30,
        licenca: 'Dominio Publico',
        fonte_nome: 'Redação',
        revisao_direitos_autorais: true,
      },
      bodyMdx: 'A riqueza das sociedades...',
      status: 'published',
      authorId: 'u-writer',
      reviewerId: 'u-rev3',
      prNumber: 4321,
      prUrl: 'https://github.com/estudemarxismo/site/pull/4321',
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/me') return mockJson({ user: reviewer, permissions: ROLE_PERMISSIONS.revisor });
        if (s.startsWith('/api/drafts')) return mockJson({ drafts: [publishedDraft] });
        return mockJson({});
      }),
    );

    render(<App />);
    await openDrafts();
    const row = await screen.findByTestId(`draft-row-${publishedDraft.id}`);

    // `published` é somente leitura: sem "Editar rascunho" (só "Visualizar") e sem botão de publicação.
    expect(within(row).queryByRole('button', { name: 'Editar rascunho' })).not.toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Visualizar' })).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Publicar via PR' })).not.toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Atualizar PR' })).not.toBeInTheDocument();
    expect(within(row).getByTestId(`draft-readonly-${publishedDraft.id}`)).toHaveTextContent(
      'Publicado',
    );
    // O link do PR do merge permanece disponível para consulta.
    expect(within(row).getByTestId(`draft-pr-link-${publishedDraft.id}`)).toHaveAttribute(
      'href',
      'https://github.com/estudemarxismo/site/pull/4321',
    );
  });
});
