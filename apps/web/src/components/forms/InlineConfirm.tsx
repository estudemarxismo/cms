import { useEffect, useRef } from 'react';

interface InlineConfirmProps {
  message: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning';
  layout?: 'compact' | 'banner';
  disabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  testId?: string;
  confirmTestId?: string;
  className?: string;
}

export function InlineConfirm({
  message,
  description,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  variant = 'danger',
  layout = 'compact',
  disabled = false,
  onConfirm,
  onCancel,
  testId,
  confirmTestId,
  className = '',
}: InlineConfirmProps) {
  const isWarning = variant === 'warning';
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    cancelButtonRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (disabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancelRef.current();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [disabled]);

  if (layout === 'banner') {
    const titleId = `${testId ?? 'inline-confirm'}-title`;
    return (
      <div
        role="alertdialog"
        aria-labelledby={titleId}
        data-testid={testId}
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
          isWarning
            ? 'border-amber-300 bg-amber-50/90 text-amber-950'
            : 'border-red-300 bg-red-50/90 text-red-950'
        } ${className}`.trim()}
      >
        <div>
          <p id={titleId} className="font-semibold">
            {message}
          </p>
          {description && (
            <p className={`mt-0.5 text-xs ${isWarning ? 'text-amber-900/90' : 'text-red-900/90'}`}>
              {description}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            ref={cancelButtonRef}
            type="button"
            disabled={disabled}
            onClick={onCancel}
            className={`rounded-lg border bg-white px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
              isWarning
                ? 'border-amber-300 text-amber-950 hover:bg-amber-100'
                : 'border-red-200 text-red-950 hover:bg-red-100'
            }`}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            data-testid={confirmTestId}
            disabled={disabled}
            onClick={onConfirm}
            className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-[var(--on-accent)] transition-colors hover:bg-red-800 disabled:opacity-50"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="group"
      aria-label={message}
      data-testid={testId}
      className={`inline-flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
        isWarning
          ? 'border-amber-300 bg-amber-50 text-amber-950'
          : 'border-red-200 bg-red-50 text-red-900'
      } ${className}`.trim()}
    >
      <span className="font-medium">{message}</span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          data-testid={confirmTestId}
          disabled={disabled}
          onClick={onConfirm}
          className="rounded bg-red-700 px-2 py-0.5 font-semibold text-[var(--on-accent)] hover:bg-red-800 disabled:opacity-50"
        >
          {confirmLabel}
        </button>
        <button
          ref={cancelButtonRef}
          type="button"
          disabled={disabled}
          onClick={onCancel}
          className={`rounded border bg-white px-2 py-0.5 disabled:opacity-50 ${
            isWarning
              ? 'border-amber-300 text-amber-950 hover:bg-amber-100'
              : 'border-red-200 text-red-900 hover:bg-red-100'
          }`}
        >
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}
