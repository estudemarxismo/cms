import type { RefObject } from 'react';
import { AlertCircle } from 'lucide-react';

export interface ValidationSummaryItem {
  fieldKey: string;
  fieldId: string;
  label: string;
  message: string;
}

interface ValidationSummaryProps {
  title: string;
  items: ValidationSummaryItem[];
  summaryRef?: RefObject<HTMLDivElement | null>;
  onSelectField?: (fieldId: string) => void;
  testId?: string;
}

export function focusFieldById(fieldId: string) {
  const el = document.getElementById(fieldId);
  if (!el) return;
  let parent: HTMLElement | null = el.parentElement;
  while (parent) {
    if (parent.tagName === 'DETAILS' && !(parent as HTMLDetailsElement).open) {
      (parent as HTMLDetailsElement).open = true;
    }
    parent = parent.parentElement;
  }
  el.focus();
  if (typeof el.scrollIntoView === 'function') {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

export function ValidationSummary({
  title,
  items,
  summaryRef,
  onSelectField,
  testId = 'validation-summary',
}: ValidationSummaryProps) {
  if (!title && items.length === 0) return null;

  return (
    <div
      ref={summaryRef}
      tabIndex={-1}
      role="alert"
      data-testid={testId}
      className="rounded-xl border border-red-300 border-l-4 border-l-red-700 bg-red-50 px-4 py-3.5 text-sm text-red-950 outline-none focus-visible:ring-2 focus-visible:ring-red-700"
    >
      <div className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-red-950">{title}</p>
          {items.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs">
              {items.map((item) => (
                <li key={`${item.fieldKey}-${item.fieldId}`}>
                  <a
                    href={`#${item.fieldId}`}
                    onClick={(e) => {
                      e.preventDefault();
                      if (onSelectField) {
                        onSelectField(item.fieldId);
                      } else {
                        focusFieldById(item.fieldId);
                      }
                    }}
                    className="inline-flex min-h-6 flex-wrap items-center gap-1 py-1 font-medium text-red-900 underline decoration-red-400 underline-offset-2 hover:text-red-950 hover:decoration-red-700"
                  >
                    <strong>{item.label}:</strong>
                    <span>{item.message}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
