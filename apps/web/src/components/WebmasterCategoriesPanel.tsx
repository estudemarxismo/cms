import { useCallback, useEffect, useMemo, useState } from 'react';
import { GitPullRequest, Layers, Loader2, Trash2 } from 'lucide-react';
import { ApiError, cmsApi, toPublishErrorInfo } from '../lib/api.js';
import {
  buildCategoryMetaPreview,
  validateCategoryMetaPreview,
  CATEGORY_TOKEN_LABELS,
  CATEGORY_TOKENS,
  type CategoryDto,
  type CategoryMetaIssue,
} from '../lib/category-meta-editor.js';
import { PublishOutcomeDetails } from './SiteCatalogFeedback.js';
import { FormField, InlineConfirm, ValidationSummary, type ValidationSummaryItem } from './forms/index.js';
import { useResetWhenHidden, whenActiveTab } from './useResetWhenHidden.js';
import { useToast } from './ToastProvider.js';

/** Estado do resultado da última publicação via PR. */
interface PublishOutcome {
  tone: 'success' | 'error';
  message: string;
  prUrl?: string;
  /** Detalhes acionáveis do erro (`bypassUrl`, `outputSummary`, `errors`) — S2. */
  details?: string[];
}

/**
 * Editor de **Categorias do Atlas** da Área do Webmaster (issue #14 / Fase 3.3).
 *
 * Edita os metadados de apresentação das categorias (`categories`: título,
 * subtítulo, número, token de cor e descrição), com pré-visualização no formato
 * do site e **publicação via Pull Request** (gera `src/data/category-meta.ts`).
 *
 * **Segurança:** o backend recusa publicar se um slug canônico estiver ausente
 * ou se um slug ainda referenciado pelo acervo tiver sido removido — a validação
 * cruzada com o conteúdo roda no servidor no momento do publish.
 *
 * @param props.canManage Quando falso (default, fail-closed), o painel não é renderizado (RBAC defensivo na UI).
 * @param props.isActive Quando falso (aba oculta no keep-alive), fecha as confirmações
 *   pendentes para o `InlineConfirm` não capturar `Esc` fora da aba ativa (UX U2).
 * @returns O painel do editor de categorias, ou `null` sem permissão.
 */
export function WebmasterCategoriesPanel({
  canManage = false,
  isActive,
}: {
  canManage?: boolean;
  isActive?: boolean;
}) {
  // Default `true` sem parâmetro default na desestruturação (que somaria +1 no ESLint
  // `complexity`); `!== false` mantém o painel utilizável sem a prop.
  const tabActive = isActive !== false;
  const { notify } = useToast();
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<PublishOutcome | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setPhase('loading');
    setLoadError(null);
    try {
      const { categories: rows } = await cmsApi.listCategories();
      setCategories(rows ?? []);
      setPhase('ready');
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Falha ao carregar as categorias.');
      if (!silent) setPhase('error');
    }
  }, []);

  useEffect(() => {
    // Default fail-closed (N-2): sem permissão o painel não renderiza e não faz GET.
    if (!canManage) return;
    void load();
  }, [canManage, load]);

  // U2 (keep-alive, issue #153): aba oculta fecha a confirmação pendente — o
  // `InlineConfirm` ouve `keydown` no `document` e capturaria `Esc` à distância.
  useResetWhenHidden<string | null>(tabActive, null, setConfirmDeleteId);

  const active = useMemo(
    () =>
      [...categories]
        .filter((c) => c.deletedAt === null)
        .sort((a, b) => a.position - b.position || a.slug.localeCompare(b.slug)),
    [categories],
  );
  const preview = useMemo(() => buildCategoryMetaPreview(categories), [categories]);
  const issues = useMemo(() => validateCategoryMetaPreview(preview), [preview]);
  const summaryItems: ValidationSummaryItem[] = issues.map(
    (issue: CategoryMetaIssue, index: number) => ({
      fieldKey: issue.path,
      fieldId: `category-issue-${index}`,
      label: 'Categorias',
      message: issue.message,
    }),
  );

  const run = useCallback(
    async (fn: () => Promise<unknown>, successMessage: string) => {
      setBusy(true);
      setActionError(null);
      try {
        await fn();
        await load(true);
        notify({ message: successMessage, tone: 'success' });
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Não foi possível salvar a alteração.';
        setActionError(msg);
        notify({ message: msg, tone: 'error' });
      } finally {
        setBusy(false);
      }
    },
    [load, notify],
  );

  async function handleDelete(id: string) {
    setConfirmDeleteId(null);
    await run(() => cmsApi.deleteCategory(id), 'Categoria arquivada.');
  }

  async function handlePublish() {
    if (issues.length > 0) {
      setOutcome({ tone: 'error', message: 'Corrija os problemas das categorias antes de publicar.' });
      return;
    }
    setBusy(true);
    setOutcome(null);
    try {
      const res = await cmsApi.publishCategories();
      setOutcome({
        tone: 'success',
        message: `Pull Request #${res.pr.number} aberto para as categorias.`,
        prUrl: res.pr.url,
      });
      notify({ message: `PR #${res.pr.number} aberto no GitHub.`, tone: 'success' });
    } catch (err) {
      // S2: mesmo vocabulário do publish de conteúdo (`describePublishError`) — a
      // mensagem amigável + os `details` (ex.: `bypassUrl` de push protection) vão ao outcome.
      const info = toPublishErrorInfo(err);
      const message = info?.message ?? 'Não foi possível publicar as categorias.';
      setOutcome({ tone: 'error', message, details: info?.details });
      notify({ message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  if (!canManage) return null;

  return (
    <section
      data-testid="webmaster-categories-panel"
      aria-busy={busy}
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
          <Layers className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-lg font-semibold text-[var(--ink)]">
            Categorias do Atlas
          </h3>
          <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
            Edite os metadados das categorias do acervo. O portal recusa publicar se um slug ainda
            referenciado por conteúdos for removido. Publicar abre um Pull Request no repositório do
            site.
          </p>
        </div>
      </div>

      {phase === 'loading' && (
        <p role="status" className="mt-4 flex items-center gap-2 text-sm text-[var(--ink-muted)]">
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          Carregando as categorias…
        </p>
      )}

      {phase === 'error' && (
        <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-950">
          <span>{loadError}</span>
          <button type="button" onClick={() => void load()} className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium">
            Tentar de novo
          </button>
        </div>
      )}

      {phase === 'ready' && (
        <div className="mt-4 space-y-4">
          {actionError && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-950">
              {actionError}
            </p>
          )}
          {summaryItems.length > 0 && (
            <ValidationSummary title="Revisar as categorias antes de publicar" items={summaryItems} testId="categories-validation-summary" />
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            {/* -------- Editor -------- */}
            <ul className="space-y-3" data-testid="categories-editor">
              {active.map((category) => (
                <li key={category.id}>
                  <CategoryEditor
                    category={category}
                    busy={busy}
                    confirmingDeleteId={whenActiveTab(tabActive, confirmDeleteId)}
                    onRequestDelete={setConfirmDeleteId}
                    onCancelDelete={() => setConfirmDeleteId(null)}
                    onDelete={() => void handleDelete(category.id)}
                    onUpdate={(patch) =>
                      void run(() => cmsApi.updateCategory(category.id, patch), 'Categoria atualizada.')
                    }
                  />
                </li>
              ))}
            </ul>

            {/* -------- Pré-visualização -------- */}
            <div>
              <h4 className="mb-2 font-display text-sm font-semibold text-[var(--ink)]">Pré-visualização</h4>
              <div
                data-testid="categories-preview"
                className="grid gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-3 sm:grid-cols-2"
              >
                {preview.map((meta) => (
                  <article
                    key={meta.slug}
                    className="rounded-sm border border-[color:var(--color-border-strong)] bg-[color:var(--color-bg-elevated)] p-3"
                  >
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent)]">
                      {meta.number}
                    </p>
                    <h5 className="mt-1 font-display text-sm font-semibold text-[var(--ink)]">{meta.title}</h5>
                    <p className="mt-1 text-xs text-[var(--ink-secondary)]">{meta.description}</p>
                    <p className="mt-1.5 font-mono text-[10px] text-[var(--ink-muted)]">
                      token: {meta.token} · {meta.shortTitle}
                    </p>
                  </article>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-hairline)] pt-4">
            <button
              type="button"
              data-testid="categories-publish"
              disabled={busy || issues.length > 0}
              onClick={() => void handlePublish()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--on-accent)] disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <GitPullRequest className="h-3.5 w-3.5" aria-hidden="true" />}
              Publicar via PR
            </button>
            <span className="text-xs text-[var(--ink-muted)]">
              {issues.length === 0 ? 'Sem pendências — pronto para publicar.' : `${issues.length} pendência(s) impedem a publicação.`}
            </span>
          </div>

          {outcome && (
            <div
              role="status"
              data-testid="categories-publish-outcome"
              className={`rounded-xl border px-4 py-3 text-sm ${outcome.tone === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-950' : 'border-red-200 bg-red-50 text-red-950'}`}
            >
              <span>{outcome.message}</span>
              {outcome.prUrl && (
                <a href={outcome.prUrl} target="_blank" rel="noopener noreferrer" className="ml-2 font-semibold underline">
                  Ver Pull Request
                </a>
              )}
              <PublishOutcomeDetails
                details={outcome.details}
                testId="categories-publish-outcome-details"
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** Editor de uma categoria: título, subtítulo, número, token e descrição. */
function CategoryEditor({
  category,
  busy,
  confirmingDeleteId,
  onRequestDelete,
  onCancelDelete,
  onDelete,
  onUpdate,
}: {
  category: CategoryDto;
  busy: boolean;
  confirmingDeleteId: string | null;
  onRequestDelete: (id: string) => void;
  onCancelDelete: () => void;
  onDelete: () => void;
  onUpdate: (patch: {
    title?: string;
    shortTitle?: string;
    code?: string;
    cssToken?: string;
    description?: string;
  }) => void;
}) {
  const [title, setTitle] = useState(category.title);
  const [shortTitle, setShortTitle] = useState(category.shortTitle);
  const [code, setCode] = useState(category.code);
  const [token, setToken] = useState(category.cssToken);
  const [description, setDescription] = useState(category.description);
  useEffect(() => {
    setTitle(category.title);
    setShortTitle(category.shortTitle);
    setCode(category.code);
    setToken(category.cssToken);
    setDescription(category.description);
  }, [category.title, category.shortTitle, category.code, category.cssToken, category.description]);

  return (
    <div data-testid={`category-${category.slug}`} className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] p-3">
      <div className="flex flex-wrap items-end gap-2">
        <FormField id={`category-${category.id}-code`} label="Número" className="w-20">
          <input
            id={`category-${category.id}-code`}
            value={code}
            disabled={busy}
            onChange={(e) => setCode(e.target.value)}
            onBlur={() => code !== category.code && onUpdate({ code })}
            className="cms-input"
          />
        </FormField>
        <FormField id={`category-${category.id}-title`} label="Título" className="min-w-[150px] flex-1">
          <input
            id={`category-${category.id}-title`}
            value={title}
            disabled={busy}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title !== category.title && onUpdate({ title })}
            className="cms-input"
          />
        </FormField>
        <FormField id={`category-${category.id}-short`} label="Título curto" className="min-w-[120px] flex-1">
          <input
            id={`category-${category.id}-short`}
            value={shortTitle}
            disabled={busy}
            onChange={(e) => setShortTitle(e.target.value)}
            onBlur={() => shortTitle !== category.shortTitle && onUpdate({ shortTitle })}
            className="cms-input"
          />
        </FormField>
        <div className="ml-auto flex items-center gap-1">
          {confirmingDeleteId === category.id ? (
            <InlineConfirm
              message="Arquivar a categoria?"
              disabled={busy}
              onConfirm={onDelete}
              onCancel={onCancelDelete}
              testId={`category-confirm-${category.id}`}
            />
          ) : (
            <button
              type="button"
              aria-label={`Arquivar categoria ${category.title}`}
              title={`Arquivar categoria ${category.title}`}
              disabled={busy}
              onClick={() => onRequestDelete(category.id)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <FormField id={`category-${category.id}-token`} label="Token de cor" className="mt-2">
        <select
          id={`category-${category.id}-token`}
          value={token}
          disabled={busy}
          onChange={(e) => {
            setToken(e.target.value);
            onUpdate({ cssToken: e.target.value });
          }}
          className="cms-input"
        >
          {CATEGORY_TOKENS.map((value) => (
            <option key={value} value={value}>
              {CATEGORY_TOKEN_LABELS[value] ?? value}
            </option>
          ))}
        </select>
      </FormField>

      <FormField id={`category-${category.id}-description`} label="Descrição" className="mt-2">
        <textarea
          id={`category-${category.id}-description`}
          value={description}
          disabled={busy}
          rows={2}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={() => description !== category.description && onUpdate({ description })}
          className="cms-input"
        />
      </FormField>
    </div>
  );
}
