import { AlertCircle, CheckCircle2 } from 'lucide-react';
import {
  REVIEW_BLOCKED_REASON,
  type ReviewChecklistItem,
  type ReviewChecklistStatus,
} from '../../lib/editorial-review.js';

/** Texto do estado — o ícone nunca é a única indicação (WCAG 1.4.1). */
const STATUS_LABELS: Record<ReviewChecklistStatus, string> = {
  ok: 'OK',
  warning: 'Atenção',
  blocked: 'Bloqueio',
  checking: 'Verificando…',
};

const STATUS_BADGES: Record<ReviewChecklistStatus, string> = {
  ok: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  warning: 'border-amber-200 bg-amber-50 text-amber-900',
  blocked: 'border-rose-200 bg-rose-50 text-rose-900',
  checking: 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]',
};

function StatusIcon({ status }: { status: ReviewChecklistStatus }) {
  if (status === 'ok') return <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />;
  if (status === 'blocked') return <AlertCircle className="h-4 w-4 text-rose-700" aria-hidden="true" />;
  if (status === 'warning') {
    return <AlertCircle className="h-4 w-4 text-amber-700" aria-hidden="true" />;
  }
  // "Verificando…" já aparece por extenso no selo — sem ícone novo no bundle.
  return null;
}

export interface ChecklistPanelProps {
  /** Itens montados por `buildReviewChecklist` (nunca regra na UI). */
  items: ReviewChecklistItem[];
  /** `true` enquanto alguma checagem obrigatória ainda está em execução. */
  checking: boolean;
  /** Falha ao consultar o grafo (o item continua "Verificando…" até o retry). */
  graphError?: string | null;
  /** Reexecuta `POST /api/drafts/:id/validate-graph`. */
  onRetryGraph?: () => void;
}

/**
 * Aba **Checklist editorial** da revisão (issue #15, UX §3.1 e §5).
 *
 * É o *gate* do botão "Aprovar e abrir PR": cada item traz estado em **texto**
 * (`OK`/`Atenção`/`Bloqueio`/`Verificando…`), detalhe e as pendências com rótulo
 * humano. O resumo de bloqueio usa `role="alert"`; tudo verde anuncia
 * "Tudo pronto para publicar." em `role="status"`.
 *
 * @param props Itens do checklist, indicador de "ainda verificando" e o retry do grafo.
 * @returns Lista de checagens com o resumo do gate.
 * @example
 * ```tsx
 * <ChecklistPanel items={items} checking={items.some((i) => i.status === 'checking')} />
 * ```
 */
export function ChecklistPanel({
  items,
  checking,
  graphError = null,
  onRetryGraph,
}: ChecklistPanelProps) {
  const blocked = items.filter((item) => item.status === 'blocked');
  const allOk = !checking && blocked.length === 0;

  return (
    <div data-testid="review-checklist" className="space-y-3">
      <header className="space-y-1">
        <h3 className="font-display text-base font-semibold text-[var(--ink)]">
          Checklist editorial
        </h3>
        <p className="text-xs text-[var(--ink-muted)]">
          Campos obrigatórios e grafo bloqueiam a aprovação; comentários abertos e diferenças são
          avisos para a decisão do revisor.
        </p>
      </header>

      {blocked.length > 0 && (
        <div
          role="alert"
          data-testid="review-checklist-blocked"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900"
        >
          {REVIEW_BLOCKED_REASON}
        </div>
      )}

      {allOk && (
        <p
          role="status"
          data-testid="review-checklist-ready"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900"
        >
          Tudo pronto para publicar.
        </p>
      )}

      <ul className="space-y-2">
        {items.map((item) => (
          <li
            key={item.key}
            data-testid={`checklist-item-${item.key}`}
            className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 py-2.5"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="flex items-start gap-2 text-sm font-semibold text-[var(--ink)]">
                <StatusIcon status={item.status} />
                <span>{item.title}</span>
              </p>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_BADGES[item.status]}`}
              >
                {STATUS_LABELS[item.status]}
              </span>
            </div>
            <p className="mt-1 pl-6 text-xs text-[var(--ink-secondary)]">{item.detail}</p>

            {item.key === 'graph' && graphError && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 pl-6 text-xs text-rose-800">
                <span>Não foi possível verificar o grafo.</span>
                {onRetryGraph && (
                  <button
                    type="button"
                    onClick={onRetryGraph}
                    className="rounded-lg border border-rose-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-900 hover:bg-rose-100"
                  >
                    Verificar de novo
                  </button>
                )}
              </div>
            )}

            {item.issues && item.issues.length > 0 && (
              <ul className="mt-1.5 space-y-1 pl-6 text-xs text-[var(--ink-secondary)]">
                {item.issues.map((issue, index) => (
                  <li key={`${item.key}-${issue.label}-${index}`}>
                    <strong className="font-semibold text-[var(--ink)]">{issue.label}:</strong>{' '}
                    {issue.message}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
