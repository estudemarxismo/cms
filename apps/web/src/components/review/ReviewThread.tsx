import { useState } from 'react';
import type { ReviewComment } from '@estudemarxismo/shared';
import { Send } from 'lucide-react';
import { FormField } from '../forms/FormField.js';
import { buildCommentTree, fieldPathLabel, formatCommentTimestamp } from '../../lib/editorial-review.js';
import { isPrimaryActionShortcut } from '../../lib/shortcuts.js';

/** Entrada aceita pelo composer (espelha `CreateReviewCommentInput` do shared). */
export interface NewReviewComment {
  body: string;
  fieldPath?: string;
  parentCommentId?: string;
}

export interface ReviewThreadProps {
  /** Thread completa do rascunho (`GET /api/drafts/:id` → `comments`). */
  comments: readonly ReviewComment[];
  /** Thread em carregamento. */
  loading: boolean;
  /** Erro de carga da thread (não derruba as abas). */
  error: string | null;
  /** Erro de envio/resolução (inline, preserva o texto digitado). */
  actionError: string | null;
  /** `true` quando o usuário pode resolver comentários (espelha o backend). */
  canResolve: boolean;
  /** Envio em andamento. */
  submitting: boolean;
  /** Id do comentário sendo resolvido (spinner na linha). */
  resolvingId: string | null;
  /** Recarrega a thread após falha de carga. */
  onRetry: () => void;
  /** Cria um comentário; devolve `true` quando o servidor aceitou. */
  onSubmit: (input: NewReviewComment) => Promise<boolean>;
  /** Resolve um comentário (idempotente no servidor). */
  onResolve: (commentId: string) => void;
}

/**
 * Painel de **comentários internos** do rascunho (issue #15).
 *
 * Raízes em `<ol>` com respostas aninhadas; resolvidos vão para um `<details>`
 * (histórico preservado), nunca apagados. O composer aceita âncora de campo
 * (`fieldPath` — `title`/`bodyMdx`/`payload`) e resposta (`parentCommentId`),
 * envia com `Ctrl/Cmd+Enter` e só limpa o texto quando o servidor confirma.
 * O corpo é renderizado como **texto** (React escapa HTML/Markdown — spec B13).
 *
 * @param props Thread, permissões e callbacks de envio/resolução.
 * @returns Região de comentários com composer e histórico resolvido.
 * @example
 * ```tsx
 * <ReviewThread comments={comments} canResolve onSubmit={handleComment} onResolve={handleResolve} … />
 * ```
 */
export function ReviewThread({
  comments,
  loading,
  error,
  actionError,
  canResolve,
  submitting,
  resolvingId,
  onRetry,
  onSubmit,
  onResolve,
}: ReviewThreadProps) {
  const [body, setBody] = useState('');
  const [fieldPath, setFieldPath] = useState('');
  const [replyTo, setReplyTo] = useState<ReviewComment | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const { roots, resolved } = buildCommentTree(comments);
  const openCount = roots.reduce((total, node) => total + 1 + node.replies.length, 0);

  async function submit() {
    const trimmed = body.trim();
    if (!trimmed) {
      setLocalError('O comentário não pode ser vazio.');
      return;
    }
    const accepted = await onSubmit({
      body: trimmed,
      ...(fieldPath ? { fieldPath } : {}),
      ...(replyTo ? { parentCommentId: replyTo.id } : {}),
    });
    if (accepted) {
      setBody('');
      setFieldPath('');
      setReplyTo(null);
      setLocalError(null);
    }
  }

  function cancelReply() {
    setReplyTo(null);
    setLocalError(null);
  }

  return (
    <section
      data-testid="review-thread"
      aria-labelledby="review-thread-title"
      className="cms-card flex min-h-0 flex-col gap-3 p-4"
    >
      <header>
        <h2
          id="review-thread-title"
          className="font-display text-sm font-semibold text-[var(--ink)]"
        >
          Comentários
        </h2>
        <p aria-live="polite" className="mt-0.5 text-xs text-[var(--ink-muted)]">
          {`${openCount} ${openCount === 1 ? 'aberto' : 'abertos'} · ${resolved.length} resolvido${resolved.length === 1 ? '' : 's'}`}
        </p>
      </header>

      {loading && (
        <p role="status" className="text-sm text-[var(--ink-muted)]">
          Carregando comentários…
        </p>
      )}

      {error && (
        <div
          role="alert"
          data-testid="review-thread-error"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900"
        >
          {error}
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg border border-rose-300 bg-white px-2 py-1 font-semibold hover:bg-rose-100"
          >
            Tentar de novo
          </button>
        </div>
      )}

      <div data-testid="review-thread-open" className="min-h-0 flex-1 overflow-auto">
        {!loading && roots.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[var(--border-hairline)] px-3 py-4 text-xs text-[var(--ink-muted)]">
            Nenhum comentário aberto. Deixe a primeira observação para o escritor.
          </p>
        ) : (
          <ol data-testid="review-thread-list" className="space-y-3">
            {roots.map(({ comment, replies }) => (
              <li key={comment.id} data-testid={`review-comment-${comment.id}`}>
                <CommentItem
                  comment={comment}
                  canResolve={canResolve}
                  resolving={resolvingId === comment.id}
                  onResolve={onResolve}
                  onReply={() => {
                    setReplyTo(comment);
                    setLocalError(null);
                  }}
                />
                {replies.length > 0 && (
                  <ol className="mt-2 space-y-2 border-l border-[var(--border-hairline)] pl-3">
                    {replies.map((reply) => (
                      <li key={reply.id} data-testid={`review-comment-${reply.id}`}>
                        <CommentItem
                          comment={reply}
                          canResolve={canResolve}
                          resolving={resolvingId === reply.id}
                          onResolve={onResolve}
                        />
                      </li>
                    ))}
                  </ol>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>

      {resolved.length > 0 && (
        <details
          data-testid="review-thread-resolved"
          className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-2"
        >
          <summary className="cursor-pointer text-xs font-semibold text-[var(--ink-secondary)]">
            Resolvidos ({resolved.length})
          </summary>
          <ul className="mt-2 space-y-2">
            {resolved.map((comment) => (
              <li key={comment.id} className="text-xs text-[var(--ink-secondary)]">
                <p className="font-medium text-[var(--ink)]">
                  {comment.authorName ?? 'Equipe'} · {formatCommentTimestamp(comment.createdAt)}
                </p>
                <p className="mt-0.5 break-words whitespace-pre-wrap">{comment.body}</p>
                <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                  Resolvido por {comment.resolvedByName ?? '—'} em{' '}
                  {formatCommentTimestamp(comment.resolvedAt)}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}

      <form
        className="space-y-2.5 border-t border-[var(--border-hairline)] pt-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {replyTo && (
          <p className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs text-[var(--accent)]">
            Respondendo a {replyTo.authorName ?? 'comentário'}
            <button
              type="button"
              onClick={cancelReply}
              className="ml-auto underline decoration-current underline-offset-2"
            >
              Cancelar resposta
            </button>
          </p>
        )}

        <FormField
          id="review-comment-body"
          label={replyTo ? 'Resposta' : 'Novo comentário'}
          hint="Descreva o que precisa mudar, com o porquê. Ctrl+Enter envia."
          error={localError ?? undefined}
        >
          <textarea
            id="review-comment-body"
            rows={3}
            value={body}
            aria-invalid={localError ? true : undefined}
            aria-describedby={localError ? 'review-comment-body-error' : undefined}
            onChange={(event) => {
              setBody(event.target.value);
              if (localError) setLocalError(null);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'Escape' && replyTo) {
                event.preventDefault();
                cancelReply();
                return;
              }
              if (isPrimaryActionShortcut(event)) {
                event.preventDefault();
                void submit();
              }
            }}
            placeholder="Escreva o que precisa mudar, com o porquê…"
            className="cms-input text-sm"
          />
        </FormField>

        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-[12rem] flex-1">
            <FormField id="review-comment-anchor" label="Vincular ao campo">
              <select
                id="review-comment-anchor"
                value={fieldPath}
                onChange={(event) => setFieldPath(event.target.value)}
                className="cms-input text-xs"
              >
                <option value="">Sem âncora de campo</option>
                <option value="title">Título</option>
                <option value="bodyMdx">Corpo</option>
                <option value="payload">Metadados</option>
              </select>
            </FormField>
          </div>
          <button
            type="submit"
            disabled={submitting}
            aria-busy={submitting}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {submitting ? 'Comentando…' : 'Comentar'}
          </button>
        </div>

        <p className="text-[11px] text-[var(--ink-muted)]">
          Comentários internos não podem ser editados ou excluídos.
        </p>

        {actionError && (
          <p role="alert" data-testid="review-thread-action-error" className="text-xs text-rose-800">
            {actionError}
          </p>
        )}
      </form>
    </section>
  );
}

interface CommentItemProps {
  comment: ReviewComment;
  canResolve: boolean;
  resolving: boolean;
  onResolve: (commentId: string) => void;
  onReply?: () => void;
}

/** Um comentário da thread: autor, data, âncora, corpo e ações. */
function CommentItem({ comment, canResolve, resolving, onResolve, onReply }: CommentItemProps) {
  const anchor = fieldPathLabel(comment.fieldPath);

  return (
    <article className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3 py-2">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--ink-muted)]">
        <span className="text-xs font-semibold text-[var(--ink)]">
          {comment.authorName ?? 'Equipe'}
        </span>
        <time dateTime={comment.createdAt}>{formatCommentTimestamp(comment.createdAt)}</time>
        {anchor && (
          <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2 py-0.5 font-medium">
            {anchor}
          </span>
        )}
      </header>

      <p className="mt-1 break-words whitespace-pre-wrap text-sm text-[var(--ink-secondary)]">
        {comment.body}
      </p>

      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        {canResolve && (
          <button
            type="button"
            disabled={resolving}
            aria-busy={resolving}
            aria-pressed={false}
            aria-label={`Resolver comentário de ${comment.authorName ?? 'autor'}`}
            onClick={() => onResolve(comment.id)}
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 disabled:opacity-60"
          >
            {resolving ? 'Resolvendo…' : 'Resolver'}
          </button>
        )}
        {onReply && (
          <button
            type="button"
            aria-label={`Responder comentário de ${comment.authorName ?? 'autor'}`}
            onClick={onReply}
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            Responder
          </button>
        )}
      </div>
    </article>
  );
}
