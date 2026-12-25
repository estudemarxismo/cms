import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { Draft, DraftDiff, ReviewComment, User } from '@estudemarxismo/shared';
import { validateSiteContentPayload } from '@estudemarxismo/shared';
import { ClipboardCheck, XCircle } from 'lucide-react';
import { ChecklistPanel } from './ChecklistPanel.js';
import { DiffView } from './DiffView.js';
import { PrStatusCard } from './PrStatusCard.js';
import { ReviewPreview } from './ReviewPreview.js';
import { ReviewThread, type NewReviewComment } from './ReviewThread.js';
import { RejectReasonPanel } from '../forms/RejectReasonPanel.js';
import {
  PublishFeedbackBanner,
  PublishProgressBanner,
  type PublishFeedback,
} from '../SiteCatalogFeedback.js';
import { useToast } from '../ToastProvider.js';
import {
  ApiError,
  cmsApi,
  describePublishError,
  resolvePublishExpectedVersion,
  type DraftGraphReport,
} from '../../lib/api.js';
import {
  STATUS_BADGE_STYLES,
  STATUS_LABELS,
  canPublishDraftViaPr,
} from '../../lib/editorial-status.js';
import {
  buildReviewChecklist,
  canResolveComments,
  formatCommentTimestamp,
  isContentDraftTarget,
  openComments,
  reviewApprovalBlocker,
  type SiteContentCheck,
} from '../../lib/editorial-review.js';

/** Abas do workspace de revisão (APG: `tablist` + `tabpanel`). */
type ReviewTab = 'preview' | 'diff' | 'checklist';

const REVIEW_TABS: { id: ReviewTab; label: string }[] = [
  { id: 'preview', label: 'Prévia' },
  { id: 'diff', label: 'Comparação' },
  { id: 'checklist', label: 'Checklist' },
];

export interface ReviewWorkspaceProps {
  /** Id do rascunho em revisão (a tela sempre recarrega o detalhe completo). */
  draftId: string;
  /** Título já conhecido pela fila — evita layout vazio durante o carregamento. */
  initialTitle: string;
  /** Usuário da sessão (papel decide aprovar/resolver). */
  currentUser: User;
  /** Volta para a fila de revisão. */
  onClose: () => void;
  /** Notifica a fila quando o rascunho muda de estado (aprovar/solicitar ajustes). */
  onDraftChanged?: (draft: Draft) => void;
}

/** Mensagem amigável de qualquer falha da tela. */
function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/**
 * Workspace de **Revisão Editorial** (issue #15, Fase 3.4).
 *
 * Reúne, num só lugar, o que o revisor precisa para decidir: abas **Prévia**,
 * **Comparação** (diff do servidor) e **Checklist** (gate de conteúdo/grafo),
 * a thread de comentários internos e o status do PR/CI. "Aprovar e abrir PR" é
 * uma ação de 1 clique cujo gate é o checklist — quando há bloqueio, o botão fica
 * desabilitado **com o motivo escrito** (nunca um modal surpresa).
 *
 * O merge continua sendo no GitHub (ADR-0014): a tela oferece o link e o
 * "Atualizar status" (`sync-pr`), nunca um "merge" próprio.
 *
 * @param props Rascunho, usuário, retorno para a fila e callback de mudança.
 * @returns Tela completa de revisão (cabeçalho + abas + PR/CI + thread).
 * @example
 * ```tsx
 * <ReviewWorkspace draftId={target.id} initialTitle={target.title} currentUser={user} onClose={() => setTarget(null)} />
 * ```
 */
export function ReviewWorkspace({
  draftId,
  initialTitle,
  currentUser,
  onClose,
  onDraftChanged,
}: ReviewWorkspaceProps) {
  const { notify } = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [comments, setComments] = useState<ReviewComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [commentsLoading, setCommentsLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<ReviewTab>('preview');
  const [diff, setDiff] = useState<DraftDiff | null>(null);
  const [diffLoading, setDiffLoading] = useState(true);
  const [diffError, setDiffError] = useState<string | null>(null);

  const [graph, setGraph] = useState<DraftGraphReport | null>(null);
  const [graphLoading, setGraphLoading] = useState(false);
  const [graphError, setGraphError] = useState<string | null>(null);
  const [contentCheck, setContentCheck] = useState<SiteContentCheck | null>(null);

  const [commentSubmitting, setCommentSubmitting] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);

  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [publishing, setPublishing] = useState(false);
  const [publishFeedback, setPublishFeedback] = useState<PublishFeedback | null>(null);
  const [syncing, setSyncing] = useState(false);

  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const loadGraph = useCallback(async () => {
    setGraphLoading(true);
    setGraphError(null);
    try {
      setGraph(await cmsApi.validateDraftGraph(draftId));
    } catch (error) {
      setGraph(null);
      setGraphError(errorMessage(error, 'Não foi possível verificar o grafo.'));
    } finally {
      setGraphLoading(false);
    }
  }, [draftId]);

  const loadDiff = useCallback(async () => {
    setDiffLoading(true);
    setDiffError(null);
    try {
      setDiff(await cmsApi.getDraftDiff(draftId));
    } catch (error) {
      setDiff(null);
      setDiffError(errorMessage(error, 'Não foi possível carregar a comparação.'));
    } finally {
      setDiffLoading(false);
    }
  }, [draftId]);

  const loadComments = useCallback(async () => {
    setCommentsLoading(true);
    try {
      const { comments: loaded } = await cmsApi.getDraft(draftId);
      setComments(loaded);
    } catch (error) {
      setCommentError(errorMessage(error, 'Não foi possível carregar os comentários.'));
    } finally {
      setCommentsLoading(false);
    }
  }, [draftId]);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { draft: loaded, comments: loadedComments } = await cmsApi.getDraft(draftId);
      setDraft(loaded);
      setComments(loadedComments);
      setCommentsLoading(false);
      if (isContentDraftTarget(loaded.targetType)) {
        setContentCheck(validateSiteContentPayload(loaded.targetType, loaded.payload));
        void loadGraph();
      } else {
        setContentCheck(null);
      }
    } catch (error) {
      setLoadError(errorMessage(error, 'Não foi possível carregar a revisão.'));
      setCommentsLoading(false);
    } finally {
      setLoading(false);
    }
  }, [draftId, loadGraph]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    void loadDiff();
  }, [loadDiff]);

  // Foco no título ao abrir (UX §5) — o leitor de tela anuncia o contexto.
  useEffect(() => {
    if (!loading) titleRef.current?.focus();
  }, [loading]);

  const items = useMemo(
    () =>
      draft
        ? buildReviewChecklist({
            draft,
            contentCheck,
            graph,
            openCommentsCount: openComments(comments).length,
            diff: diff ? { hasBase: diff.hasBase, summary: diff.summary } : null,
          })
        : [],
    [draft, contentCheck, graph, comments, diff],
  );

  const blocker = reviewApprovalBlocker(items);
  const checking = items.some((item) => item.status === 'checking') || graphLoading;
  const canApprove = draft ? canPublishDraftViaPr(currentUser, draft) : false;
  const canResolve = draft ? canResolveComments(currentUser, draft) : false;

  async function handleApprove() {
    if (!draft || blocker) return;
    setPublishing(true);
    setPublishFeedback(null);
    setActionError(null);
    try {
      // ADR-0010a — CAS: publica a versão que a tela carregou.
      const expectedVersion = await resolvePublishExpectedVersion(draft.id, draft.version);
      const result = await cmsApi.publishDraft(draft.id, expectedVersion);
      const updated: Draft = {
        ...draft,
        status: 'pr_open',
        prNumber: result.pr.number,
        prUrl: result.pr.url,
        prStatus: 'open',
        ciStatus: 'queued',
      };
      setDraft(updated);
      onDraftChanged?.(updated);
      setPublishFeedback({ tone: 'success', prNumber: result.pr.number, prUrl: result.pr.url });
      notify({
        message: `Pull Request #${result.pr.number} aberto para "${draft.title}".`,
        tone: 'success',
      });
    } catch (error) {
      const info =
        error instanceof ApiError
          ? describePublishError(error)
          : { message: 'Não foi possível publicar via Pull Request.', details: [] };
      setPublishFeedback({ tone: 'error', message: info.message, details: info.details });
      notify({ message: info.message, tone: 'error' });
    } finally {
      setPublishing(false);
    }
  }

  async function handleRequestChanges() {
    if (!draft) return;
    const reason = rejectReason.trim();
    setActionBusy(true);
    setActionError(null);
    try {
      const result = await cmsApi.transitionDraftStatus(draft.id, {
        status: 'changes_requested',
        ...(reason ? { comment: reason } : {}),
      });
      notify({
        message: `"${draft.title}" devolvido ao escritor com status "Ajustes solicitados".`,
        tone: 'success',
      });
      onDraftChanged?.(result.draft);
      onClose();
    } catch (error) {
      setActionError(errorMessage(error, 'Não foi possível solicitar os ajustes.'));
    } finally {
      setActionBusy(false);
    }
  }

  async function handleComment(input: NewReviewComment): Promise<boolean> {
    if (!draft) return false;
    setCommentSubmitting(true);
    setCommentError(null);
    try {
      const { comment } = await cmsApi.createReviewComment(draft.id, input);
      setComments((previous) => [...previous, comment]);
      notify({ message: 'Comentário publicado.', tone: 'success' });
      return true;
    } catch (error) {
      setCommentError(errorMessage(error, 'Não foi possível publicar o comentário.'));
      return false;
    } finally {
      setCommentSubmitting(false);
    }
  }

  async function handleResolve(commentId: string) {
    if (!draft) return;
    setResolvingId(commentId);
    setCommentError(null);
    try {
      const { comment } = await cmsApi.resolveReviewComment(draft.id, commentId);
      setComments((previous) =>
        previous.map((item) => (item.id === comment.id ? comment : item)),
      );
      notify({ message: 'Comentário resolvido.', tone: 'success' });
    } catch (error) {
      setCommentError(errorMessage(error, 'Não foi possível resolver o comentário.'));
      // 404/403: a thread em memória está desatualizada — recarrega do servidor.
      if (error instanceof ApiError && (error.status === 404 || error.status === 403)) {
        void loadComments();
      }
    } finally {
      setResolvingId(null);
    }
  }

  async function handleSyncPr() {
    if (!draft) return;
    setSyncing(true);
    setActionError(null);
    try {
      const result = await cmsApi.syncDraftPr(draft.id);
      const { draft: fresh, comments: freshComments } = await cmsApi.getDraft(draft.id);
      setDraft(fresh);
      setComments(freshComments);
      onDraftChanged?.(fresh);
      notify({
        message: result.pr.merged
          ? `PR #${result.pr.number} mesclado — conteúdo publicado.`
          : `Status do PR #${result.pr.number} sincronizado.`,
        tone: 'success',
      });
    } catch (error) {
      setActionError(errorMessage(error, 'Não foi possível atualizar o status do PR.'));
    } finally {
      setSyncing(false);
    }
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = REVIEW_TABS.length - 1;
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = index === last ? 0 : index + 1;
    else if (event.key === 'ArrowLeft') next = index === 0 ? last : index - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    if (next === null) return;
    event.preventDefault();
    setActiveTab(REVIEW_TABS[next].id);
    tabRefs.current[next]?.focus();
  }

  if (loading && !draft) {
    return (
      <section className="cms-card p-6">
        <p role="status" data-testid="review-loading" className="text-sm text-[var(--ink-muted)]">
          Carregando a revisão…
        </p>
      </section>
    );
  }

  if (loadError || !draft) {
    return (
      <section className="cms-card space-y-3 p-6">
        <div
          role="alert"
          data-testid="review-error"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          {loadError ?? 'Rascunho não encontrado.'}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
        >
          Voltar para a fila
        </button>
      </section>
    );
  }

  return (
    <section data-testid="review-workspace" className="space-y-4">
      <header className="cms-card space-y-3 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--accent)]">
              Revisão editorial
            </p>
            <h1
              ref={titleRef}
              tabIndex={-1}
              data-testid="review-title"
              className="mt-1 font-display text-xl font-semibold tracking-tight text-[var(--ink)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              Revisão — {draft.title || initialTitle}
            </h1>
            <p
              data-testid="review-meta"
              className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--ink-muted)]"
            >
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-medium ${STATUS_BADGE_STYLES[draft.status]}`}
              >
                {STATUS_LABELS[draft.status]}
              </span>
              <span>
                Por {draft.authorName ?? '—'} · enviado em {formatCommentTimestamp(draft.createdAt)}
              </span>
              {draft.reviewerName && <span>· revisão de {draft.reviewerName}</span>}
            </p>
          </div>

          <div className="flex flex-col items-start gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {canApprove && (
                <button
                  type="button"
                  data-testid="review-approve"
                  onClick={() => void handleApprove()}
                  disabled={publishing || blocker !== null}
                  aria-busy={publishing}
                  aria-describedby={blocker ? 'review-approve-reason' : undefined}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {publishing ? 'Publicando…' : 'Aprovar e abrir PR'}
                </button>
              )}

              <button
                type="button"
                data-testid="review-request-changes"
                onClick={() => {
                  setRejecting((current) => !current);
                  setRejectReason('');
                }}
                aria-expanded={rejecting}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-3.5 py-2 text-xs font-semibold text-rose-900 transition-colors hover:border-rose-400 hover:bg-rose-100"
              >
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Solicitar ajustes
              </button>

              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-3 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                Voltar para a fila
              </button>
            </div>

            {canApprove && blocker && (
              <p
                id="review-approve-reason"
                data-testid="review-approve-reason"
                className="max-w-sm text-[11px] font-medium text-rose-800"
              >
                {blocker}
              </p>
            )}

            {!canApprove && (
              <p
                data-testid="review-approve-unavailable"
                className="max-w-sm text-[11px] text-[var(--ink-muted)]"
              >
                A aprovação abre o Pull Request e é exclusiva de revisores em rascunhos “Em
                revisão” ou “PR aberto”.
              </p>
            )}
          </div>
        </div>

        {publishing && <PublishProgressBanner draftTitle={draft.title} />}

        {!publishing && publishFeedback && (
          <PublishFeedbackBanner
            feedback={publishFeedback}
            retrying={publishing}
            onRetry={() => void handleApprove()}
            onDismiss={() => setPublishFeedback(null)}
          />
        )}

        {actionError && (
          <p
            role="alert"
            data-testid="review-action-error"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900"
          >
            {actionError}
          </p>
        )}

        {rejecting && (
          <RejectReasonPanel
            id="review-reject-reason"
            testId="review-reject-panel"
            disabled={actionBusy}
            value={rejectReason}
            onChange={setRejectReason}
            onCancel={() => {
              setRejecting(false);
              setRejectReason('');
            }}
            onConfirm={() => void handleRequestChanges()}
          />
        )}
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
        <section className="cms-card min-w-0 space-y-4 p-4">
          <div
            role="tablist"
            aria-label="Seções da revisão"
            className="flex flex-wrap gap-1 border-b border-[var(--border-hairline)] pb-2"
          >
            {REVIEW_TABS.map((tab, index) => (
              <button
                key={tab.id}
                ref={(element) => {
                  tabRefs.current[index] = element;
                }}
                type="button"
                role="tab"
                id={`review-tab-${tab.id}`}
                aria-selected={activeTab === tab.id}
                aria-controls={`review-panel-${tab.id}`}
                tabIndex={activeTab === tab.id ? 0 : -1}
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${
                  activeTab === tab.id
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div
            role="tabpanel"
            id="review-panel-preview"
            aria-labelledby="review-tab-preview"
            tabIndex={0}
            hidden={activeTab !== 'preview'}
            data-testid="review-tab-preview"
            className="outline-none"
          >
            <ReviewPreview draft={draft} />
          </div>

          <div
            role="tabpanel"
            id="review-panel-diff"
            aria-labelledby="review-tab-diff"
            tabIndex={0}
            hidden={activeTab !== 'diff'}
            data-testid="review-tab-diff"
            className="outline-none"
          >
            <DiffView
              diff={diff}
              loading={diffLoading}
              error={diffError}
              onRetry={() => void loadDiff()}
            />
          </div>

          <div
            role="tabpanel"
            id="review-panel-checklist"
            aria-labelledby="review-tab-checklist"
            tabIndex={0}
            hidden={activeTab !== 'checklist'}
            data-testid="review-tab-checklist"
            className="outline-none"
          >
            <ChecklistPanel
              items={items}
              checking={checking}
              graphError={graphError}
              onRetryGraph={() => void loadGraph()}
            />
          </div>
        </section>

        <aside className="space-y-4">
          <PrStatusCard
            draft={draft}
            canSync={currentUser.role === 'revisor' || currentUser.role === 'webmaster'}
            syncing={syncing}
            onSync={() => void handleSyncPr()}
          />

          <ReviewThread
            comments={comments}
            loading={commentsLoading}
            error={commentError}
            actionError={commentError}
            canResolve={canResolve}
            submitting={commentSubmitting}
            resolvingId={resolvingId}
            onRetry={() => void loadComments()}
            onSubmit={handleComment}
            onResolve={(commentId) => void handleResolve(commentId)}
          />
        </aside>
      </div>
    </section>
  );
}
