import { AlertCircle } from 'lucide-react';
import { buildDescribedBy } from './FormField.js';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  description?: string;
}

interface SegmentedRadioGroupProps<T extends string> {
  id: string;
  name: string;
  legend: string;
  value: T;
  onChange: (next: T) => void;
  options: SegmentedOption<T>[];
  required?: boolean;
  hint?: string;
  error?: string;
  disabled?: boolean;
  className?: string;
}

export function SegmentedRadioGroup<T extends string>({
  id,
  name,
  legend,
  value,
  onChange,
  options,
  required = false,
  hint,
  error,
  disabled = false,
  className = '',
}: SegmentedRadioGroupProps<T>) {
  const describedBy = buildDescribedBy(id, {
    hasHint: Boolean(hint),
    hasError: Boolean(error),
  });

  return (
    <fieldset
      id={id}
      disabled={disabled}
      aria-describedby={describedBy}
      aria-invalid={error ? 'true' : 'false'}
      className={className}
    >
      <legend className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
        {legend}
        {required && (
          <span aria-hidden="true" className="ml-0.5 font-semibold text-[var(--accent)]">
            *
          </span>
        )}
      </legend>

      {hint && (
        <p id={`${id}-hint`} className="mb-1.5 text-[11px] leading-snug text-[var(--ink-muted)]">
          {hint}
        </p>
      )}

      <div className="cms-segmented-group" role="radiogroup" aria-label={legend}>
        {options.map((opt) => {
          const checked = value === opt.value;
          return (
            <label
              key={opt.value}
              title={opt.description}
              className="cms-segmented-option"
            >
              <input
                type="radio"
                name={name}
                value={opt.value}
                checked={checked}
                disabled={disabled}
                required={required}
                onChange={() => onChange(opt.value)}
                className="sr-only"
              />
              <span>{opt.label}</span>
            </label>
          );
        })}
      </div>

      {error && (
        <p
          id={`${id}-error`}
          className="mt-1 inline-flex items-start gap-1 text-xs font-medium text-red-700"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </fieldset>
  );
}
