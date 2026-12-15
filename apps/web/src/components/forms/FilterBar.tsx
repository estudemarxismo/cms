import type { ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';

interface FilterBarProps {
  ariaLabel: string;
  totalCount: number;
  filteredCount: number;
  itemSingular?: string;
  itemPlural?: string;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  statusSuffix?: ReactNode;
  className?: string;
  gridClassName?: string;
  testId?: string;
  children: ReactNode;
}

export function FilterBar({
  ariaLabel,
  totalCount,
  filteredCount,
  itemSingular = 'item',
  itemPlural = 'itens',
  hasActiveFilters,
  onClearFilters,
  statusSuffix,
  className = 'cms-card p-4',
  gridClassName = 'grid gap-3 md:grid-cols-4',
  testId,
  children,
}: FilterBarProps) {
  const unit = totalCount === 1 ? itemSingular : itemPlural;

  return (
    <div role="search" aria-label={ariaLabel} data-testid={testId} className={className}>
      <div className={gridClassName}>{children}</div>

      {(totalCount > 0 || hasActiveFilters || Boolean(statusSuffix)) && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-2.5 text-xs text-[var(--ink-muted)]">
          <div className="flex flex-wrap items-center gap-2">
            <p aria-live="polite">
              Exibindo <strong className="font-semibold text-[var(--ink)]">{filteredCount}</strong> de{' '}
              <strong className="font-semibold text-[var(--ink)]">{totalCount}</strong> {unit}
            </p>
            {statusSuffix}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Limpar filtros
            </button>
          )}
        </div>
      )}
    </div>
  );
}
