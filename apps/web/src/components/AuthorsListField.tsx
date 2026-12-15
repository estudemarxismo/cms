import { useMemo, useState } from 'react';
import { AlertCircle, Plus, User, X } from 'lucide-react';
import { formatAuthorsList, slugifyAuthorName, type AuthorRef } from '@estudemarxismo/shared';

interface AuthorsListFieldProps {
  authors: AuthorRef[];
  onChange: (next: AuthorRef[]) => void;
  suggestions?: AuthorRef[];
  disabled?: boolean;
  required?: boolean;
  error?: string;
  onBlur?: () => void;
}

export function AuthorsListField({
  authors,
  onChange,
  suggestions = [],
  disabled = false,
  required = true,
  error,
  onBlur,
}: AuthorsListFieldProps) {
  const [newAuthorName, setNewAuthorName] = useState('');

  const availableSuggestions = useMemo(() => {
    const existingSlugs = new Set(authors.map((a) => a.slug.toLowerCase()));
    const existingNames = new Set(authors.map((a) => a.nome.trim().toLowerCase()));
    const q = newAuthorName.trim().toLowerCase();

    return suggestions
      .filter((item) => {
        if (existingSlugs.has(item.slug.toLowerCase())) return false;
        if (existingNames.has(item.nome.trim().toLowerCase())) return false;
        if (!q) return true;
        return item.nome.toLowerCase().includes(q) || item.slug.toLowerCase().includes(q);
      })
      .slice(0, 6);
  }, [authors, suggestions, newAuthorName]);

  function addAuthor(nomeRaw: string, customSlug?: string) {
    const nome = nomeRaw.trim();
    if (nome.length < 2) return;
    const slug = (customSlug?.trim() || slugifyAuthorName(nome) || 'autor').toLowerCase();
    const alreadyExists = authors.some(
      (item) =>
        item.slug.toLowerCase() === slug || item.nome.trim().toLowerCase() === nome.toLowerCase(),
    );
    if (alreadyExists) {
      setNewAuthorName('');
      return;
    }
    onChange([...authors, { nome, slug }]);
    setNewAuthorName('');
  }

  function updateAuthor(index: number, patch: Partial<AuthorRef>) {
    onChange(
      authors.map((item, idx) => {
        if (idx !== index) return item;
        const nextNome = patch.nome ?? item.nome;
        const shouldAutoSlug =
          patch.slug === undefined &&
          patch.nome !== undefined &&
          item.slug === (slugifyAuthorName(item.nome) || 'autor');
        return {
          nome: nextNome,
          slug: patch.slug ?? (shouldAutoSlug ? slugifyAuthorName(nextNome) || item.slug : item.slug),
        };
      }),
    );
  }

  function removeAuthor(index: number) {
    onChange(authors.filter((_, idx) => idx !== index));
  }

  const formattedPreview = formatAuthorsList(authors);

  return (
    <div data-testid="authors-list-field" className="space-y-3 sm:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-baseline gap-0.5">
          <label
            htmlFor="ed-autor"
            className="block text-xs font-medium text-[var(--ink-secondary)]"
          >
            Autores da obra ({authors.length})
          </label>
          {required && (
            <span aria-hidden="true" className="text-xs font-semibold text-[var(--accent)]">
              *
            </span>
          )}
        </div>
        {formattedPreview && (
          <span className="text-[11px] text-[var(--ink-muted)]">
            Exibição: <strong className="font-medium text-[var(--ink)]">{formattedPreview}</strong>
          </span>
        )}
      </div>

      {/* Lista de autores adicionados */}
      {authors.length > 0 ? (
        <ul className="space-y-2">
          {authors.map((author, index) => (
            <li
              key={`${author.slug}-${index}`}
              data-testid={`author-row-${index}`}
              className="grid items-center gap-2 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-2.5 sm:grid-cols-[1fr_200px_auto]"
            >
              <div className="flex items-center gap-2">
                <User className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
                <input
                  type="text"
                  disabled={disabled}
                  aria-label={`Nome do autor ${index + 1}`}
                  value={author.nome}
                  onChange={(e) => updateAuthor(index, { nome: e.target.value })}
                  placeholder="Nome do autor"
                  className="cms-input bg-white text-xs"
                />
              </div>
              <input
                type="text"
                disabled={disabled}
                aria-label={`Slug do autor ${index + 1}`}
                value={author.slug}
                onChange={(e) => updateAuthor(index, { slug: e.target.value })}
                onBlur={onBlur}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="karl-marx"
                className="cms-input bg-white font-mono text-xs"
              />
              <button
                type="button"
                disabled={disabled}
                title={`Remover ${author.nome || 'autor'}`}
                aria-label={`Remover autor ${author.nome || index + 1}`}
                onClick={() => removeAuthor(index)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-white text-[var(--ink-muted)] transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--surface-card)] px-3 py-2 text-xs text-[var(--ink-muted)]">
          Nenhum autor adicionado ainda. Informe abaixo um ou mais autores desta obra.
        </p>
      )}

      {/* Adicionar novo autor */}
      <div className="flex flex-wrap gap-2">
        <input
          id="ed-autor"
          type="text"
          disabled={disabled}
          value={newAuthorName}
          onChange={(e) => setNewAuthorName(e.target.value)}
          onBlur={onBlur}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
              e.preventDefault();
              e.stopPropagation();
              addAuthor(newAuthorName);
            }
          }}
          placeholder="Adicionar autor (ex.: Friedrich Engels)..."
          aria-required={required ? 'true' : undefined}
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={error ? 'ed-autor-error' : undefined}
          className="cms-input min-w-[220px] flex-1"
        />
        <button
          type="button"
          disabled={disabled || newAuthorName.trim().length < 2}
          onClick={() => addAuthor(newAuthorName)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pure)] px-3 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Adicionar autor
        </button>
      </div>

      {/* Sugestões rápidas de autores do acervo */}
      {!disabled && availableSuggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-[var(--ink-muted)]">Sugestões do acervo:</span>
          {availableSuggestions.map((sug) => (
            <button
              key={sug.slug}
              type="button"
              onClick={() => addAuthor(sug.nome, sug.slug)}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
            >
              <Plus className="h-2.5 w-2.5" aria-hidden="true" />
              {sug.nome}
            </button>
          ))}
        </div>
      )}

      {error && (
        <p id="ed-autor-error" className="inline-flex items-start gap-1 text-xs font-medium text-red-700">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
