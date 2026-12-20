import type { DraftDiff, DraftDiffField, DraftDiffLine } from '@estudemarxismo/shared';
import { AlertCircle } from 'lucide-react';
import { describeDiffSummary } from '../../lib/editorial-review.js';

/** Prefixo textual de cada linha (nunca depender só de cor — WCAG 1.4.1). */
const LINE_PREFIX: Record<DraftDiffLine['type'], string> = {
  added: '+',
  removed: '−',
  unchanged: '=',
};

/** Rótulo acessível de cada linha do diff. */
const LINE_ACCESSIBLE_LABEL: Record<DraftDiffLine['type'], string> = {
  added: 'linha adicionada',
  removed: 'linha removida',
  unchanged: 'linha inalterada',
};

/** Classes de fundo por tipo de linha (o texto continua em `--ink`, contraste AA). */
const LINE_STYLES: Record<DraftDiffLine['type'], string> = {
  added: 'bg-emerald-50 text-[var(--ink)]',
  removed: 'bg-rose-50 text-[var(--ink)]',
  unchanged: 'text-[var(--ink-secondary)]',
};

/** Limite de caracteres por valor de campo (payloads longos viram resumo). */
const FIELD_VALUE_LIMIT = 600;

/**
 * Converte um valor `unknown` do payload em texto exibível, truncando o excesso.
 *
 * @param value Valor antes/depois do campo no diff.
 * @returns Texto legível (`—` para nulo/vazio) com no máximo {@link FIELD_VALUE_LIMIT} caracteres.
 * @example
 * ```ts
 * fieldValue(null); // '—'
 * fieldValue({ autor: 'Karl Marx' }); // '{"autor":"Karl Marx"}'
 * ```
 */
function fieldValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > FIELD_VALUE_LIMIT ? `${text.slice(0, FIELD_VALUE_LIMIT)}…` : text;
}

function FieldRow({ field, duplicatedLabel }: { field: DraftDiffField; duplicatedLabel: boolean }) {
  return (
    <div
      data-testid={`diff-field-${field.field}`}
      className="grid gap-1 border-b border-[var(--border-hairline)] px-3 py-2.5 last:border-b-0 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] sm:gap-3"
    >
      <dt className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
        {field.label}
        {/* O backend devolve `title` e `payload.titulo` (ambos "Título"): sem o
            caminho técnico, duas linhas ficariam idênticas para o revisor. */}
        {duplicatedLabel && (
          <span className="font-mono text-[10px] font-normal text-[var(--ink-muted)]">
            {field.field}
          </span>
        )}
        <span
          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
            field.changed
              ? 'border-amber-200 bg-amber-50 text-amber-900'
              : 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-muted)]'
          }`}
        >
          {field.changed ? 'Alterado' : 'Sem alteração'}
        </span>
      </dt>
      <dd className="min-w-0 space-y-1 text-xs text-[var(--ink-secondary)]">
        <p className="break-words">
          <span className="font-semibold text-[var(--ink-muted)]">Publicado: </span>
          <span className="whitespace-pre-wrap">{fieldValue(field.before)}</span>
        </p>
        <p className="break-words">
          <span className="font-semibold text-[var(--ink-muted)]">Rascunho: </span>
          <span className="whitespace-pre-wrap">{fieldValue(field.after)}</span>
        </p>
      </dd>
    </div>
  );
}

export interface DiffViewProps {
  /** Diff devolvido por `GET /api/drafts/:id/diff` (nulo enquanto carrega). */
  diff: DraftDiff | null;
  /** Requisição em andamento. */
  loading: boolean;
  /** Mensagem de erro da aba (falha não derruba as outras abas). */
  error: string | null;
  /** Recarrega o diff. */
  onRetry: () => void;
}

/**
 * Aba **Comparação** da revisão editorial (issue #15).
 *
 * Renderiza o `DraftDiff` calculado no servidor (spec R8 — o cliente não
 * recalcula): campo-a-campo em `<dl>` e o corpo em linhas com prefixo textual
 * **e** `aria-label` por linha. Mídia/anexos não entram na comparação.
 *
 * @param props Diff, estado de carga/erro e o retry.
 * @returns Painel somente leitura da comparação rascunho × publicado.
 * @example
 * ```tsx
 * <DiffView diff={diff} loading={diffLoading} error={diffError} onRetry={loadDiff} />
 * ```
 */
export function DiffView({ diff, loading, error, onRetry }: DiffViewProps) {
  if (loading && !diff) {
    return (
      <p role="status" data-testid="diff-loading" className="text-sm text-[var(--ink-muted)]">
        Carregando a comparação…
      </p>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        data-testid="diff-error"
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-900"
      >
        <span className="inline-flex items-start gap-2">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {error}
        </span>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-900 hover:bg-rose-100"
        >
          Tentar de novo
        </button>
      </div>
    );
  }

  if (!diff) return null;

  const unchanged =
    diff.summary.fieldsChanged === 0 &&
    diff.summary.linesAdded === 0 &&
    diff.summary.linesRemoved === 0;

  // Contagem por rótulo: o contrato devolve `title` E `payload.titulo` com o
  // mesmo rótulo — nesses casos o caminho técnico aparece como desambiguador.
  const labelCounts = new Map<string, number>();
  for (const field of diff.fields) {
    labelCounts.set(field.label, (labelCounts.get(field.label) ?? 0) + 1);
  }

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h3 className="font-display text-base font-semibold text-[var(--ink)]">
          Rascunho × versão publicada
        </h3>
        <p className="text-xs text-[var(--ink-muted)]">
          Comparação calculada no servidor — não é editável. Mídia e anexos não entram na
          comparação.
        </p>
        <p
          data-testid="diff-summary"
          className="font-mono text-xs font-medium text-[var(--ink-secondary)]"
        >
          {describeDiffSummary(diff.summary)}
        </p>
      </header>

      {unchanged ? (
        <p data-testid="diff-unchanged" className="text-sm text-[var(--ink-secondary)]">
          Sem diferenças em relação à versão publicada.
        </p>
      ) : null}

      {!diff.hasBase && (
        <p
          data-testid="diff-no-base"
          className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900"
        >
          Este conteúdo ainda não tem versão publicada — tudo aqui é novo.
        </p>
      )}

      <dl
        data-testid="diff-fields"
        className="overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)]"
      >
        {diff.fields.map((field) => (
          <FieldRow
            key={field.field}
            field={field}
            duplicatedLabel={labelCounts.get(field.label) !== undefined && labelCounts.get(field.label)! > 1}
          />
        ))}
      </dl>

      <div
        role="region"
        aria-label="Diferenças do corpo do texto"
        tabIndex={0}
        data-testid="diff-lines"
        className="max-h-[28rem] overflow-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
      >
        <ol className="divide-y divide-[var(--border-hairline)] font-mono text-xs">
          {diff.lines.map((line, index) => (
            <li
              // A lista é posicional e o texto pode repetir: índice é a chave estável.
              key={`${line.type}-${line.beforeLine ?? 'x'}-${line.afterLine ?? 'x'}-${index}`}
              aria-label={LINE_ACCESSIBLE_LABEL[line.type]}
              className={`flex gap-2 px-3 py-1 ${LINE_STYLES[line.type]}`}
            >
              <span aria-hidden="true" className="shrink-0 text-[var(--ink-muted)]">
                {String(line.beforeLine ?? '').padStart(4, ' ')} {String(line.afterLine ?? '').padStart(4, ' ')}
              </span>
              <span aria-hidden="true" className="w-3 shrink-0 font-semibold">
                {LINE_PREFIX[line.type]}
              </span>
              <span className="min-w-0 break-words whitespace-pre-wrap">{line.text}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
