import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  GitPullRequest,
  HelpCircle,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { ApiError, cmsApi, toPublishErrorInfo } from '../lib/api.js';
import {
  buildFaqPreview,
  validateFaqPreview,
  MAX_FAQ_GROUPS,
  type FaqGroupDto,
  type FaqIssue,
  type FaqItemDto,
} from '../lib/faq-editor.js';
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
 * Editor de **FAQ** da Área do Webmaster (issue #14 / Fase 3.3).
 *
 * Edita os grupos (`faq_groups`) e as perguntas (`faq_items`, CRUD do #51), com
 * reordenação por `position`, pré-visualização no formato do site, validação
 * espelhada (mesmas regras do serializador do backend) e **publicação via Pull
 * Request** (gera `src/data/faq.ts` no repo `site`).
 *
 * @param props.canManage Quando falso (default, fail-closed), o painel não é renderizado (RBAC defensivo na UI).
 * @param props.isActive Quando falso (aba oculta no keep-alive), fecha as confirmações
 *   pendentes para o `InlineConfirm` não capturar `Esc` fora da aba ativa (UX U2).
 * @returns O painel do editor de FAQ, ou `null` sem permissão.
 */
export function WebmasterFaqPanel({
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
  const [groups, setGroups] = useState<FaqGroupDto[]>([]);
  const [items, setItems] = useState<FaqItemDto[]>([]);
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
      const [{ groups: loadedGroups }, { items: loadedItems }] = await Promise.all([
        cmsApi.listFaqGroups(),
        cmsApi.listFaqItems(),
      ]);
      setGroups(loadedGroups ?? []);
      setItems(loadedItems ?? []);
      setPhase('ready');
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Falha ao carregar o FAQ.');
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

  const preview = useMemo(() => buildFaqPreview(groups, items), [groups, items]);
  const issues = useMemo(() => validateFaqPreview(preview), [preview]);
  const summaryItems: ValidationSummaryItem[] = issues.map((issue: FaqIssue, index: number) => ({
    fieldKey: issue.path,
    fieldId: `faq-issue-${index}`,
    label: 'FAQ',
    message: issue.message,
  }));

  const orderedGroups = useMemo(
    () => [...groups].sort((a, b) => a.position - b.position || a.slug.localeCompare(b.slug)),
    [groups],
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
    if (orderedGroups.length >= MAX_FAQ_GROUPS) return;
    await run(
      () =>
        cmsApi.createFaqGroup({
          slug: `grupo-${orderedGroups.length + 1}`,
          eyebrow: 'Novo grupo',
          title: 'Novo grupo de perguntas',
          position: orderedGroups.length,
        }),
      'Grupo adicionado.',
    );
  }

  async function handleAddItem(groupId: string) {
    const siblings = items.filter((i) => i.groupId === groupId).length;
    await run(
      () =>
        cmsApi.createFaqItem({
          groupId,
          question: 'Nova pergunta?',
          answer: 'Resposta.',
          position: siblings,
        }),
      'Pergunta adicionada.',
    );
  }

  async function handleDeleteGroup(id: string, childIds: string[]) {
    setConfirmDeleteId(null);
    if (childIds.length > 0) {
      await run(
        () =>
          Promise.all([
            ...childIds.map((childId) => cmsApi.deleteFaqItem(childId)),
            cmsApi.deleteFaqGroup(id),
          ]),
        'Grupo removido do FAQ.',
      );
      return;
    }
    await run(() => cmsApi.deleteFaqGroup(id), 'Grupo removido do FAQ.');
  }

  async function handleMoveGroup(group: FaqGroupDto, dir: -1 | 1) {
    const index = orderedGroups.findIndex((g) => g.id === group.id);
    const target = orderedGroups[index + dir];
    if (!target) return;
    const reordered = [...orderedGroups];
    reordered.splice(index, 1);
    reordered.splice(index + dir, 0, group);
    await run(
      () => Promise.all(reordered.map((g, position) => cmsApi.updateFaqGroup(g.id, { position }))),
      'Ordem dos grupos atualizada.',
    );
  }

  async function handleMoveItem(item: FaqItemDto, dir: -1 | 1) {
    const siblings = items
      .filter((i) => i.groupId === item.groupId)
      .sort((a, b) => a.position - b.position);
    const index = siblings.findIndex((s) => s.id === item.id);
    const target = siblings[index + dir];
    if (!target) return;
    const reordered = [...siblings];
    reordered.splice(index, 1);
    reordered.splice(index + dir, 0, item);
    await run(
      () => Promise.all(reordered.map((s, position) => cmsApi.updateFaqItem(s.id, { position }))),
      'Ordem das perguntas atualizada.',
    );
  }

  async function handlePublish() {
    if (issues.length > 0) {
      setOutcome({ tone: 'error', message: 'Corrija os problemas do FAQ antes de publicar.' });
      return;
    }
    setBusy(true);
    setOutcome(null);
    try {
      const res = await cmsApi.publishFaq();
      setOutcome({
        tone: 'success',
        message: `Pull Request #${res.pr.number} aberto para o FAQ.`,
        prUrl: res.pr.url,
      });
      notify({ message: `PR #${res.pr.number} aberto no GitHub.`, tone: 'success' });
    } catch (err) {
      // S2: mesmo vocabulário do publish de conteúdo (`describePublishError`) — a
      // mensagem amigável + os `details` (ex.: `bypassUrl` de push protection) vão ao outcome.
      const info = toPublishErrorInfo(err);
      setOutcome({
        tone: 'error',
        message: info?.message ?? 'Não foi possível publicar o FAQ.',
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
      data-testid="webmaster-faq-panel"
      aria-busy={busy}
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
          <HelpCircle className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-lg font-semibold text-[var(--ink)]">
            FAQ — Perguntas frequentes
          </h3>
          <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
            Edite os grupos, as perguntas/respostas e a ordem do FAQ de{' '}
            <code>/estudantes/faq/</code>. Publicar abre um Pull Request no repositório do site.
          </p>
        </div>
      </div>

      {phase === 'loading' && (
        <p role="status" className="mt-4 flex items-center gap-2 text-sm text-[var(--ink-muted)]">
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          Carregando o FAQ…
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
            <ValidationSummary title="Revisar o FAQ antes de publicar" items={summaryItems} testId="faq-validation-summary" />
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            {/* -------- Editor -------- */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="faq-add-group"
                  disabled={busy || orderedGroups.length >= MAX_FAQ_GROUPS}
                  onClick={() => void handleAddGroup()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Grupo
                </button>
              </div>

              <ul className="space-y-3" data-testid="faq-groups">
                {orderedGroups.map((group, groupIndex) => {
                  const children = items
                    .filter((i) => i.groupId === group.id)
                    .sort((a, b) => a.position - b.position);
                  return (
                    <li key={group.id} data-testid={`faq-group-${group.id}`}>
                      <FaqGroupEditor
                        group={group}
                        items={children}
                        busy={busy}
                        canMoveUp={groupIndex > 0}
                        canMoveDown={groupIndex < orderedGroups.length - 1}
                        confirmingDeleteId={whenActiveTab(tabActive, confirmDeleteId)}
                        onRequestDelete={setConfirmDeleteId}
                        onCancelDelete={() => setConfirmDeleteId(null)}
                        onDeleteGroup={() => void handleDeleteGroup(group.id, children.map((c) => c.id))}
                        onDeleteItem={(id) => void run(() => cmsApi.deleteFaqItem(id), 'Pergunta removida.')}
                        onMoveGroup={(dir) => void handleMoveGroup(group, dir)}
                        onMoveItem={(item, dir) => void handleMoveItem(item, dir)}
                        onAddItem={() => void handleAddItem(group.id)}
                        onUpdateGroup={(patch) =>
                          void run(() => cmsApi.updateFaqGroup(group.id, patch), 'Grupo atualizado.')
                        }
                        onUpdateItem={(id, patch) =>
                          void run(() => cmsApi.updateFaqItem(id, patch), 'Pergunta atualizada.')
                        }
                      />
                    </li>
                  );
                })}
              </ul>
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
              <div
                data-testid="faq-preview"
                data-device={device}
                className={`rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-3 ${device === 'mobile' ? 'mx-auto max-w-[320px]' : ''}`}
              >
                {preview.length === 0 ? (
                  <p className="text-xs text-[var(--ink-muted)]">Nenhum grupo com perguntas ainda.</p>
                ) : (
                  <div className="space-y-4">
                    {preview.map((group) => (
                      <section key={group.id}>
                        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--accent)]">
                          {group.eyebrow}
                        </p>
                        <h5 className="mt-0.5 font-display text-sm font-semibold text-[var(--ink)]">
                          {group.title}
                        </h5>
                        <ul className="mt-1.5 space-y-1.5">
                          {group.items.map((item) => (
                            <li key={item.id} className="border-b border-[var(--border-hairline)] pb-1.5 last:border-b-0">
                              <p className="text-xs font-semibold text-[var(--ink)]">{item.question}</p>
                              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">{item.answer}</p>
                              {item.linkLabel && item.linkHref && (
                                <p className="mt-0.5 text-[11px] text-[var(--accent)]">{item.linkLabel} →</p>
                              )}
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-hairline)] pt-4">
            <button
              type="button"
              data-testid="faq-publish"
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
              data-testid="faq-publish-outcome"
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
                testId="faq-publish-outcome-details"
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** Editor de um grupo: metadados + perguntas (ordem, edição e remoção). */
function FaqGroupEditor({
  group,
  items,
  busy,
  canMoveUp,
  canMoveDown,
  confirmingDeleteId,
  onRequestDelete,
  onCancelDelete,
  onDeleteGroup,
  onDeleteItem,
  onMoveGroup,
  onMoveItem,
  onAddItem,
  onUpdateGroup,
  onUpdateItem,
}: {
  group: FaqGroupDto;
  items: FaqItemDto[];
  busy: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  confirmingDeleteId: string | null;
  onRequestDelete: (id: string) => void;
  onCancelDelete: () => void;
  onDeleteGroup: () => void;
  onDeleteItem: (id: string) => void;
  onMoveGroup: (dir: -1 | 1) => void;
  onMoveItem: (item: FaqItemDto, dir: -1 | 1) => void;
  onAddItem: () => void;
  onUpdateGroup: (patch: { slug?: string; eyebrow?: string; title?: string }) => void;
  onUpdateItem: (
    id: string,
    patch: { question?: string; answer?: string; linkLabel?: string | null; linkHref?: string | null },
  ) => void;
}) {
  const [slug, setSlug] = useState(group.slug);
  const [eyebrow, setEyebrow] = useState(group.eyebrow);
  const [title, setTitle] = useState(group.title);
  useEffect(() => {
    setSlug(group.slug);
    setEyebrow(group.eyebrow);
    setTitle(group.title);
  }, [group.slug, group.eyebrow, group.title]);

  return (
    <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] p-3">
      <div className="flex flex-wrap items-end gap-2">
        <FormField id={`faq-group-${group.id}-slug`} label="Slug (âncora)" className="min-w-[110px] flex-1">
          <input
            id={`faq-group-${group.id}-slug`}
            value={slug}
            disabled={busy}
            onChange={(e) => setSlug(e.target.value)}
            onBlur={() => slug !== group.slug && onUpdateGroup({ slug })}
            className="cms-input"
          />
        </FormField>
        <FormField id={`faq-group-${group.id}-eyebrow`} label="Sobretítulo" className="min-w-[130px] flex-1">
          <input
            id={`faq-group-${group.id}-eyebrow`}
            value={eyebrow}
            disabled={busy}
            onChange={(e) => setEyebrow(e.target.value)}
            onBlur={() => eyebrow !== group.eyebrow && onUpdateGroup({ eyebrow })}
            className="cms-input"
          />
        </FormField>
        <FormField id={`faq-group-${group.id}-title`} label="Título" className="min-w-[140px] flex-1">
          <input
            id={`faq-group-${group.id}-title`}
            value={title}
            disabled={busy}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title !== group.title && onUpdateGroup({ title })}
            className="cms-input"
          />
        </FormField>
        <div className="ml-auto flex items-center gap-1">
          <IconButton label={`Mover ${group.title} para cima`} disabled={busy || !canMoveUp} onClick={() => onMoveGroup(-1)}>
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          </IconButton>
          <IconButton label={`Mover ${group.title} para baixo`} disabled={busy || !canMoveDown} onClick={() => onMoveGroup(1)}>
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          </IconButton>
          {confirmingDeleteId === `group:${group.id}` ? (
            <InlineConfirm
              message="Remover o grupo e suas perguntas?"
              disabled={busy}
              onConfirm={onDeleteGroup}
              onCancel={onCancelDelete}
              testId={`faq-confirm-${group.id}`}
            />
          ) : (
            <IconButton label={`Remover grupo ${group.title}`} disabled={busy} onClick={() => onRequestDelete(`group:${group.id}`)}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </IconButton>
          )}
        </div>
      </div>

      <ul className="mt-2 space-y-2" data-testid={`faq-items-${group.id}`}>
        {items.map((item, index) => (
          <li key={item.id}>
            <FaqItemEditor
              item={item}
              busy={busy}
              canMoveUp={index > 0}
              canMoveDown={index < items.length - 1}
              confirmingDeleteId={confirmingDeleteId}
              onRequestDelete={onRequestDelete}
              onCancelDelete={onCancelDelete}
              onDelete={() => onDeleteItem(item.id)}
              onMove={(dir) => onMoveItem(item, dir)}
              onUpdate={(patch) => onUpdateItem(item.id, patch)}
            />
          </li>
        ))}
      </ul>

      <button
        type="button"
        disabled={busy}
        onClick={onAddItem}
        className="mt-2 inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2 py-1 text-[11px] font-medium text-[var(--ink-secondary)] disabled:opacity-50"
      >
        <Plus className="h-3 w-3" aria-hidden="true" /> Pergunta
      </button>
    </div>
  );
}

/** Linha de edição de uma pergunta (enunciado, resposta e link). */
function FaqItemEditor({
  item,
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
  item: FaqItemDto;
  busy: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  confirmingDeleteId: string | null;
  onRequestDelete: (id: string) => void;
  onCancelDelete: () => void;
  onDelete: () => void;
  onMove: (dir: -1 | 1) => void;
  onUpdate: (patch: { question?: string; answer?: string; linkLabel?: string | null; linkHref?: string | null }) => void;
}) {
  const [question, setQuestion] = useState(item.question);
  const [answer, setAnswer] = useState(item.answer);
  const [linkLabel, setLinkLabel] = useState(item.linkLabel ?? '');
  const [linkHref, setLinkHref] = useState(item.linkHref ?? '');
  useEffect(() => {
    setQuestion(item.question);
    setAnswer(item.answer);
    setLinkLabel(item.linkLabel ?? '');
    setLinkHref(item.linkHref ?? '');
  }, [item.question, item.answer, item.linkLabel, item.linkHref]);

  return (
    <div data-testid={`faq-item-${item.id}`} className="rounded-lg border border-[var(--border-hairline)] p-2">
      <FormField id={`faq-item-${item.id}-question`} label="Pergunta">
        <input
          id={`faq-item-${item.id}-question`}
          value={question}
          disabled={busy}
          onChange={(e) => setQuestion(e.target.value)}
          onBlur={() => question !== item.question && onUpdate({ question })}
          className="cms-input"
        />
      </FormField>
      <FormField id={`faq-item-${item.id}-answer`} label="Resposta" className="mt-2">
        <textarea
          id={`faq-item-${item.id}-answer`}
          value={answer}
          disabled={busy}
          rows={3}
          onChange={(e) => setAnswer(e.target.value)}
          onBlur={() => answer !== item.answer && onUpdate({ answer })}
          className="cms-input"
        />
      </FormField>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <FormField id={`faq-item-${item.id}-linkLabel`} label="Rótulo do link" className="min-w-[120px] flex-1">
          <input
            id={`faq-item-${item.id}-linkLabel`}
            value={linkLabel}
            disabled={busy}
            onChange={(e) => setLinkLabel(e.target.value)}
            onBlur={() => linkLabel !== (item.linkLabel ?? '') && onUpdate({ linkLabel: linkLabel || null })}
            className="cms-input"
          />
        </FormField>
        <FormField id={`faq-item-${item.id}-linkHref`} label="Destino do link" className="min-w-[120px] flex-1">
          <input
            id={`faq-item-${item.id}-linkHref`}
            value={linkHref}
            disabled={busy}
            placeholder="/rota/ ou https://…"
            onChange={(e) => setLinkHref(e.target.value)}
            onBlur={() => linkHref !== (item.linkHref ?? '') && onUpdate({ linkHref: linkHref || null })}
            className="cms-input"
          />
        </FormField>
        <div className="flex items-center gap-1">
          <IconButton label={`Mover pergunta para cima`} disabled={busy || !canMoveUp} onClick={() => onMove(-1)}>
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          </IconButton>
          <IconButton label={`Mover pergunta para baixo`} disabled={busy || !canMoveDown} onClick={() => onMove(1)}>
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          </IconButton>
          {confirmingDeleteId === item.id ? (
            <InlineConfirm
              message="Remover?"
              disabled={busy}
              onConfirm={onDelete}
              onCancel={onCancelDelete}
              testId={`faq-confirm-${item.id}`}
            />
          ) : (
            <IconButton label="Remover pergunta" disabled={busy} onClick={() => onRequestDelete(item.id)}>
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
