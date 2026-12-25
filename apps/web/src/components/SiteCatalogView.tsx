import { useCallback, useEffect, useState } from 'react';
import { Archive, ExternalLink, Pencil, RefreshCw, RotateCcw, Search, Trash2 } from 'lucide-react';
import {
  CATEGORY_META,
  CONTENT_TYPES,
  formatAuthorsList,
  parseAuthorsFromPayload,
  type CategoryId,
  type ContentType,
  type Draft,
} from '@estudemarxismo/shared';
import { ApiError, cmsApi, type DraftListItem, type SiteContentEntry, type SiteContentSummary } from '../lib/api.js';
import { FilterBar, InlineConfirm } from './forms/index.js';
import {
  BANNER_BUTTON_CLASS,
  CatalogLoadingSkeleton,
  SyncFeedbackBanner,
  SyncInProgressOverlay,
  type SyncFeedback,
} from './SiteCatalogFeedback.js';
import { useToast } from './ToastProvider.js';
import { IconActionButton } from './ui/IconActionButton.js';

const TYPE_LABELS: Record<ContentType, string> = {
  textos: 'Textos Clássicos',
  analises: 'Análises & Dossiês',
  glossario: 'Glossário',
  trilhas: 'Trilhas',
  timeline: 'Linha do Tempo',
};

/** Origem pública do portal para o link "Abrir no portal (nova aba)". */
const SITE_ORIGIN = 'https://estudemarxismo.com.br';

interface SiteCatalogViewProps {
  canSync: boolean;
  canArchive: boolean;
  onDraftCreated: (draft: DraftListItem) => void;
  onOpenCatalogEntry?: (entry: SiteContentEntry) => void;
  /** Termo da busca rápida da topbar para esta seção (P2/U5 — `{ term, id }`). */
  searchRequest?: { term: string; id: number } | null;
}

const OPEN_DRAFT_STATUSES = new Set(['draft', 'in_review', 'changes_requested', 'pr_open']);

/**
 * Teto de `limit` (API: 1..500) ao procurar uma revisão aberta por slug. Uma
 * busca ampla evita perder o rascunho do alvo se houver muitos itens no tipo.
 */
const DRAFTS_OPEN_LOOKUP_LIMIT = 500;

/** Tempo (ms) que o banner verde de sucesso permanece visível antes de sumir. */
const SYNC_SUCCESS_DISMISS_MS = 5000;

/**
 * Resposta real de `POST /api/site/sync` (contrato do endpoint — não alterado aqui).
 */
interface SyncSiteResult {
  headSha: string;
  catalog?: { syncedItems: number; byType?: Partial<Record<ContentType, number>> };
}

/** Rota pública do item no portal (mesma dos links do site — UX §4). */
function portalPath(item: SiteContentSummary): string {
  if (item.type === 'timeline') return `/linha-do-tempo/#${item.slug}`;
  return `/${item.type}/${item.slug}`;
}

/** Hora local curta (`HH:MM`) exibida no banner de sucesso do sync. */
function formatClock(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mi}`;
}

/**
 * Traduz a resposta do sync em texto para o banner de sucesso (UX #198 §4):
 * `Acervo atualizado ({N} conteúdos publicados · {HH:MM})` + detalhamento por
 * coleção (sem `commit`); sem catálogo, o fallback `Acervo atualizado.`.
 */
function describeSyncResult(res: SyncSiteResult): { message: string; detail?: string } {
  if (!res.catalog) {
    return { message: 'Acervo atualizado.' };
  }

  const total = res.catalog.syncedItems;
  const breakdown = (Object.entries(res.catalog.byType ?? {}) as [ContentType, number][])
    .filter(([, count]) => count > 0)
    .map(([type, count]) => `${TYPE_LABELS[type] ?? type}: ${count}`)
    .join(' · ');

  return {
    message: `Acervo atualizado (${total} ${
      total === 1 ? 'conteúdo publicado' : 'conteúdos publicados'
    } · ${formatClock(new Date())})`,
    detail: breakdown || undefined,
  };
}

/**
 * Acervo Publicado — espelho do catálogo do portal (`GET /api/site/content/:type`)
 * com sincronização, cópia editável, arquivamento/exclusão lógica/restauração.
 *
 * Redesign #198 (R9/UX §0.1 tela 06): slug legível `/{coleção}/{slug}` no lugar do
 * caminho físico, ações de linha em `IconActionButton` (tooltip = `aria-label`),
 * `Criar cópia para edição` consolidando visualizar/editar, `Abrir no portal (nova
 * aba)` como link externo e microcopy sem jargão (sem "Soft Delete"/commit).
 *
 * @param props Permissões de sync/arquivo, callbacks de rascunho e busca da topbar.
 * @returns A tela do Acervo Publicado (título `h1`, filtros, lista e banners).
 * @example
 * ```tsx
 * <SiteCatalogView canSync canArchive onDraftCreated={handleCreated} />
 * ```
 */
export function SiteCatalogView({
  canSync,
  canArchive,
  onDraftCreated,
  onOpenCatalogEntry,
  searchRequest = null,
}: SiteCatalogViewProps) {
  const { notify } = useToast();
  const [selectedType, setSelectedType] = useState<ContentType>('textos');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [showInactive, setShowInactive] = useState(false);
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<SiteContentSummary[]>([]);
  const [synced, setSynced] = useState(true);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [copyingSlug, setCopyingSlug] = useState<string | null>(null);
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncFeedback, setSyncFeedback] = useState<SyncFeedback | null>(null);

  const loadItems = useCallback(async (type: ContentType) => {
    setLoading(true);
    setError(null);
    try {
      const res = await cmsApi.listSiteContent(type);
      setItems(res.items);
      // Só `false` explícito mostra o aviso de "nunca sincronizado"; respostas
      // antigas (sem o campo) continuam tratadas como sincronizado.
      setSynced(res.synced !== false);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível ler o acervo publicado. Tente novamente.',
      );
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadItems(selectedType);
  }, [selectedType, loadItems]);

  // P2/U5 — `Enter` na busca da topbar aplica o termo ao Acervo quando a seção é a atual.
  useEffect(() => {
    if (searchRequest) setSearch(searchRequest.term);
  }, [searchRequest]);

  // O banner de sucesso é transitório: some sozinho depois de alguns segundos.
  // O de erro é persistente (o usuário precisa ler a mensagem acionável e agir).
  useEffect(() => {
    if (syncFeedback?.tone !== 'success') return;
    const timer = setTimeout(() => setSyncFeedback(null), SYNC_SUCCESS_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [syncFeedback]);

  async function handleSync() {
    if (syncing) return; // guarda extra: além do `disabled`, evita sync concorrente
    setSyncing(true);
    setSyncFeedback(null);
    setError(null);
    try {
      const res = await cmsApi.syncSite();
      setSyncFeedback({ tone: 'success', ...describeSyncResult(res) });
      await loadItems(selectedType);
    } catch (err) {
      setSyncFeedback({
        tone: 'error',
        message: err instanceof ApiError ? err.message : 'Não foi possível atualizar o acervo agora. Tente novamente.',
      });
    } finally {
      setSyncing(false);
    }
  }

  async function findExistingOpenDraft(type: ContentType, slug: string): Promise<DraftListItem | null> {
    try {
      // O default de `GET /api/drafts` agora devolve só status ATIVOS
      // (draft/in_review/changes_requested) e excluiria `pr_open` — o que faria o
      // fluxo tentar `createDraft` e receber 409 REVISION_ALREADY_OPEN. Para achar
      // QUALQUER revisão aberta usamos `includeDeleted`, uma visão que NÃO aplica
      // esse default (lista todos os status); filtramos os excluídos no cliente.
      const res = await cmsApi.listDrafts({
        targetType: type,
        includeDeleted: true,
        limit: DRAFTS_OPEN_LOOKUP_LIMIT,
      });
      return (
        res.drafts.find(
          (d) => d.slug === slug && !d.deletedAt && OPEN_DRAFT_STATUSES.has(d.status),
        ) ?? null
      );
    } catch {
      return null;
    }
  }

  async function handleOpenForReadOrEdit(item: SiteContentSummary) {
    setCopyingSlug(item.slug);
    setConfirmDeleteSlug(null);
    setError(null);
    try {
      const existingOpen = await findExistingOpenDraft(item.type, item.slug);
      if (existingOpen) {
        notify({
          message: `Abrindo rascunho já em andamento para "${existingOpen.title}".`,
          tone: 'info',
        });
        onDraftCreated(existingOpen);
        return;
      }

      const { entry } = await cmsApi.getSiteContent(item.type, item.slug);
      if (onOpenCatalogEntry) {
        onOpenCatalogEntry(entry);
        return;
      }

      // Fallback para callers que não informarem onOpenCatalogEntry
      const { draft } = await cmsApi.createDraft({
        targetType: item.type,
        slug: item.slug,
        title: entry.title,
        payload: { ...entry.data },
        bodyMdx: entry.bodyMdx,
      });
      onDraftCreated(draft);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Falha ao abrir conteúdo do acervo.';
      setError(msg);
      notify({ message: msg, tone: 'error' });
    } finally {
      setCopyingSlug(null);
    }
  }

  async function handleCloneToDraft(
    item: SiteContentSummary,
    mode: 'edit' | 'archive' | 'soft_delete' | 'restore' = 'edit',
  ) {
    if (mode === 'edit') {
      await handleOpenForReadOrEdit(item);
      return;
    }

    setCopyingSlug(item.slug);
    setConfirmDeleteSlug(null);
    setError(null);
    try {
      const { entry } = await cmsApi.getSiteContent(item.type, item.slug);
      let nextPayload: Record<string, unknown> = { ...entry.data };
      if (mode === 'archive') {
        nextPayload = { ...entry.data, status: 'arquivado' };
        delete nextPayload.deleted_at;
      } else if (mode === 'soft_delete') {
        nextPayload = {
          ...entry.data,
          status: 'excluido',
          deleted_at: new Date().toISOString(),
        };
      } else if (mode === 'restore') {
        nextPayload = { ...entry.data, status: 'publicado' };
        delete nextPayload.deleted_at;
      }

      const existingOpen = await findExistingOpenDraft(item.type, item.slug);
      let draft: Draft;
      if (existingOpen) {
        const updated = await cmsApi.updateDraft(existingOpen.id, {
          title: entry.title,
          payload: nextPayload,
          bodyMdx: entry.bodyMdx,
        });
        draft = updated.draft;
      } else {
        const created = await cmsApi.createDraft({
          targetType: item.type,
          slug: item.slug,
          title: entry.title,
          payload: nextPayload,
          bodyMdx: entry.bodyMdx,
        });
        draft = created.draft;
      }

      // Microcopy final (UX #198 §4) — sem "Soft Delete"/"Git".
      const modeMessages: Record<'archive' | 'soft_delete' | 'restore', string> = {
        archive: `Rascunho de arquivamento preparado para “${entry.title}”.`,
        soft_delete: `Rascunho de exclusão preparado para “${entry.title}”.`,
        restore: `Rascunho de restauração preparado para “${entry.title}”.`,
      };
      notify({
        message: modeMessages[mode],
        tone: 'info',
      });
      onDraftCreated(draft);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Falha ao criar rascunho de edição.';
      setError(msg);
      notify({ message: msg, tone: 'error' });
    } finally {
      setCopyingSlug(null);
    }
  }

  const filtered = items.filter((item) => {
    const itemStatus = String(item.data.status ?? 'publicado');
    if (!showInactive && (itemStatus === 'excluido' || itemStatus === 'arquivado')) {
      return false;
    }
    const cat = String(item.data.categoria_principal ?? '');
    if (categoryFilter !== 'all' && cat !== categoryFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return item.title.toLowerCase().includes(q) || item.slug.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ink)]">
            Acervo Publicado
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Conteúdos publicados no portal Estude Marxismo. Clique no ícone de edição para abrir uma
            cópia editável.
          </p>
        </div>

        {canSync && (
          <button
            type="button"
            disabled={syncing}
            aria-busy={syncing}
            onClick={() => void handleSync()}
            data-testid="site-sync-button"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pure)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 motion-reduce:animate-none ${syncing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {syncing ? 'Sincronizando…' : 'Sincronizar acervo'}
          </button>
        )}
      </div>

      {/* Feedback do sync: banner verde transitório (sucesso) ou vermelho persistente (erro). */}
      {syncFeedback && (
        <SyncFeedbackBanner
          feedback={syncFeedback}
          syncing={syncing}
          onRetry={() => void handleSync()}
          onDismiss={() => setSyncFeedback(null)}
        />
      )}

      {/* Abas de coleção + busca e categoria */}
      <div className="cms-card relative overflow-hidden" aria-busy={syncing || loading}>
        <div
          className="flex items-center gap-1 overflow-x-auto border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-4"
          role="tablist"
          aria-label="Coleções publicadas"
        >
          {CONTENT_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              role="tab"
              aria-selected={selectedType === type}
              onClick={() => setSelectedType(type)}
              className="cms-doc-tab px-3 py-3 text-xs font-medium"
            >
              {TYPE_LABELS[type]}
            </button>
          ))}
        </div>

        <FilterBar
          ariaLabel="Filtrar acervo publicado"
          totalCount={items.length}
          filteredCount={filtered.length}
          itemSingular="conteúdo"
          itemPlural="conteúdos"
          hasActiveFilters={
            Boolean(search.trim()) || categoryFilter !== 'all' || showInactive
          }
          onClearFilters={() => {
            setSearch('');
            setCategoryFilter('all');
            setShowInactive(false);
          }}
          className="border-b border-[var(--border-hairline)] p-4"
          gridClassName="grid gap-3 md:grid-cols-3"
        >
          <div className="md:col-span-2">
            <label htmlFor="catalog-search" className="visually-hidden">
              Buscar no acervo publicado
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <input
                id="catalog-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Filtrar por título ou slug..."
                className="cms-input pl-9"
              />
            </div>
          </div>

          <div>
            <label htmlFor="catalog-category" className="visually-hidden">
              Filtrar por categoria
            </label>
            <select
              id="catalog-category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="cms-input"
            >
              <option value="all">Todas as categorias</option>
              {(Object.keys(CATEGORY_META) as CategoryId[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_META[cat].label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-3 md:col-span-3">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--ink-secondary)]">
              <input
                type="checkbox"
                checked={showInactive}
                onChange={(e) => setShowInactive(e.target.checked)}
                className="h-3.5 w-3.5 accent-[var(--accent)]"
              />
              Mostrar itens arquivados e excluídos
            </label>
          </div>
        </FilterBar>

        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-5 py-3 text-sm text-red-800"
          >
            <p>{error}</p>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadItems(selectedType)}
              data-testid="catalog-retry-button"
              className={`${BANNER_BUTTON_CLASS} text-red-700`}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Tentar de novo
            </button>
          </div>
        )}

        {/* Enquanto o sync roda, o acervo fica coberto por um overlay leve. */}
        {syncing && <SyncInProgressOverlay />}

        {loading ? (
          <CatalogLoadingSkeleton />
        ) : synced === false ? (
          <div
            role="status"
            data-testid="catalog-unsynced"
            className="border-b border-amber-200 bg-amber-50 px-5 py-4 text-sm"
          >
            <p className="font-medium text-amber-900">Acervo ainda não sincronizado.</p>
            <p className="mt-1 text-amber-800">
              O acervo publicado ainda não foi carregado neste servidor.{' '}
              {canSync
                ? 'Use o botão “Sincronizar acervo” para carregá-lo.'
                : 'Peça a um revisor ou webmaster para sincronizar.'}
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div data-testid="catalog-empty" className="p-8 text-center">
            <p className="text-sm text-[var(--ink-muted)]">
              Nenhum conteúdo publicado encontrado para os filtros selecionados.
            </p>
            {(Boolean(search.trim()) || categoryFilter !== 'all' || showInactive) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategoryFilter('all');
                  setShowInactive(false);
                }}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                Limpar filtros
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-hairline)]">
            {filtered.map((item) => {
              const catKey = item.data.categoria_principal as CategoryId | undefined;
              const catMeta = catKey ? CATEGORY_META[catKey] : undefined;
              const workAuthors = formatAuthorsList(parseAuthorsFromPayload(item.data));
              const itemStatus = String(item.data.status ?? 'publicado');
              const isInactive = itemStatus === 'arquivado' || itemStatus === 'excluido';
              const isConfirmingDelete = confirmDeleteSlug === item.slug;

              return (
                <li
                  key={item.slug}
                  data-testid={`catalog-row-${item.slug}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--surface-card)]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={copyingSlug === item.slug}
                        onClick={() => void handleCloneToDraft(item, 'edit')}
                        className="text-left font-display text-base font-semibold text-[var(--ink)] transition-colors hover:text-[var(--accent)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--accent)] disabled:opacity-60"
                      >
                        {item.title}
                      </button>
                      {itemStatus === 'arquivado' && (
                        <span className="inline-flex items-center rounded-full border border-stone-300 bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
                          Arquivado
                        </span>
                      )}
                      {itemStatus === 'excluido' && (
                        <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-800">
                          Excluído
                        </span>
                      )}
                      {itemStatus === 'rascunho' && (
                        <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                          Rascunho
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                      {workAuthors && (
                        <>
                          <span className="font-medium text-[var(--ink-secondary)]">
                            {workAuthors}
                          </span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span className="font-mono" data-testid={`catalog-slug-${item.slug}`}>
                        /{item.type}/{item.slug}
                      </span>
                      {catMeta && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="inline-block h-2 w-2 rounded-full"
                              style={{ backgroundColor: catMeta.color }}
                            />
                            {catMeta.label}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                  <div
                    className="flex items-center gap-1.5"
                    role="group"
                    aria-label={`Ações para ${item.title}`}
                  >
                    {isConfirmingDelete ? (
                      <InlineConfirm
                        message="Excluir este conteúdo do portal? Ele sai do ar, mas o histórico é preservado."
                        confirmLabel="Excluir"
                        cancelLabel="Cancelar"
                        disabled={copyingSlug === item.slug}
                        onConfirm={() => void handleCloneToDraft(item, 'soft_delete')}
                        onCancel={() => setConfirmDeleteSlug(null)}
                      />
                    ) : (
                      <>
                        <IconActionButton
                          icon={Pencil}
                          label="Criar cópia para edição"
                          tone="accent"
                          disabled={copyingSlug === item.slug}
                          onClick={() => void handleCloneToDraft(item, 'edit')}
                        />

                        <IconActionButton
                          icon={ExternalLink}
                          label="Abrir no portal (nova aba)"
                          href={`${SITE_ORIGIN}${portalPath(item)}`}
                        />

                        {canArchive && !isInactive && (
                          <IconActionButton
                            icon={Archive}
                            label="Arquivar"
                            tone="warning"
                            disabled={copyingSlug === item.slug}
                            onClick={() => void handleCloneToDraft(item, 'archive')}
                          />
                        )}

                        {canArchive && itemStatus !== 'excluido' && (
                          <IconActionButton
                            icon={Trash2}
                            label="Excluir"
                            tone="muted"
                            disabled={copyingSlug === item.slug}
                            onClick={() => setConfirmDeleteSlug(item.slug)}
                          />
                        )}

                        {canArchive && isInactive && (
                          <IconActionButton
                            icon={RotateCcw}
                            label="Restaurar"
                            tone="success"
                            disabled={copyingSlug === item.slug}
                            onClick={() => void handleCloneToDraft(item, 'restore')}
                          />
                        )}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
