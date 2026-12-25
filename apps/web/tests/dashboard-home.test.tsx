// @vitest-environment jsdom
/** Issue #198 — Home (híbrido A+C): KPIs, fila "Precisa de você", atalhos, lente e estados. */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@estudemarxismo/shared';
import { DashboardHome, formatRelativeDate } from '../src/components/dashboard/DashboardHome.js';
import type { DashboardSummaryResponse } from '../src/lib/api.js';

afterEach(cleanup);

const webmaster: User = {
  id: 'u-wm', email: 'wm@estudemarxismo.test', name: 'Wanda Webmaster', role: 'webmaster',
  active: true, createdAt: '2026-12-15T00:00:00Z', updatedAt: '2026-12-15T00:00:00Z',
};
const escritor: User = { ...webmaster, id: 'u-esc', email: 'c@e.test', name: 'Clara Escritora', role: 'escritor' };

const NOW = Date.now();
const ago = (ms: number) => new Date(NOW - ms).toISOString();

const summary: DashboardSummaryResponse = {
  generatedAt: ago(0),
  role: 'webmaster',
  kpis: { activeDrafts: 4, activeDraftsDelta7d: 2, inReviewCount: 2, openPrsCount: 1, publishedCatalogCount: 9 },
  sidebarBadges: { drafts: 4, review: 2 },
  actionItems: [
    { id: 'a1', kind: 'review', title: 'O Capital', targetType: 'textos', subtitle: 'Enviado por Clara Escritora', draftId: 'a1', prNumber: null, prUrl: null, updatedAt: ago(3_600_000) },
    { id: 'a2', kind: 'fix_rejected', title: 'Dossiê Brasil', targetType: 'analises', subtitle: 'Ajustes solicitados por Rosa Revisora', draftId: 'a2', prNumber: null, prUrl: null, updatedAt: ago(7_200_000) },
    { id: 'a3', kind: 'merge_pr', title: 'Manifesto Comunista', targetType: 'textos', subtitle: 'PR aberto aguardando merge', draftId: 'a3', prNumber: 42, prUrl: 'https://github.com/estudemarxismo/site/pull/42', updatedAt: ago(10_800_000) },
  ],
  recentDrafts: [
    { id: 'd1', title: 'Teses sobre Feuerbach', targetType: 'textos', status: 'draft', updatedAt: ago(600_000) },
  ],
  recentActivity: [
    { id: 'e1', actorName: 'Equipe editorial', summary: 'Conteúdo editado', context: 'O Capital', createdAt: ago(300_000) },
  ],
};

function noopProps() {
  return {
    onRetry: vi.fn(), onOpenDraft: vi.fn(), onOpenReview: vi.fn(),
    onCreateContent: vi.fn(), onOpenFiles: vi.fn(), onOpenWebmaster: vi.fn(), onOpenDrafts: vi.fn(),
  };
}

describe('DashboardHome (#198 — híbrido A+C)', () => {
  it('ready: saudação, 4 KPIs, fila acionável, atalhos por papel, rascunhos e atividade', () => {
    const props = noopProps();
    render(<DashboardHome user={webmaster} summary={summary} phase="ready" {...props} />);

    const home = screen.getByTestId('dashboard-home');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Wanda Webmaster\.$/);
    expect(within(home).getByTestId('home-subtitle')).toHaveTextContent('3 itens precisam da sua atenção hoje.');

    for (const id of ['activeDrafts', 'inReviewCount', 'openPrsCount', 'publishedCatalogCount']) {
      expect(within(home).getByTestId(`kpi-${id}`)).toBeInTheDocument();
    }
    expect(within(home).getByTestId('kpi-value-activeDrafts')).toHaveTextContent('4');
    expect(within(home).getByTestId('kpi-activeDrafts')).toHaveTextContent('+2 nesta semana');

    const queue = within(home).getByTestId('home-action-queue');
    expect(within(queue).getByTestId('home-action-count')).toHaveTextContent('3');
    expect(within(queue).getByTestId('action-item-a1')).toHaveTextContent('Revisar · O Capital');
    expect(within(queue).getByTestId('action-item-a2')).toHaveTextContent('Corrigir · Dossiê Brasil');
    expect(within(queue).getByTestId('action-item-a3')).toHaveTextContent('PR #42 aguardando merge');

    // Com URL (B10): "Ver PR" é link externo seguro; "Abrir revisão" abre o workspace.
    const mergeItem = within(queue).getByTestId('action-item-a3');
    const prLink = within(mergeItem).getByRole('link', { name: 'Ver PR' });
    expect(prLink).toHaveAttribute('href', 'https://github.com/estudemarxismo/site/pull/42');
    expect(prLink).toHaveAttribute('target', '_blank');
    expect(prLink).toHaveAttribute('rel', 'noopener noreferrer');
    fireEvent.click(within(mergeItem).getByRole('button', { name: 'Abrir revisão' }));
    expect(props.onOpenReview).toHaveBeenCalledWith('a3', 'Manifesto Comunista');

    fireEvent.click(within(within(queue).getByTestId('action-item-a1')).getByRole('button', { name: 'Abrir revisão' }));
    expect(props.onOpenReview).toHaveBeenCalledWith('a1', 'O Capital');
    fireEvent.click(within(within(queue).getByTestId('action-item-a2')).getByRole('button', { name: 'Corrigir' }));
    expect(props.onOpenDraft).toHaveBeenCalledWith('a2');

    // Acesso rápido: 4 atalhos para webmaster (com Webmaster) e 3 para escritor.
    const quick = within(home).getByTestId('home-quick-access');
    expect(['textos', 'analises', 'files', 'webmaster'].map((k) => within(quick).getByTestId(`quick-${k}`))).toHaveLength(4);
    fireEvent.click(within(quick).getByTestId('quick-analises'));
    expect(props.onCreateContent).toHaveBeenCalledWith('analises');
    fireEvent.click(within(quick).getByTestId('quick-webmaster'));
    expect(props.onOpenWebmaster).toHaveBeenCalled();

    // Rascunhos recentes + atividade (sem e-mail; fallback "Equipe editorial").
    fireEvent.click(within(home).getByRole('button', { name: 'Teses sobre Feuerbach' }));
    expect(props.onOpenDraft).toHaveBeenCalledWith('d1');
    expect(within(home).getByTestId('activity-e1')).toHaveTextContent('Equipe editorial');
    fireEvent.click(within(home).getByRole('button', { name: 'Ver todos os rascunhos' }));
    expect(props.onOpenDrafts).toHaveBeenCalled();
    fireEvent.click(within(quick).getByTestId('quick-files'));
    expect(props.onOpenFiles).toHaveBeenCalled();
  });

  it('escritor não vê o seletor de visão nem o atalho de Webmaster', () => {
    render(<DashboardHome user={escritor} summary={{ ...summary, actionItems: [summary.actionItems[0]] }} phase="ready" {...noopProps()} />);
    expect(screen.queryByRole('radiogroup', { name: 'Visão' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('quick-webmaster')).not.toBeInTheDocument();
    expect(screen.getByTestId('quick-files')).toBeInTheDocument();
  });

  it('U8 — lente Revisor ↔ Webmaster é só apresentação no cliente (destaque muda; nada é escondido)', () => {
    render(<DashboardHome user={webmaster} summary={summary} phase="ready" {...noopProps()} />);
    const lens = screen.getByRole('radiogroup', { name: 'Visão' });

    // Padrão: Webmaster enfatiza openPrsCount e merge_pr.
    expect(screen.getByTestId('kpi-openPrsCount').className).toContain('ring-2');
    expect(screen.getByTestId('action-item-a3')).toHaveAttribute('data-emphasis', 'true');
    expect(screen.getByTestId('action-item-a1')).not.toHaveAttribute('data-emphasis');

    fireEvent.click(within(lens).getByRole('radio', { name: 'Revisor' }));
    expect(screen.getByTestId('kpi-inReviewCount').className).toContain('ring-2');
    expect(screen.getByTestId('action-item-a1')).toHaveAttribute('data-emphasis', 'true');
    expect(screen.getByTestId('action-item-a3')).not.toHaveAttribute('data-emphasis');
    // Os 3 itens continuam visíveis (a lente não oculta dados — U8).
    expect(screen.getByTestId('home-action-count')).toHaveTextContent('3');
  });

  it('loading: skeleton aria-busy; error: banner persistente com "Tentar de novo"', () => {
    const props = noopProps();
    const { rerender } = render(<DashboardHome user={webmaster} summary={null} phase="loading" {...props} />);
    expect(screen.getByTestId('home-loading')).toBeInTheDocument();

    rerender(<DashboardHome user={webmaster} summary={null} phase="error" errorMessage="Não foi possível carregar os dados agora." {...props} />);
    const alert = screen.getByTestId('home-error');
    expect(alert).toHaveAttribute('role', 'alert');
    expect(alert).toHaveTextContent('Não foi possível carregar os dados agora.');
    fireEvent.click(screen.getByTestId('home-retry-button'));
    expect(props.onRetry).toHaveBeenCalledTimes(1);
    // Sem resumo a Home não quebra: atalhos continuam disponíveis.
    expect(screen.getByTestId('home-quick-access')).toBeInTheDocument();
  });

  it('vazio: fila, rascunhos e atividade mostram mensagens de estado vazio', () => {
    render(
      <DashboardHome
        user={escritor}
        summary={{ ...summary, actionItems: [], recentDrafts: [], recentActivity: [] }}
        phase="ready"
        {...noopProps()}
      />,
    );
    expect(screen.getByTestId('home-action-empty')).toHaveTextContent(/Tudo em dia por aqui/i);
    expect(screen.getByTestId('home-recent-drafts-empty')).toBeInTheDocument();
    expect(screen.getByTestId('home-activity-empty')).toBeInTheDocument();
    expect(screen.queryByText(/precisam da sua atenção/)).not.toBeInTheDocument();
  });

  it('B10 — item merge_pr sem URL (prNumber/prUrl null): sem link "Ver PR", "Abrir revisão" permanece', () => {
    const props = noopProps();
    const semPr = {
      id: 'a-b10',
      kind: 'merge_pr' as const,
      title: 'Manuscritos Econômico-Filosóficos',
      targetType: 'textos',
      subtitle: 'Aguardando merge no site',
      draftId: 'a-b10',
      prNumber: null,
      prUrl: null,
      updatedAt: ago(3_600_000),
    };
    render(
      <DashboardHome
        user={webmaster}
        summary={{ ...summary, actionItems: [semPr] }}
        phase="ready"
        {...props}
      />,
    );

    const item = screen.getByTestId('action-item-a-b10');
    // Fallback B10: sem `PR #N` no título.
    expect(item).toHaveTextContent('Aguardando merge no site · Manuscritos Econômico-Filosóficos');
    expect(item).not.toHaveTextContent('PR #');
    // Sem URL não há link algum — "Ver PR" some.
    expect(within(item).queryByText('Ver PR')).not.toBeInTheDocument();
    expect(within(item).queryByRole('link')).not.toBeInTheDocument();
    // O botão "Abrir revisão" continua disponível e abre o workspace de revisão.
    const openReview = within(item).getByRole('button', { name: 'Abrir revisão' });
    fireEvent.click(openReview);
    expect(props.onOpenReview).toHaveBeenCalledWith('a-b10', 'Manuscritos Econômico-Filosóficos');
  });

  it('formatRelativeDate: agora, há N min, há Nh, ontem e há N dias', () => {
    expect(formatRelativeDate(ago(10_000), NOW)).toBe('agora');
    expect(formatRelativeDate(ago(5 * 60_000), NOW)).toBe('há 5 min');
    expect(formatRelativeDate(ago(3 * 3_600_000), NOW)).toBe('há 3h');
    expect(formatRelativeDate(ago(26 * 3_600_000), NOW)).toBe('ontem');
    expect(formatRelativeDate(ago(3 * 86_400_000), NOW)).toBe('há 3 dias');
    expect(formatRelativeDate('inválida', NOW)).toBe('—');
  });
});
