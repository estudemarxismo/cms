import { Suspense } from 'react';
import type { CategoryId, Draft, NivelLeitura } from '@estudemarxismo/shared';
import { MdxPreview } from '../MdxPreview.js';
import { isContentDraftTarget } from '../../lib/editorial-review.js';
import { STRUCTURE_PREVIEWS } from '../../lib/structure-preview.js';
import { getStructureSpec } from '../../lib/structure-specs.js';

/** Lê uma string não-vazia do payload (sem lançar em campo ausente). */
function readText(payload: Record<string, unknown>, key: string | undefined): string | undefined {
  if (!key) return undefined;
  const value = payload[key];
  return typeof value === 'string' && value.trim() ? value : undefined;
}

/** Lê um número finito do payload. */
function readNumber(payload: Record<string, unknown>, key: string | undefined): number | undefined {
  if (!key) return undefined;
  const value = payload[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export interface ReviewPreviewProps {
  /** Rascunho completo (payload + corpo) devolvido por `GET /api/drafts/:id`. */
  draft: Draft;
}

/**
 * Aba **Prévia** da revisão editorial (issue #15): o conteúdo como o site o
 * renderiza, em modo somente leitura.
 *
 * Não há editor/player paralelo: `textos`/`analises` e o corpo do glossário usam
 * o `MdxPreview`; `trilhas`/`timeline` usam o registro `lib/structure-preview.ts`
 * (os mesmos componentes do editor estruturado, carregados por `lazy`).
 *
 * @param props Rascunho a pré-visualizar.
 * @returns Prévia renderizada do conteúdo (ou os campos do alvo estrutural).
 * @example
 * ```tsx
 * <ReviewPreview draft={draft} />
 * ```
 */
export function ReviewPreview({ draft }: ReviewPreviewProps) {
  const spec = isContentDraftTarget(draft.targetType) ? getStructureSpec(draft.targetType) : null;
  const previewSpec = spec?.preview;
  const PreviewComponent = previewSpec ? STRUCTURE_PREVIEWS[previewSpec.kind] : null;
  const bodyPreview = spec?.body?.preview;

  const textPreview = (
    <MdxPreview
      title={draft.title}
      bodyMdx={draft.bodyMdx}
      author={readText(draft.payload, bodyPreview?.authorKey ?? 'autor')}
      category={readText(draft.payload, bodyPreview?.categoryKey ?? 'categoria_principal') as
        | CategoryId
        | undefined}
      level={readText(draft.payload, bodyPreview?.levelKey ?? 'nivel_leitura') as
        | NivelLeitura
        | undefined}
      readingTimeMin={readNumber(
        draft.payload,
        bodyPreview?.readingTimeKey ?? 'tempo_leitura_min',
      )}
      summary={readText(draft.payload, bodyPreview?.summaryKey ?? 'resumo')}
    />
  );

  return (
    <div data-testid="review-preview" className="space-y-3">
      {PreviewComponent && (
        <div className="space-y-2">
          {previewSpec?.note && (
            <p className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
              {previewSpec.note}
            </p>
          )}
          <Suspense
            fallback={
              <p role="status" className="text-sm text-[var(--ink-muted)]">
                Carregando a pré-visualização…
              </p>
            }
          >
            <PreviewComponent payload={draft.payload} />
          </Suspense>
        </div>
      )}

      {bodyPreview || !spec ? textPreview : null}

      {spec && !bodyPreview && !PreviewComponent && (
        <dl className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)]">
          {spec.fields.map((field) => (
            <div
              key={field.key}
              className="grid gap-1 border-b border-[var(--border-hairline)] px-3 py-2 text-xs last:border-b-0 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] sm:gap-3"
            >
              <dt className="font-semibold text-[var(--ink)]">{field.label}</dt>
              <dd className="min-w-0 break-words whitespace-pre-wrap text-[var(--ink-secondary)]">
                {formatStructureValue(draft.payload[field.key])}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {!isContentDraftTarget(draft.targetType) && (
        <dl
          data-testid="review-preview-structural"
          className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)]"
        >
          <div className="border-b border-[var(--border-hairline)] px-3 py-2">
            <dt className="text-sm font-semibold text-[var(--ink)]">{draft.title || draft.slug}</dt>
            <dd className="text-xs text-[var(--ink-muted)]">
              Alvo estrutural do portal ({draft.targetType}) — a prévia visual fica na área do
              Webmaster.
            </dd>
          </div>
          {Object.entries(draft.payload).map(([key, value]) => (
            <div
              key={key}
              className="grid gap-1 border-b border-[var(--border-hairline)] px-3 py-2 text-xs last:border-b-0 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] sm:gap-3"
            >
              <dt className="font-semibold text-[var(--ink)]">{key}</dt>
              <dd className="min-w-0 break-words whitespace-pre-wrap text-[var(--ink-secondary)]">
                {formatStructureValue(value)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** Serializa um valor de payload estruturado para leitura (listas/objetos em JSON). */
function formatStructureValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
    return value.length > 0 ? value.join(', ') : '—';
  }
  return JSON.stringify(value);
}
