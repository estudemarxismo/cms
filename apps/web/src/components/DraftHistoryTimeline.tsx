import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  CheckCircle2,
  Clock,
  FilePlus2,
  GitPullRequest,
  History,
  MessageSquare,
  Pencil,
  RotateCcw,
  Send,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  formatAuthorsList,
  parseAuthorsFromPayload,
  type Draft,
  type DraftHistoryEvent,
  type DraftHistoryEventKind,
  type EditorialStatus,
} from '@estudemarxismo/shared';
import { ApiError, cmsApi } from '../lib/api.js';
import { useFocusTrap } from '../lib/focus-trap.js';

interface DraftHistoryTimelineProps {
  draftId: string;
  draftTitle: string;
  onClose: () => void;
}

const STATUS_LABELS: Record<EditorialStatus, string> = {
  draft: 'Rascunho',
  in_review: 'Em revisão',
  changes_requested: 'Ajustes solicitados',
  pr_open: 'PR aberto',
  published: 'Publicado',
  archived: 'Arquivado',
};

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function getEventStyle(kind: DraftHistoryEventKind) {
  switch (kind) {
    case 'created':
      return {
        Icon: FilePlus2,
        dotClass: 'border-sky-300 bg-sky-50 text-sky-800',
      };
    case 'edited':
      return {
        Icon: Pencil,
        dotClass: 'border-[var(--border-strong)] bg-[var(--surface-pure)] text-[var(--ink-secondary)]',
      };
    case 'submitted':
      return {
        Icon: Send,
        dotClass: 'border-amber-300 bg-amber-50 text-amber-800',
      };
    case 'approved':
    case 'pr_merged':
      return {
        Icon: CheckCircle2,
        dotClass: 'border-emerald-300 bg-emerald-50 text-emerald-800',
      };
    case 'rejected':
      return {
        Icon: XCircle,
        dotClass: 'border-rose-300 bg-rose-50 text-rose-800',
      };
    case 'archived':
      return {
        Icon: Archive,
        dotClass: 'border-stone-300 bg-stone-100 text-stone-700',
      };
    case 'restored':
      return {
        Icon: ArchiveRestore,
        dotClass: 'border-emerald-300 bg-emerald-50 text-emerald-800',
      };
    case 'deleted':
      return {
        Icon: Trash2,
        dotClass: 'border-red-300 bg-red-50 text-red-800',
      };
    case 'restored_deleted':
      return {
        Icon: RotateCcw,
        dotClass: 'border-emerald-300 bg-emerald-50 text-emerald-800',
      };
    case 'pr_opened':
      return {
        Icon: GitPullRequest,
        dotClass: 'border-sky-300 bg-sky-50 text-sky-800',
      };
    case 'comment':
      return {
        Icon: MessageSquare,
        dotClass: 'border-rose-200 bg-rose-50 text-rose-800',
      };
    default:
      return {
        Icon: Clock,
        dotClass: 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-muted)]',
      };
  }
}

export function DraftHistoryTimeline({
  draftId,
  draftTitle,
  onClose,
}: DraftHistoryTimelineProps) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [events, setEvents] = useState<DraftHistoryEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  // Issue #54 (Fase 4.4): prende o foco no drawer enquanto aberto e devolve ao
  // gatilho ao fechar. O `Esc` já é tratado pelo efeito abaixo.
  useFocusTrap(dialogRef);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void cmsApi
      .getDraftHistory(draftId)
      .then((res) => {
        if (!active) return;
        setDraft(res.draft);
        setEvents(Array.isArray(res.events) ? res.events : []);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError ? err.message : 'Não foi possível carregar o histórico.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [draftId]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const workAuthors = draft ? formatAuthorsList(parseAuthorsFromPayload(draft.payload)) : '';

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      data-testid="draft-history-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="draft-history-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-[1px] outline-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-lg flex-col border-l border-[var(--border-hairline)] bg-[var(--surface-pure)] shadow-2xl"
      >
        {/* Cabeçalho do painel lateral */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-5 py-4">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-[var(--accent)]">
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              Histórico editorial
            </p>
            <h2
              id="draft-history-title"
              className="mt-1 font-display text-lg leading-snug font-semibold text-[var(--ink)]"
            >
              {draft?.title ?? draftTitle}
            </h2>
            {workAuthors && (
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                Autores da obra: <strong>{workAuthors}</strong>
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Fechar histórico"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Resumo dos responsáveis */}
        {draft && (
          <div className="grid grid-cols-1 gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-paper)] px-5 py-3 text-xs sm:grid-cols-3">
            <div>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                Criado por
              </span>
              <span className="font-semibold text-[var(--ink)]">
                {draft.authorName ?? '—'}
              </span>
              <span className="block font-mono text-[10px] text-[var(--ink-muted)]">
                {formatDateTime(draft.createdAt)}
              </span>
            </div>
            <div>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                Última edição
              </span>
              <span className="font-semibold text-[var(--ink)]">
                {draft.lastEditorName ?? '—'}
              </span>
              <span className="block font-mono text-[10px] text-[var(--ink-muted)]">
                {formatDateTime(draft.lastEditedAt)}
              </span>
            </div>
            <div>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                Última revisão
              </span>
              <span className="font-semibold text-[var(--ink)]">
                {draft.reviewerName ?? '—'}
              </span>
              <span className="block font-mono text-[10px] text-[var(--ink-muted)]">
                {formatDateTime(draft.lastReviewedAt)}
              </span>
            </div>
          </div>
        )}

        {/* Linha do tempo vertical */}
        <div className="flex-1 overflow-y-auto px-5 py-5">
          {loading ? (
            <p className="text-sm text-[var(--ink-muted)]">Carregando linha do tempo...</p>
          ) : error ? (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </p>
          ) : events.length === 0 ? (
            <p className="text-sm text-[var(--ink-muted)]">
              Nenhum evento registrado ainda para este item.
            </p>
          ) : (
            <ol
              data-testid="draft-history-timeline"
              className="relative space-y-5 before:absolute before:top-2 before:bottom-2 before:left-[15px] before:w-px before:bg-[var(--border-strong)]"
            >
              {events.map((event) => {
                const { Icon, dotClass } = getEventStyle(event.kind);
                return (
                  <li
                    key={event.id}
                    data-testid={`history-event-${event.kind}`}
                    className="relative pl-10"
                  >
                    <span
                      className={`absolute top-0.5 left-0 flex h-8 w-8 items-center justify-center rounded-full border ${dotClass}`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>

                    <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3.5 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-[var(--ink)]">{event.label}</p>
                        <time
                          dateTime={event.createdAt}
                          className="font-mono text-[10px] text-[var(--ink-muted)]"
                        >
                          {formatDateTime(event.createdAt)}
                        </time>
                      </div>

                      <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                        Por <strong className="font-medium text-[var(--ink)]">{event.actorName}</strong>
                      </p>

                      {event.fromStatus && event.toStatus && (
                        <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                          <span>{STATUS_LABELS[event.fromStatus] ?? event.fromStatus}</span>
                          <span aria-hidden="true">→</span>
                          <span className="font-semibold text-[var(--ink)]">
                            {STATUS_LABELS[event.toStatus] ?? event.toStatus}
                          </span>
                        </p>
                      )}

                      {event.comment && (
                        <blockquote className="mt-2 rounded-lg border border-rose-200 bg-rose-50/75 px-2.5 py-1.5 text-xs whitespace-pre-wrap text-rose-950">
                          {event.comment}
                        </blockquote>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
