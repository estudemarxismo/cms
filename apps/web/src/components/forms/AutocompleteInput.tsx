import { useMemo, useState, type KeyboardEvent } from 'react';
import { FormField, buildDescribedBy } from './FormField.js';

export interface AutocompleteOption {
  value: string;
  label?: string;
  secondary?: string;
}

interface AutocompleteInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  onBlur?: () => void;
  suggestions: AutocompleteOption[];
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  hint?: string;
  error?: string;
  maxSuggestions?: number;
  className?: string;
  testId?: string;
}

function normalizeSearch(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function AutocompleteInput({
  id,
  label,
  value,
  onChange,
  onBlur,
  suggestions,
  required = false,
  disabled = false,
  placeholder,
  hint,
  error,
  maxSuggestions = 8,
  className = '',
  testId,
}: AutocompleteInputProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isFiltering, setIsFiltering] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const filteredSuggestions = useMemo(() => {
    const q = isFiltering ? normalizeSearch(value) : '';
    const matches = suggestions.filter((sug) => {
      if (!q) return true;
      const hay = normalizeSearch(`${sug.value} ${sug.label ?? ''} ${sug.secondary ?? ''}`);
      return hay.includes(q);
    });
    return matches.slice(0, maxSuggestions);
  }, [suggestions, value, isFiltering, maxSuggestions]);

  function selectOption(opt: AutocompleteOption) {
    onChange(opt.value);
    setDropdownOpen(false);
    setIsFiltering(false);
    setHighlightedIndex(-1);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;

    if (e.key === 'ArrowDown') {
      if (filteredSuggestions.length === 0) return;
      e.preventDefault();
      setDropdownOpen(true);
      setHighlightedIndex((prev) => (prev + 1) % filteredSuggestions.length);
      return;
    }

    if (e.key === 'ArrowUp') {
      if (filteredSuggestions.length === 0) return;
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
      if (dropdownOpen && highlightedIndex >= 0 && filteredSuggestions[highlightedIndex]) {
        e.preventDefault();
        e.stopPropagation();
        selectOption(filteredSuggestions[highlightedIndex]);
      }
    }
  }

  const listboxId = `${id}-listbox`;
  const showDropdown = dropdownOpen && filteredSuggestions.length > 0 && !disabled;
  const describedBy = buildDescribedBy(id, {
    hasHint: Boolean(hint),
    hasError: Boolean(error),
  });

  return (
    <FormField
      id={id}
      label={label}
      required={required}
      hint={hint}
      error={error}
      className={className}
    >
      <div data-testid={testId} className="relative">
        <input
          id={id}
          type="text"
          role="combobox"
          required={required}
          disabled={disabled}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setIsFiltering(true);
            setDropdownOpen(true);
            setHighlightedIndex(-1);
          }}
          onFocus={() => {
            if (!disabled) {
              setIsFiltering(false);
              setDropdownOpen(true);
            }
          }}
          onBlur={() => {
            setDropdownOpen(false);
            setIsFiltering(false);
            setHighlightedIndex(-1);
            onBlur?.();
          }}
          onKeyDown={handleKeyDown}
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
          autoComplete="off"
          placeholder={placeholder}
          className="cms-input"
        />

        {showDropdown && (
          <ul
            id={listboxId}
            role="listbox"
            className="absolute right-0 left-0 z-20 mt-1 max-h-52 overflow-y-auto rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] text-xs shadow-md"
          >
            {filteredSuggestions.map((sug, index) => {
              const isSelected = normalizeSearch(sug.value) === normalizeSearch(value);
              return (
                <li
                  key={sug.value}
                  id={`${id}-opt-${index}`}
                  role="option"
                  aria-selected={index === highlightedIndex || isSelected}
                >
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectOption(sug);
                    }}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors ${
                      index === highlightedIndex
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-hover)]'
                        : isSelected
                          ? 'bg-[var(--surface-subtle)] font-semibold text-[var(--ink)]'
                          : 'hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    <span className="truncate font-medium">{sug.label ?? sug.value}</span>
                    {sug.secondary && (
                      <span className="shrink-0 font-mono text-[10px] text-[var(--ink-muted)]">
                        {sug.secondary}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </FormField>
  );
}
