import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  GitPullRequest,
  PanelBottom,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { ApiError, cmsApi, toPublishErrorInfo } from '../lib/api.js';
import type { NavigationItemDto, NavigationMenuDto } from '../lib/navigation-editor.js';
import {
  buildFooterPreview,
  settingsToTexts,
  validateFooterPreview,
  DEFAULT_FOOTER_TEXTS,
  FOOTER_LICENSE_LINKS,
  FOOTER_MENU_CODE,
  FOOTER_SETTING_GROUPS,
  FOOTER_SETTING_KEYS,
  type FooterIssue,
  type FooterTexts,
  type SiteSettingDto,
} from '../lib/footer-editor.js';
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

/** Rótulos PT-BR dos textos editáveis do rodapé (na ordem de exibição). */
const TEXT_FIELDS: { field: keyof FooterTexts; label: string; hint: string; textarea?: boolean }[] = [
  {
    field: 'institutional',
    label: 'Texto institucional (sob o logo)',
    hint: 'Chave brand.tagline. Aparece abaixo do logo, na 1ª coluna do rodapé.',
    textarea: true,
  },
  {
    field: 'copyrightLead',
    label: 'Texto antes do link do acervo',
    hint: 'Vem depois do ano: "© 2026 ⟨texto⟩ Marxists Internet Archive…".',
  },
  {
    field: 'copyrightMiddle',
    label: 'Texto entre os links de licença',
    hint: 'Ex.: "sob licença" (entre o arquivo e o CC BY-SA 4.0).',
  },
  { field: 'archiveLabel', label: 'Rótulo do link do acervo', hint: 'Ex.: "Marxists Internet Archive".' },
  { field: 'licenseLabel', label: 'Rótulo do link da licença', hint: 'Ex.: "CC BY-SA 4.0".' },
  {
    field: 'privacyNotice',
    label: 'Aviso de privacidade (barra inferior)',
    hint: 'Chave footer.privacy_notice. Texto do aviso de cookies/rastreamento.',
  },
  { field: 'contributeLabel', label: 'Rótulo do link de contribuição', hint: 'Abre as issues do GitHub.' },
];

/**
 * Editor de **Rodapé** da Área do Webmaster (issue #13 / Fase 3.2).
 *
 * Edita as colunas do menu `footer_columns` (`navigation_items`, CRUD do #51),
 * os textos institucionais/licença/avisos (`site_settings`), valida links e
 * textos (mesmas regras do serializador do backend), mostra o rodapé em
 * **pré-visualização ao vivo** e **publica via Pull Request** (gera
 * `src/data/footer.ts` no repo `site`).
 *
 * @param props.canManage Quando falso (default, fail-closed), o painel não é renderizado (RBAC defensivo na UI).
 * @param props.isActive Quando falso (aba oculta no keep-alive), fecha as confirmações
 *   pendentes para o `InlineConfirm` não capturar `Esc` fora da aba ativa (UX U2).
 * @returns O painel do editor de rodapé, ou `null` sem permissão.
 */
export function WebmasterFooterPanel({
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
  const [texts, setTexts] = useState<FooterTexts>({ ...DEFAULT_FOOTER_TEXTS });
  const [savedTexts, setSavedTexts] = useState<FooterTexts>({ ...DEFAULT_FOOTER_TEXTS });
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
      const footer = menus.find((m) => m.code === FOOTER_MENU_CODE) ?? null;
      setMenu(footer);
      setItems(footer ? (await cmsApi.listNavigationItems(footer.id)).items : []);

      const [footerLegal, brand] = await Promise.all([
        cmsApi.listSiteSettings('footer_legal'),
        cmsApi.listSiteSettings('brand'),
      ]);
      const loaded = settingsToTexts([...footerLegal.settings, ...brand.settings] as SiteSettingDto[]);
      setTexts(loaded);
      setSavedTexts(loaded);
      setPhase('ready');
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Falha ao carregar o rodapé.');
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

  const preview = useMemo(() => buildFooterPreview(items, texts), [items, texts]);
  const issues = useMemo(() => validateFooterPreview(preview), [preview]);
  const summaryItems: ValidationSummaryItem[] = issues.map((issue: FooterIssue, index: number) => ({
    fieldKey: issue.path,
    fieldId: `footer-issue-${index}`,
    label: 'Rodapé',
    message: issue.message,
  }));

  const groups = useMemo(
    () => items.filter((i) => !i.parentId).sort((a, b) => a.position - b.position),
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

  async function handleAddGroup() {
    if (!menu) return;
    await run(
      () =>
        cmsApi.createNavigationItem({
          menuId: menu.id,
          itemKind: 'group',
          label: 'Nova coluna',
          position: groups.length,
        }),
      'Coluna adicionada.',
    );
  }

  async function handleAddLink(groupId: string) {
    if (!menu) return;
    const siblings = items.filter((i) => i.parentId === groupId).length;
    await run(
      () =>
        cmsApi.createNavigationItem({
          menuId: menu.id,
          parentId: groupId,
          itemKind: 'link',
          label: 'Novo link',
          href: '/',
          position: siblings,
        }),
      'Link adicionado.',
    );
  }

  async function handleDeleteItem(id: string, childIds: string[] = []) {
    setConfirmDeleteId(null);
    await run(
      () => Promise.all([...childIds, id].map((target) => cmsApi.deleteNavigationItem(target))),
      'Item removido do rodapé.',
    );
  }

  /** Reordena irmãos (mesmo pai) trocando o item com o vizinho. */
  async function handleMove(item: NavigationItemDto, dir: -1 | 1) {
    const siblings = items
      .filter((i) => i.parentId === item.parentId)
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

  async function handleTextSave(field: keyof FooterTexts) {
    const value = texts[field];
    if (value === savedTexts[field]) return;
    setBusy(true);
    setActionError(null);
    try {
      await cmsApi.upsertSiteSetting(FOOTER_SETTING_KEYS[field], {
        groupCode: FOOTER_SETTING_GROUPS[field],
        valueType: 'text',
        valueText: value,
        description: `Rodapé — ${field} (Issue #13).`,
      });
      setSavedTexts((prev) => ({ ...prev, [field]: value }));
      notify({ message: 'Texto do rodapé salvo.', tone: 'success' });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Não foi possível salvar o texto.';
      setActionError(msg);
      notify({ message: msg, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function handlePublish() {
    if (issues.length > 0) {
      setOutcome({ tone: 'error', message: 'Corrija os problemas do rodapé antes de publicar.' });
      return;
    }
    setBusy(true);
    setOutcome(null);
    try {
      const res = await cmsApi.publishFooter();
      setOutcome({
        tone: 'success',
        message: `Pull Request #${res.pr.number} aberto para o rodapé.`,
        prUrl: res.pr.url,
      });
      notify({ message: `PR #${res.pr.number} aberto no GitHub.`, tone: 'success' });
    } catch (err) {
      // S2: mesmo vocabulário do publish de conteúdo (`describePublishError`) — a
      // mensagem amigável + os `details` (ex.: `bypassUrl` de push protection) vão ao outcome.
      const info = toPublishErrorInfo(err);
      setOutcome({
        tone: 'error',
        message: info?.message ?? 'Não foi possível publicar o rodapé.',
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
      data-testid="webmaster-footer-panel"
      aria-busy={busy}
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
          <PanelBottom className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-lg font-semibold text-[var(--ink)]">Rodapé</h3>
          <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
            Edite as colunas, os links e os textos institucionais do rodapé. As alterações são
            salvas imediatamente; publicar abre um Pull Request no repositório do site.
          </p>
        </div>
      </div>

      {phase === 'loading' && !menu && (
        <p role="status" className="mt-4 flex items-center gap-2 text-sm text-[var(--ink-muted)]">
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          Carregando o rodapé…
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

      {phase === 'ready' && !menu && (
        <p role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          O menu de rodapé (<code>{FOOTER_MENU_CODE}</code>) não existe neste banco. Rode as
          migrações ou peça ao suporte para semear o menu.
        </p>
      )}

      {menu && (
        <div className="mt-4 space-y-4">
          {actionError && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-950">
              {actionError}
            </p>
          )}
          {summaryItems.length > 0 && (
            <ValidationSummary title="Revisar o rodapé antes de publicar" items={summaryItems} testId="footer-validation-summary" />
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            {/* -------- Editor -------- */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="footer-add-group"
                  disabled={busy}
                  onClick={() => void handleAddGroup()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Coluna
                </button>
              </div>

              <ul className="space-y-3" data-testid="footer-groups">
                {groups.map((group, groupIndex) => {
                  const children = items
                    .filter((i) => i.parentId === group.id)
                    .sort((a, b) => a.position - b.position);
                  return (
                    <li key={group.id} data-testid={`footer-group-${group.id}`}>
                      <FooterGroupEditor
                        group={group}
                        links={children}
                        busy={busy}
                        canMoveUp={groupIndex > 0}
                        canMoveDown={groupIndex < groups.length - 1}
                        confirmingDeleteId={whenActiveTab(tabActive, confirmDeleteId)}
                        onRequestDelete={setConfirmDeleteId}
                        onCancelDelete={() => setConfirmDeleteId(null)}
                        onDeleteGroup={() => void handleDeleteItem(group.id, children.map((c) => c.id))}
                        onDeleteLink={(id) => void handleDeleteItem(id)}
                        onMoveGroup={(dir) => void handleMove(group, dir)}
                        onMoveLink={(link, dir) => void handleMove(link, dir)}
                        onAddLink={() => void handleAddLink(group.id)}
                        onUpdate={(id, patch) =>
                          void run(() => cmsApi.updateNavigationItem(id, patch), 'Rodapé atualizado.')
                        }
                      />
                    </li>
                  );
                })}
              </ul>

              <fieldset className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] p-3">
                <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                  Textos do rodapé
                </legend>
                <div className="mt-1 space-y-3">
                  {TEXT_FIELDS.map((entry) => (
                    <FormField key={entry.field} id={`footer-text-${entry.field}`} label={entry.label} hint={entry.hint}>
                      {entry.textarea ? (
                        <textarea
                          id={`footer-text-${entry.field}`}
                          data-testid={`footer-text-${entry.field}`}
                          value={texts[entry.field]}
                          disabled={busy}
                          rows={2}
                          onChange={(e) => setTexts((prev) => ({ ...prev, [entry.field]: e.target.value }))}
                          onBlur={() => void handleTextSave(entry.field)}
                          className="cms-input"
                        />
                      ) : (
                        <input
                          id={`footer-text-${entry.field}`}
                          data-testid={`footer-text-${entry.field}`}
                          value={texts[entry.field]}
                          disabled={busy}
                          onChange={(e) => setTexts((prev) => ({ ...prev, [entry.field]: e.target.value }))}
                          onBlur={() => void handleTextSave(entry.field)}
                          className="cms-input"
                        />
                      )}
                    </FormField>
                  ))}
                </div>
              </fieldset>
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
              <FooterPreviewView device={device} preview={preview} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-hairline)] pt-4">
            <button
              type="button"
              data-testid="footer-publish"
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
              data-testid="footer-publish-outcome"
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
                testId="footer-publish-outcome-details"
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** Editor de uma coluna: título + links (rótulo/destino, ordem, remoção). */
function FooterGroupEditor({
  group,
  links,
  busy,
  canMoveUp,
  canMoveDown,
  confirmingDeleteId,
  onRequestDelete,
  onCancelDelete,
  onDeleteGroup,
  onDeleteLink,
  onMoveGroup,
  onMoveLink,
  onAddLink,
  onUpdate,
}: {
  group: NavigationItemDto;
  links: NavigationItemDto[];
  busy: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  confirmingDeleteId: string | null;
  onRequestDelete: (id: string) => void;
  onCancelDelete: () => void;
  onDeleteGroup: () => void;
  onDeleteLink: (id: string) => void;
  onMoveGroup: (dir: -1 | 1) => void;
  onMoveLink: (link: NavigationItemDto, dir: -1 | 1) => void;
  onAddLink: () => void;
  onUpdate: (id: string, patch: { label?: string; href?: string }) => void;
}) {
  const [title, setTitle] = useState(group.label);
  useEffect(() => setTitle(group.label), [group.label]);

  return (
    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] p-3">
      <div className="flex flex-wrap items-end gap-2">
        <FormField id={`footer-group-${group.id}-title`} label="Título da coluna" className="min-w-[140px] flex-1">
          <input
            id={`footer-group-${group.id}-title`}
            value={title}
            disabled={busy}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title !== group.label && onUpdate(group.id, { label: title })}
            className="cms-input"
          />
        </FormField>
        <div className="ml-auto flex items-center gap-1">
          <IconButton label={`Mover ${group.label} para cima`} disabled={busy || !canMoveUp} onClick={() => onMoveGroup(-1)}>
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          </IconButton>
          <IconButton label={`Mover ${group.label} para baixo`} disabled={busy || !canMoveDown} onClick={() => onMoveGroup(1)}>
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          </IconButton>
          {confirmingDeleteId === `group:${group.id}` ? (
            <InlineConfirm
              message="Remover a coluna e seus links?"
              disabled={busy}
              onConfirm={onDeleteGroup}
              onCancel={onCancelDelete}
              testId={`footer-confirm-${group.id}`}
            />
          ) : (
            <IconButton label={`Remover coluna ${group.label}`} disabled={busy} onClick={() => onRequestDelete(`group:${group.id}`)}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </IconButton>
          )}
        </div>
      </div>

      <ul className="mt-2 space-y-2" data-testid={`footer-links-${group.id}`}>
        {links.map((link, index) => (
          <li key={link.id}>
            <FooterLinkEditor
              link={link}
              busy={busy}
              canMoveUp={index > 0}
              canMoveDown={index < links.length - 1}
              confirmingDeleteId={confirmingDeleteId}
              onRequestDelete={onRequestDelete}
              onCancelDelete={onCancelDelete}
              onDelete={() => onDeleteLink(link.id)}
              onMove={(dir) => onMoveLink(link, dir)}
              onUpdate={(patch) => onUpdate(link.id, patch)}
            />
          </li>
        ))}
      </ul>

      <button
        type="button"
        disabled={busy}
        onClick={onAddLink}
        className="mt-2 inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2 py-1 text-[11px] font-medium text-[var(--ink-secondary)] disabled:opacity-50"
      >
        <Plus className="h-3 w-3" aria-hidden="true" /> Link
      </button>
    </div>
  );
}

/** Linha de edição de um link da coluna. */
function FooterLinkEditor({
  link,
  busy,
  canMoveUp,
  canMoveDown,
  confirmingDeleteId,
  onRequestDelete,
  onCancelDelete,
  onDelete,
  onMove,
  onUpdate,
}: {
  link: NavigationItemDto;
  busy: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  confirmingDeleteId: string | null;
  onRequestDelete: (id: string) => void;
  onCancelDelete: () => void;
  onDelete: () => void;
  onMove: (dir: -1 | 1) => void;
  onUpdate: (patch: { label?: string; href?: string }) => void;
}) {
  const [label, setLabel] = useState(link.label);
  const [href, setHref] = useState(link.href ?? '');
  useEffect(() => {
    setLabel(link.label);
    setHref(link.href ?? '');
  }, [link.label, link.href]);

  return (
    <div data-testid={`footer-link-${link.id}`} className="rounded-lg border border-[var(--border-hairline)] p-2">
      <div className="flex flex-wrap items-end gap-2">
        <FormField id={`footer-link-${link.id}-label`} label="Rótulo" className="min-w-[120px] flex-1">
          <input
            id={`footer-link-${link.id}-label`}
            value={label}
            disabled={busy}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={() => label !== link.label && onUpdate({ label })}
            className="cms-input"
          />
        </FormField>
        <FormField id={`footer-link-${link.id}-href`} label="Destino" className="min-w-[120px] flex-1">
          <input
            id={`footer-link-${link.id}-href`}
            value={href}
            disabled={busy}
            placeholder="/rota/ ou https://…"
            onChange={(e) => setHref(e.target.value)}
            onBlur={() => href !== (link.href ?? '') && onUpdate({ href })}
            className="cms-input"
          />
        </FormField>
        <div className="flex items-center gap-1">
          <IconButton label={`Mover ${link.label} para cima`} disabled={busy || !canMoveUp} onClick={() => onMove(-1)}>
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          </IconButton>
          <IconButton label={`Mover ${link.label} para baixo`} disabled={busy || !canMoveDown} onClick={() => onMove(1)}>
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          </IconButton>
          {confirmingDeleteId === link.id ? (
            <InlineConfirm
              message="Remover?"
              disabled={busy}
              onConfirm={onDelete}
              onCancel={onCancelDelete}
              testId={`footer-confirm-${link.id}`}
            />
          ) : (
            <IconButton label={`Remover ${link.label}`} disabled={busy} onClick={() => onRequestDelete(link.id)}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </IconButton>
          )}
        </div>
      </div>
    </div>
  );
}

/** Botão de ícone acessível (ações de ordem/remoção). */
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

/** Pré-visualização estática do rodapé (desktop/mobile) a partir da estrutura. */
function FooterPreviewView({
  device,
  preview,
}: {
  device: 'desktop' | 'mobile';
  preview: ReturnType<typeof buildFooterPreview>;
}) {
  return (
    <div
      data-testid="footer-preview"
      data-device={device}
      className={`rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-3 ${device === 'mobile' ? 'mx-auto max-w-[320px]' : ''}`}
    >
      <div className={`grid gap-4 ${device === 'desktop' ? 'grid-cols-[1.4fr_1fr_1fr]' : 'grid-cols-1'}`}>
        <div>
          <span className="font-display text-sm font-semibold text-[var(--ink)]">Estude Marxismo</span>
          <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]" data-testid="footer-preview-institutional">
            {preview.texts.institutional}
          </p>
        </div>
        {preview.groups.map((group) => (
          <nav key={group.id} aria-label={`Pré-visualização: ${group.title}`}>
            <h5 className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
              {group.title}
            </h5>
            <ul className="mt-2 space-y-1">
              {group.links.map((link) => (
                <li key={link.id} className="text-xs text-[var(--ink-secondary)]">
                  {link.label}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className={`mt-3 border-t border-[var(--border-hairline)] pt-2 text-[10px] text-[var(--ink-muted)] ${device === 'desktop' ? 'grid grid-cols-3 gap-2' : 'space-y-1'}`}>
        <p data-testid="footer-preview-copyright">
          © {new Date().getFullYear()} {preview.texts.copyrightLead}{' '}
          <span className="underline">{preview.texts.archiveLabel}</span> {preview.texts.copyrightMiddle}{' '}
          <span className="underline">{preview.texts.licenseLabel}</span>.
        </p>
        <p>{preview.texts.privacyNotice}</p>
        <p className="whitespace-nowrap">
          <span className="underline">{preview.texts.contributeLabel}</span>
        </p>
      </div>
      <p className="mt-2 text-[10px] text-[var(--ink-muted)]">v0.0.0-dev</p>
      <span className="sr-only">
        Links de licença fixos: {FOOTER_LICENSE_LINKS.archive} e {FOOTER_LICENSE_LINKS.license}.
      </span>
    </div>
  );
}
