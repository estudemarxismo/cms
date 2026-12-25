// @vitest-environment jsdom
// Issue #54 (Fase 4.4) — acessibilidade automatizada com axe-core na suíte Vitest.
//
// Cobre os fluxos de maior complexidade (Estúdio 50/50 com editor rico + preview
// + grafo; painel de rascunhos; drawer de histórico) e os 3 temas do preview
// (Papel / Arquivo Escuro / Sépia). O critério de aceite é **zero violações
// críticas/sérias** (WCAG 2.1 A/AA); violações moderadas/leves ficam visíveis no
// relatório mas não reprovam.
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS, type Draft, type User } from '@estudemarxismo/shared';
import { MdxPreview } from '../src/components/MdxPreview.js';
import { TextAnalysisEditor } from '../src/components/TextAnalysisEditor.js';
import { ToastProvider } from '../src/components/ToastProvider.js';
import { App } from '../src/App.js';
import type { DashboardSummaryResponse, SiteContentSummary } from '../src/lib/api.js';
import { auditA11y, formatViolations } from './helpers/a11y.js';
import { installMemoryStorage } from './helpers/storage.js';

installMemoryStorage();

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
  if (!HTMLElement.prototype.getClientRects) HTMLElement.prototype.getClientRects = () => emptyRectList;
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

const writer: User = {
  id: 'u-1',
  email: 'escritor@estudemarxismo.test',
  name: 'Clara Escritora',
  role: 'escritor',
  active: true,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

const baseDraft: Draft = {
  id: 'd-a11y-1',
  targetType: 'textos',
  slug: 'a-guerra-civil-na-franca',
  title: 'A Guerra Civil na França',
  payload: {
    titulo: 'A Guerra Civil na França',
    resumo: 'Análise histórica de Karl Marx sobre a Comuna de Paris de 1871.',
    autor: 'Karl Marx',
    autor_slug: 'karl-marx',
    ano: 1871,
    categoria_principal: 'historia-movimentos',
    nivel_leitura: 'intermediario',
    tempo_leitura_min: 15,
    licenca: 'CC BY-SA 4.0',
    fonte_nome: 'Redação Estude Marxismo',
    revisao_direitos_autorais: true,
  },
  bodyMdx: [
    "import Termo from '../../../components/Termo.astro';",
    "import NotaRef from '../../../components/mdx/NotaRef.astro';",
    "import NotaItem from '../../../components/mdx/NotaItem.astro';",
    '',
    'Redigida após a repressão à <Termo id="comuna-de-paris">Comuna de Paris</Termo>, a obra analisa o Estado.<NotaRef n={1} />',
    '',
    '<section class="footnotes" aria-label="Notas de rodapé">',
    '  <ol class="list-decimal space-y-2 pl-5">',
    '    <NotaItem n={1}>',
    '      Nota original do prefácio de 1872.',
    '    </NotaItem>',
    '  </ol>',
    '</section>',
  ].join('\n'),
  status: 'draft',
  authorId: 'u-1',
  authorName: 'Clara Escritora',
  reviewerId: null,
  prNumber: null,
  prUrl: null,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

const glossaryItem: SiteContentSummary = {
  type: 'glossario',
  slug: 'comuna-de-paris',
  title: 'Comuna de Paris',
  relativePath: 'src/content/glossario/pt-br/comuna-de-paris.mdx',
  data: {
    termo: 'Comuna de Paris',
    categoria_principal: 'historia-movimentos',
    definicao_curta: 'Primeiro governo operário da história, em Paris (1871).',
  },
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('A11y automatizada (axe-core) — #54', () => {
  it('preview MDX sem violações críticas/sérias nos 3 temas (Papel, Arquivo Escuro, Sépia)', async () => {
    render(
      <MdxPreview
        title="A Guerra Civil na França"
        author="Karl Marx"
        year={1871}
        category="historia-movimentos"
        level="intermediario"
        readingTimeMin={15}
        summary="Ensaio clássico sobre a Comuna de Paris."
        bodyMdx={baseDraft.bodyMdx}
        glossaryItems={[glossaryItem]}
      />,
    );

    const surface = screen.getByTestId('mdx-preview-surface');
    const themes = ['papel', 'escuro', 'sepia'] as const;
    const themeButtons: Record<(typeof themes)[number], string> = {
      papel: 'Papel',
      escuro: 'Arquivo Escuro',
      sepia: 'Sépia',
    };
    const report: Record<string, number> = {};

    for (const theme of themes) {
      fireEvent.click(screen.getByRole('button', { name: themeButtons[theme] }));
      expect(surface).toHaveAttribute('data-preview-theme', theme);
      const { blocking, all } = await auditA11y(document.body);
      report[theme] = all.length;
      if (all.length) console.log(`[a11y-diag] tema ${theme}:\n${formatViolations(all)}`);
      expect(blocking, `Tema ${theme}:\n${formatViolations(blocking)}`).toHaveLength(0);
    }

    // Sanidade do harness: os 3 temas realmente foram auditados.
    expect(Object.keys(report)).toEqual(['papel', 'escuro', 'sepia']);
  });

  it('Estúdio editorial (editor rico + preview + grafo) sem violações críticas/sérias', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s.includes('/api/site/content/glossario')) {
          return json({ items: [glossaryItem] });
        }
        if (s.includes('/api/media')) return json({ assets: [] });
        if (s.includes('/api/site/content/')) return json({ items: [] });
        return json({ draft: baseDraft, comments: [] });
      }),
    );

    render(
      <ToastProvider>
        <TextAnalysisEditor
          draft={baseDraft}
          currentUser={writer}
          onBack={vi.fn()}
          onDraftUpdated={vi.fn()}
        />
      </ToastProvider>,
    );

    // Fase 4.7 (#57): o editor rico e o preview chegam por chunk lazy — sob o
    // paralelismo default (32 workers) o default de 1000 ms do Testing Library
    // estoura (~1,2-1,3 s medidos). Timeout explícito = espera o chunk, mas um
    // editor que não renderiza continua falhando (flake, refs t_ee817419).
    await screen.findByRole(
      'textbox',
      { name: 'Editor rico do conteúdo' },
      { timeout: 5000 },
    );
    await screen.findByTestId('mdx-preview-surface', {}, { timeout: 5000 });

    const { blocking, all } = await auditA11y(document.body);
    if (all.length) console.log(`[a11y-diag] estudio:\n${formatViolations(all)}`);
    expect(blocking, formatViolations(blocking)).toHaveLength(0);
  });

  it('painel de rascunhos (dashboard) sem violações críticas/sérias', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/health') return json({ status: 'ok' });
        if (s === '/api/me') return json({ user: writer, permissions: ROLE_PERMISSIONS.escritor });
        if (s.startsWith('/api/drafts')) return json({ drafts: [baseDraft] });
        return json({});
      }),
    );

    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Seções do CMS' });
    fireEvent.click(within(nav).getByRole('button', { name: /^Rascunhos/ }));
    await screen.findByTestId('draft-row-d-a11y-1');

    const { blocking, all } = await auditA11y(document.body);
    if (all.length) console.log(`[a11y-diag] painel:\n${formatViolations(all)}`);
    expect(blocking, formatViolations(blocking)).toHaveLength(0);
  });

  it('drawer de histórico aberto sem violações críticas/sérias', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/health') return json({ status: 'ok' });
        if (s === '/api/me') return json({ user: writer, permissions: ROLE_PERMISSIONS.escritor });
        if (s === '/api/drafts/d-a11y-1/history') {
          return json({
            draft: baseDraft,
            events: [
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
        if (s.startsWith('/api/drafts')) return json({ drafts: [baseDraft] });
        return json({});
      }),
    );

    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Seções do CMS' });
    fireEvent.click(within(nav).getByRole('button', { name: /^Rascunhos/ }));
    const row = await screen.findByTestId('draft-row-d-a11y-1');
    fireEvent.click(within(row).getByRole('button', { name: 'Ver histórico' }));
    const dialog = await screen.findByTestId('draft-history-modal');
    await screen.findByTestId('draft-history-timeline');

    const { blocking, all } = await auditA11y(document.body);
    if (all.length) console.log(`[a11y-diag] historico:\n${formatViolations(all)}`);
    expect(dialog).toBeInTheDocument();
    expect(blocking, formatViolations(blocking)).toHaveLength(0);
  });

  it('controle negativo: o axe realmente detecta violações (haste não é silenciosa)', async () => {
    const { container } = render(
      <div>
        {/* Botão sem nome acessível (violação séria `button-name`) */}
        <button type="button" />
      </div>,
    );
    const { blocking } = await auditA11y(container);
    expect(blocking.length).toBeGreaterThan(0);
    expect(blocking.map((v) => v.id)).toContain('button-name');
  });
});

const webmaster: User = {
  id: 'u-wm',
  email: 'wm@estudemarxismo.test',
  name: 'Wanda Webmaster',
  role: 'webmaster',
  active: true,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

const homeSummary: DashboardSummaryResponse = {
  generatedAt: '2026-12-24T12:00:00.000Z',
  role: 'webmaster',
  kpis: { activeDrafts: 4, activeDraftsDelta7d: 2, inReviewCount: 2, openPrsCount: 1, publishedCatalogCount: 9 },
  sidebarBadges: { drafts: 3, review: 2 },
  actionItems: [
    {
      id: 'd-a11y-1',
      kind: 'merge_pr',
      title: 'Manifesto Comunista',
      targetType: 'textos',
      subtitle: 'Aguardando merge há 1h',
      draftId: 'd-a11y-1',
      prNumber: null,
      prUrl: null,
      updatedAt: '2026-12-24T11:00:00.000Z',
    },
    {
      id: 'd-a11y-2',
      kind: 'review',
      title: 'O Capital',
      targetType: 'textos',
      subtitle: 'Enviado por Clara Escritora',
      draftId: 'd-a11y-2',
      prNumber: null,
      prUrl: null,
      updatedAt: '2026-12-24T10:00:00.000Z',
    },
  ],
  recentDrafts: [
    {
      id: 'd-a11y-1',
      title: 'Manifesto Comunista',
      targetType: 'textos',
      status: 'draft',
      updatedAt: '2026-12-24T11:00:00.000Z',
    },
  ],
  recentActivity: [
    {
      id: 'ev-a11y-1',
      actorName: 'Equipe editorial',
      summary: 'Conteúdo editado',
      context: 'Manifesto Comunista',
      createdAt: '2026-12-24T11:30:00.000Z',
    },
  ],
};

function stubWebmasterShell() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL) => {
      const s = String(url);
      if (s === '/api/health') return json({ status: 'ok' });
      if (s === '/api/me') return json({ user: webmaster, permissions: ROLE_PERMISSIONS.webmaster });
      if (s === '/api/version') return json({ version: '0.15.0', commit: 'abc1234', builtAt: null, env: 'test' });
      if (s === '/api/dashboard/summary') return json(homeSummary);
      if (s === '/api/webmaster/maintenance') return json({ enabled: false, configured: true, ruleId: 'r1' });
      if (s === '/api/site/content/textos') return json({ items: [], synced: true });
      if (s.startsWith('/api/drafts/')) return json({ draft: baseDraft, comments: [] });
      if (s.startsWith('/api/drafts')) return json({ drafts: [baseDraft] });
      return json({});
    }),
  );
}

async function renderWebmasterHome() {
  stubWebmasterShell();
  render(<App />);
  const home = await screen.findByTestId('dashboard-home', {}, { timeout: 5000 });
  const aside = screen.getByTestId('app-sidebar');
  // O toggle de manutenção (chunk lazy do webmaster) também entra na auditoria.
  await within(aside).findByTestId('maintenance-toggle', {}, { timeout: 5000 });
  return { home, aside };
}

describe('A11y — telas novas do shell + Home (#198, spec §8)', () => {
  it('Home (ready) com sidebar expandida (256px) sem violações críticas/sérias', async () => {
    const { aside } = await renderWebmasterHome();
    expect(aside).toHaveAttribute('data-collapsed', 'false');
    expect(aside.className).toContain('w-64');
    expect(screen.getByTestId('kpi-value-activeDrafts')).toHaveTextContent('4');

    const { blocking, all } = await auditA11y(document.body);
    if (all.length) console.log(`[a11y-diag] home-expandida:\n${formatViolations(all)}`);
    expect(blocking, `Home (sidebar expandida):\n${formatViolations(blocking)}`).toHaveLength(0);
  });

  it('Home com a sidebar colapsada (Ctrl+B → 64px) sem violações críticas/sérias', async () => {
    const { aside } = await renderWebmasterHome();
    fireEvent.keyDown(document, { key: 'b', ctrlKey: true });
    expect(aside).toHaveAttribute('data-collapsed', 'true');
    expect(aside.className).toContain('w-16');
    expect(screen.getByTestId('sidebar-collapse-toggle')).toHaveAttribute('aria-expanded', 'false');
    // No trilho os itens viram botões-ícone: o nome acessível tem de continuar lá.
    expect(within(aside).getByTestId('sidebar-item-drafts')).toHaveAccessibleName('Rascunhos (3)');

    const { blocking, all } = await auditA11y(document.body);
    if (all.length) console.log(`[a11y-diag] home-colapsada:\n${formatViolations(all)}`);
    expect(blocking, `Home (sidebar colapsada):\n${formatViolations(blocking)}`).toHaveLength(0);
  });

  it('drawer móvel aberto (dialog modal + focus trap) sem violações críticas/sérias', async () => {
    await renderWebmasterHome();
    fireEvent.click(screen.getByTestId('mobile-nav-toggle'));
    const drawer = await screen.findByTestId('sidebar-drawer');
    expect(drawer).toHaveAttribute('role', 'dialog');
    expect(drawer).toHaveAttribute('aria-modal', 'true');
    expect(drawer).toHaveAttribute('aria-label', 'Menu de navegação');
    // Espera o toggle de manutenção do drawer (lazy) para auditá-lo junto.
    await within(drawer).findByTestId('maintenance-toggle', {}, { timeout: 5000 });

    // O jsdom não aplica as media queries/CSS do Tailwind: a sidebar desktop fica
    // "visível" no DOM mesmo em <768px. No Chromium real ela é display:none; aqui o
    // recorte auditado é o próprio drawer (o diálogo que o usuário móvel vê).
    const { blocking, all } = await auditA11y(drawer);
    if (all.length) console.log(`[a11y-diag] drawer:\n${formatViolations(all)}`);
    expect(blocking, `Drawer móvel aberto:\n${formatViolations(blocking)}`).toHaveLength(0);
  });

  it('linha de rascunho com botões-ícone (IconActionButton) sem violações críticas/sérias', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/health') return json({ status: 'ok' });
        if (s === '/api/me') return json({ user: writer, permissions: ROLE_PERMISSIONS.escritor });
        if (s.startsWith('/api/drafts')) return json({ drafts: [baseDraft] });
        return json({});
      }),
    );

    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Seções do CMS' });
    fireEvent.click(within(nav).getByRole('button', { name: /^Rascunhos/ }));
    const row = await screen.findByTestId('draft-row-d-a11y-1');

    // O row usa IconActionButton (R9): aria-label = tooltip, e o tooltip é aria-hidden.
    const editButton = within(row).getByRole('button', { name: 'Editar rascunho' });
    expect(editButton).toHaveAttribute('aria-label', 'Editar rascunho');
    const tooltip = within(editButton).getByTestId('icon-action-tooltip');
    expect(tooltip).toHaveAttribute('aria-hidden', 'true');
    expect(tooltip).toHaveTextContent('Editar rascunho');
    fireEvent.focus(editButton);
    expect(tooltip.className).toContain('block');
    // Botões-ícone da linha realmente presentes (não só um botão de texto).
    for (const label of ['Ver histórico', 'Enviar para revisão', 'Mover para a lixeira']) {
      expect(within(row).getByRole('button', { name: label })).toBeInTheDocument();
    }

    const { blocking, all } = await auditA11y(row);
    if (all.length) console.log(`[a11y-diag] icon-row:\n${formatViolations(all)}`);
    expect(blocking, `Linha com IconActionButton:\n${formatViolations(blocking)}`).toHaveLength(0);
  });
});
