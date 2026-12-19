import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { FormField, buildDescribedBy } from './FormField.js';
import { InlineConfirm } from './InlineConfirm.js';

/**
 * Campos internos do objeto **ISOTYPE** (`timeline.explorador_isotype`) — issue
 * #50, Fase 2.4.3.
 *
 * `explorador_isotype` é uma **união discriminada** do schema
 * (`SITE_CONTENT_SCHEMAS.timeline`) com três formas — `workday`, `polarity` e
 * `sequence` — e é o único objeto do CMS em que o **conjunto de campos depende
 * de um discriminador** (`variant`). O controle conhece as três formas e
 * devolve sempre o objeto completo; a **regra** (mínimos/máximos, ícones
 * permitidos, `horas_necessarias < total_horas`) continua sendo a do schema do
 * `@estudemarxismo/shared` — este controle só impede, na UX, criar o que o
 * schema reprovaria e mantém o objeto com a forma esperada a cada edição.
 */

/** Variantes da união discriminada do schema. */
export type IsotypeVariant = 'workday' | 'polarity' | 'sequence';

export interface IsotypeBuilderFieldProps {
  /** `id` raiz do bloco — os controles internos derivam dele (`<id>-...`). */
  id: string;
  label: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  /** Valor atual do objeto ISOTYPE; `undefined` = marco sem síntese visual. */
  value: Record<string, unknown> | undefined;
  /** Devolve o objeto completo já normalizado (ou `undefined` ao remover). */
  onChange: (next: Record<string, unknown> | undefined) => void;
  /** Erro do bloco como um todo (ex.: união discriminada inválida). */
  error?: string;
  /**
   * Mensagem amigável de uma parte do ISOTYPE, resolvida pelo pai a partir dos
   * `fieldErrors` do schema (`horas_necessarias`, `polo_a.rotulo`,
   * `etapas.0.nota`…). Ausente = sem erros a exibir.
   */
  resolveError?: (suffix: string) => string | undefined;
  /** Mínimo de etapas da variante `sequence` (padrão 3 — igual ao schema). */
  minItems?: number;
  /** Máximo de etapas da variante `sequence` (padrão 4 — igual ao schema). */
  maxItems?: number;
  /** Marca o bloco como tocado quando um dos controles perde o foco. */
  onBlur?: () => void;
  /** Anúncio acessível (`aria-live` do pai) para alterações estruturais. */
  onAnnounce?: (message: string) => void;
  className?: string;
  testId?: string;
}

const VARIANT_OPTIONS: { value: IsotypeVariant; label: string }[] = [
  { value: 'workday', label: 'Jornada (workday)' },
  { value: 'polarity', label: 'Polaridade (polarity)' },
  { value: 'sequence', label: 'Sequência (sequence)' },
];

/** Ícones ISOTYPE aceitos pelo schema (`isotypeIconSchema`), com rótulo PT-BR. */
const ICON_OPTIONS: { value: string; label: string }[] = [
  { value: 'worker', label: 'Trabalhador' },
  { value: 'factory', label: 'Fábrica' },
  { value: 'book', label: 'Livro' },
  { value: 'assembly', label: 'Assembleia' },
  { value: 'scale', label: 'Balança' },
  { value: 'globe', label: 'Globo' },
  { value: 'barricade', label: 'Barricada' },
  { value: 'gear', label: 'Engrenagem' },
];

/** Valor escalar do objeto, tolerante a tipos desconhecidos. */
function readText(value: Record<string, unknown> | undefined, key: string): string {
  const raw = value?.[key];
  return typeof raw === 'string' ? raw : '';
}

function readNumber(value: Record<string, unknown> | undefined, key: string): number | undefined {
  const raw = value?.[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : undefined;
}

function readRecord(
  value: Record<string, unknown> | undefined,
  key: string,
): Record<string, unknown> {
  const raw = value?.[key];
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

function readItems(
  value: Record<string, unknown> | undefined,
  key: string,
): Record<string, unknown>[] {
  const raw = value?.[key];
  return Array.isArray(raw)
    ? raw.map((item) =>
        item && typeof item === 'object' && !Array.isArray(item)
          ? (item as Record<string, unknown>)
          : {},
      )
    : [];
}

/** Modelo de uma etapa da variante `sequence`. */
function sequenceStepTemplate(): Record<string, unknown> {
  return { rotulo: '', subrotulo: '', icone: 'worker', nota: '' };
}

/** Modelo de um polo da variante `polarity`. */
function polarityPoleTemplate(icone: string): Record<string, unknown> {
  return { rotulo: '', subrotulo: '', quantidade: 4, icone, nota: '' };
}

/** Objeto ISOTYPE em branco para a variante escolhida (troca **substitui**). */
function isotypeTemplate(variant: IsotypeVariant): Record<string, unknown> {
  if (variant === 'polarity') {
    return {
      variant: 'polarity',
      titulo_explorador: '',
      relacao: '',
      polo_a: polarityPoleTemplate('worker'),
      polo_b: polarityPoleTemplate('factory'),
      sintese: '',
    };
  }
  if (variant === 'sequence') {
    return {
      variant: 'sequence',
      titulo_explorador: '',
      etapas: [sequenceStepTemplate(), sequenceStepTemplate(), sequenceStepTemplate()],
    };
  }
  return {
    variant: 'workday',
    titulo_explorador: '',
    total_horas: 12,
    horas_necessarias: 6,
    rotulo_necessario: '',
    subrotulo_necessario: '',
    rotulo_excedente: '',
    subrotulo_excedente: '',
    legenda_pago: '',
    legenda_nao_pago: '',
  };
}

function variantLabel(variant: IsotypeVariant): string {
  return VARIANT_OPTIONS.find((option) => option.value === variant)?.label ?? variant;
}

/** `id`/`data-testid` de um controle interno a partir do sufixo do schema. */
function controlId(id: string, suffix: string): string {
  return `${id}-${suffix.replace(/[._]/g, '-')}`;
}

/** Chave-folha de um sufixo do schema (`polo_a.rotulo` → `rotulo`). */
function leafKey(suffix: string): string {
  const parts = suffix.split('.');
  return parts[parts.length - 1];
}

interface VariantFieldsProps {
  id: string;
  value: Record<string, unknown>;
  emit: (patch: Record<string, unknown>) => void;
  resolveError?: (suffix: string) => string | undefined;
  disabled: boolean;
  onBlur?: () => void;
  testId: string;
}

function TextControl({
  id,
  label,
  suffix,
  value,
  emit,
  resolveError,
  disabled,
  onBlur,
  testId,
  hint,
  required,
  multiline,
  placeholder,
}: {
  id: string;
  label: string;
  suffix: string;
  value: string;
  emit: (patch: Record<string, unknown>) => void;
  resolveError?: (suffix: string) => string | undefined;
  disabled: boolean;
  onBlur?: () => void;
  testId: string;
  hint?: string;
  required?: boolean;
  multiline?: boolean;
  placeholder?: string;
}) {
  const error = resolveError?.(suffix);
  const fieldId = controlId(id, suffix);
  const setValue = (next: string) => emit({ [leafKey(suffix)]: next });
  const describedBy = buildDescribedBy(fieldId, {
    hasHint: Boolean(hint),
    hasError: Boolean(error),
  });

  return (
    <FormField id={fieldId} label={label} required={required} hint={hint} error={error}>
      {multiline ? (
        <textarea
          id={fieldId}
          rows={2}
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          onBlur={onBlur}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={describedBy}
          className="cms-input"
          data-testid={controlId(testId, suffix)}
        />
      ) : (
        <input
          id={fieldId}
          type="text"
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          onBlur={onBlur}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={error ? 'true' : 'false'}
          aria-describedby={describedBy}
          className="cms-input"
          data-testid={controlId(testId, suffix)}
        />
      )}
    </FormField>
  );
}

/** Campos da variante `workday` (jornada de trabalho → mais-valia). */
function WorkdayFields({ id, value, emit, resolveError, disabled, onBlur, testId }: VariantFieldsProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <TextControl
          id={id}
          label="Título do explorador"
          suffix="titulo_explorador"
          value={readText(value, 'titulo_explorador')}
          emit={emit}
          resolveError={resolveError}
          disabled={disabled}
          onBlur={onBlur}
          testId={testId}
          required
          placeholder="1867 · O Capital — Jornada de Trabalho e Mais-Valia"
        />
      </div>
      <NumberControl
        id={id}
        label="Total de horas"
        suffix="total_horas"
        value={readNumber(value, 'total_horas')}
        emit={emit}
        resolveError={resolveError}
        disabled={disabled}
        onBlur={onBlur}
        testId={testId}
        min={4}
        max={16}
        hint="Jornada completa (4 a 16 horas)."
      />
      <NumberControl
        id={id}
        label="Horas necessárias"
        suffix="horas_necessarias"
        value={readNumber(value, 'horas_necessarias')}
        emit={emit}
        resolveError={resolveError}
        disabled={disabled}
        onBlur={onBlur}
        testId={testId}
        min={1}
        max={15}
        hint="Precisa ser menor que o total de horas."
      />
      {(
        [
          ['rotulo_necessario', 'Rótulo do trabalho necessário'],
          ['subrotulo_necessario', 'Sub-rótulo do trabalho necessário'],
          ['rotulo_excedente', 'Rótulo do trabalho excedente'],
          ['subrotulo_excedente', 'Sub-rótulo do trabalho excedente'],
          ['legenda_pago', 'Legenda do trabalho pago'],
          ['legenda_nao_pago', 'Legenda do trabalho não-pago'],
        ] as const
      ).map(([key, label]) => (
        <TextControl
          key={key}
          id={id}
          label={label}
          suffix={key}
          value={readText(value, key)}
          emit={emit}
          resolveError={resolveError}
          disabled={disabled}
          onBlur={onBlur}
          testId={testId}
          required
        />
      ))}
    </div>
  );
}

function NumberControl({
  id,
  label,
  suffix,
  value,
  emit,
  resolveError,
  disabled,
  onBlur,
  testId,
  min,
  max,
  hint,
}: {
  id: string;
  label: string;
  suffix: string;
  value: number | undefined;
  emit: (patch: Record<string, unknown>) => void;
  resolveError?: (suffix: string) => string | undefined;
  disabled: boolean;
  onBlur?: () => void;
  testId: string;
  min?: number;
  max?: number;
  hint?: string;
}) {
  const error = resolveError?.(suffix);
  const fieldId = controlId(id, suffix);
  const key = leafKey(suffix);

  return (
    <FormField id={fieldId} label={label} hint={hint} error={error}>
      <input
        id={fieldId}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value === undefined ? '' : String(value)}
        disabled={disabled}
        onBlur={onBlur}
        onChange={(e) => {
          const raw = e.target.value;
          emit({ [key]: raw === '' ? undefined : Number(raw) });
        }}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={buildDescribedBy(fieldId, {
          hasHint: Boolean(hint),
          hasError: Boolean(error),
        })}
        className="cms-input"
        data-testid={controlId(testId, suffix)}
      />
    </FormField>
  );
}

function IconSelect({
  id,
  label,
  suffix,
  value,
  emit,
  resolveError,
  disabled,
  onBlur,
  testId,
}: {
  id: string;
  label: string;
  suffix: string;
  value: string;
  emit: (patch: Record<string, unknown>) => void;
  resolveError?: (suffix: string) => string | undefined;
  disabled: boolean;
  onBlur?: () => void;
  testId: string;
}) {
  const error = resolveError?.(suffix);
  const fieldId = controlId(id, suffix);
  const key = leafKey(suffix);
  return (
    <FormField id={fieldId} label={label} error={error}>
      <select
        id={fieldId}
        value={value || 'worker'}
        disabled={disabled}
        onBlur={onBlur}
        onChange={(e) => emit({ [key]: e.target.value })}
        aria-invalid={error ? 'true' : 'false'}
        aria-describedby={error ? `${fieldId}-error` : undefined}
        className="cms-input"
        data-testid={controlId(testId, suffix)}
      >
        {ICON_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FormField>
  );
}

/** Campos de um polo da variante `polarity`. */
function PoleFields({
  id,
  poleKey,
  poleLabel,
  value,
  onPoleChange,
  resolveError,
  disabled,
  onBlur,
  testId,
}: {
  id: string;
  poleKey: 'polo_a' | 'polo_b';
  poleLabel: string;
  value: Record<string, unknown>;
  onPoleChange: (next: Record<string, unknown>) => void;
  resolveError?: (suffix: string) => string | undefined;
  disabled: boolean;
  onBlur?: () => void;
  testId: string;
}) {
  const emit = (patch: Record<string, unknown>) => onPoleChange({ ...value, ...patch });
  const prefix = (key: string) => `${poleKey}.${key}`;

  return (
    <fieldset className="cms-card space-y-3 p-4">
      <legend className="px-1 text-xs font-semibold text-[var(--ink)]">{poleLabel}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextControl
          id={id}
          label="Rótulo"
          suffix={prefix('rotulo')}
          value={readText(value, 'rotulo')}
          emit={emit}
          resolveError={resolveError}
          disabled={disabled}
          onBlur={onBlur}
          testId={testId}
          required
        />
        <TextControl
          id={id}
          label="Sub-rótulo"
          suffix={prefix('subrotulo')}
          value={readText(value, 'subrotulo')}
          emit={emit}
          resolveError={resolveError}
          disabled={disabled}
          onBlur={onBlur}
          testId={testId}
          required
        />
        <NumberControl
          id={id}
          label="Quantidade (ícones)"
          suffix={prefix('quantidade')}
          value={readNumber(value, 'quantidade')}
          emit={emit}
          resolveError={resolveError}
          disabled={disabled}
          onBlur={onBlur}
          testId={testId}
          min={1}
          max={8}
        />
        <IconSelect
          id={id}
          label="Ícone"
          suffix={prefix('icone')}
          value={readText(value, 'icone')}
          emit={emit}
          resolveError={resolveError}
          disabled={disabled}
          onBlur={onBlur}
          testId={testId}
        />
        <div className="sm:col-span-2">
          <TextControl
            id={id}
            label="Nota"
            suffix={prefix('nota')}
            value={readText(value, 'nota')}
            emit={emit}
            resolveError={resolveError}
            disabled={disabled}
            onBlur={onBlur}
            testId={testId}
            required
            multiline
          />
        </div>
      </div>
    </fieldset>
  );
}

/** Campos da variante `polarity` (contradição entre dois polos). */
function PolarityFields({ id, value, emit, resolveError, disabled, onBlur, testId }: VariantFieldsProps) {
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <TextControl
          id={id}
          label="Título do explorador"
          suffix="titulo_explorador"
          value={readText(value, 'titulo_explorador')}
          emit={emit}
          resolveError={resolveError}
          disabled={disabled}
          onBlur={onBlur}
          testId={testId}
          required
        />
        <TextControl
          id={id}
          label="Relação entre os polos"
          suffix="relacao"
          value={readText(value, 'relacao')}
          emit={emit}
          resolveError={resolveError}
          disabled={disabled}
          onBlur={onBlur}
          testId={testId}
          required
          placeholder="Ex.: tensão dialética"
        />
      </div>

      <PoleFields
        id={id}
        poleKey="polo_a"
        poleLabel="Polo A"
        value={readRecord(value, 'polo_a')}
        onPoleChange={(next) => emit({ polo_a: next })}
        resolveError={resolveError}
        disabled={disabled}
        onBlur={onBlur}
        testId={testId}
      />
      <PoleFields
        id={id}
        poleKey="polo_b"
        poleLabel="Polo B"
        value={readRecord(value, 'polo_b')}
        onPoleChange={(next) => emit({ polo_b: next })}
        resolveError={resolveError}
        disabled={disabled}
        onBlur={onBlur}
        testId={testId}
      />

      <TextControl
        id={id}
        label="Síntese"
        suffix="sintese"
        value={readText(value, 'sintese')}
        emit={emit}
        resolveError={resolveError}
        disabled={disabled}
        onBlur={onBlur}
        testId={testId}
        required
        multiline
      />
    </div>
  );
}

/** Campos da variante `sequence` (movimento passo a passo). */
function SequenceFields({
  id,
  value,
  emit,
  resolveError,
  disabled,
  onBlur,
  testId,
  minItems,
  maxItems,
  onAnnounce,
}: VariantFieldsProps & {
  minItems: number;
  maxItems: number;
  onAnnounce?: (message: string) => void;
}) {
  const etapas = readItems(value, 'etapas');

  const setEtapas = (next: Record<string, unknown>[]) => emit({ etapas: next });

  function addStep() {
    if (etapas.length >= maxItems) return;
    setEtapas([...etapas, sequenceStepTemplate()]);
    onAnnounce?.(`Etapa ${etapas.length + 1} adicionada à sequência.`);
  }

  function removeStep(index: number) {
    if (etapas.length <= minItems) return;
    setEtapas(etapas.filter((_, position) => position !== index));
    onAnnounce?.(`Etapa ${index + 1} removida. ${etapas.length - 1} restantes.`);
  }

  function patchStep(index: number, patch: Record<string, unknown>) {
    setEtapas(etapas.map((item, position) => (position === index ? { ...item, ...patch } : item)));
  }

  return (
    <div className="space-y-3">
      <TextControl
        id={id}
        label="Título do explorador"
        suffix="titulo_explorador"
        value={readText(value, 'titulo_explorador')}
        emit={emit}
        resolveError={resolveError}
        disabled={disabled}
        onBlur={onBlur}
        testId={testId}
        required
      />

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-[var(--ink-secondary)]">
            Etapas da sequência
            <span className="ml-1 font-normal text-[var(--ink-muted)]">
              ({minItems} a {maxItems})
            </span>
          </p>
          <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
            {etapas.length}/{maxItems}
          </span>
        </div>

        <ol className="space-y-3">
          {etapas.map((step, index) => (
            <li key={index}>
              <fieldset
                id={controlId(id, `etapas.${index}`)}
                data-testid={controlId(testId, `etapas.${index}`)}
                className="cms-card space-y-3 p-4"
              >
                <legend className="flex flex-wrap items-center gap-2 px-1 text-sm font-semibold text-[var(--ink)]">
                  Etapa {index + 1}
                </legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <TextControl
                    id={id}
                    label="Rótulo"
                    suffix={`etapas.${index}.rotulo`}
                    value={readText(step, 'rotulo')}
                    emit={(patch) => patchStep(index, patch)}
                    resolveError={resolveError}
                    disabled={disabled}
                    onBlur={onBlur}
                    testId={testId}
                    required
                  />
                  <TextControl
                    id={id}
                    label="Sub-rótulo"
                    suffix={`etapas.${index}.subrotulo`}
                    value={readText(step, 'subrotulo')}
                    emit={(patch) => patchStep(index, patch)}
                    resolveError={resolveError}
                    disabled={disabled}
                    onBlur={onBlur}
                    testId={testId}
                    required
                  />
                  <IconSelect
                    id={id}
                    label="Ícone"
                    suffix={`etapas.${index}.icone`}
                    value={readText(step, 'icone')}
                    emit={(patch) => patchStep(index, patch)}
                    resolveError={resolveError}
                    disabled={disabled}
                    onBlur={onBlur}
                    testId={testId}
                  />
                  <div className="sm:col-span-2">
                    <TextControl
                      id={id}
                      label="Nota"
                      suffix={`etapas.${index}.nota`}
                      value={readText(step, 'nota')}
                      emit={(patch) => patchStep(index, patch)}
                      resolveError={resolveError}
                      disabled={disabled}
                      onBlur={onBlur}
                      testId={testId}
                      required
                      multiline
                    />
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Remover etapa ${index + 1}`}
                  disabled={disabled || etapas.length <= minItems}
                  onClick={() => removeStep(index)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-[var(--surface-pure)] px-2 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  Remover etapa
                </button>
              </fieldset>
            </li>
          ))}
        </ol>

        <button
          type="button"
          data-testid={controlId(testId, 'etapas-add')}
          disabled={disabled || etapas.length >= maxItems}
          onClick={addStep}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--ink-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Adicionar etapa
        </button>
      </div>
    </div>
  );
}

/**
 * Construtor do objeto **ISOTYPE** do marco da linha do tempo (issue #50).
 *
 * Comportamento:
 * - a síntese visual é **opcional** (campo do schema) — o bloco começa como um
 *   botão "Adicionar síntese visual" e o objeto inteiro pode ser removido com
 *   confirmação inline;
 * - a variante é escolhida num grupo de radios e a **troca substitui** o objeto
 *   pelo modelo em branco da variante escolhida (o schema é uma união
 *   discriminada: manter campos da variante anterior seria inválido);
 * - todas as edições devolvem o objeto completo, para o `onChange` do editor
 *   apenas mesclar.
 */
export function IsotypeBuilderField({
  id,
  label,
  hint,
  required = false,
  disabled = false,
  value,
  onChange,
  error,
  resolveError,
  minItems = 3,
  maxItems = 4,
  onBlur,
  onAnnounce,
  className = '',
  testId = 'isotype-builder',
}: IsotypeBuilderFieldProps) {
  const [confirmRemove, setConfirmRemove] = useState(false);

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
            onClick={() => {
              onChange(isotypeTemplate('workday'));
              onAnnounce?.('Síntese visual adicionada ao marco (jornada).');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--ink-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Adicionar síntese visual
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

  const variant: IsotypeVariant =
    value.variant === 'polarity' || value.variant === 'sequence' ? value.variant : 'workday';

  const emit = (patch: Record<string, unknown>) => onChange({ ...value, ...patch });

  const changeVariant = (next: IsotypeVariant) => {
    if (next === variant) return;
    onChange(isotypeTemplate(next));
    onAnnounce?.(`Síntese visual alterada para ${variantLabel(next)}.`);
  };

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

      <div
        role="radiogroup"
        aria-label="Variante do diagrama ISOTYPE"
        className="flex flex-wrap gap-2"
      >
        {VARIANT_OPTIONS.map((option) => (
          <label
            key={option.value}
            className={`inline-flex min-h-8 cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              variant === option.value
                ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--ink)]'
                : 'border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
            }`}
          >
            <input
              type="radio"
              name={`${id}-variant`}
              value={option.value}
              checked={variant === option.value}
              disabled={disabled}
              onChange={() => changeVariant(option.value)}
              className="h-4 w-4 border-[var(--border-control)] text-[var(--accent)]"
              data-testid={controlId(testId, `variant-${option.value}`)}
            />
            {option.label}
          </label>
        ))}
      </div>

      {variant === 'workday' && (
        <WorkdayFields
          id={id}
          value={value}
          emit={emit}
          resolveError={resolveError}
          disabled={disabled}
          onBlur={onBlur}
          testId={testId}
        />
      )}
      {variant === 'polarity' && (
        <PolarityFields
          id={id}
          value={value}
          emit={emit}
          resolveError={resolveError}
          disabled={disabled}
          onBlur={onBlur}
          testId={testId}
        />
      )}
      {variant === 'sequence' && (
        <SequenceFields
          id={id}
          value={value}
          emit={emit}
          resolveError={resolveError}
          disabled={disabled}
          onBlur={onBlur}
          testId={testId}
          minItems={minItems}
          maxItems={maxItems}
          onAnnounce={onAnnounce}
        />
      )}

      {confirmRemove ? (
        <InlineConfirm
          message="Remover a síntese visual deste marco?"
          description="Os dados do diagrama ISOTYPE serão descartados ao salvar."
          confirmLabel="Remover síntese"
          disabled={disabled}
          onConfirm={() => {
            onChange(undefined);
            setConfirmRemove(false);
            onAnnounce?.('Síntese visual removida do marco.');
          }}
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
          Remover síntese visual
        </button>
      )}
    </fieldset>
  );
}
