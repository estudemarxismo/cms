import { useMemo, useState, type KeyboardEvent } from 'react';
import { Plus, X } from 'lucide-react';
import { FormField, buildDescribedBy } from './FormField.js';

function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export interface TagSuggestion {
  value: string;
  label: string;
  secondary?: string;
}

interface TagAutocompleteFieldProps {
  id: string;
  label: string;
  hint?: string;
  placeholder?: string;
  values: string[];
  onChange: (next: string[]) => void;
  suggestions?: TagSuggestion[];
  normalizeValue?: (raw: string) => string;
  chipMonospace?: boolean;
  addOnComma?: boolean;
  emptyMessage?: string;
  removeAriaPrefix?: string;
  disabled?: boolean;
  required?: boolean;
  error?: string;
  inputType?: 'search' | 'text';
  autoCorrectOff?: boolean;
  hideLabel?: boolean;
  className?: string;
  testId?: string;
}

export function TagAutocompleteField({
  id,
  label,
  hint,
  placeholder = 'Digite e pressione Enter para adicionar...',
  values,
  onChange,
  suggestions = [],
  normalizeValue = (raw) => raw.trim(),
  chipMonospace = false,
  addOnComma = false,
  emptyMessage = 'Nenhum item adicionado ainda.',
  removeAriaPrefix = 'Remover',
  disabled = false,
  required = false,
  error,
  inputType = 'text',
  autoCorrectOff = false,
  hideLabel = false,
  className = '',
  testId,
}: TagAutocompleteFieldProps) {
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const normalizedSet = useMemo(
    () => new Set(values.map((item) => normalizeSearchText(item))),
    [values],
  );

  const filteredSuggestions = useMemo(() => {
    const q = normalizeSearchText(query.trim());
    return suggestions
      .filter((item) => {
        if (normalizedSet.has(normalizeSearchText(item.value))) return false;
        if (!q) return true;
        return (
          normalizeSearchText(item.label).includes(q) ||
          normalizeSearchText(item.value).includes(q) ||
          (item.secondary ? normalizeSearchText(item.secondary).includes(q) : false)
        );
      })
      .slice(0, 8);
  }, [suggestions, normalizedSet, query]);

  function addRawItems(rawText: string) {
    const parts = addOnComma ? rawText.split(',') : [rawText];
    const next = [...values];
    const seen = new Set(values.map((v) => normalizeSearchText(v)));
    let changed = false;

    for (const part of parts) {
      const normalized = normalizeValue(part);
      if (!normalized) continue;
      const key = normalizeSearchText(normalized);
      if (seen.has(key)) continue;
      seen.add(key);
      next.push(normalized);
      changed = true;
    }

    if (changed) {
      onChange(next);
    }
    setQuery('');
    setHighlightedIndex(-1);
    setDropdownOpen(false);
  }

  function removeItem(target: string) {
    onChange(values.filter((item) => item !== target));
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;

    if (e.key === 'ArrowDown' && filteredSuggestions.length > 0) {
      e.preventDefault();
      setDropdownOpen(true);
      setHighlightedIndex((prev) => (prev + 1) % filteredSuggestions.length);
      return;
    }

    if (e.key === 'ArrowUp' && filteredSuggestions.length > 0) {
      e.preventDefault();
      setDropdownOpen(true);
      setHighlightedIndex((prev) =>
        prev <= 0 ? filteredSuggestions.length - 1 : prev - 1,
      );
      return;
    }

    if (e.key === 'Escape') {
      if (dropdownOpen) {
        e.preventDefault();
        setDropdownOpen(false);
        setHighlightedIndex(-1);
      }
      return;
    }

    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      if (!query.trim() && highlightedIndex < 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (highlightedIndex >= 0 && filteredSuggestions[highlightedIndex]) {
        addRawItems(filteredSuggestions[highlightedIndex].value);
      } else {
        addRawItems(query);
      }
      return;
    }

    if (addOnComma && e.key === ',' && query.trim()) {
      e.preventDefault();
      addRawItems(query);
    }
  }

  const listboxId = `${id}-listbox`;
  const showDropdown = dropdownOpen && filteredSuggestions.length > 0 && !disabled;
  const describedBy = buildDescribedBy(id, {
    hasHint: Boolean(hint),
    hasError: Boolean(error),
  });

  const inputElement = (
    <div data-testid={testId} className="space-y-2">
      <div className="flex gap-2">
        <input
          id={id}
          type={inputType}
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={showDropdown ? listboxId : undefined}
          aria-activedescendant={
            showDropdown && highlightedIndex >= 0
              ? `${id}-opt-${highlightedIndex}`
              : undefined
          }
          aria-autocomplete="list"
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={describedBy}
          disabled={disabled}
          value={query}
          onChange={(e) => {
            const nextVal = e.target.value;
            if (addOnComma && nextVal.includes(',')) {
              addRawItems(nextVal);
              return;
            }
            setQuery(nextVal);
            setDropdownOpen(true);
            setHighlightedIndex(-1);
          }}
          onFocus={() => {
            if (filteredSuggestions.length > 0) setDropdownOpen(true);
          }}
          onBlur={() => {
            setTimeout(() => setDropdownOpen(false), 120);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoCorrect={autoCorrectOff ? 'off' : undefined}
          autoCapitalize={autoCorrectOff ? 'none' : undefined}
          spellCheck={autoCorrectOff ? false : undefined}
          className={`cms-input flex-1 ${chipMonospace ? 'font-mono text-xs' : ''}`}
        />
        {!disabled && (
          <button
            type="button"
            disabled={!query.trim()}
            onClick={() => addRawItems(query)}
            aria-label={`Adicionar em ${label}`}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-45"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Adicionar
          </button>
        )}
      </div>

      {showDropdown && (
        <ul
          id={listboxId}
          role="listbox"
          className="overflow-hidden rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] text-xs shadow-sm"
        >
          {filteredSuggestions.map((sug, index) => (
            <li
              key={sug.value}
              id={`${id}-opt-${index}`}
              role="option"
              aria-selected={index === highlightedIndex}
            >
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  addRawItems(sug.value);
                }}
                className={`flex w-full justify-between gap-2 px-3 py-2 text-left transition-colors ${
                  index === highlightedIndex
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-hover)]'
                    : 'hover:bg-[var(--surface-subtle)]'
                }`}
              >
                <span className="font-medium">{sug.label}</span>
                {sug.secondary && (
                  <span className="font-mono text-[var(--ink-muted)]">{sug.secondary}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-1.5">
        {values.length === 0 ? (
          <p className="text-xs italic text-[var(--ink-muted)]">{emptyMessage}</p>
        ) : (
          values.map((item) => (
            <span
              key={item}
              className={`inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-1 text-xs text-[var(--ink)] ${
                chipMonospace ? 'font-mono' : ''
              }`}
            >
              <span>{item}</span>
              {!disabled && (
                <button
                  type="button"
                  aria-label={`${removeAriaPrefix} ${item}`}
                  onClick={() => removeItem(item)}
                  className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors hover:bg-red-100 hover:text-red-700"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              )}
            </span>
          ))
        )}
      </div>
    </div>
  );

  if (hideLabel) {
    return (
      <div className={className}>
        <label htmlFor={id} className="visually-hidden">
          {label}
        </label>
        {inputElement}
      </div>
    );
  }

  return (
    <FormField
      id={id}
      label={label}
      required={required}
      hint={hint}
      error={error}
      className={className}
    >
      {inputElement}
    </FormField>
  );
}
