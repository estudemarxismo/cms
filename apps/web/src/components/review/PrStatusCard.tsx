import type { Draft } from '@estudemarxismo/shared';
// Ícones já presentes no chunk compartilhado do lucide (App/MdxPreview): não
// acrescente ícones novos aqui — o chunk do lucide entra no payload inicial.
import { ExternalLink, GitPullRequest, RotateCcw } from 'lucide-react';
import { describePrStatus, type ReviewStatusTone } from '../../lib/editorial-status.js';

/** Classes por tom (texto + fundo com contraste AA; nunca só cor). */
const TONE_STYLES: Record<ReviewStatusTone, string> = {
  neutral: 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]',
  pending: 'border-amber-200 bg-amber-50 text-amber-900',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  danger: 'border-rose-200 bg-rose-50 text-rose-900',
};

export interface PrStatusCardProps {
  /** Campos de PR do rascunho hidratado (`prNumber`/`prUrl`/`prStatus`/`ciStatus`). */
  draft: Pick<Draft, 'prNumber' | 'prUrl' | 'prStatus' | 'ciStatus'>;
  /** `true` para `revisor`/`webmaster` (o backend exige o papel no `sync-pr`). */
  canSync: boolean;
  /** Requisição de reconciliação em andamento (spinner + `aria-busy`). */
  syncing: boolean;
  /** Dispara `POST /api/drafts/:id/sync-pr`. */
  onSync: () => void;
}

/**
 * Card de status do Pull Request e do CI do rascunho (issue #15, UX §3.2).
 *
 * O CMS só conhece os estados que ele mesmo gravou (`queued` ao abrir o PR,
 * `success`/`merged` no merge) — não há check-runs ao vivo (spec R14). Por isso o
 * card mostra o estado **conhecido** e oferece "Atualizar status" (reconciliação
 * manual no GitHub), em vez de fingir tempo real.
 *
 * O merge é feito no GitHub: o CMS não mescla PR (ADR-0014).
 *
 * @param props Campos do PR, permissão de sincronização e o handler do sync.
 * @returns Card com texto honesto do estado, link do PR e ação de atualização.
 * @example
 * ```tsx
 * <PrStatusCard draft={draft} canSync={canReview} syncing={syncing} onSync={handleSyncPr} />
 * ```
 */
export function PrStatusCard({ draft, canSync, syncing, onSync }: PrStatusCardProps) {
  const info = describePrStatus(draft);

  return (
    <section
      data-testid="pr-status-card"
      aria-labelledby="review-pr-status-title"
      className="cms-card space-y-2 p-4"
    >
      <h2
        id="review-pr-status-title"
        className="flex items-center gap-2 font-display text-sm font-semibold text-[var(--ink)]"
      >
        <GitPullRequest className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
        Pull Request
      </h2>

      <p
        data-testid="pr-status-description"
        className={`inline-flex flex-wrap items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${TONE_STYLES[info.tone]}`}
      >
        {info.description}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {draft.prUrl && (
          <a
            href={draft.prUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={
              draft.prNumber
                ? `Abrir Pull Request #${draft.prNumber} no GitHub (nova aba)`
                : 'Abrir Pull Request no GitHub (nova aba)'
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            Ver no GitHub
          </a>
        )}

        {info.hasPullRequest && canSync && (
          <button
            type="button"
            disabled={syncing}
            aria-busy={syncing}
            onClick={onSync}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
          >
            <RotateCcw
              className={`h-3.5 w-3.5 ${syncing ? 'animate-spin motion-reduce:animate-none' : ''}`}
              aria-hidden="true"
            />
            {syncing ? 'Atualizando…' : 'Atualizar status'}
          </button>
        )}
      </div>

      <p className="text-[11px] text-[var(--ink-muted)]">
        O CMS atualiza o status ao abrir o PR e ao mesclar. Use “Atualizar status” para sincronizar.
      </p>
    </section>
  );
}
