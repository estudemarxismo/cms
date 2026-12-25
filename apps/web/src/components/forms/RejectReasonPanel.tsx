import { XCircle } from 'lucide-react';
import { isPrimaryActionShortcut } from '../../lib/shortcuts.js';

interface RejectReasonPanelProps {
  id: string;
  value: string;
  onChange: (next: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  disabled?: boolean;
  title?: string;
  description?: string;
  placeholder?: string;
  testId?: string;
  compact?: boolean;
}

export function RejectReasonPanel({
  id,
  value,
  onChange,
  onConfirm,
  onCancel,
  disabled = false,
  title,
  description,
  placeholder = 'Descreva o que precisa ser ajustado (ex.: fonte, referências, revisão ortográfica ou termos do glossário)...',
  testId,
  compact = false,
}: RejectReasonPanelProps) {
  return (
    <div
      data-testid={testId}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape' && !disabled) {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
          return;
        }
        if (isPrimaryActionShortcut(e) && !disabled) {
          e.preventDefault();
          e.stopPropagation();
          onConfirm();
        }
      }}
      className={`rounded-xl border border-rose-200 bg-rose-50/75 ${compact ? 'p-3.5' : 'p-4'}`}
    >
      {title && (
        <div className="flex items-center gap-2 text-sm font-semibold text-rose-950">
          <XCircle className="h-4 w-4 text-rose-700" aria-hidden="true" />
          {title}
        </div>
      )}
      {description && <p className="mt-1 text-xs text-rose-900/90">{description}</p>}

      <label
        htmlFor={id}
        className={`${title || description ? 'mt-3' : ''} mb-1.5 block text-xs font-semibold text-rose-950`.trim()}
      >
        Motivo da recusa / orientações para o escritor (opcional)
      </label>
      <textarea
        id={id}
        rows={3}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`cms-input bg-white ${compact ? 'text-xs' : 'text-sm'}`}
      />
      <div className={`${compact ? 'mt-2.5' : 'mt-3'} flex flex-wrap items-center justify-between gap-2`}>
        <span className="text-[11px] text-rose-900/75">
          <kbd className="rounded border border-rose-200 bg-white px-1 py-0.5 font-mono text-[10px]">
            Enter
          </kbd>{' '}
          quebra linha ·{' '}
          <kbd className="rounded border border-rose-200 bg-white px-1 py-0.5 font-mono text-[10px]">
            Ctrl+Enter
          </kbd>{' '}
          confirma
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={onCancel}
            className="rounded-lg border border-[var(--border-control)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={disabled}
            title="Confirmar recusa (Ctrl+Enter)"
            onClick={onConfirm}
            className={`inline-flex items-center gap-1.5 rounded-lg bg-rose-700 py-1.5 text-xs font-semibold text-[var(--on-accent)] transition-colors hover:bg-rose-800 disabled:opacity-60 ${
              compact ? 'px-3' : 'px-3.5'
            }`}
          >
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
            Confirmar recusa
          </button>
        </div>
      </div>
    </div>
  );
}
