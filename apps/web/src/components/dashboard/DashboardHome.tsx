import { useState } from 'react';
import { BookOpen, FileEdit, SlidersHorizontal, Upload } from 'lucide-react';
import type { EditorialStatus, User } from '@estudemarxismo/shared';
import type { DashboardActionItem, DashboardSummaryResponse } from '../../lib/api.js';
import { STATUS_BADGE_STYLES, STATUS_LABELS } from '../../lib/editorial-status.js';
import { SegmentedRadioGroup } from '../forms/index.js';

/** Lente de apresentação da Home para quem acumula papéis (`webmaster` — U8/P3). */
export type HomeViewLens = 'revisor' | 'webmaster';

/** Fase do carregamento do resumo (`GET /api/dashboard/summary`). */
export type HomePhase = 'loading' | 'ready' | 'error';

/** Props de `DashboardHome` (chunk lazy — spec §1/§8). */
export interface DashboardHomeProps {
  /** Usuário da sessão (saudação e nome). */
  user: Pick<User, 'id' | 'name' | 'role'>;
  /** Resumo agregado da sessão (`null` enquanto carrega ou em erro). */
  summary: DashboardSummaryResponse | null;
  /** Fase do fetch (loading/ready/error). */
  phase: HomePhase;
  /** Mensagem do banner de erro persistente (spec §2.3 / B3). */
  errorMessage?: string | null;
  /** Repete o `GET /api/dashboard/summary` (botão `Tentar de novo`). */
  onRetry: () => void;
  /** Abre um rascunho no editor (linhas de "Meus rascunhos recentes" e `Corrigir`). */
  onOpenDraft: (draftId: string) => void;
  /** Abre o workspace de revisão (`Abrir revisão`). */
  onOpenReview: (draftId: string, title: string) => void;
  /** Abre o editor virtual de novo conteúdo (sem tipo = `+ Novo Conteúdo` geral). */
  onCreateContent: (kind?: 'textos' | 'analises') => void;
  /** Navega para `Arquivos` (atalho `Enviar arquivo`). */
  onOpenFiles: () => void;
  /** Navega para `Webmaster` (atalho `Menu e rodapé` — só webmaster). */
  onOpenWebmaster: () => void;
  /** Navega para `Rascunhos` (link `Ver todos →`). */
  onOpenDrafts: () => void;
}

/** Rótulos curtos de tipo-alvo exibidos na tabela de rascunhos recentes. */
const TARGET_TYPE_LABELS: Record<string, string> = {
  textos: 'Texto',
  analises: 'Análise',
  glossario: 'Glossário',
  trilhas: 'Trilha',
  timeline: 'Linha do Tempo',
  header: 'Cabeçalho',
  footer: 'Rodapé',
  navigation: 'Navegação',
  categories: 'Categorias',
  faq: 'FAQ',
};

/** Data relativa em pt-BR (`agora`, `há 2h`, `ontem`, `há 3 dias`) — UX §4. */
export function formatRelativeDate(iso: string, nowMs: number = Date.now()): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return '—';
  const minutes = Math.floor(Math.max(0, nowMs - time) / 60_000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'ontem';
  return `há ${days} dias`;
}

/** Saudação pelo horário local do navegador (UX §4). */
function greetingForHour(hour: number): string {
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

/** Título da linha por espécie de pendência (UX §4). */
function actionTitle(item: DashboardActionItem): string {
  if (item.kind === 'review') return `Revisar · ${item.title}`;
  if (item.kind === 'fix_rejected') return `Corrigir · ${item.title}`;
  return item.prNumber != null
    ? `PR #${item.prNumber} aguardando merge · ${item.title}`
    : `Aguardando merge no site · ${item.title}`;
}

const SECONDARY_BUTTON =
  'inline-flex items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]';
const PRIMARY_BUTTON =
  'inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]';

/** Cartão de KPI da Home. */
function KpiCard({
  id,
  label,
  value,
  meta,
  emphasized,
}: {
  id: string;
  label: string;
  value: number;
  meta: string;
  emphasized: boolean;
}) {
  return (
    <div
      data-testid={`kpi-${id}`}
      data-emphasis={emphasized ? 'true' : undefined}
      className={`cms-card p-4 transition-shadow ${
        emphasized ? 'ring-2 ring-[var(--accent)] ring-offset-1' : ''
      }`}
    >
      <p className="text-xs font-medium text-[var(--ink-secondary)]">{label}</p>
      <p
        data-testid={`kpi-value-${id}`}
        className="mt-1 font-mono text-2xl font-semibold text-[var(--ink)]"
      >
        {value}
      </p>
      <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">{meta}</p>
    </div>
  );
}

/** Bloco "Acesso rápido" (estático por RBAC, sem fetch). */
function QuickAccess({
  isWebmaster,
  onCreateContent,
  onOpenFiles,
  onOpenWebmaster,
}: {
  isWebmaster: boolean;
  onCreateContent: (kind?: 'textos' | 'analises') => void;
  onOpenFiles: () => void;
  onOpenWebmaster: () => void;
}) {
  const tiles: {
    key: string;
    title: string;
    hint: string;
    Icon: typeof FileEdit;
    onClick: () => void;
  }[] = [
    {
      key: 'textos',
      title: '+ Novo Clássico',
      hint: 'Domínio público ou MIA',
      Icon: FileEdit,
      onClick: () => onCreateContent('textos'),
    },
    {
      key: 'analises',
      title: '+ Nova Análise',
      hint: 'Ensaio, guia ou estudo',
      Icon: BookOpen,
      onClick: () => onCreateContent('analises'),
    },
    {
      key: 'files',
      title: '↑ Enviar arquivo',
      hint: 'Imagem ou documento',
      Icon: Upload,
      onClick: onOpenFiles,
    },
  ];
  if (isWebmaster) {
    tiles.push({
      key: 'webmaster',
      title: '⚙ Menu e rodapé',
      hint: 'Área do Webmaster',
      Icon: SlidersHorizontal,
      onClick: onOpenWebmaster,
    });
  }
  return (
    <section
      aria-labelledby="home-quick-title"
      data-testid="home-quick-access"
      className="cms-card p-4 sm:p-5 xl:col-span-4"
    >
      <h2 id="home-quick-title" className="font-display text-base font-bold tracking-tight text-[var(--ink)]">
        Acesso rápido
      </h2>
      <ul className="mt-3 space-y-2">
        {tiles.map(({ key, title, hint, Icon, onClick }) => (
          <li key={key}>
            <button
              type="button"
              data-testid={`quick-${key}`}
              onClick={onClick}
              className="flex min-h-11 w-full items-center gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3 py-2 text-left transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              <Icon className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-[var(--ink)]">{title}</span>
                <span className="block text-[11px] text-[var(--ink-muted)]">{hint}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Esqueleto de carregamento dos blocos da Home (aria-busy + reduced-motion). */
function HomeSkeleton() {
  return (
    <div data-testid="home-loading" className="space-y-4">
      <div className="grid grid-cols-1 gap-4 min-[400px]:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div
            key={index}
            aria-busy="true"
            className="cms-card h-24 animate-pulse motion-reduce:animate-none"
          />
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-12">
        <div
          aria-busy="true"
          className="cms-card h-48 animate-pulse motion-reduce:animate-none xl:col-span-8"
        />
        <div
          aria-busy="true"
          className="cms-card h-48 animate-pulse motion-reduce:animate-none xl:col-span-4"
        />
      </div>
    </div>
  );
}

/**
 * Home (`Início`) do CMS — dashboard híbrido A+C (ADR-0019 / spec §1-§4).
 *
 * Carregado via `React.lazy` + `DeferredBoundary` (orçamento de bundle). Recebe
 * o resumo já buscado pelo App (`GET /api/dashboard/summary`, sem parâmetros):
 * saudação, seletor de visão `Revisor | Webmaster` (só `webmaster`, lente de
 * apresentação — U8/P3), 4 KPI cards, fila "Precisa de você", "Acesso rápido",
 * "Meus rascunhos recentes" e "Atividade recente" (só `revision_events`).
 *
 * @param props Usuário, resumo/fase, retry e ações de navegação (ver `DashboardHomeProps`).
 * @returns A tela da Home (grid de 12 colunas no desktop; 1 coluna no mobile).
 * @example
 * ```tsx
 * <DashboardHome
 *   user={user}
 *   summary={summary}
 *   phase={summaryPhase}
 *   errorMessage={summaryError}
 *   onRetry={retrySummary}
 *   onOpenDraft={handleOpenDraftById}
 *   onOpenReview={(id, title) => setReviewTarget({ id, title })}
 *   onCreateContent={handleCreateNewDraft}
 *   onOpenFiles={() => navigateSection('files')}
 *   onOpenWebmaster={() => navigateSection('webmaster')}
 *   onOpenDrafts={() => navigateSection('drafts')}
 * />
 * ```
 */
export function DashboardHome({
  user,
  summary,
  phase,
  errorMessage,
  onRetry,
  onOpenDraft,
  onOpenReview,
  onCreateContent,
  onOpenFiles,
  onOpenWebmaster,
  onOpenDrafts,
}: DashboardHomeProps) {
  const [view, setView] = useState<HomeViewLens>('webmaster');
  const isWebmaster = user.role === 'webmaster';
  const lens: HomeViewLens | null = isWebmaster ? view : null;

  const greeting = greetingForHour(new Date().getHours());
  const actionItems = summary?.actionItems ?? [];
  const subtitle =
    phase === 'ready' && summary
      ? actionItems.length === 0
        ? 'Nenhuma pendência aberta hoje.'
        : actionItems.length === 1
          ? '1 item precisa da sua atenção hoje.'
          : `${actionItems.length} itens precisam da sua atenção hoje.`
      : null;

  const emphKpi = (key: string): boolean => {
    if (!lens) return false;
    if (lens === 'revisor') return key === 'inReviewCount';
    return key === 'openPrsCount' || key === 'publishedCatalogCount';
  };
  const emphAction = (kind: DashboardActionItem['kind']): boolean => {
    if (!lens) return false;
    if (lens === 'revisor') return kind === 'review' || kind === 'fix_rejected';
    return kind === 'merge_pr';
  };

  return (
    <div data-testid="dashboard-home" className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1
            data-testid="home-greeting"
            className="scroll-mt-20 font-display text-2xl font-bold tracking-tight text-[var(--ink)]"
          >
            {greeting}, {user.name}.
          </h1>
          {subtitle && (
            <p data-testid="home-subtitle" className="mt-1 text-sm text-[var(--ink-muted)]">
              {subtitle}
            </p>
          )}
        </div>
        {isWebmaster && (
          <SegmentedRadioGroup<HomeViewLens>
            id="home-view-lens"
            name="home-view-lens"
            legend="Visão"
            value={view}
            onChange={setView}
            options={[
              { value: 'revisor', label: 'Revisor' },
              { value: 'webmaster', label: 'Webmaster' },
            ]}
          />
        )}
      </header>

      {phase === 'error' && (
        <div
          role="alert"
          data-testid="home-error"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-950"
        >
          <p>{errorMessage ?? 'Não foi possível carregar o resumo do painel. Tente novamente.'}</p>
          <button
            type="button"
            data-testid="home-retry-button"
            onClick={onRetry}
            className={`${SECONDARY_BUTTON} text-red-800`}
          >
            Tentar de novo
          </button>
        </div>
      )}

      {phase === 'loading' && <HomeSkeleton />}

      {phase === 'error' && (
        <div className="grid gap-4 xl:grid-cols-12">
          <QuickAccess
            isWebmaster={isWebmaster}
            onCreateContent={onCreateContent}
            onOpenFiles={onOpenFiles}
            onOpenWebmaster={onOpenWebmaster}
          />
        </div>
      )}

      {phase === 'ready' && summary && (
        <>
          <div className="grid grid-cols-1 gap-4 min-[400px]:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              id="activeDrafts"
              label="Rascunhos ativos"
              value={summary.kpis.activeDrafts}
              meta={
                summary.kpis.activeDraftsDelta7d > 0
                  ? `+${summary.kpis.activeDraftsDelta7d} nesta semana`
                  : 'Nenhum criado nesta semana'
              }
              emphasized={emphKpi('activeDrafts')}
            />
            <KpiCard
              id="inReviewCount"
              label="Aguardando revisão"
              value={summary.kpis.inReviewCount}
              meta="em fila editorial"
              emphasized={emphKpi('inReviewCount')}
            />
            <KpiCard
              id="openPrsCount"
              label="PRs abertos no site"
              value={summary.kpis.openPrsCount}
              meta="aguardando merge no site"
              emphasized={emphKpi('openPrsCount')}
            />
            <KpiCard
              id="publishedCatalogCount"
              label="Publicados no acervo"
              value={summary.kpis.publishedCatalogCount}
              meta="textos, análises e trilhas"
              emphasized={emphKpi('publishedCatalogCount')}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-12">
            <section
              aria-labelledby="home-action-title"
              data-testid="home-action-queue"
              className="cms-card flex flex-col p-4 sm:p-5 xl:col-span-8"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="home-action-title"
                  className="font-display text-base font-bold tracking-tight text-[var(--ink)]"
                >
                  Precisa de você
                </h2>
                {actionItems.length > 0 && (
                  <span
                    data-testid="home-action-count"
                    className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent)]"
                  >
                    {actionItems.length} {actionItems.length === 1 ? 'pendente' : 'pendentes'}
                  </span>
                )}
              </div>
              {actionItems.length === 0 ? (
                <p data-testid="home-action-empty" className="mt-3 text-sm text-[var(--ink-muted)]">
                  Tudo em dia por aqui. Nenhuma pendência para o seu papel.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-[var(--border-hairline)]">
                  {actionItems.map((item) => (
                    <li
                      key={item.id}
                      data-testid={`action-item-${item.id}`}
                      data-kind={item.kind}
                      data-emphasis={emphAction(item.kind) ? 'true' : undefined}
                      className={`flex flex-wrap items-center justify-between gap-2 py-2.5 ${
                        emphAction(item.kind) ? '-mx-2 rounded-lg bg-[var(--accent-soft)] px-2' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--ink)]">{actionTitle(item)}</p>
                        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{item.subtitle}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {item.kind === 'merge_pr' && item.prUrl && (
                          <a
                            href={item.prUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={SECONDARY_BUTTON}
                          >
                            Ver PR
                          </a>
                        )}
                        {item.kind === 'merge_pr' && (
                          <button
                            type="button"
                            onClick={() => onOpenReview(item.draftId, item.title)}
                            className={PRIMARY_BUTTON}
                          >
                            Abrir revisão
                          </button>
                        )}
                        {item.kind === 'review' && (
                          <button
                            type="button"
                            onClick={() => onOpenReview(item.draftId, item.title)}
                            className={PRIMARY_BUTTON}
                          >
                            Abrir revisão
                          </button>
                        )}
                        {item.kind === 'fix_rejected' && (
                          <button
                            type="button"
                            onClick={() => onOpenDraft(item.draftId)}
                            className={PRIMARY_BUTTON}
                          >
                            Corrigir
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <QuickAccess
              isWebmaster={isWebmaster}
              onCreateContent={onCreateContent}
              onOpenFiles={onOpenFiles}
              onOpenWebmaster={onOpenWebmaster}
            />
          </div>

          <div className="grid gap-4 xl:grid-cols-12">
            <section
              aria-labelledby="home-recent-drafts-title"
              data-testid="home-recent-drafts"
              className="cms-card p-4 sm:p-5 xl:col-span-8"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="home-recent-drafts-title"
                  className="font-display text-base font-bold tracking-tight text-[var(--ink)]"
                >
                  Meus rascunhos recentes
                </h2>
                <button
                  type="button"
                  aria-label="Ver todos os rascunhos"
                  onClick={onOpenDrafts}
                  className="rounded px-1 py-0.5 text-xs font-semibold text-[var(--accent)] transition-colors hover:text-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                >
                  Ver todos →
                </button>
              </div>
              {summary.recentDrafts.length === 0 ? (
                <div className="mt-3 space-y-2">
                  <p data-testid="home-recent-drafts-empty" className="text-sm text-[var(--ink-muted)]">
                    Você ainda não tem rascunhos ativos.
                  </p>
                  <button type="button" onClick={() => onCreateContent()} className={PRIMARY_BUTTON}>
                    + Novo Conteúdo
                  </button>
                </div>
              ) : (
                <table className="mt-2 w-full text-left text-sm">
                  <thead className="hidden text-xs text-[var(--ink-muted)] md:table-header-group">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-medium">
                        Título
                      </th>
                      <th scope="col" className="py-2 pr-3 font-medium">
                        Tipo
                      </th>
                      <th scope="col" className="py-2 pr-3 font-medium">
                        Status
                      </th>
                      <th scope="col" className="py-2 font-medium">
                        Atualizado
                      </th>
                    </tr>
                  </thead>
                  <tbody className="block divide-y divide-[var(--border-hairline)] md:table-row-group md:divide-y-0">
                    {summary.recentDrafts.map((draft) => (
                      <tr
                        key={draft.id}
                        data-testid={`recent-draft-${draft.id}`}
                        className="flex flex-col gap-1 py-2.5 md:table-row md:py-0"
                      >
                        <td className="md:py-2 md:pr-3">
                          <button
                            type="button"
                            onClick={() => onOpenDraft(draft.id)}
                            className="text-left font-medium text-[var(--ink)] transition-colors hover:text-[var(--accent)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                          >
                            {draft.title}
                          </button>
                        </td>
                        <td className="text-xs text-[var(--ink-muted)] md:py-2 md:pr-3">
                          {TARGET_TYPE_LABELS[draft.targetType] ?? draft.targetType}
                        </td>
                        <td className="md:py-2 md:pr-3">
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                              STATUS_BADGE_STYLES[draft.status as EditorialStatus] ??
                              'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]'
                            }`}
                          >
                            {STATUS_LABELS[draft.status as EditorialStatus] ?? draft.status}
                          </span>
                        </td>
                        <td className="font-mono text-xs text-[var(--ink-muted)] md:py-2">
                          {formatRelativeDate(draft.updatedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section
              aria-labelledby="home-activity-title"
              data-testid="home-activity"
              className="cms-card p-4 sm:p-5 xl:col-span-4"
            >
              <h2
                id="home-activity-title"
                className="font-display text-base font-bold tracking-tight text-[var(--ink)]"
              >
                Atividade recente
              </h2>
              {summary.recentActivity.length === 0 ? (
                <p data-testid="home-activity-empty" className="mt-3 text-sm text-[var(--ink-muted)]">
                  Nenhuma movimentação recente registrada.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-[var(--border-hairline)]">
                  {summary.recentActivity.map((activity) => (
                    <li key={activity.id} data-testid={`activity-${activity.id}`} className="py-2.5">
                      <p className="text-sm font-medium text-[var(--ink)]">{activity.summary}</p>
                      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                        {activity.actorName} · {formatRelativeDate(activity.createdAt)} ·{' '}
                        {activity.context}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
