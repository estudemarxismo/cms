import type { ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';

export interface FieldCounterConfig {
  current: number;
  min?: number;
  recommendedMin?: number;
  recommendedMax?: number;
  max?: number;
  unit?: string;
}

export interface FormFieldProps {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  counter?: FieldCounterConfig;
  action?: ReactNode;
  className?: string;
  labelClassName?: string;
  children: ReactNode;
}

export function buildDescribedBy(
  id: string,
  options: { hasHint?: boolean; hasError?: boolean },
): string | undefined {
  const ids: string[] = [];
  if (options.hasHint) ids.push(`${id}-hint`);
  if (options.hasError) ids.push(`${id}-error`);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

export function RequiredFieldsLegend({ className = '' }: { className?: string }) {
  return (
    <p className={`text-xs text-[var(--ink-muted)] ${className}`.trim()}>
      <span aria-hidden="true" className="mr-0.5 font-semibold text-[var(--accent)]">
        *
      </span>
      Campos obrigatórios
    </p>
  );
}

function getCounterTone(counter: FieldCounterConfig): { textClass: string; suffix: string } {
  const { current, min, recommendedMin, recommendedMax, max } = counter;
  if (max !== undefined && current > max) {
    return { textClass: 'text-red-700 font-medium', suffix: ` (máx. ${max})` };
  }
  if (min !== undefined && current > 0 && current < min) {
    return { textClass: 'text-amber-800 font-medium', suffix: ` (mín. ${min})` };
  }
  if (recommendedMin !== undefined && recommendedMax !== undefined) {
    if (current >= recommendedMin && current <= recommendedMax) {
      return {
        textClass: 'text-emerald-800 font-medium',
        suffix: ` · ideal ${recommendedMin}–${recommendedMax}`,
      };
    }
    return {
      textClass: 'text-[var(--ink-muted)]',
      suffix: ` · ideal ${recommendedMin}–${recommendedMax}`,
    };
  }
  if (min !== undefined) {
    return { textClass: 'text-[var(--ink-muted)]', suffix: ` (mín. ${min})` };
  }
  return { textClass: 'text-[var(--ink-muted)]', suffix: '' };
}

export function FormField({
  id,
  label,
  required = false,
  hint,
  error,
  counter,
  action,
  className = '',
  labelClassName = '',
  children,
}: FormFieldProps) {
  const counterInfo = counter ? getCounterTone(counter) : null;

  return (
    <div className={className}>
      <div className="mb-1 flex min-h-5 flex-wrap items-center justify-between gap-2">
        <div className="flex items-baseline gap-0.5">
          <label
            htmlFor={id}
            className={`block text-xs font-medium leading-5 text-[var(--ink-secondary)] ${labelClassName}`.trim()}
          >
            {label}
          </label>
          {required && (
            <span aria-hidden="true" className="text-xs font-semibold leading-5 text-[var(--accent)]">
              *
            </span>
          )}
        </div>
        {action && <div className="flex shrink-0 items-center">{action}</div>}
      </div>

      {hint && (
        <p id={`${id}-hint`} className="mb-1.5 text-[11px] leading-snug text-[var(--ink-muted)]">
          {hint}
        </p>
      )}

      {children}

      {(error || counterInfo) && (
        <div className="mt-1 flex flex-wrap items-start justify-between gap-2">
          {error ? (
            <p
              id={`${id}-error`}
              className="inline-flex items-start gap-1 text-xs font-medium text-red-700"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </p>
          ) : (
            <span />
          )}

          {counter && counterInfo && (
            <span
              data-testid={`${id}-counter`}
              aria-live="polite"
              className={`ml-auto font-mono text-[11px] ${counterInfo.textClass}`}
            >
              {counter.current} {counter.unit ?? 'caracteres'}
              {counterInfo.suffix}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
