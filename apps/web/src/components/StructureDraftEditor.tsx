import { lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Save,
  Send,
  X,
} from 'lucide-react';
import {
  CATEGORIES,
  NIVEIS_LEITURA,
  getAvailableDraftActions,
  validateSiteContentPayload,
  type CategoryId,
  type ContentType,
  type Draft,
  type EditorialStatus,
  type NivelLeitura,
} from '@estudemarxismo/shared';
import {
  ApiError,
  cmsApi,
} from '../lib/api.js';
import type { DraftEditorCommonProps } from '../lib/draft-editor-props.js';
import { isReadOnlyWorkflowStatus } from '../lib/editorial-status.js';
import { getStructureSpec } from '../lib/structure-specs.js';
import {
  structureValidationItems,
  type StructureSpec,
} from '../lib/structure-editor.js';
import { STRUCTURE_PREVIEWS } from '../lib/structure-preview.js';
import {
  FormField,
  InlineConfirm,
  RequiredFieldsLegend,
  ValidationSummary,
  buildDescribedBy,
  focusFieldById,
  type ValidationSummaryItem,
} from './forms/index.js';
import { DeferredBoundary } from './DeferredBoundary.js';
import { StructureEditor } from './StructureEditor.js';
import { useToast } from './ToastProvider.js';

// A pré-visualização do corpo é o mesmo renderizador do site usado pelo editor
// MDX — carregada sob demanda para não entrar no caminho crítico (ADR-0006).
const MdxPreview = lazy(() =>
  import('./MdxPreview.js').then((m) => ({ default: m.MdxPreview })),
);

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const STATUS_LABELS: Record<EditorialStatus, string> = {
  draft: 'Rascunho',
  in_review: 'Em revisão',
  changes_requested: 'Ajustes solicitados',
  pr_open: 'PR aberto',
  published: 'Publicado',
  archived: 'Arquivado',
};

function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function countWords(text: string): number {
  const plain = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_`[\]()>-]/g, ' ')
    .trim();
  if (!plain) return 0;
  return plain.split(/\s+/).filter(Boolean).length;
}

interface StructureDraftEditorFormProps extends DraftEditorCommonProps {
  spec: StructureSpec;
}

/**
 * Shell de rascunho do editor estruturado (trilhas — #41; glossário — #48).
 *
 * Reproduz o contrato do `TextAnalysisEditor` para conteúdo JSON: *lazy draft*
 * (nada é criado no servidor antes de "Salvar"), salvamento **manual**,
 * validação pelo schema do shared (`validateSiteContentPayload`), resumo de
 * erros navegável e **guarda de saída** (confirmação de descarte ao fechar com
 * alterações pendentes), inclusive para navegação externa pedida pelo pai.
 *
 * O que varia por coleção está no descritor (`StructureSpec`): rótulo do
 * breadcrumb (`label`), chave do título (`titleKey`) e, quando a coleção tem
 * corpo MDX no site (glossário), o bloco `body` — editado em `draft.bodyMdx`.
 */
function StructureDraftEditorForm({
  draft,
  currentUser,
  spec,
  isVirtualDraft = false,
  virtualOrigin = 'catalog',
  onBack,
  onDraftUpdated,
  onVirtualDraftPromoted,
  onDraftDeleted,
  onDirtyChange,
  pendingExternalLeave = null,
}: StructureDraftEditorFormProps) {
  const { notify } = useToast();
  const isNewVirtualDraft = isVirtualDraft && virtualOrigin === 'new';
  const initialPayload = draft.payload;

  const [slug, setSlug] = useState(draft.slug);
  const [values, setValues] = useState<Record<string, unknown>>(() => ({
    ...initialPayload,
    [spec.titleKey]: initialPayload[spec.titleKey] ?? draft.title,
  }));
  const [bodyMdx, setBodyMdx] = useState(draft.bodyMdx ?? '');
  const [showBodyPreview, setShowBodyPreview] = useState(false);
  const [showStructurePreview, setShowStructurePreview] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState(
    isNewVirtualDraft
      ? 'Novo rascunho ainda não salvo (clique em Salvar para criar)'
      : isVirtualDraft
        ? 'Visualizando acervo (nenhuma cópia criada ainda)'
        : 'Todas as alterações salvas',
  );
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const validationSummaryRef = useRef<HTMLDivElement | null>(null);

  const targetType = draft.targetType as ContentType;
  const bodySpec = spec.body;
  const previewSpec = spec.preview;
  const PreviewComponent = previewSpec ? STRUCTURE_PREVIEWS[previewSpec.kind] : null;

  const availableActions = useMemo(
    () =>
      isVirtualDraft
        ? {
            canEdit: true,
            canSubmitForReview: true,
            canApprove: false,
            canRequestChanges: false,
            canArchive: false,
            canRestore: false,
            canDelete: false,
            canRestoreDeleted: false,
          }
        : getAvailableDraftActions(currentUser, draft),
    [currentUser, draft, isVirtualDraft],
  );

  const isReadOnlyStatus = !isVirtualDraft && isReadOnlyWorkflowStatus(draft.status);
  const canEditContent = availableActions.canEdit && !isReadOnlyStatus;
  const isLockedForWriter = !canEditContent;

  /** Payload final: mescla o objeto editado com o status/proveniência preservados. */
  const payload = useMemo<Record<string, unknown>>(() => {
    const preservedStatus =
      initialPayload.status === 'rascunho' ||
      initialPayload.status === 'arquivado' ||
      initialPayload.status === 'excluido'
        ? initialPayload.status
        : 'publicado';
    return {
      ...values,
      status: preservedStatus,
      ...(preservedStatus === 'excluido' && typeof initialPayload.deleted_at === 'string'
        ? { deleted_at: initialPayload.deleted_at }
        : {}),
    };
  }, [values, initialPayload]);

  /** Erro do corpo MDX (regra de UX declarada no descritor, não do schema). */
  const bodyError =
    bodySpec?.required && bodyMdx.trim().length === 0
      ? (bodySpec.requiredMessage ?? 'Preencha este campo.')
      : undefined;

  const fieldErrors = useMemo<Record<string, string[]>>(() => {
    const merged: Record<string, string[]> = {};
    const result = validateSiteContentPayload(targetType, payload);
    if (!result.success) {
      for (const [key, messages] of Object.entries(result.fieldErrors)) {
        if (messages.length > 0) merged[key] = messages;
      }
    }

    if (payload.revisao_direitos_autorais !== true) {
      merged.revisao_direitos_autorais = [
        'Confirme a revisão de direitos autorais e proveniência antes de enviar para revisão.',
      ];
    }

    const cleanSlug = slug.trim();
    if (!cleanSlug) {
      merged.slug = ['Informe um slug para a URL (ex.: trilha-materialismo-historico).'];
    } else if (!SLUG_PATTERN.test(cleanSlug)) {
      merged.slug = ['Use apenas letras minúsculas, números e hífens (sem espaços ou acentos).'];
    }

    return merged;
  }, [payload, targetType, slug]);

  const isFormValid = Object.keys(fieldErrors).length === 0 && !bodyError;

  const validationSummaryItems = useMemo<ValidationSummaryItem[]>(() => {
    const items: ValidationSummaryItem[] = [];
    if (fieldErrors.slug) {
      items.push({
        fieldKey: 'slug',
        fieldId: 'ed-structure-slug',
        label: 'Slug (URL)',
        message: fieldErrors.slug[0],
      });
    }
    if (bodyError) {
      items.push({
        fieldKey: 'bodyMdx',
        fieldId: 'ed-structure-body',
        label: bodySpec?.label ?? 'Corpo do documento',
        message: bodyError,
      });
    }
    return [...items, ...structureValidationItems(spec, fieldErrors, 'structure')];
  }, [bodyError, bodySpec, fieldErrors, spec]);

  const currentSnapshot = useMemo(
    () => JSON.stringify({ slug, payload, bodyMdx }),
    [slug, payload, bodyMdx],
  );
  const lastSavedSnapshotRef = useRef<string>(currentSnapshot);
  const isDirty = currentSnapshot !== lastSavedSnapshotRef.current;

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => {
      onDirtyChange?.(false);
    };
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  function handleJumpToField(fieldId: string) {
    focusFieldById(fieldId);
  }

  function handleRequestClose() {
    if (isDirty) {
      setConfirmingDiscard(true);
      return;
    }
    onBack();
  }

  const handleRequestCloseRef = useRef(handleRequestClose);
  handleRequestCloseRef.current = handleRequestClose;

  useEffect(() => {
    const handleGlobalEscape = (e: globalThis.KeyboardEvent) => {
      if (e.isComposing || e.key !== 'Escape' || e.defaultPrevented) return;
      if (confirmingDiscard || Boolean(pendingExternalLeave)) return;
      e.preventDefault();
      handleRequestCloseRef.current();
    };
    window.addEventListener('keydown', handleGlobalEscape);
    return () => window.removeEventListener('keydown', handleGlobalEscape);
  }, [confirmingDiscard, pendingExternalLeave]);

  async function persistNow(manual = false): Promise<Draft | null> {
    if (isLockedForWriter) return draft;
    if (!isFormValid) {
      setShowErrors(true);
      const message = bodyError
        ? bodyError
        : 'Corrija os campos obrigatórios e a revisão de direitos autorais antes de salvar.';
      setActionError(message);
      requestAnimationFrame(() => validationSummaryRef.current?.focus());
      if (manual) notify({ message: 'Preencha os campos obrigatórios antes de salvar.', tone: 'error' });
      return null;
    }

    setSaving(true);
    setActionError(null);
    const snapshotBeingSaved = currentSnapshot;
    try {
      const title =
        String(values[spec.titleKey] ?? '').trim() || String(draft.title ?? '').trim();
      let persisted: Draft;
      if (isVirtualDraft) {
        const res = await cmsApi.createDraft({
          targetType: draft.targetType,
          slug: slug.trim() || draft.slug,
          title,
          payload,
          bodyMdx,
        });
        persisted = res.draft;
        lastSavedSnapshotRef.current = snapshotBeingSaved;
        setConfirmingDiscard(false);
        if (onVirtualDraftPromoted) onVirtualDraftPromoted(persisted);
        else onDraftUpdated(persisted);
      } else {
        const res = await cmsApi.updateDraft(draft.id, {
          slug: slug.trim() || draft.slug,
          title,
          payload,
          bodyMdx,
        });
        persisted = res.draft;
        lastSavedSnapshotRef.current = snapshotBeingSaved;
        setConfirmingDiscard(false);
        onDraftUpdated(persisted);
      }

      setSaveMessage(
        `Salvo às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
      );
      if (manual) {
        notify({
          message: isVirtualDraft ? 'Rascunho criado e salvo com sucesso.' : 'Rascunho salvo com sucesso.',
          tone: 'success',
        });
      }
      return persisted;
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Falha ao salvar alterações.';
      setSaveMessage('Erro ao salvar');
      setActionError(message);
      if (manual) notify({ message, tone: 'error' });
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitForReview() {
    setShowErrors(true);
    setActionError(null);
    if (!isFormValid) {
      const message = bodyError
        ? bodyError
        : 'Corrija os campos obrigatórios e a revisão de direitos autorais antes de enviar para revisão.';
      setActionError(message);
      notify({ message, tone: 'error' });
      requestAnimationFrame(() => validationSummaryRef.current?.focus());
      return;
    }

    setSaving(true);
    try {
      const persisted = await persistNow(false);
      if (!persisted) return;
      const res = await cmsApi.transitionDraftStatus(persisted.id, { status: 'in_review' });
      onDraftUpdated(res.draft);
      notify({ message: 'Rascunho enviado para a fila de revisão.', tone: 'success' });
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Não foi possível enviar para revisão.';
      setActionError(message);
      notify({ message, tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteDraft() {
    setSaving(true);
    setActionError(null);
    try {
      await cmsApi.deleteDraft(draft.id);
      notify({
        message: `Rascunho movido para a lixeira (exclusão lógica).`,
        tone: 'info',
      });
      if (onDraftDeleted) onDraftDeleted(draft.id);
      else onBack();
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Não foi possível excluir o rascunho.';
      setActionError(message);
      notify({ message, tone: 'error' });
    } finally {
      setSaving(false);
    }
  }

  /** Props da pré-visualização do corpo, derivadas das chaves declaradas no descritor. */
  const bodyPreviewProps = useMemo(() => {
    const preview = bodySpec?.preview;
    if (!preview) return null;

    const readText = (key?: string) =>
      key && typeof values[key] === 'string' ? (values[key] as string).trim() : '';
    const readNumber = (key?: string) => {
      const raw = key ? values[key] : undefined;
      const parsed = Number(raw);
      return Number.isFinite(parsed) ? parsed : 0;
    };

    const categoryRaw = readText(preview.categoryKey);
    const levelRaw = readText(preview.levelKey);

    return {
      title: readText(spec.titleKey) || draft.title,
      summary: readText(preview.summaryKey) || undefined,
      author: readText(preview.authorKey) || undefined,
      category: (CATEGORIES as readonly string[]).includes(categoryRaw)
        ? (categoryRaw as CategoryId)
        : undefined,
      level: (NIVEIS_LEITURA as readonly string[]).includes(levelRaw)
        ? (levelRaw as NivelLeitura)
        : undefined,
      readingTimeMin: readNumber(preview.readingTimeKey),
    };
  }, [bodySpec, draft.title, spec.titleKey, values]);

  const bodyVisibleError = showErrors || touchedFields['bodyMdx'] ? bodyError : undefined;
  const bodyWordCount = countWords(bodyMdx);

  return (
    <div className="space-y-4">
      <div className="border-b border-[var(--border-hairline)] pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 text-xs text-[var(--ink-muted)]">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleRequestClose}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 font-medium text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Voltar
            </button>
            <span aria-hidden="true">/</span>
            <span>{spec.label}</span>
            <span aria-hidden="true">/</span>
            <span className="font-mono font-medium text-[var(--ink)]">{slug || draft.slug}</span>
          </div>

          <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]">
            {isNewVirtualDraft
              ? 'Novo rascunho (não salvo)'
              : isVirtualDraft
                ? isDirty
                  ? 'Cópia não salva'
                  : 'Acervo Publicado'
                : STATUS_LABELS[draft.status]}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-[var(--ink-muted)]">
            {saveMessage}
            {isDirty ? ' · alterações não salvas' : ''}
          </p>

          <div className="flex flex-wrap items-center gap-2" aria-busy={saving}>
            <button
              type="button"
              data-testid="structure-schema-pill"
              onClick={() => {
                setShowErrors(true);
                if (!isFormValid) requestAnimationFrame(() => validationSummaryRef.current?.focus());
                else notify({ message: 'Schema válido: nenhuma pendência encontrada.', tone: 'success' });
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                isFormValid
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100/70'
                  : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100/70'
              }`}
            >
              {isFormValid ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  Schema Válido
                </>
              ) : (
                <>
                  <AlertCircle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                  {validationSummaryItems.length}{' '}
                  {validationSummaryItems.length === 1 ? 'pendência' : 'pendências'}
                </>
              )}
            </button>

            {canEditContent && (
              <button
                type="button"
                data-testid="structure-save-button"
                disabled={saving}
                onClick={() => void persistNow(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--ink-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {isVirtualDraft ? 'Salvar rascunho' : 'Salvar'}
              </button>
            )}

            {availableActions.canSubmitForReview && (
              <button
                type="button"
                data-testid="structure-submit-button"
                disabled={saving}
                onClick={() => void handleSubmitForReview()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {saving ? 'Enviando...' : 'Enviar para revisão'}
              </button>
            )}

            <button
              type="button"
              data-testid="structure-close-button"
              disabled={saving}
              onClick={handleRequestClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] disabled:opacity-60"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Fechar
            </button>
          </div>
        </div>
      </div>

      {(confirmingDiscard || pendingExternalLeave) && (
        <InlineConfirm
          layout="banner"
          variant="warning"
          testId="structure-discard-panel"
          confirmTestId="structure-confirm-discard-close"
          message="Há alterações não salvas. Deseja descartar as alterações?"
          description={
            pendingExternalLeave
              ? `Se sair agora para "${pendingExternalLeave.label}", as alterações não salvas serão descartadas.`
              : 'Se fechar agora, as alterações feitas desde o último salvamento serão descartadas.'
          }
          cancelLabel="Continuar editando"
          confirmLabel="Descartar alterações e sair"
          onCancel={() => {
            setConfirmingDiscard(false);
            pendingExternalLeave?.onCancel();
          }}
          onConfirm={() => {
            setConfirmingDiscard(false);
            if (pendingExternalLeave) pendingExternalLeave.onConfirm();
            else onBack();
          }}
        />
      )}

      {isReadOnlyStatus && (
        <div
          role="note"
          data-testid="structure-read-only-banner"
          className="rounded-xl border border-[var(--border-hairline)] border-l-4 border-l-sky-500 bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--ink-secondary)]"
        >
          <p className="font-semibold text-[var(--ink)]">
            {draft.status === 'pr_open' ? 'Em PR — aguardando merge' : 'Publicado'}
          </p>
          <p className="mt-0.5">
            Este conteúdo está somente leitura. Crie uma nova revisão para voltar a editar.
          </p>
        </div>
      )}

      {actionError && (
        <ValidationSummary
          summaryRef={validationSummaryRef}
          title={actionError}
          items={showErrors ? validationSummaryItems : []}
          onSelectField={handleJumpToField}
        />
      )}

      {!actionError && showErrors && validationSummaryItems.length > 0 && (
        <ValidationSummary
          summaryRef={validationSummaryRef}
          title="Corrija os campos pendentes abaixo antes de enviar ou aprovar:"
          items={validationSummaryItems}
          onSelectField={handleJumpToField}
        />
      )}

      <div className="cms-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <RequiredFieldsLegend />
          <p className="text-xs text-[var(--ink-muted)]">
            Validação pelo schema do shared (Zod) — erros aparecem por campo.
          </p>
        </div>

        <fieldset disabled={isLockedForWriter} className="space-y-4">
          <FormField
            id="ed-structure-slug"
            label="Slug (URL)"
            required
            hint="Apenas letras minúsculas, números e hífens."
            error={showErrors || touchedFields.slug ? fieldErrors.slug?.[0] : undefined}
          >
            <div className="flex gap-2">
              <input
                id="ed-structure-slug"
                type="text"
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                onBlur={() => setTouchedFields((prev) => ({ ...prev, slug: true }))}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={
                  (showErrors || touchedFields.slug) && fieldErrors.slug ? 'true' : 'false'
                }
                aria-describedby={buildDescribedBy('ed-structure-slug', {
                  hasHint: true,
                  hasError: Boolean((showErrors || touchedFields.slug) && fieldErrors.slug),
                })}
                className="cms-input font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  setSlug(slugify(String(values[spec.titleKey] ?? '')));
                  setTouchedFields((prev) => ({ ...prev, slug: true }));
                }}
                className="shrink-0 rounded-lg border border-[var(--border-control)] bg-[var(--surface-card)] px-3 text-xs font-medium hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                Auto
              </button>
            </div>
          </FormField>

          <StructureEditor
            spec={spec}
            value={values}
            onChange={setValues}
            validate={(candidate) => validateSiteContentPayload(targetType, candidate)}
            showErrors={showErrors}
            disabled={isLockedForWriter}
            idPrefix="structure"
            ariaLabel={spec.ariaLabel ?? `Campos de ${spec.label}`}
            testId="structure-editor"
          />

          {bodySpec && (
            <div
              className="space-y-3 border-t border-[var(--border-hairline)] pt-4"
              data-testid="structure-body-editor"
            >
              <FormField
                id="ed-structure-body"
                label={bodySpec.label}
                required={bodySpec.required}
                hint={bodySpec.hint}
                error={bodyVisibleError}
                counter={{ current: bodyWordCount, unit: 'palavras' }}
                action={
                  bodyPreviewProps ? (
                    <button
                      type="button"
                      data-testid="structure-body-preview-toggle"
                      aria-expanded={showBodyPreview}
                      aria-controls="structure-body-preview"
                      onClick={() => setShowBodyPreview((current) => !current)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
                    >
                      {showBodyPreview ? (
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {showBodyPreview
                        ? 'Ocultar pré-visualização'
                        : (bodySpec.previewLabel ?? 'Pré-visualizar')}
                    </button>
                  ) : undefined
                }
              >
                <textarea
                  id="ed-structure-body"
                  rows={bodySpec.rows ?? 14}
                  placeholder={bodySpec.placeholder}
                  value={bodyMdx}
                  onChange={(e) => setBodyMdx(e.target.value)}
                  onBlur={() => setTouchedFields((prev) => ({ ...prev, bodyMdx: true }))}
                  aria-invalid={bodyVisibleError ? 'true' : 'false'}
                  aria-describedby={buildDescribedBy('ed-structure-body', {
                    hasHint: Boolean(bodySpec.hint),
                    hasError: Boolean(bodyVisibleError),
                  })}
                  spellCheck
                  className="cms-input min-h-56 font-mono text-xs leading-relaxed"
                />
              </FormField>

              {showBodyPreview && bodyPreviewProps && (
                <div id="structure-body-preview" data-testid="structure-body-preview">
                  <DeferredBoundary label="a pré-visualização do verbete">
                    <MdxPreview {...bodyPreviewProps} bodyMdx={bodyMdx} glossaryItems={[]} />
                  </DeferredBoundary>
                </div>
              )}
            </div>
          )}
        </fieldset>

        {previewSpec && PreviewComponent && (
          <div
            className="space-y-3 border-t border-[var(--border-hairline)] pt-4"
            data-testid="structure-preview-block"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="max-w-prose text-[11px] leading-snug text-[var(--ink-muted)]">
                {previewSpec.note}
              </p>
              <button
                type="button"
                data-testid="structure-preview-toggle"
                aria-expanded={showStructurePreview}
                aria-controls="structure-preview"
                onClick={() => setShowStructurePreview((current) => !current)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
              >
                {showStructurePreview ? (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {showStructurePreview ? 'Ocultar pré-visualização' : previewSpec.label}
              </button>
            </div>

            {showStructurePreview && (
              <div id="structure-preview">
                <DeferredBoundary label={`a pré-visualização de ${spec.label}`}>
                  <PreviewComponent payload={payload} />
                </DeferredBoundary>
              </div>
            )}
          </div>
        )}

        {availableActions.canDelete && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-hairline)] pt-3">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleDeleteDraft()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60"
            >
              Excluir rascunho
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Editor de rascunhos de conteúdo **JSON estruturado** (trilhas, glossário).
 *
 * Existe para ser escolhido pelo dispatcher `DraftEditor` — não deve ser
 * usado diretamente por telas. Tipos sem descritor caem numa mensagem explícita
 * (nunca num formulário que descartaria campos do payload).
 */
export function StructureDraftEditor(props: DraftEditorCommonProps) {
  const spec = getStructureSpec(props.draft.targetType);

  if (!spec) {
    return (
      <div className="cms-card space-y-3 p-6" data-testid="structure-editor-missing-spec">
        <h2 className="font-display text-lg font-semibold text-[var(--ink)]">
          Editor dedicado em construção
        </h2>
        <p className="text-sm text-[var(--ink-secondary)]">
          O tipo <code className="font-mono text-xs">{props.draft.targetType}</code> ainda não tem
          editor estruturado publicado (fundação da Fase 2.4, issue #41). Nenhuma alteração foi
          aplicada ao rascunho.
        </p>
        <button
          type="button"
          onClick={props.onBack}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Voltar para a listagem
        </button>
      </div>
    );
  }

  return <StructureDraftEditorForm {...props} spec={spec} />;
}
