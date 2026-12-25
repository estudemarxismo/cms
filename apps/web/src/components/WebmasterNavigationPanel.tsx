import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, GitPullRequest, Link2, Loader2, Plus, Trash2 } from 'lucide-react';
import { ApiError, cmsApi, toPublishErrorInfo } from '../lib/api.js';
import {
  buildPreviewTree,
  validatePreviewTree,
  HEADER_MENU_CODE,
  type NavigationItemDto,
  type NavigationItemKind,
  type NavigationMenuDto,
} from '../lib/navigation-editor.js';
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
 * Editor de **Cabeçalho/Menus** da Área do Webmaster (issue #12 / Fase 3.1).
 *
 * Edita os itens do menu `header_main` (`navigation_items`) com CRUD imediato
 * (endpoints do #51), valida os links internos contra o registro de rotas do
 * portal e oferece **pré-visualização** do cabeçalho (desktop/mobile) antes de
 * **publicar via Pull Request** (gera `src/data/navigation.ts` no repo `site`).
 *
 * @param props.canManage Quando falso (default, fail-closed), o painel não é renderizado (RBAC defensivo na UI).
 * @param props.isActive Quando falso (aba oculta no keep-alive), fecha as confirmações
 *   pendentes para o `InlineConfirm` não capturar `Esc` fora da aba ativa (UX U2).
 * @returns O painel do editor de navegação, ou `null` sem permissão.
 */
export function WebmasterNavigationPanel({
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
  const [menu, setMenu] = useState<NavigationMenuDto | null>(null);
  const [items, setItems] = useState<NavigationItemDto[]>([]);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [outcome, setOutcome] = useState<PublishOutcome | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setPhase('loading');
    setLoadError(null);
    try {
      const { menus } = await cmsApi.listNavigationMenus();
      const header = menus.find((m) => m.code === HEADER_MENU_CODE) ?? menus[0] ?? null;
      setMenu(header);
      setItems(header ? (await cmsApi.listNavigationItems(header.id)).items : []);
      setPhase('ready');
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Falha ao carregar o cabeçalho.');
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

  const tree = useMemo(() => buildPreviewTree(items), [items]);
  const issues = useMemo(() => validatePreviewTree(tree), [tree]);
  const summaryItems: ValidationSummaryItem[] = issues.map((issue, index) => ({
    fieldKey: issue.path,
    fieldId: `nav-issue-${index}`,
    label: 'Cabeçalho',
    message: issue.message,
  }));

  const topLevel = useMemo(
    () => items.filter((i) => !i.parentId && i.itemKind !== 'cta').sort((a, b) => a.position - b.position),
    [items],
  );
  const cta = useMemo(
    () => items.find((i) => i.itemKind === 'cta' && !i.parentId) ?? null,
    [items],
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

  async function handleAdd(kind: NavigationItemKind, parentId: string | null = null) {
    if (!menu) return;
    const siblingCount = items.filter((i) => i.parentId === parentId).length;
    const defaults: Record<NavigationItemKind, { label: string; href: string }> = {
      link: { label: 'Novo item', href: '/' },
      group: { label: 'Novo grupo', href: '/textos/' },
      cta: { label: 'Comece aqui', href: '/trilhas/' },
    };
    const d = defaults[kind];
    await run(
      () =>
        cmsApi.createNavigationItem({
          menuId: menu.id,
          parentId,
          itemKind: kind,
          label: d.label,
          href: d.href,
          position: siblingCount,
        }),
      kind === 'cta' ? 'CTA adicionado.' : 'Item adicionado.',
    );
  }

  async function handleFieldChange(id: string, patch: { label?: string; href?: string }) {
    await run(() => cmsApi.updateNavigationItem(id, patch), 'Cabeçalho atualizado.');
  }

  async function handleToggleVisible(item: NavigationItemDto) {
    await run(
      () => cmsApi.updateNavigationItem(item.id, { isVisible: !item.isVisible }),
      item.isVisible ? 'Item ocultado.' : 'Item exibido.',
    );
  }

  async function handleDelete(id: string) {
    setConfirmDeleteId(null);
    await run(() => cmsApi.deleteNavigationItem(id), 'Item removido do cabeçalho.');
  }

  /** Reordena os irmãos de um item (mesmo pai) trocando-o com o vizinho. */
  async function handleMove(item: NavigationItemDto, dir: -1 | 1) {
    const siblings = items
      .filter((i) => i.parentId === item.parentId && i.itemKind !== 'cta')
      .sort((a, b) => a.position - b.position);
    const index = siblings.findIndex((s) => s.id === item.id);
    const target = siblings[index + dir];
    if (!target) return;
    const reordered = [...siblings];
    reordered.splice(index, 1);
    reordered.splice(index + dir, 0, item);
    await run(
      () =>
        Promise.all(reordered.map((s, position) => cmsApi.updateNavigationItem(s.id, { position }))),
      'Ordem atualizada.',
    );
  }

  async function handlePublish() {
    if (!menu) return;
    if (issues.length > 0) {
      setOutcome({ tone: 'error', message: 'Corrija os problemas do cabeçalho antes de publicar.' });
      return;
    }
    setBusy(true);
    setOutcome(null);
    try {
      const res = await cmsApi.publishNavigation(menu.code);
      setOutcome({
        tone: 'success',
        message: `Pull Request #${res.pr.number} aberto para o cabeçalho.`,
        prUrl: res.pr.url,
      });
      notify({ message: `PR #${res.pr.number} aberto no GitHub.`, tone: 'success' });
    } catch (err) {
      // S2: mesmo vocabulário do publish de conteúdo (`describePublishError`) — a
      // mensagem amigável + os `details` (ex.: `bypassUrl` de push protection) vão ao outcome.
      const info = toPublishErrorInfo(err);
      setOutcome({
        tone: 'error',
        message: info?.message ?? 'Não foi possível publicar o cabeçalho.',
        details: info?.details,
      });
      notify({ message: info?.message ?? 'Falha ao publicar.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  if (!canManage) return null;

  return (
    <section
      data-testid="webmaster-navigation-panel"
      aria-busy={busy}
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
          <Link2 className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-lg font-semibold text-[var(--ink)]">Cabeçalho e menus</h3>
          <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
            Edite os itens do cabeçalho, submenus e o CTA. As alterações são salvas imediatamente;
            publicar abre um Pull Request no repositório do site.
          </p>
        </div>
      </div>

      {phase === 'loading' && !menu && (
        <p role="status" className="mt-4 flex items-center gap-2 text-sm text-[var(--ink-muted)]">
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          Carregando o cabeçalho…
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

      {menu && (
        <div className="mt-4 space-y-4">
          {actionError && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-950">
              {actionError}
            </p>
          )}
          {summaryItems.length > 0 && (
            <ValidationSummary title="Revisar o cabeçalho antes de publicar" items={summaryItems} testId="nav-validation-summary" />
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            {/* -------- Editor -------- */}
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="nav-add-item"
                  disabled={busy}
                  onClick={() => void handleAdd('group')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Item de menu
                </button>
                <button
                  type="button"
                  data-testid="nav-add-cta"
                  disabled={busy || Boolean(cta)}
                  onClick={() => void handleAdd('cta')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> CTA
                </button>
              </div>

              <ul className="space-y-2" data-testid="nav-items">
                {topLevel.map((item, index) => (
                  <li key={item.id}>
                    <NavigationItemEditor
                      item={item}
                      busy={busy}
                      canMoveUp={index > 0}
                      canMoveDown={index < topLevel.length - 1}
                      childCount={items.filter((i) => i.parentId === item.id).length}
                      confirmingDelete={whenActiveTab(tabActive, confirmDeleteId) === item.id}
                      onRequestDelete={() => setConfirmDeleteId(item.id)}
                      onCancelDelete={() => setConfirmDeleteId(null)}
                      onConfirmDelete={() => void handleDelete(item.id)}
                      onFieldChange={(patch) => void handleFieldChange(item.id, patch)}
                      onMove={(dir) => void handleMove(item, dir)}
                      onToggleVisible={() => void handleToggleVisible(item)}
                      onAddChild={() => void handleAdd('link', item.id)}
                    />
                    {items.filter((i) => i.parentId === item.id).length > 0 && (
                      <ul className="mt-2 ml-4 space-y-2 border-l border-[var(--border-hairline)] pl-3" data-testid={`nav-children-${item.id}`}>
                        {items
                          .filter((i) => i.parentId === item.id)
                          .sort((a, b) => a.position - b.position)
                          .map((child) => (
                            <li key={child.id}>
                              <NavigationItemEditor
                                item={child}
                                busy={busy}
                                compact
                                confirmingDelete={whenActiveTab(tabActive, confirmDeleteId) === child.id}
                                onRequestDelete={() => setConfirmDeleteId(child.id)}
                                onCancelDelete={() => setConfirmDeleteId(null)}
                                onConfirmDelete={() => void handleDelete(child.id)}
                                onFieldChange={(patch) => void handleFieldChange(child.id, patch)}
                                onToggleVisible={() => void handleToggleVisible(child)}
                              />
                            </li>
                          ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>

              {cta && (
                <div className="mt-3" data-testid="nav-cta-editor">
                  <NavigationItemEditor
                    item={cta}
                    busy={busy}
                    cta
                    confirmingDelete={whenActiveTab(tabActive, confirmDeleteId) === cta.id}
                    onRequestDelete={() => setConfirmDeleteId(cta.id)}
                    onCancelDelete={() => setConfirmDeleteId(null)}
                    onConfirmDelete={() => void handleDelete(cta.id)}
                    onFieldChange={(patch) => void handleFieldChange(cta.id, patch)}
                    onToggleVisible={() => void handleToggleVisible(cta)}
                  />
                </div>
              )}
            </div>

            {/* -------- Pré-visualização -------- */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h4 className="font-display text-sm font-semibold text-[var(--ink)]">Pré-visualização</h4>
                <div role="group" aria-label="Dispositivo de pré-visualização" className="inline-flex rounded-lg border border-[var(--border-hairline)] p-0.5">
                  {(['desktop', 'mobile'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={device === d}
                      onClick={() => setDevice(d)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium ${device === d ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--ink-secondary)]'}`}
                    >
                      {d === 'desktop' ? 'Desktop' : 'Mobile'}
                    </button>
                  ))}
                </div>
              </div>
              <HeaderPreview device={device} tree={tree} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-hairline)] pt-4">
            <button
              type="button"
              data-testid="nav-publish"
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
              data-testid="nav-publish-outcome"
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
                testId="nav-publish-outcome-details"
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** Linha do editor de um item (rótulo, destino, ações de ordem/visibilidade/remoção). */
function NavigationItemEditor({
  item,
  busy,
  compact = false,
  cta = false,
  canMoveUp = false,
  canMoveDown = false,
  childCount = 0,
  confirmingDelete,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
  onFieldChange,
  onMove,
  onToggleVisible,
  onAddChild,
}: {
  item: NavigationItemDto;
  busy: boolean;
  compact?: boolean;
  cta?: boolean;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
  childCount?: number;
  confirmingDelete: boolean;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  onFieldChange: (patch: { label?: string; href?: string }) => void;
  onMove?: (dir: -1 | 1) => void;
  onToggleVisible: () => void;
  onAddChild?: () => void;
}) {
  const [label, setLabel] = useState(item.label);
  const [href, setHref] = useState(item.href ?? '');
  useEffect(() => {
    setLabel(item.label);
    setHref(item.href ?? '');
  }, [item.label, item.href]);

  const fieldId = `nav-${item.id}`;
  return (
    <div
      data-testid={`nav-item-${item.id}`}
      className={`rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] p-3 ${cta ? 'ring-1 ring-[var(--accent)]' : ''}`}
    >
      <div className="flex flex-wrap items-end gap-2">
        <FormField id={`${fieldId}-label`} label="Rótulo" className="min-w-[140px] flex-1">
          <input
            id={`${fieldId}-label`}
            value={label}
            disabled={busy}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={() => label !== item.label && onFieldChange({ label })}
            className="cms-input"
          />
        </FormField>
        <FormField id={`${fieldId}-href`} label="Destino" className="min-w-[140px] flex-1">
          <input
            id={`${fieldId}-href`}
            value={href}
            disabled={busy}
            placeholder="/rota/ ou https://…"
            onChange={(e) => setHref(e.target.value)}
            onBlur={() => href !== (item.href ?? '') && onFieldChange({ href })}
            className="cms-input"
          />
        </FormField>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
          {cta ? 'cta' : item.itemKind}
        </span>
        {!item.isVisible && <span className="text-[11px] font-medium text-amber-700">oculto</span>}
        <div className="ml-auto flex items-center gap-1">
          {onMove && !compact && (
            <>
              <IconButton label={`Mover ${item.label} para cima`} disabled={busy || !canMoveUp} onClick={() => onMove(-1)}>
                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
              </IconButton>
              <IconButton label={`Mover ${item.label} para baixo`} disabled={busy || !canMoveDown} onClick={() => onMove(1)}>
                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
              </IconButton>
            </>
          )}
          {onAddChild && !cta && (
            <button
              type="button"
              disabled={busy || childCount > 0}
              onClick={onAddChild}
              className="rounded-lg border border-[var(--border-hairline)] px-2 py-1 text-[11px] font-medium text-[var(--ink-secondary)] disabled:opacity-50"
            >
              + Submenu
            </button>
          )}
          <IconButton label={item.isVisible ? `Ocultar ${item.label}` : `Exibir ${item.label}`} disabled={busy} onClick={onToggleVisible}>
            {item.isVisible ? <Eye className="h-3.5 w-3.5" aria-hidden="true" /> : <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}
          </IconButton>
          {confirmingDelete ? (
            <InlineConfirm
              message="Remover?"
              disabled={busy}
              onConfirm={onConfirmDelete}
              onCancel={onCancelDelete}
              testId={`nav-confirm-${item.id}`}
            />
          ) : (
            <IconButton label={`Remover ${item.label}`} disabled={busy} onClick={onRequestDelete}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </IconButton>
          )}
        </div>
      </div>
    </div>
  );
}

/** Botão de ícone acessível (usado nas ações do item). */
function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
    >
      {children}
    </button>
  );
}

/** Pré-visualização estática do cabeçalho (desktop/mobile) a partir da árvore. */
function HeaderPreview({
  device,
  tree,
}: {
  device: 'desktop' | 'mobile';
  tree: ReturnType<typeof buildPreviewTree>;
}) {
  return (
    <div
      data-testid="nav-header-preview"
      data-device={device}
      className={`rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-3 ${device === 'mobile' ? 'mx-auto max-w-[320px]' : ''}`}
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
        <span className="font-display text-sm font-semibold text-[var(--ink)]">Estude Marxismo</span>
        {device === 'desktop' ? (
          <nav aria-label="Pré-visualização do cabeçalho (desktop)" className="flex items-center gap-3">
            {tree.items.map((item) => (
              <span key={item.id} className="text-xs text-[var(--color-ink-secondary,#4b5563)]">
                {item.label}
                {item.children.length > 0 && <span className="ml-0.5 text-[0.7em]">▼</span>}
              </span>
            ))}
            {tree.cta && (
              <span className="rounded-md bg-[var(--accent)] px-3 py-1 text-xs font-semibold text-[var(--on-accent)]">
                {tree.cta.label}
              </span>
            )}
          </nav>
        ) : (
          <span className="rounded-md border border-[var(--border-hairline)] px-2 py-1 text-xs">Menu</span>
        )}
      </div>
      {device === 'mobile' && (
        <ul aria-label="Pré-visualização do cabeçalho (mobile)" className="mt-3 space-y-1">
          {[...tree.items, ...(tree.cta ? [tree.cta] : [])].map((item) => (
            <li key={item.id} className="px-2 py-1 text-sm text-[var(--ink)]">
              {item.label}
              {item.children.length > 0 && (
                <ul className="ml-3 mt-1 space-y-1 border-l border-[var(--border-hairline)] pl-2">
                  {item.children.map((child) => (
                    <li key={child.id} className="text-xs text-[var(--ink-secondary)]">{child.label}</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
