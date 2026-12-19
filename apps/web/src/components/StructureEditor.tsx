import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import {
  FormField,
  InlineConfirm,
  TagAutocompleteField,
  buildDescribedBy,
} from './forms/index.js';
// Import direto (e não pelo barrel `forms/index.ts`): o barrel é consumido pelo
// chunk inicial (`App.tsx`, `FormField`/`FilterBar`) e reexportar o quiz traria o
// controle inteiro para o caminho crítico — o `StructureEditor` é `lazy`.
import { QuizBuilderField } from './forms/QuizBuilderField.js';
// Idem para o construtor ISOTYPE (issue #50): controle pesado, usado só pelo
// editor estruturado (`lazy`) — fora do barrel para não entrar no chunk inicial.
import { IsotypeBuilderField } from './forms/IsotypeBuilderField.js';
import {
  asStructureItems,
  asStructureStringArray,
  fieldMessages,
  friendlyStructureMessage,
  type StructureFieldKind,
  type StructureFieldSpec,
  type StructureSpec,
  type StructureValidation,
} from '../lib/structure-editor.js';

/**
 * Props do `StructureEditor` — editor JSON genérico e reutilizável (issue #41).
 *
 * O componente é **controlado**: recebe o objeto (`value`) e devolve o objeto
 * inteiro alterado (`onChange`). Não conhece domínio nenhum — quem define os
 * campos é o `spec` e quem valida é o `validate` (schema Zod do shared).
 */
export interface StructureEditorProps {
  /** Descritor dos campos, na ordem de renderização. */
  spec: StructureSpec;
  /** Valor atual do objeto editado (campos desconhecidos são preservados). */
  value: Record<string, unknown>;
  /** Recebe o objeto completo já mesclado. */
  onChange: (next: Record<string, unknown>) => void;
  /**
   * Validação por schema (ex.: `validateSiteContentPayload` do
   * `@estudemarxismo/shared`, que é Zod). Sem ela, o componente não exibe erros.
   */
  validate?: (value: Record<string, unknown>) => StructureValidation;
  /** Mostra todos os erros (o shell liga depois da primeira tentativa de salvar). */
  showErrors?: boolean;
  /** Desabilita todos os controles (rascunho somente leitura). */
  disabled?: boolean;
  /** Prefixo dos `id` dos controles (`<idPrefix>-<key>`), usado nos links de validação. */
  idPrefix?: string;
  /** Nome acessível do grupo de campos. */
  ariaLabel?: string;
  /** Prefixo dos `data-testid`. */
  testId?: string;
}

function capitalize(word: string): string {
  return word.length > 0 ? `${word[0].toUpperCase()}${word.slice(1)}` : word;
}

function numberFieldValue(raw: unknown): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
  return typeof raw === 'string' ? raw : '';
}

/**
 * Editor JSON estruturado reutilizável do CMS.
 *
 * - Lista de itens tipados com **adicionar / remover / reordenar** (`↑`/`↓`),
 *   remoção sempre confirmada inline (`InlineConfirm`) e mudanças anunciadas em
 *   `role="status" aria-live="polite"`.
 * - Erros por campo (`aria-invalid` + `aria-describedby`) derivados do schema;
 *   a mensagem crua do Zod é traduzida por `friendlyStructureMessage`.
 * - Todos os controles vêm de `components/forms/` (`FormField`,
 *   `TagAutocompleteField`, `InlineConfirm`, `buildDescribedBy`), mantendo o
 *   padrão visual do Estúdio Modular.
 * - Campos do payload ausentes do `spec` **não** são removidos: cada alteração
 *   mescla (`{...item, [key]: next}`) e devolve o objeto completo.
 */
export function StructureEditor({
  spec,
  value,
  onChange,
  validate,
  showErrors = false,
  disabled = false,
  idPrefix = 'structure',
  ariaLabel,
  testId = 'structure-editor',
}: StructureEditorProps) {
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [confirmRemove, setConfirmRemove] = useState<{ listKey: string; index: number } | null>(
    null,
  );
  const [announcement, setAnnouncement] = useState('');

  const fieldErrors = useMemo<Record<string, string[]>>(() => {
    if (!validate) return {};
    const result = validate(value);
    return result.success ? {} : result.fieldErrors;
  }, [validate, value]);

  function markTouched(path: string) {
    setTouched((prev) => (prev[path] ? prev : { ...prev, [path]: true }));
  }

  function visibleError(path: string, kind: StructureFieldKind): string | undefined {
    if (!showErrors && !touched[path]) return undefined;
    // Listas já mostram cada erro no próprio item; o cabeçalho só exibe o erro do
    // array em si (`etapas: []`) — nunca os de `etapas.N.*`.
    const messages = kind === 'list' ? (fieldErrors[path] ?? []) : fieldMessages(fieldErrors, path);
    if (messages.length === 0) return undefined;
    return friendlyStructureMessage(messages[0], kind);
  }

  function setField(key: string, next: unknown) {
    onChange({ ...value, [key]: next });
  }

  function renderScalar(
    field: StructureFieldSpec,
    id: string,
    rawValue: unknown,
    onSet: (next: unknown) => void,
    onBlur: () => void,
    error: string | undefined,
  ) {
    const common = {
      id,
      'aria-invalid': error ? ('true' as const) : ('false' as const),
      'aria-describedby': buildDescribedBy(id, {
        hasHint: Boolean(field.hint),
        hasError: Boolean(error),
      }),
      disabled,
      onBlur,
    };

    if (field.kind === 'textarea') {
      return (
        <textarea
          {...common}
          rows={4}
          placeholder={field.placeholder}
          value={typeof rawValue === 'string' ? rawValue : ''}
          onChange={(e) => onSet(e.target.value)}
          className="cms-input"
        />
      );
    }

    if (field.kind === 'number') {
      return (
        <input
          {...common}
          type="number"
          inputMode="numeric"
          min={field.min}
          max={field.max}
          placeholder={field.placeholder}
          value={numberFieldValue(rawValue)}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === '') {
              onSet(undefined);
              return;
            }
            const parsed = Number(raw);
            onSet(Number.isFinite(parsed) ? parsed : undefined);
          }}
          className="cms-input"
        />
      );
    }

    if (field.kind === 'boolean') {
      return (
        <input
          {...common}
          type="checkbox"
          checked={rawValue === true}
          onChange={(e) => onSet(e.target.checked)}
          className="h-4 w-4 rounded border-[var(--border-control)] text-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        />
      );
    }

    if (field.kind === 'enum') {
      return (
        <select
          {...common}
          value={typeof rawValue === 'string' ? rawValue : ''}
          onChange={(e) => onSet(e.target.value)}
          className="cms-input"
        >
          <option value="">Selecione…</option>
          {(field.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      );
    }

    return (
      <input
        {...common}
        type="text"
        placeholder={field.placeholder}
        value={typeof rawValue === 'string' ? rawValue : ''}
        onChange={(e) => onSet(e.target.value)}
        className="cms-input"
      />
    );
  }

  /** Campo completo: tags têm primitivo próprio (rótulo/hint/erro embutidos). */
  function renderField(
    field: StructureFieldSpec,
    id: string,
    path: string,
    rawValue: unknown,
    onSet: (next: unknown) => void,
    onBlur: () => void,
    className = '',
  ) {
    const error = visibleError(path, field.kind);

    if (field.kind === 'tags') {
      return (
        <TagAutocompleteField
          key={path}
          id={id}
          label={field.label}
          hint={field.hint}
          values={asStructureStringArray(rawValue)}
          onChange={onSet}
          required={field.required}
          disabled={disabled}
          error={error}
          placeholder={field.placeholder}
          testId={`${testId}-${path.replace(/\./g, '-')}`}
          className={className}
        />
      );
    }

    // Objeto aninhado (`quiz` de uma etapa): o valor é um objeto, não um escalar —
    // o controle devolve o objeto completo e os erros internos são resolvidos pelo
    // caminho (`etapas.0.quiz.explicacao`).
    if (field.kind === 'quiz') {
      const quizValue =
        rawValue && typeof rawValue === 'object' && !Array.isArray(rawValue)
          ? (rawValue as Record<string, unknown>)
          : undefined;
      const errorsVisible = showErrors || Boolean(touched[path]);
      return (
        <QuizBuilderField
          key={path}
          id={id}
          label={field.label}
          hint={field.hint}
          required={field.required}
          disabled={disabled}
          value={quizValue}
          onChange={onSet}
          error={error}
          resolveError={
            errorsVisible
              ? (suffix) => {
                  const messages = fieldMessages(fieldErrors, `${path}.${suffix}`);
                  return messages.length > 0
                    ? friendlyStructureMessage(messages[0], 'text')
                    : undefined;
                }
              : undefined
          }
          minOptions={field.minOptions}
          maxOptions={field.maxOptions}
          onBlur={onBlur}
          onAnnounce={setAnnouncement}
          testId={`${testId}-${path.replace(/\./g, '-')}`}
          className={className}
        />
      );
    }

    // Objeto aninhado com **discriminador** (`explorador_isotype` do marco):
    // união discriminada do schema — o controle conhece as três variantes e os
    // erros internos são resolvidos pelo caminho
    // (`explorador_isotype.polo_a.rotulo`, `explorador_isotype.etapas.0.nota`).
    if (field.kind === 'isotype') {
      const isotypeValue =
        rawValue && typeof rawValue === 'object' && !Array.isArray(rawValue)
          ? (rawValue as Record<string, unknown>)
          : undefined;
      const errorsVisible = showErrors || Boolean(touched[path]);
      return (
        <IsotypeBuilderField
          key={path}
          id={id}
          label={field.label}
          hint={field.hint}
          required={field.required}
          disabled={disabled}
          value={isotypeValue}
          onChange={onSet}
          error={error}
          resolveError={
            errorsVisible
              ? (suffix) => {
                  const messages = fieldMessages(fieldErrors, `${path}.${suffix}`);
                  return messages.length > 0
                    ? friendlyStructureMessage(messages[0], 'text')
                    : undefined;
                }
              : undefined
          }
          minItems={field.minItems}
          maxItems={field.maxItems}
          onBlur={onBlur}
          onAnnounce={setAnnouncement}
          testId={`${testId}-${path.replace(/\./g, '-')}`}
          className={className}
        />
      );
    }

    return (
      <FormField
        key={path}
        id={id}
        label={field.label}
        required={field.required}
        hint={field.hint}
        error={error}
        className={className}
      >
        {renderScalar(field, id, rawValue, onSet, onBlur, error)}
      </FormField>
    );
  }

  function updateItems(field: StructureFieldSpec, items: Record<string, unknown>[]) {
    setField(field.key, items);
  }

  /**
   * Renumera o campo ordinal (`ordem`) para que a **posição na lista** seja a
   * própria ordem da trilha.
   *
   * Sem isto, mover uma etapa com `↑`/`↓` trocava o lugar dos itens mas deixava
   * `ordem` intacto — o site ordena por `ordem`, então o roteiro publicado sairia
   * diferente do que o editor mostra (issue #49).
   */
  function withRenumberedOrdinals(
    field: StructureFieldSpec,
    items: Record<string, unknown>[],
  ): Record<string, unknown>[] {
    const ordinalKey = field.ordinalKeys?.[0];
    if (!ordinalKey) return items;
    return items.map((item, position) => ({ ...item, [ordinalKey]: position + 1 }));
  }

  function moveItem(field: StructureFieldSpec, index: number, direction: -1 | 1) {
    const items = asStructureItems(value[field.key]);
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    updateItems(field, withRenumberedOrdinals(field, next));
    const noun = field.itemNoun ?? 'item';
    setAnnouncement(
      `${capitalize(noun)} ${index + 1} movida para a posição ${target + 1} de ${next.length}.`,
    );
  }

  function removeItem(field: StructureFieldSpec, index: number) {
    const items = asStructureItems(value[field.key]);
    const next = items.filter((_, position) => position !== index);
    updateItems(field, withRenumberedOrdinals(field, next));
    setConfirmRemove(null);
    const noun = field.itemNoun ?? 'item';
    setAnnouncement(`${capitalize(noun)} ${index + 1} removida. ${next.length} restante(s).`);
  }

  function addItem(field: StructureFieldSpec) {
    const items = asStructureItems(value[field.key]);
    const item: Record<string, unknown> = {};
    for (const sub of field.itemFields ?? []) {
      if (field.ordinalKeys?.includes(sub.key)) {
        item[sub.key] = items.length + 1;
      } else if (sub.kind === 'tags') {
        item[sub.key] = [];
      } else if (sub.kind === 'boolean') {
        item[sub.key] = false;
      } else if (sub.kind === 'number') {
        item[sub.key] = undefined;
      } else if (sub.kind === 'quiz') {
        // Objeto aninhado **opcional**: a etapa nasce sem verificação (o usuário
        // adiciona o quiz pelo próprio controle).
        continue;
      } else {
        item[sub.key] = '';
      }
    }
    const next = withRenumberedOrdinals(field, [...items, item]);
    updateItems(field, next);
    const noun = field.itemNoun ?? 'item';
    setAnnouncement(`${capitalize(noun)} ${next.length} adicionada.`);
  }

  function renderList(field: StructureFieldSpec) {
    const items = asStructureItems(value[field.key]);
    const noun = field.itemNoun ?? 'item';
    const listId = `${idPrefix}-${field.key}`;
    const listError = visibleError(field.key, 'list');

    return (
      <div key={field.key} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-medium leading-5 text-[var(--ink-secondary)]">
              {field.label}
              {field.required && (
                <span aria-hidden="true" className="ml-0.5 font-semibold text-[var(--accent)]">
                  *
                </span>
              )}
            </h4>
            {field.hint && (
              <p id={`${listId}-hint`} className="text-[11px] leading-snug text-[var(--ink-muted)]">
                {field.hint}
              </p>
            )}
          </div>
          <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
            {items.length} {items.length === 1 ? noun : `${noun}s`}
          </span>
        </div>

        {listError && (
          <p id={`${listId}-error`} className="text-xs font-medium text-red-700">
            {listError}
          </p>
        )}

        {items.length === 0 && (
          <p className="rounded-xl border border-dashed border-[var(--border-hairline)] px-4 py-5 text-sm text-[var(--ink-muted)]">
            {field.emptyMessage ?? 'Nenhum item ainda.'}
          </p>
        )}

        <ol className="space-y-3">
          {items.map((item, index) => {
            const titleRaw = field.itemTitleKey ? item[field.itemTitleKey] : undefined;
            const title = typeof titleRaw === 'string' ? titleRaw.trim() : '';
            return (
              <li key={index}>
                <fieldset
                  id={`${listId}-${index}`}
                  data-testid={`${testId}-${field.key}-item-${index}`}
                  className="cms-card space-y-3 p-4"
                >
                  <legend className="flex flex-wrap items-center gap-2 px-1 text-sm font-semibold text-[var(--ink)]">
                    <span>
                      {capitalize(noun)} {index + 1}
                    </span>
                    {title && (
                      <span className="text-xs font-normal text-[var(--ink-muted)]">— {title}</span>
                    )}
                  </legend>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Mover ${noun} ${index + 1} para cima`}
                      title="Mover para cima"
                      disabled={disabled || index === 0}
                      onClick={() => moveItem(field, index, -1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2 py-1 text-xs text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      Subir
                    </button>
                    <button
                      type="button"
                      aria-label={`Mover ${noun} ${index + 1} para baixo`}
                      title="Mover para baixo"
                      disabled={disabled || index === items.length - 1}
                      onClick={() => moveItem(field, index, 1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2 py-1 text-xs text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      Descer
                    </button>

                    {confirmRemove?.listKey === field.key && confirmRemove.index === index ? (
                      <InlineConfirm
                        message={`Remover ${noun} ${index + 1}?`}
                        description="Os dados preenchidos neste item serão perdidos ao salvar."
                        confirmLabel="Remover"
                        disabled={disabled}
                        onConfirm={() => removeItem(field, index)}
                        onCancel={() => setConfirmRemove(null)}
                        testId={`${testId}-${field.key}-${index}-confirm`}
                      />
                    ) : (
                      <button
                        type="button"
                        aria-label={`Remover ${noun} ${index + 1}`}
                        title="Remover item"
                        disabled={disabled}
                        onClick={() => setConfirmRemove({ listKey: field.key, index })}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-[var(--surface-pure)] px-2 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-40"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Remover
                      </button>
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    {(field.itemFields ?? []).map((sub) => {
                      // Listas aninhadas não são suportadas pelo editor genérico
                      // (trilhas/timeline não as usam). O valor é preservado, não editado.
                      if (sub.kind === 'list') return null;
                      const path = `${field.key}.${index}.${sub.key}`;
                      return renderField(
                        sub,
                        `${listId}-${index}-${sub.key}`,
                        path,
                        item[sub.key],
                        (next) => {
                          const current = asStructureItems(value[field.key]);
                          updateItems(
                            field,
                            current.map((entry, position) =>
                              position === index ? { ...entry, [sub.key]: next } : entry,
                            ),
                          );
                        },
                        () => markTouched(path),
                        sub.kind === 'textarea' || sub.kind === 'quiz' || sub.kind === 'isotype'
                          ? 'sm:col-span-2'
                          : '',
                      );
                    })}
                  </div>
                </fieldset>
              </li>
            );
          })}
        </ol>

        <button
          type="button"
          disabled={disabled}
          onClick={() => addItem(field)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--ink-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {field.addLabel ?? `Adicionar ${noun}`}
        </button>
      </div>
    );
  }

  return (
    <div role="group" aria-label={ariaLabel} data-testid={testId} className="space-y-4">
      {spec.fields.map((field) => {
        if (field.kind === 'list') return renderList(field);
        const path = field.key;
        return renderField(
          field,
          `${idPrefix}-${field.key}`,
          path,
          value[field.key],
          (next) => setField(field.key, next),
          () => markTouched(path),
        );
      })}

      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
