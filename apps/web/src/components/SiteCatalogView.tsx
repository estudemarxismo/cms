import { useCallback, useEffect, useState } from 'react';
import { Archive, Pencil, RefreshCw, RotateCcw, Search, Trash2 } from 'lucide-react';
import {
  CATEGORY_META,
  CONTENT_TYPES,
  formatAuthorsList,
  parseAuthorsFromPayload,
  type CategoryId,
  type ContentType,
  type Draft,
} from '@estudemarxismo/shared';
import { ApiError, cmsApi, type SiteContentSummary } from '../lib/api.js';
import { useToast } from './ToastProvider.js';

const TYPE_LABELS: Record<ContentType, string> = {
  textos: 'Textos Clássicos',
  analises: 'Análises & Dossiês',
  glossario: 'Glossário',
  trilhas: 'Trilhas',
  timeline: 'Linha do Tempo',
};

interface SiteCatalogViewProps {
  canSync: boolean;
  canArchive: boolean;
  onDraftCreated: (draft: Draft) => void;
}

export function SiteCatalogView({ canSync, canArchive, onDraftCreated }: SiteCatalogViewProps) {
  const { notify } = useToast();
  const [selectedType, setSelectedType] = useState<ContentType>('textos');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [showInactive, setShowInactive] = useState(false);
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<SiteContentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [copyingSlug, setCopyingSlug] = useState<string | null>(null);
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadItems = useCallback(async (type: ContentType) => {
    setLoading(true);
    setError(null);
    try {
      const res = await cmsApi.listSiteContent(type);
      setItems(res.items);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível ler o acervo publicado. Sincronize o repositório local.',
      );
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadItems(selectedType);
  }, [selectedType, loadItems]);

  async function handleSync() {
    setSyncing(true);
    setError(null);
    try {
      const res = await cmsApi.syncSite();
      notify({
        message: `Acervo sincronizado com GitHub (${res.headSha.slice(0, 7)}).`,
        tone: 'success',
      });
      await loadItems(selectedType);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Falha ao sincronizar com o GitHub.';
      setError(msg);
      notify({ message: msg, tone: 'error' });
    } finally {
      setSyncing(false);
    }
  }

  async function handleCloneToDraft(
    item: SiteContentSummary,
    mode: 'edit' | 'archive' | 'soft_delete' | 'restore' = 'edit',
  ) {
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

      const { draft } = await cmsApi.createDraft({
        targetType: item.type,
        slug: item.slug,
        title: entry.title,
        payload: nextPayload,
        bodyMdx: entry.bodyMdx,
      });
      const modeMessages: Record<typeof mode, string> = {
        edit: `Cópia editorial criada para "${entry.title}".`,
        archive: `Rascunho de arquivamento criado para "${entry.title}" (status: arquivado, arquivo preservado no Git).`,
        soft_delete: `Rascunho de exclusão lógica (Soft Delete) criado para "${entry.title}" (status: excluido, arquivo preservado no Git).`,
        restore: `Rascunho de restauração criado para "${entry.title}" (status: publicado).`,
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
          <h2 className="font-display text-2xl font-semibold tracking-tight text-[var(--ink)]">
            Acervo Publicado
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Clone espelhado de <code>estudemarxismo/site</code>. Crie uma cópia editorial para
            propor revisões via Pull Request.
          </p>
        </div>

        {canSync && (
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSync()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pure)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            {syncing ? 'Sincronizando...' : 'Sincronizar com GitHub'}
          </button>
        )}
      </div>

      {/* Abas de coleção + busca e categoria */}
      <div className="cms-card overflow-hidden">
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

        <div className="grid gap-3 border-b border-[var(--border-hairline)] p-4 md:grid-cols-3">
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
              Mostrar itens arquivados e excluídos (Soft Delete)
            </label>
          </div>
        </div>

        {error && (
          <p role="alert" className="border-b border-red-200 bg-red-50 px-5 py-3 text-sm text-red-800">
            {error}
          </p>
        )}

        {loading ? (
          <p className="p-6 text-sm text-[var(--ink-muted)]">Carregando acervo publicado...</p>
        ) : filtered.length === 0 ? (
          <p className="p-8 text-center text-sm text-[var(--ink-muted)]">
            Nenhum item publicado encontrado para os filtros selecionados.
          </p>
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
                          Excluído (Soft Delete)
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
                      <span className="font-mono">{item.slug}</span>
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
                      <div className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs">
                        <span className="font-medium text-red-900">Soft delete?</span>
                        <button
                          type="button"
                          disabled={copyingSlug === item.slug}
                          onClick={() => void handleCloneToDraft(item, 'soft_delete')}
                          className="rounded bg-red-700 px-2 py-0.5 font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          disabled={copyingSlug === item.slug}
                          onClick={() => setConfirmDeleteSlug(null)}
                          className="rounded border border-red-200 bg-white px-2 py-0.5 text-red-900 hover:bg-red-100"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={copyingSlug === item.slug}
                          title="Editar (criar cópia em rascunho)"
                          aria-label={`Editar ${item.title}`}
                          onClick={() => void handleCloneToDraft(item, 'edit')}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-60"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>

                        {canArchive && !isInactive && (
                          <button
                            type="button"
                            disabled={copyingSlug === item.slug}
                            title="Arquivar (Soft Archive — preserva arquivo no Git)"
                            aria-label={`Arquivar ${item.title}`}
                            onClick={() => void handleCloneToDraft(item, 'archive')}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)] transition-colors hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900 disabled:opacity-60"
                          >
                            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}

                        {canArchive && itemStatus !== 'excluido' && (
                          <button
                            type="button"
                            disabled={copyingSlug === item.slug}
                            title="Excluir logicamente do site (Soft Delete — preserva arquivo no Git)"
                            aria-label={`Excluir ${item.title}`}
                            onClick={() => setConfirmDeleteSlug(item.slug)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-muted)] transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}

                        {canArchive && isInactive && (
                          <button
                            type="button"
                            disabled={copyingSlug === item.slug}
                            title="Restaurar para publicação (status: publicado)"
                            aria-label={`Restaurar ${item.title}`}
                            onClick={() => void handleCloneToDraft(item, 'restore')}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50/70 text-emerald-800 transition-colors hover:border-emerald-400 hover:bg-emerald-100 disabled:opacity-60"
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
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
