import { useState } from 'react';
import { CheckCircle2, Plus, Trash2, X } from 'lucide-react';
import { FormField, buildDescribedBy } from './FormField.js';
import { InlineConfirm } from './InlineConfirm.js';

/**
 * Campos internos do objeto de quiz (`SITE_CONTENT_SCHEMAS.trilhas.etapas[].quiz`).
 *
 * A regra de negócio (2–4 alternativas, exatamente uma correta, explicação
 * obrigatória) **não** é duplicada aqui: o `StructureEditor` valida pelo schema
 * Zod do `@estudemarxismo/shared` e passa as mensagens por `resolveError`. Este
 * controle apenas impede, na UX, criar o que o schema reprovaria
 * (`minOptions`/`maxOptions` desabilitam os botões) e mantém o objeto com a
 * forma esperada a cada edição.
 */
export interface QuizBuilderFieldProps {
  /** `id` raiz do bloco — os controles internos derivam dele (`<id>-pergunta`…). */
  id: string;
  label: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  /** Valor atual do objeto de quiz; `undefined` = etapa sem verificação. */
  value: Record<string, unknown> | undefined;
  /** Devolve o objeto completo já normalizado (ou `undefined` ao remover). */
  onChange: (next: Record<string, unknown> | undefined) => void;
  /** Erro do bloco como um todo (ex.: quiz obrigatório e ausente). */
  error?: string;
  /**
   * Mensagem amigável de uma parte do quiz, resolvida pelo pai a partir dos
   * `fieldErrors` do schema (`pergunta`, `opcoes.0`, `explicacao`,
   * `resposta_correta`). Ausente = sem erros a exibir.
   */
  resolveError?: (suffix: string) => string | undefined;
  /** Mínimo de alternativas (padrão 2 — igual ao schema). */
  minOptions?: number;
  /** Máximo de alternativas (padrão 4 — igual ao schema). */
  maxOptions?: number;
  /** Marca o bloco como tocado quando um dos controles perde o foco. */
  onBlur?: () => void;
  /** Anúncio acessível (`aria-live` do pai) para alterações estruturais. */
  onAnnounce?: (message: string) => void;
  className?: string;
  testId?: string;
}

const OPTION_LETTERS = 'ABCDEFGH';

/** Alternativa no formato `A.`, `B.`… usado nas listas e nos rótulos acessíveis. */
function optionLetter(index: number): string {
  return OPTION_LETTERS[index] ?? String(index + 1);
}

/**
 * Construtor de **verificação rápida (quiz)** de uma etapa de trilha (issue #49).
 *
 * Comportamento:
 * - a etapa pode não ter quiz (campo opcional do schema) — o bloco começa como um
 *   botão "Adicionar verificação", e o quiz inteiro pode ser removido com
 *   confirmação inline;
 * - as alternativas são uma lista com adicionar/remover (desabilitados nos limites
 *   `minOptions`/`maxOptions`) e um `radio` que marca **a** correta — exatamente
 *   uma, por construção;
 * - todas as edições devolvem o objeto completo (`pergunta`, `opcoes`,
 *   `resposta_correta`, `explicacao`), para o `onChange` do editor apenas mesclar.
 */
export function QuizBuilderField({
  id,
  label,
  hint,
  required = false,
  disabled = false,
  value,
  onChange,
  error,
  resolveError,
  minOptions = 2,
  maxOptions = 4,
  onBlur,
  onAnnounce,
  className = '',
  testId = 'quiz-builder',
}: QuizBuilderFieldProps) {
  const [confirmRemove, setConfirmRemove] = useState(false);

  const question = typeof value?.pergunta === 'string' ? value.pergunta : '';
  const options = Array.isArray(value?.opcoes)
    ? value.opcoes.map((option) => (typeof option === 'string' ? option : String(option ?? '')))
    : [];
  const correctIndex = typeof value?.resposta_correta === 'number' ? value.resposta_correta : 0;
  const explanation = typeof value?.explicacao === 'string' ? value.explicacao : '';

  const optionsError = resolveError?.('resposta_correta');

  function emit(patch: Partial<Record<'pergunta' | 'opcoes' | 'resposta_correta' | 'explicacao', unknown>>) {
    onChange({
      pergunta: patch.pergunta ?? question,
      opcoes: (patch.opcoes as string[] | undefined) ?? options,
      resposta_correta: (patch.resposta_correta as number | undefined) ?? correctIndex,
      explicacao: patch.explicacao ?? explanation,
    });
  }

  function addQuiz() {
    onChange({ pergunta: '', opcoes: ['', ''], resposta_correta: 0, explicacao: '' });
    onAnnounce?.('Verificação rápida adicionada à etapa.');
  }

  function removeQuiz() {
    onChange(undefined);
    setConfirmRemove(false);
    onAnnounce?.('Verificação rápida removida da etapa.');
  }

  function setOption(index: number, next: string) {
    emit({ opcoes: options.map((option, position) => (position === index ? next : option)) });
  }

  function addOption() {
    if (options.length >= maxOptions) return;
    emit({ opcoes: [...options, ''] });
    onAnnounce?.(`Alternativa ${optionLetter(options.length)} adicionada.`);
  }

  function removeOption(index: number) {
    if (options.length <= minOptions) return;
    const next = options.filter((_, position) => position !== index);
    // A alternativa correta não pode "apontar" para fora da lista ao remover.
    const nextCorrect =
      correctIndex === index
        ? 0
        : correctIndex > index
          ? correctIndex - 1
          : Math.min(correctIndex, next.length - 1);
    emit({ opcoes: next, resposta_correta: Math.max(0, nextCorrect) });
    onAnnounce?.(`Alternativa ${optionLetter(index)} removida. ${next.length} restantes.`);
  }

  if (!value) {
    return (
      <div className={`space-y-1.5 ${className}`.trim()} data-testid={testId}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium leading-5 text-[var(--ink-secondary)]">
            {label}
            {required && (
              <span aria-hidden="true" className="ml-0.5 font-semibold text-[var(--accent)]">
                *
              </span>
            )}
          </p>
          <button
            type="button"
            data-testid={`${testId}-add`}
            disabled={disabled}
            onClick={addQuiz}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--ink-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Adicionar verificação
          </button>
        </div>
        {hint && <p className="text-[11px] leading-snug text-[var(--ink-muted)]">{hint}</p>}
        {error && (
          <p id={`${id}-error`} className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <fieldset
      id={id}
      tabIndex={-1}
      data-testid={testId}
      aria-describedby={hint ? `${id}-hint` : undefined}
      className={`cms-card space-y-3 p-4 outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${className}`.trim()}
    >
      <legend className="flex flex-wrap items-center gap-2 px-1 text-xs font-semibold text-[var(--ink)]">
        {label}
        {required && (
          <span aria-hidden="true" className="font-semibold text-[var(--accent)]">
            *
          </span>
        )}
      </legend>

      {hint && (
        <p id={`${id}-hint`} className="text-[11px] leading-snug text-[var(--ink-muted)]">
          {hint}
        </p>
      )}

      {error && (
        <p id={`${id}-error`} className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}

      <FormField
        id={`${id}-pergunta`}
        label="Pergunta"
        required
        error={resolveError?.('pergunta')}
      >
        <input
          id={`${id}-pergunta`}
          type="text"
          value={question}
          disabled={disabled}
          onBlur={onBlur}
          onChange={(e) => emit({ pergunta: e.target.value })}
          aria-invalid={resolveError?.('pergunta') ? 'true' : 'false'}
          aria-describedby={buildDescribedBy(`${id}-pergunta`, {
            hasError: Boolean(resolveError?.('pergunta')),
          })}
          className="cms-input"
          data-testid={`${testId}-pergunta`}
        />
      </FormField>

      <div id={`${id}-resposta-correta`} tabIndex={-1} className="space-y-2 outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]">
        <p className="text-xs font-medium leading-5 text-[var(--ink-secondary)]">
          Alternativas
          <span aria-hidden="true" className="ml-0.5 font-semibold text-[var(--accent)]">
            *
          </span>
          <span className="ml-1 font-normal text-[var(--ink-muted)]">
            (marque a correta)
          </span>
        </p>

        {optionsError && (
          <p id={`${id}-resposta-correta-error`} className="text-xs font-medium text-red-700">
            {optionsError}
          </p>
        )}

        <ul className="space-y-2">
          {options.map((option, index) => {
            const optionError = resolveError?.(`opcoes.${index}`);
            return (
              <li key={index} className="space-y-1">
                <div className="flex items-center gap-2">
                  <label
                    className="inline-flex shrink-0 items-center gap-1.5 text-xs text-[var(--ink-secondary)]"
                    title="Marcar como alternativa correta"
                  >
                    <input
                      type="radio"
                      name={`${id}-correta`}
                      value={index}
                      checked={correctIndex === index}
                      disabled={disabled}
                      onChange={() => emit({ resposta_correta: index })}
                      aria-label={`Alternativa ${optionLetter(index)} é a correta`}
                      className="h-4 w-4 border-[var(--border-control)] text-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                    />
                    <span aria-hidden="true" className="font-mono font-semibold">
                      {optionLetter(index)}.
                    </span>
                  </label>

                  <input
                    id={`${id}-opcao-${index}`}
                    type="text"
                    value={option}
                    disabled={disabled}
                    onBlur={onBlur}
                    onChange={(e) => setOption(index, e.target.value)}
                    aria-invalid={optionError ? 'true' : 'false'}
                    aria-describedby={optionError ? `${id}-opcao-${index}-error` : undefined}
                    aria-label={`Alternativa ${optionLetter(index)}`}
                    className="cms-input flex-1"
                    data-testid={`${testId}-opcao-${index}`}
                  />

                  <button
                    type="button"
                    aria-label={`Remover alternativa ${optionLetter(index)}`}
                    title="Remover alternativa"
                    disabled={disabled || options.length <= minOptions}
                    onClick={() => removeOption(index)}
                    className="inline-flex shrink-0 items-center rounded-lg border border-red-200 bg-[var(--surface-pure)] px-2 py-1.5 text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                {optionError && (
                  <p id={`${id}-opcao-${index}-error`} className="text-xs font-medium text-red-700">
                    {optionError}
                  </p>
                )}
              </li>
            );
          })}
        </ul>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid={`${testId}-add-opcao`}
            disabled={disabled || options.length >= maxOptions}
            onClick={addOption}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Adicionar alternativa
          </button>
          <span className="font-mono text-[11px] text-[var(--ink-muted)]">
            {options.length}/{maxOptions}
          </span>
          {correctIndex < options.length && (
            <span
              data-testid={`${testId}-correta-indicador`}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-800"
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Correta: {optionLetter(correctIndex)}
            </span>
          )}
        </div>
      </div>

      <FormField
        id={`${id}-explicacao`}
        label="Explicação da resposta"
        required
        error={resolveError?.('explicacao')}
        hint="Texto exibido ao aluno depois de responder (por que a alternativa correta é a correta)."
      >
        <textarea
          id={`${id}-explicacao`}
          rows={3}
          value={explanation}
          disabled={disabled}
          onBlur={onBlur}
          onChange={(e) => emit({ explicacao: e.target.value })}
          aria-invalid={resolveError?.('explicacao') ? 'true' : 'false'}
          aria-describedby={buildDescribedBy(`${id}-explicacao`, {
            hasHint: true,
            hasError: Boolean(resolveError?.('explicacao')),
          })}
          className="cms-input"
          data-testid={`${testId}-explicacao`}
        />
      </FormField>

      {confirmRemove ? (
        <InlineConfirm
          message="Remover a verificação rápida desta etapa?"
          description="A pergunta, as alternativas e a explicação serão descartadas ao salvar."
          confirmLabel="Remover quiz"
          disabled={disabled}
          onConfirm={removeQuiz}
          onCancel={() => setConfirmRemove(false)}
          testId={`${testId}-remove-confirm`}
        />
      ) : (
        <button
          type="button"
          data-testid={`${testId}-remove`}
          disabled={disabled}
          onClick={() => setConfirmRemove(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-[var(--surface-pure)] px-2.5 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-40"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          Remover verificação
        </button>
      )}
    </fieldset>
  );
}
