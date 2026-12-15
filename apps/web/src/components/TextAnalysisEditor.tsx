import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Code2,
  History,
  Maximize2,
  MessageSquareWarning,
  Minimize2,
  Network,
  PenLine,
  Save,
  Send,
  Settings2,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  CATEGORY_META,
  IDIOMAS,
  LEVEL_LABELS,
  LICENCAS,
  NIVEIS_LEITURA,
  formatAuthorsList,
  getAvailableDraftActions,
  parseAuthorsFromPayload,
  validateSiteContentPayload,
  type AuthorRef,
  type CategoryId,
  type Draft,
  type EditorialStatus,
  type IdiomaConteudo,
  type LicencaConteudo,
  type NivelLeitura,
  type ReviewComment,
  type User,
} from '@estudemarxismo/shared';
import { ApiError, cmsApi, type SiteContentSummary } from '../lib/api.js';
import { extractMdxImports, recombineMdxImports } from '../lib/mdx-imports.js';
import { isPrimaryActionShortcut } from '../lib/shortcuts.js';
import { AuthorsListField } from './AuthorsListField.js';
import { ConnectionsGraph } from './ConnectionsGraph.js';
import { DraftHistoryTimeline } from './DraftHistoryTimeline.js';
import { MdxPreview } from './MdxPreview.js';
import { RichMdxEditor } from './RichMdxEditor.js';
import { useToast } from './ToastProvider.js';

function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function parseListInput(raw: string): string[] {
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatReviewDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

const STATUS_LABELS: Record<EditorialStatus, string> = {
  draft: 'Rascunho',
  in_review: 'Em revisão',
  changes_requested: 'Ajustes solicitados',
  pr_open: 'PR aberto',
  published: 'Publicado',
  archived: 'Arquivado',
};

type EditorKind = 'textos' | 'analises';
type WorkspaceTab = 'editor' | 'metadata' | 'graph' | 'code';

const WORKSPACE_TABS: {
  id: WorkspaceTab;
  label: string;
  Icon: typeof PenLine;
}[] = [
  { id: 'editor', label: 'Editor & Preview', Icon: PenLine },
  { id: 'metadata', label: 'Ficha & Metadados', Icon: Settings2 },
  { id: 'graph', label: 'Conexões do Grafo', Icon: Network },
  { id: 'code', label: 'Código MDX', Icon: Code2 },
];

interface TextAnalysisEditorProps {
  draft: Draft;
  currentUser: User;
  isVirtualDraft?: boolean;
  initialTab?: WorkspaceTab;
  onBack: () => void;
  onDraftUpdated: (draft: Draft) => void;
  onVirtualDraftPromoted?: (draft: Draft) => void;
  onDraftDeleted?: (draftId: string) => void;
}

export function TextAnalysisEditor({
  draft,
  currentUser,
  isVirtualDraft = false,
  initialTab = 'editor',
  onBack,
  onDraftUpdated,
  onVirtualDraftPromoted,
  onDraftDeleted,
}: TextAnalysisEditorProps) {
  const { notify } = useToast();
  const kind: EditorKind = draft.targetType === 'analises' ? 'analises' : 'textos';
  const initial = draft.payload;

  // Extrai e oculta linhas `import ...` do corpo MDX para proteger o escritor
  const initialExtracted = useMemo(() => extractMdxImports(draft.bodyMdx), [draft.bodyMdx]);
  const [preservedImports] = useState<string[]>(() => initialExtracted.preservedImports);
  const [editableBody, setEditableBody] = useState<string>(() => initialExtracted.editableBody);

  // Metadados
  const [slug, setSlug] = useState(draft.slug);
  const [titulo, setTitulo] = useState(String(initial.titulo ?? draft.title ?? ''));
  const [tituloCurto, setTituloCurto] = useState(String(initial.titulo_curto ?? ''));
  const [tipoAnalise, setTipoAnalise] = useState<'guia' | 'dossie' | 'biografia' | 'ensaio'>(
    (initial.tipo as 'guia' | 'dossie' | 'biografia' | 'ensaio') ?? 'guia',
  );
  const [resumo, setResumo] = useState(String(initial.resumo ?? ''));
  const [autores, setAutores] = useState<AuthorRef[]>(() => parseAuthorsFromPayload(initial));
  const [historyOpen, setHistoryOpen] = useState(false);
  const [ano, setAno] = useState<number>(Number(initial.ano ?? 1848));
  const [idioma, setIdioma] = useState<IdiomaConteudo>(
    (initial.idioma as IdiomaConteudo) ?? 'pt-br',
  );
  const [categoria, setCategoria] = useState<CategoryId>(
    (initial.categoria_principal as CategoryId) ?? 'materialismo-historico',
  );
  const [nivel, setNivel] = useState<NivelLeitura>(
    (initial.nivel_leitura as NivelLeitura) ?? 'iniciante',
  );
  const [tempoLeitura, setTempoLeitura] = useState<number>(Number(initial.tempo_leitura_min ?? 10));
  const [licenca, setLicenca] = useState<LicencaConteudo>(
    (initial.licenca as LicencaConteudo) ?? 'CC BY-SA 4.0',
  );
  const [fonteNome, setFonteNome] = useState(
    String(initial.fonte_nome ?? 'Redação Estude Marxismo'),
  );
  const [fonteUrl, setFonteUrl] = useState(String(initial.fonte_url ?? ''));
  const [tradutoresText, setTradutoresText] = useState(
    Array.isArray(initial.tradutores) ? initial.tradutores.join(', ') : '',
  );
  const [transcritoresText, setTranscritoresText] = useState(
    Array.isArray(initial.transcritores_mia) ? initial.transcritores_mia.join(', ') : '',
  );
  const [revisaoDireitos, setRevisaoDireitos] = useState<boolean>(
    Boolean(initial.revisao_direitos_autorais),
  );
  const [conceitosChave, setConceitosChave] = useState<string[]>(
    Array.isArray(initial.conceitos_chave) ? (initial.conceitos_chave as string[]) : [],
  );
  const [relacionados, setRelacionados] = useState<string[]>(
    Array.isArray(initial.relacionados) ? (initial.relacionados as string[]) : [],
  );

  // Glossário e obras disponíveis para autocomplete do grafo e preview de <Termo>
  const [glossaryItems, setGlossaryItems] = useState<SiteContentSummary[]>([]);
  const [worksItems, setWorksItems] = useState<SiteContentSummary[]>([]);
  const [glossaryQuery, setGlossaryQuery] = useState('');
  const [worksQuery, setWorksQuery] = useState('');

  // Abas do documento (Conceito 3) e foco opcional do editor
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [showPreviewSplit, setShowPreviewSplit] = useState(true);

  // Estado de salvamento e envio
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [saveMessage, setSaveMessage] = useState(
    isVirtualDraft
      ? 'Visualizando acervo (nenhuma cópia criada ainda)'
      : 'Salvo automaticamente',
  );
  const [submittingAction, setSubmittingAction] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [rejectPanelOpen, setRejectPanelOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [reviewComments, setReviewComments] = useState<ReviewComment[]>(
    draft.latestReviewComment ? [draft.latestReviewComment] : [],
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [showValidationSummary, setShowValidationSummary] = useState(initialTab === 'metadata');

  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tabRefs = useRef<Partial<Record<WorkspaceTab, HTMLButtonElement | null>>>({});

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
  const isLockedForWriter = !availableActions.canEdit;

  useEffect(() => {
    void cmsApi
      .listSiteContent('glossario')
      .then((res) => setGlossaryItems(Array.isArray(res.items) ? res.items : []))
      .catch(() => setGlossaryItems([]));
    void cmsApi
      .listSiteContent('textos')
      .then((res) => setWorksItems(Array.isArray(res.items) ? res.items : []))
      .catch(() => setWorksItems([]));
  }, []);

  useEffect(() => {
    if (isVirtualDraft) return;
    let active = true;
    void cmsApi
      .getDraft(draft.id)
      .then((res) => {
        if (!active) return;
        if (Array.isArray(res.comments) && res.comments.length > 0) {
          setReviewComments(res.comments);
        } else if (res.draft?.latestReviewComment) {
          setReviewComments([res.draft.latestReviewComment]);
        }
      })
      .catch(() => {
        // Mantém fallback baseado em draft.latestReviewComment
      });
    return () => {
      active = false;
    };
  }, [draft.id, isVirtualDraft]);

  const formattedAutor = useMemo(() => formatAuthorsList(autores), [autores]);
  const combinedAuthorSlug = useMemo(() => {
    const joined = autores
      .map((item) => item.slug.trim())
      .filter(Boolean)
      .join('-');
    return joined || slugify(formattedAutor);
  }, [autores, formattedAutor]);

  const authorSuggestions = useMemo(() => {
    const map = new Map<string, AuthorRef>();
    for (const work of worksItems) {
      for (const ref of parseAuthorsFromPayload(work.data)) {
        if (!map.has(ref.slug)) {
          map.set(ref.slug, ref);
        }
      }
    }
    return [...map.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [worksItems]);

  const assembledPayload = useMemo(() => {
    const preservedStatus =
      initial.status === 'rascunho' ||
      initial.status === 'arquivado' ||
      initial.status === 'excluido'
        ? initial.status
        : 'publicado';

    const cleanedAuthors = autores
      .map((item) => ({
        nome: item.nome.trim(),
        slug: item.slug.trim() || slugify(item.nome),
      }))
      .filter((item) => item.nome.length > 0);

    const base: Record<string, unknown> = {
      titulo: titulo.trim(),
      ...(tituloCurto.trim() ? { titulo_curto: tituloCurto.trim() } : {}),
      resumo: resumo.trim(),
      autor: formattedAutor,
      autor_slug: combinedAuthorSlug,
      ...(cleanedAuthors.length > 0 ? { autores: cleanedAuthors } : {}),
      ano: Number.isFinite(ano) ? ano : 0,
      idioma,
      categoria_principal: categoria,
      nivel_leitura: nivel,
      tempo_leitura_min: Number.isFinite(tempoLeitura) ? tempoLeitura : 0,
      conceitos_chave: conceitosChave,
      relacionados,
      status: preservedStatus,
      ...(preservedStatus === 'excluido' && typeof initial.deleted_at === 'string'
        ? { deleted_at: initial.deleted_at }
        : {}),
      licenca,
      fonte_nome: fonteNome.trim(),
      ...(fonteUrl.trim() ? { fonte_url: fonteUrl.trim() } : {}),
      tradutores: parseListInput(tradutoresText),
      transcritores_mia: parseListInput(transcritoresText),
      revisao_direitos_autorais: revisaoDireitos,
    };

    if (kind === 'analises') {
      base.tipo = tipoAnalise;
    }

    return base;
  }, [
    titulo,
    tituloCurto,
    resumo,
    autores,
    formattedAutor,
    combinedAuthorSlug,
    ano,
    idioma,
    categoria,
    nivel,
    tempoLeitura,
    conceitosChave,
    relacionados,
    licenca,
    fonteNome,
    fonteUrl,
    tradutoresText,
    transcritoresText,
    revisaoDireitos,
    kind,
    tipoAnalise,
    initial.status,
    initial.deleted_at,
  ]);

  const validation = useMemo(
    () => validateSiteContentPayload(kind, assembledPayload),
    [kind, assembledPayload],
  );

  const fieldErrors = validation.success ? {} : validation.fieldErrors;
  const totalPendingFields = Object.keys(fieldErrors).length;

  const recombinedImportsPreview = useMemo(() => {
    const full = recombineMdxImports(preservedImports, editableBody);
    return extractMdxImports(full).preservedImports;
  }, [preservedImports, editableBody]);

  const identificationErrorCount = [
    'slug',
    'titulo_curto',
    'tipo',
    'autor',
    'autor_slug',
    'autores',
    'ano',
    'tempo_leitura_min',
    'categoria_principal',
    'nivel_leitura',
    'idioma',
  ].filter((key) => Boolean(fieldErrors[key])).length;

  const summaryErrorCount = fieldErrors.resumo ? 1 : 0;

  const provenanceErrorCount = [
    'licenca',
    'fonte_nome',
    'fonte_url',
    'tradutores',
    'transcritores_mia',
    'revisao_direitos_autorais',
  ].filter((key) => Boolean(fieldErrors[key])).length;

  const currentSnapshot = useMemo(
    () =>
      JSON.stringify({
        slug,
        payload: assembledPayload,
        body: editableBody,
      }),
    [slug, assembledPayload, editableBody],
  );
  const lastSavedSnapshotRef = useRef<string>(currentSnapshot);
  const isDirty = currentSnapshot !== lastSavedSnapshotRef.current;

  function cancelPendingAutosave() {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
  }

  function handleRequestClose() {
    cancelPendingAutosave();
    if (isDirty) {
      setConfirmingDelete(false);
      setRejectPanelOpen(false);
      setConfirmingDiscard(true);
      return;
    }
    onBack();
  }

  async function persistNow(manual = false): Promise<Draft | null> {
    if (isLockedForWriter) return draft;
    cancelPendingAutosave();
    setSaveState('saving');
    setSaveMessage(isVirtualDraft ? 'Criando cópia em rascunho...' : 'Salvando...');
    setActionError(null);
    const snapshotBeingSaved = currentSnapshot;
    try {
      const fullBodyMdx = recombineMdxImports(preservedImports, editableBody);
      let persisted: Draft;
      if (isVirtualDraft) {
        const res = await cmsApi.createDraft({
          targetType: draft.targetType,
          slug: slug.trim() || draft.slug,
          title: titulo.trim() || draft.title,
          payload: assembledPayload,
          bodyMdx: fullBodyMdx,
        });
        persisted = res.draft;
        lastSavedSnapshotRef.current = snapshotBeingSaved;
        setConfirmingDiscard(false);
        if (onVirtualDraftPromoted) {
          onVirtualDraftPromoted(persisted);
        } else {
          onDraftUpdated(persisted);
        }
      } else {
        const res = await cmsApi.updateDraft(draft.id, {
          slug: slug.trim() || draft.slug,
          title: titulo.trim() || draft.title,
          payload: assembledPayload,
          bodyMdx: fullBodyMdx,
        });
        persisted = res.draft;
        lastSavedSnapshotRef.current = snapshotBeingSaved;
        setConfirmingDiscard(false);
        onDraftUpdated(persisted);
      }

      setSaveState('saved');
      setSaveMessage(
        `Salvo às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
      );
      if (manual) {
        notify({
          message: isVirtualDraft
            ? 'Cópia em rascunho criada e salva com sucesso.'
            : 'Rascunho salvo com sucesso.',
          tone: 'success',
        });
      }
      return persisted;
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Falha ao salvar alterações.';
      setSaveState('error');
      setSaveMessage('Erro ao salvar');
      setActionError(msg);
      if (manual) {
        notify({ message: msg, tone: 'error' });
      }
      return null;
    }
  }

  // Autosave debounced (1200ms) apenas para rascunhos já persistidos (em cópia virtual do acervo, só salva ao alterar e confirmar ou salvar)
  useEffect(() => {
    if (isLockedForWriter) return;
    if (!isDirty) {
      cancelPendingAutosave();
      setSaveState('saved');
      if (isVirtualDraft) {
        setSaveMessage('Visualizando acervo (nenhuma cópia criada ainda)');
      }
      return;
    }

    setSaveState('dirty');
    if (isVirtualDraft) {
      setSaveMessage('Alterações não salvas (salve para criar cópia em rascunho)');
      return;
    }

    setSaveMessage('Alterações pendentes...');
    cancelPendingAutosave();
    autosaveTimerRef.current = setTimeout(() => {
      autosaveTimerRef.current = null;
      void persistNow(false);
    }, 1200);
    return () => cancelPendingAutosave();
  }, [currentSnapshot, isDirty, isLockedForWriter, isVirtualDraft]);

  async function handleSubmitForReview() {
    setShowValidationSummary(true);
    setActionError(null);
    if (!validation.success) {
      setActiveTab('metadata');
      const msg =
        'Corrija os campos obrigatórios e a revisão de direitos autorais antes de enviar para revisão.';
      setActionError(msg);
      notify({ message: msg, tone: 'error' });
      return;
    }

    setSubmittingAction(true);
    try {
      const persisted = await persistNow(false);
      if (!persisted) return;
      const res = await cmsApi.transitionDraftStatus(persisted.id, { status: 'in_review' });
      onDraftUpdated(res.draft);
      notify({
        message: 'Rascunho enviado para a fila de revisão.',
        tone: 'success',
      });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Não foi possível enviar para revisão.';
      setActionError(msg);
      notify({ message: msg, tone: 'error' });
    } finally {
      setSubmittingAction(false);
    }
  }

  async function handleStatusAction(nextStatus: EditorialStatus, successMessage: string) {
    setActionError(null);
    if (nextStatus === 'published') {
      setShowValidationSummary(true);
      if (!validation.success) {
        setActiveTab('metadata');
        const msg = 'Corrija os campos obrigatórios antes de aprovar o conteúdo.';
        setActionError(msg);
        notify({ message: msg, tone: 'error' });
        return;
      }
    }

    setSubmittingAction(true);
    try {
      if (availableActions.canEdit) {
        await persistNow(false);
      }
      const res = await cmsApi.transitionDraftStatus(draft.id, { status: nextStatus });
      onDraftUpdated(res.draft);
      notify({ message: successMessage, tone: 'success' });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Não foi possível executar esta ação.';
      setActionError(msg);
      notify({ message: msg, tone: 'error' });
    } finally {
      setSubmittingAction(false);
    }
  }

  async function handleRequestChanges() {
    setActionError(null);
    setSubmittingAction(true);
    try {
      const trimmed = rejectReason.trim();
      const res = await cmsApi.transitionDraftStatus(draft.id, {
        status: 'changes_requested',
        ...(trimmed ? { comment: trimmed } : {}),
      });
      const newComment = res.comment ?? res.draft.latestReviewComment ?? null;
      if (newComment) {
        setReviewComments((prev) =>
          prev.some((c) => c.id === newComment.id) ? prev : [...prev, newComment],
        );
      }
      onDraftUpdated(res.draft);
      setRejectPanelOpen(false);
      setRejectReason('');
      notify({
        message: 'Material devolvido ao escritor com status "Ajustes solicitados".',
        tone: 'info',
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Não foi possível recusar o conteúdo.';
      setActionError(msg);
      notify({ message: msg, tone: 'error' });
    } finally {
      setSubmittingAction(false);
    }
  }

  async function handleDeleteDraft() {
    setSubmittingAction(true);
    setActionError(null);
    try {
      await cmsApi.deleteDraft(draft.id);
      notify({
        message: `Rascunho "${titulo || draft.title}" movido para a lixeira (exclusão lógica).`,
        tone: 'info',
      });
      if (onDraftDeleted) {
        onDraftDeleted(draft.id);
      } else {
        onBack();
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Não foi possível excluir o rascunho.';
      setActionError(msg);
      notify({ message: msg, tone: 'error' });
    } finally {
      setSubmittingAction(false);
      setConfirmingDelete(false);
    }
  }

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    let nextIndex = -1;
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % WORKSPACE_TABS.length;
    else if (e.key === 'ArrowLeft')
      nextIndex = (currentIndex - 1 + WORKSPACE_TABS.length) % WORKSPACE_TABS.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = WORKSPACE_TABS.length - 1;

    if (nextIndex >= 0) {
      e.preventDefault();
      const target = WORKSPACE_TABS[nextIndex].id;
      setActiveTab(target);
      tabRefs.current[target]?.focus();
    }
  }

  const filteredGlossary = glossaryItems
    .filter(
      (item) =>
        !conceitosChave.includes(item.slug) &&
        (!glossaryQuery.trim() ||
          item.title.toLowerCase().includes(glossaryQuery.trim().toLowerCase()) ||
          item.slug.includes(glossaryQuery.trim().toLowerCase())),
    )
    .slice(0, 6);

  const filteredWorks = worksItems
    .filter(
      (item) =>
        item.slug !== slug &&
        !relacionados.includes(item.slug) &&
        (!worksQuery.trim() ||
          item.title.toLowerCase().includes(worksQuery.trim().toLowerCase()) ||
          item.slug.includes(worksQuery.trim().toLowerCase())),
    )
    .slice(0, 6);

  const graphCount = conceitosChave.length + relacionados.length;

  return (
    <div
      className="space-y-4"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && confirmingDiscard) {
          e.preventDefault();
          setConfirmingDiscard(false);
          return;
        }
        if (
          isPrimaryActionShortcut(e) &&
          !rejectPanelOpen &&
          !confirmingDelete &&
          !confirmingDiscard &&
          availableActions.canEdit &&
          !(isVirtualDraft && !isDirty) &&
          !submittingAction
        ) {
          e.preventDefault();
          void persistNow(true);
        }
      }}
    >
      {/* Cabeçalho de documento estilo Estúdio Modular Git-Backed (Conceito 3) */}
      <div className="border-b border-[var(--border-hairline)]">
        {/* Linha 1: Breadcrumb + Status editorial */}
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
            <span>{kind === 'textos' ? 'Textos Clássicos' : 'Análises & Dossiês'}</span>
            <span aria-hidden="true">/</span>
            <span className="font-mono font-medium text-[var(--ink)]">{slug || draft.slug}</span>
          </div>

          <div className="flex items-center gap-2">
            {!isVirtualDraft && (
              <button
                type="button"
                title="Ver linha do tempo de criação, edição e revisão"
                aria-label="Abrir histórico do documento"
                onClick={() => setHistoryOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                <History className="h-3 w-3" aria-hidden="true" />
                Histórico
              </button>
            )}
            <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--ink-secondary)]">
              {isVirtualDraft
                ? isDirty
                  ? 'Cópia não salva'
                  : 'Acervo Publicado'
                : STATUS_LABELS[draft.status]}
            </span>
          </div>
        </div>

        {/* Linha 2: Abas horizontais do documento + Validação Zod + Salvar / Enviar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Abas do documento"
            className="flex items-center gap-1 overflow-x-auto"
          >
            {WORKSPACE_TABS.map(({ id, label, Icon }, index) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  id={`doc-tab-${id}`}
                  ref={(el) => {
                    tabRefs.current[id] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onKeyDown={(e) => handleTabKeyDown(e, index)}
                  onClick={() => setActiveTab(id)}
                  className="cms-doc-tab px-3 py-2.5 text-sm font-medium"
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                  {id === 'metadata' && !validation.success && (
                    <span className="rounded-full bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
                      {totalPendingFields}
                    </span>
                  )}
                  {id === 'graph' && graphCount > 0 && (
                    <span className="rounded-full bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                      {graphCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pb-2">
            {/* Pílula ao vivo de status do schema Zod */}
            <button
              type="button"
              data-testid="zod-schema-pill"
              onClick={() => {
                setShowValidationSummary(true);
                setActiveTab('metadata');
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                validation.success
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100/70'
                  : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100/70'
              }`}
            >
              {validation.success ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  Schema Válido
                </>
              ) : (
                <>
                  <AlertCircle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                  {totalPendingFields}{' '}
                  {totalPendingFields === 1 ? 'pendência' : 'pendências'}
                </>
              )}
            </button>

            {activeTab === 'editor' && (
              <button
                type="button"
                data-testid="toggle-split-preview"
                aria-pressed={showPreviewSplit}
                title={showPreviewSplit ? 'Expandir editor em largura total' : 'Mostrar Preview ao lado'}
                onClick={() => setShowPreviewSplit((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
              >
                {showPreviewSplit ? (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Foco</span>
                  </>
                ) : (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Split Preview</span>
                  </>
                )}
              </button>
            )}

            {availableActions.canEdit && (
              <button
                type="button"
                disabled={submittingAction || (isVirtualDraft && !isDirty)}
                title={
                  isVirtualDraft && !isDirty
                    ? 'Faça alguma alteração para criar uma cópia em rascunho'
                    : 'Salvar alterações (Ctrl+Enter)'
                }
                onClick={() => void persistNow(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--ink-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                {isVirtualDraft ? 'Salvar rascunho' : 'Salvar'}
              </button>
            )}

            <button
              type="button"
              data-testid="editor-close-button"
              disabled={submittingAction}
              title={
                isDirty
                  ? 'Fechar editor (há alterações não salvas)'
                  : 'Fechar sem alterar nada'
              }
              onClick={handleRequestClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] disabled:opacity-60"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Fechar
            </button>

            {availableActions.canSubmitForReview && (
              <button
                type="button"
                disabled={submittingAction || (isVirtualDraft && !isDirty)}
                title={
                  isVirtualDraft && !isDirty
                    ? 'Faça alguma alteração antes de enviar para revisão'
                    : undefined
                }
                onClick={() => void handleSubmitForReview()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {submittingAction ? 'Enviando...' : 'Enviar para revisão'}
              </button>
            )}

            {availableActions.canApprove && (
              <button
                type="button"
                disabled={submittingAction}
                onClick={() =>
                  void handleStatusAction('published', 'Conteúdo aprovado com sucesso.')
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-60"
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Aprovar
              </button>
            )}

            {availableActions.canRequestChanges && (
              <button
                type="button"
                disabled={submittingAction}
                aria-expanded={rejectPanelOpen}
                onClick={() => {
                  setConfirmingDelete(false);
                  setRejectPanelOpen((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800 transition-colors hover:border-rose-300 hover:bg-rose-100 disabled:opacity-60"
              >
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Recusar
              </button>
            )}

            {availableActions.canArchive && (
              <button
                type="button"
                disabled={submittingAction}
                onClick={() =>
                  void handleStatusAction('archived', 'Conteúdo arquivado com sucesso.')
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900 disabled:opacity-60"
              >
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                Arquivar
              </button>
            )}

            {availableActions.canRestore && (
              <button
                type="button"
                disabled={submittingAction}
                onClick={() =>
                  void handleStatusAction('draft', 'Rascunho restaurado para edição.')
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 disabled:opacity-60"
              >
                <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                Restaurar
              </button>
            )}

            {availableActions.canDelete &&
              (confirmingDelete ? (
                <div className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs">
                  <span className="font-medium text-red-900">Excluir?</span>
                  <button
                    type="button"
                    disabled={submittingAction}
                    onClick={() => void handleDeleteDraft()}
                    className="rounded bg-red-700 px-2 py-0.5 font-semibold text-white hover:bg-red-800 disabled:opacity-50"
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    disabled={submittingAction}
                    onClick={() => setConfirmingDelete(false)}
                    className="rounded border border-red-200 bg-white px-2 py-0.5 text-red-900 hover:bg-red-100"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={submittingAction}
                  onClick={() => {
                    setRejectPanelOpen(false);
                    setConfirmingDelete(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Excluir
                </button>
              ))}
          </div>
        </div>
      </div>

      {confirmingDiscard && (
        <div
          role="alertdialog"
          aria-labelledby="discard-dialog-title"
          data-testid="editor-discard-panel"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-sm text-amber-950"
        >
          <div>
            <p id="discard-dialog-title" className="font-semibold">
              Há alterações não salvas. Deseja descartar as alterações?
            </p>
            <p className="mt-0.5 text-xs text-amber-900/90">
              {isVirtualDraft
                ? 'Se fechar agora, as alterações serão descartadas e nenhuma cópia em rascunho será criada.'
                : 'Se fechar agora, as alterações feitas desde o último salvamento serão descartadas.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmingDiscard(false)}
              className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-950 transition-colors hover:bg-amber-100"
            >
              Continuar editando
            </button>
            <button
              type="button"
              data-testid="confirm-discard-close"
              onClick={() => {
                cancelPendingAutosave();
                setConfirmingDiscard(false);
                onBack();
              }}
              className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-800"
            >
              Descartar alterações e fechar
            </button>
          </div>
        </div>
      )}

      {rejectPanelOpen && availableActions.canRequestChanges && (
        <div
          data-testid="editor-reject-panel"
          onKeyDown={(e) => {
            if (isPrimaryActionShortcut(e) && !submittingAction) {
              e.preventDefault();
              e.stopPropagation();
              void handleRequestChanges();
            }
          }}
          className="rounded-xl border border-rose-200 bg-rose-50/75 p-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-rose-950">
            <XCircle className="h-4 w-4 text-rose-700" aria-hidden="true" />
            Recusar e devolver ao escritor para ajustes
          </div>
          <p className="mt-1 text-xs text-rose-900/90">
            O material voltará ao escritor com status <strong>Ajustes solicitados</strong> e o
            motivo informado ficará visível no topo do editor.
          </p>
          <label
            htmlFor="editor-reject-reason"
            className="mt-3 mb-1.5 block text-xs font-semibold text-rose-950"
          >
            Motivo da recusa / orientações para o escritor (opcional)
          </label>
          <textarea
            id="editor-reject-reason"
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Explique o que deve ser revisado ou complementado antes do reenvio..."
            className="cms-input bg-white text-sm"
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-rose-900/75">
              <kbd className="rounded border border-rose-200 bg-white px-1 py-0.5 font-mono text-[10px]">
                Enter
              </kbd>{' '}
              quebra linha ·{' '}
              <kbd className="rounded border border-rose-200 bg-white px-1 py-0.5 font-mono text-[10px]">
                Ctrl+Enter
              </kbd>{' '}
              confirma
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={submittingAction}
                onClick={() => {
                  setRejectPanelOpen(false);
                  setRejectReason('');
                }}
                className="rounded-lg border border-[var(--border-hairline)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={submittingAction}
                title="Confirmar recusa (Ctrl+Enter)"
                onClick={() => void handleRequestChanges()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-800 disabled:opacity-60"
              >
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Confirmar recusa
              </button>
            </div>
          </div>
        </div>
      )}

      {draft.status === 'changes_requested' && (
        <div
          data-testid="review-feedback-banner"
          role="note"
          aria-label="Orientações da revisão"
          className="rounded-xl border border-rose-200 border-l-4 border-l-rose-700 bg-rose-50/80 px-4 py-3.5 text-sm text-rose-950"
        >
          {(() => {
            const latest =
              reviewComments.length > 0
                ? reviewComments[reviewComments.length - 1]
                : (draft.latestReviewComment ?? null);
            const older = reviewComments.length > 1 ? reviewComments.slice(0, -1).reverse() : [];
            const formattedDate = latest ? formatReviewDate(latest.createdAt) : '';
            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-rose-950">
                    <MessageSquareWarning className="h-4 w-4 shrink-0 text-rose-700" aria-hidden="true" />
                    <span>Ajustes solicitados pela revisão</span>
                  </div>
                  {latest && (
                    <span className="text-xs text-rose-800">
                      {latest.authorName ? `Por ${latest.authorName}` : 'Parecer editorial'}
                      {formattedDate ? ` · ${formattedDate}` : ''}
                    </span>
                  )}
                </div>

                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-rose-950">
                  {latest?.body ??
                    'O revisor devolveu este material para ajustes sem comentário adicional.'}
                </p>

                <p className="mt-2 text-xs text-rose-800">
                  Realize as correções necessárias e clique em <strong>Enviar para revisão</strong>{' '}
                  novamente quando finalizar.
                </p>

                {older.length > 0 && (
                  <details className="mt-2.5 border-t border-rose-200/80 pt-2 text-xs text-rose-900">
                    <summary className="cursor-pointer font-medium hover:underline">
                      Ver histórico de pareceres anteriores ({older.length})
                    </summary>
                    <ul className="mt-2 space-y-2">
                      {older.map((item) => (
                        <li
                          key={item.id}
                          className="rounded-lg border border-rose-200/70 bg-white/70 px-3 py-2"
                        >
                          <p className="text-[11px] font-medium text-rose-800">
                            {item.authorName ?? 'Revisor'}
                            {formatReviewDate(item.createdAt)
                              ? ` · ${formatReviewDate(item.createdAt)}`
                              : ''}
                          </p>
                          <p className="mt-0.5 whitespace-pre-wrap text-rose-950">{item.body}</p>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </>
            );
          })()}
        </div>
      )}

      {draft.status !== 'changes_requested' && reviewComments.length > 0 && (
        <details
          data-testid="review-feedback-history"
          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-4 py-2.5 text-xs text-[var(--ink-secondary)]"
        >
          <summary className="cursor-pointer font-medium text-[var(--ink)] hover:text-[var(--accent)]">
            Histórico de pareceres da revisão ({reviewComments.length})
          </summary>
          <ul className="mt-2 space-y-2 border-t border-[var(--border-hairline)] pt-2">
            {[...reviewComments].reverse().map((item) => (
              <li
                key={item.id}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3 py-2"
              >
                <p className="text-[11px] font-medium text-[var(--ink-muted)]">
                  {item.authorName ?? 'Revisor'}
                  {formatReviewDate(item.createdAt) ? ` · ${formatReviewDate(item.createdAt)}` : ''}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap text-sm text-[var(--ink)]">{item.body}</p>
              </li>
            ))}
          </ul>
        </details>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <p className="font-semibold">{actionError}</p>
          {showValidationSummary && Object.keys(fieldErrors).length > 0 && (
            <ul className="mt-1.5 list-disc pl-5 text-xs">
              {Object.entries(fieldErrors).map(([field, msgs]) => (
                <li key={field}>
                  <strong>{field}:</strong> {msgs.join('; ')}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* ABA 1: Editor & Preview — Split View 50/50 generoso */}
      {activeTab === 'editor' && (
        <div
          role="tabpanel"
          aria-labelledby="doc-tab-editor"
          className={`grid items-stretch gap-5 ${
            showPreviewSplit ? 'lg:grid-cols-2' : 'mx-auto max-w-4xl grid-cols-1'
          }`}
        >
          <div data-testid="editor-main-column" className="min-h-[38rem] min-w-0">
            <RichMdxEditor
              title={titulo}
              onTitleChange={setTitulo}
              titleError={showValidationSummary ? fieldErrors.titulo?.[0] : undefined}
              value={editableBody}
              onChange={setEditableBody}
              disabled={isLockedForWriter}
              glossaryItems={glossaryItems}
              preservedImportCount={recombinedImportsPreview.length}
              saveMessage={saveMessage}
              saveError={saveState === 'error'}
              onPrimaryShortcut={() => {
                if (
                  !rejectPanelOpen &&
                  !confirmingDelete &&
                  availableActions.canEdit &&
                  !submittingAction
                ) {
                  void persistNow(true);
                }
              }}
            />
          </div>

          {showPreviewSplit && (
            <div className="min-h-[38rem] min-w-0">
              <MdxPreview
                title={titulo}
                author={formattedAutor}
                year={ano}
                category={categoria}
                level={nivel}
                readingTimeMin={tempoLeitura}
                summary={resumo}
                bodyMdx={editableBody}
                glossaryItems={glossaryItems}
              />
            </div>
          )}
        </div>
      )}

      {/* ABA 2: Ficha & Metadados — Blocos lógicos recolhíveis respiráveis */}
      {activeTab === 'metadata' && (
        <div
          role="tabpanel"
          aria-labelledby="doc-tab-metadata"
          data-testid="metadata-panel"
          className="mx-auto max-w-4xl"
        >
          <fieldset disabled={isLockedForWriter} className="space-y-4">
            {/* Bloco 1: Identificação & Classificação */}
            <details
              open
              className="cms-card cms-accordion overflow-hidden"
              data-testid="meta-group-identificacao"
            >
              <summary className="cms-accordion-summary bg-[var(--surface-card)]">
                <span className="flex items-center gap-2">
                  <ChevronDown className="cms-accordion-chevron h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="font-display text-base font-semibold">
                    Identificação &amp; Classificação
                  </span>
                </span>
                {showValidationSummary && identificationErrorCount > 0 && (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-red-800">
                    {identificationErrorCount} pendente(s)
                  </span>
                )}
              </summary>

              <div className="grid gap-4 border-t border-[var(--border-hairline)] p-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="meta-titulo" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                    Título completo
                  </label>
                  <input
                    id="meta-titulo"
                    type="text"
                    value={titulo}
                    onChange={(e) => setTitulo(e.target.value)}
                    aria-invalid={showValidationSummary && fieldErrors.titulo ? 'true' : 'false'}
                    className="cms-input"
                  />
                  {showValidationSummary && fieldErrors.titulo && (
                    <p className="mt-1 text-xs text-red-700">{fieldErrors.titulo[0]}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="ed-slug" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                    Slug (URL)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="ed-slug"
                      type="text"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      className="cms-input font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setSlug(slugify(titulo))}
                      className="shrink-0 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 text-xs font-medium hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      Auto
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="ed-titulo-curto"
                    className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]"
                  >
                    Título curto (opcional)
                  </label>
                  <input
                    id="ed-titulo-curto"
                    type="text"
                    value={tituloCurto}
                    onChange={(e) => setTituloCurto(e.target.value)}
                    className="cms-input"
                  />
                </div>

                {kind === 'analises' && (
                  <div>
                    <label htmlFor="ed-tipo" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                      Formato da Análise
                    </label>
                    <select
                      id="ed-tipo"
                      value={tipoAnalise}
                      onChange={(e) =>
                        setTipoAnalise(
                          e.target.value as 'guia' | 'dossie' | 'biografia' | 'ensaio',
                        )
                      }
                      className="cms-input"
                    >
                      <option value="guia">Guia de leitura</option>
                      <option value="dossie">Dossiê temático</option>
                      <option value="biografia">Biografia</option>
                      <option value="ensaio">Ensaio</option>
                    </select>
                  </div>
                )}

                <AuthorsListField
                  authors={autores}
                  onChange={setAutores}
                  suggestions={authorSuggestions}
                  disabled={isLockedForWriter}
                  error={
                    showValidationSummary
                      ? (fieldErrors.autores?.[0] ?? fieldErrors.autor?.[0] ?? fieldErrors.autor_slug?.[0])
                      : undefined
                  }
                />

                <div>
                  <label htmlFor="ed-ano" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                    Ano original
                  </label>
                  <input
                    id="ed-ano"
                    type="number"
                    value={ano}
                    onChange={(e) => setAno(Number(e.target.value))}
                    className="cms-input"
                  />
                </div>

                <div>
                  <label htmlFor="ed-tempo" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                    Tempo de leitura (min)
                  </label>
                  <input
                    id="ed-tempo"
                    type="number"
                    min={1}
                    value={tempoLeitura}
                    onChange={(e) => setTempoLeitura(Number(e.target.value))}
                    className="cms-input"
                  />
                </div>

                <div>
                  <label htmlFor="ed-cat" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                    Categoria Principal
                  </label>
                  <select
                    id="ed-cat"
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value as CategoryId)}
                    className="cms-input"
                  >
                    {(Object.keys(CATEGORY_META) as CategoryId[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_META[cat].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ed-nivel" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                      Nível
                    </label>
                    <select
                      id="ed-nivel"
                      value={nivel}
                      onChange={(e) => setNivel(e.target.value as NivelLeitura)}
                      className="cms-input"
                    >
                      {NIVEIS_LEITURA.map((n) => (
                        <option key={n} value={n}>
                          {LEVEL_LABELS[n]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="ed-idioma" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                      Idioma
                    </label>
                    <select
                      id="ed-idioma"
                      value={idioma}
                      onChange={(e) => setIdioma(e.target.value as IdiomaConteudo)}
                      className="cms-input"
                    >
                      {IDIOMAS.map((lang) => (
                        <option key={lang} value={lang}>
                          {lang}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </details>

            {/* Bloco 2: Resumo Editorial */}
            <details
              open
              className="cms-card cms-accordion overflow-hidden"
              data-testid="meta-group-resumo"
            >
              <summary className="cms-accordion-summary bg-[var(--surface-card)]">
                <span className="flex items-center gap-2">
                  <ChevronDown className="cms-accordion-chevron h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="font-display text-base font-semibold">Resumo Editorial</span>
                </span>
                {showValidationSummary && summaryErrorCount > 0 && (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-red-800">
                    1 pendente
                  </span>
                )}
              </summary>

              <div className="border-t border-[var(--border-hairline)] p-5">
                <label htmlFor="ed-resumo" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                  Descrição exibida nas listagens, cards e metadados de SEO
                </label>
                <textarea
                  id="ed-resumo"
                  rows={3}
                  value={resumo}
                  onChange={(e) => setResumo(e.target.value)}
                  aria-invalid={showValidationSummary && fieldErrors.resumo ? 'true' : 'false'}
                  className="cms-input"
                />
                {showValidationSummary && fieldErrors.resumo && (
                  <p className="mt-1 text-xs text-red-700">{fieldErrors.resumo[0]}</p>
                )}
              </div>
            </details>

            {/* Bloco 3: Proveniência & Direitos Autorais */}
            <details
              open
              className="cms-card cms-accordion overflow-hidden"
              data-testid="meta-group-proveniencia"
            >
              <summary className="cms-accordion-summary bg-[var(--surface-card)]">
                <span className="flex items-center gap-2">
                  <ChevronDown className="cms-accordion-chevron h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="font-display text-base font-semibold">
                    Proveniência, Tradução &amp; Direitos Autorais
                  </span>
                </span>
                {showValidationSummary && provenanceErrorCount > 0 && (
                  <span className="rounded-full bg-red-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-red-800">
                    {provenanceErrorCount} pendente(s)
                  </span>
                )}
              </summary>

              <div className="grid gap-4 border-t border-[var(--border-hairline)] p-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="ed-licenca" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                    Licença
                  </label>
                  <select
                    id="ed-licenca"
                    value={licenca}
                    onChange={(e) => setLicenca(e.target.value as LicencaConteudo)}
                    className="cms-input"
                  >
                    {LICENCAS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="ed-fonte-nome" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                    Nome da Fonte
                  </label>
                  <input
                    id="ed-fonte-nome"
                    type="text"
                    value={fonteNome}
                    onChange={(e) => setFonteNome(e.target.value)}
                    className="cms-input"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="ed-fonte-url" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                    URL da Fonte (obrigatória para MIA / Marxists.org)
                  </label>
                  <input
                    id="ed-fonte-url"
                    type="url"
                    value={fonteUrl}
                    onChange={(e) => setFonteUrl(e.target.value)}
                    placeholder="https://www.marxists.org/portugues/..."
                    aria-invalid={showValidationSummary && fieldErrors.fonte_url ? 'true' : 'false'}
                    className="cms-input"
                  />
                  {showValidationSummary && fieldErrors.fonte_url && (
                    <p className="mt-1 text-xs text-red-700">{fieldErrors.fonte_url[0]}</p>
                  )}
                </div>

                <div>
                  <label htmlFor="ed-tradutores" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                    Tradutores (separados por vírgula)
                  </label>
                  <input
                    id="ed-tradutores"
                    type="text"
                    value={tradutoresText}
                    onChange={(e) => setTradutoresText(e.target.value)}
                    className="cms-input"
                  />
                </div>

                <div>
                  <label htmlFor="ed-transcritores" className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                    Transcritores MIA (separados por vírgula)
                  </label>
                  <input
                    id="ed-transcritores"
                    type="text"
                    value={transcritoresText}
                    onChange={(e) => setTranscritoresText(e.target.value)}
                    className="cms-input"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3.5 text-sm">
                    <input
                      id="ed-direitos"
                      type="checkbox"
                      checked={revisaoDireitos}
                      onChange={(e) => setRevisaoDireitos(e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0"
                    />
                    <span>
                      Confirmo a revisão de domínio público / licença aberta (
                      <code className="font-mono text-xs">revisao_direitos_autorais</code>)
                    </span>
                  </label>
                  {showValidationSummary && fieldErrors.revisao_direitos_autorais && (
                    <p className="mt-1 text-xs text-red-700">
                      {fieldErrors.revisao_direitos_autorais[0]}
                    </p>
                  )}
                </div>
              </div>
            </details>
          </fieldset>
        </div>
      )}

      {/* ABA 3: Conexões do Grafo — Visualização Interativa do Grafo + Conceitos + Obras */}
      {activeTab === 'graph' && (
        <div
          role="tabpanel"
          aria-labelledby="doc-tab-graph"
          data-testid="graph-panel"
          className="mx-auto max-w-5xl space-y-5"
        >
          <ConnectionsGraph
            centerTitle={titulo || draft.title}
            centerSlug={slug || draft.slug}
            concepts={conceitosChave}
            relatedWorks={relacionados}
            glossaryItems={glossaryItems}
            worksItems={worksItems}
            disabled={isLockedForWriter}
            onRemoveConcept={(target) =>
              setConceitosChave((prev) => prev.filter((item) => item !== target))
            }
            onRemoveWork={(target) =>
              setRelacionados((prev) => prev.filter((item) => item !== target))
            }
          />

          <div className="grid gap-5 md:grid-cols-2">
          <section className="cms-card p-6">
            <h3 className="font-display text-lg font-semibold">Conceitos-chave (Glossário)</h3>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Conecte verbetes centrais abordados nesta obra para enriquecer o grafo do Atlas.
            </p>

            <div className="mt-4">
              <label htmlFor="ed-glossario-busca" className="visually-hidden">
                Buscar verbete do glossário
              </label>
              <input
                id="ed-glossario-busca"
                type="search"
                disabled={isLockedForWriter}
                value={glossaryQuery}
                onChange={(e) => setGlossaryQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && glossaryQuery.trim()) {
                    e.preventDefault();
                    const s = slugify(glossaryQuery);
                    if (s && !conceitosChave.includes(s)) {
                      setConceitosChave((prev) => [...prev, s]);
                    }
                    setGlossaryQuery('');
                  }
                }}
                placeholder="Buscar verbete ou pressione Enter para incluir..."
                className="cms-input"
              />

              {filteredGlossary.length > 0 && glossaryQuery.trim() && (
                <ul className="mt-2 overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-xs shadow-sm">
                  {filteredGlossary.map((g) => (
                    <li key={g.slug}>
                      <button
                        type="button"
                        onClick={() => {
                          setConceitosChave((prev) => [...prev, g.slug]);
                          setGlossaryQuery('');
                        }}
                        className="flex w-full justify-between px-3 py-2 text-left hover:bg-[var(--surface-subtle)]"
                      >
                        <span className="font-medium">{g.title}</span>
                        <span className="font-mono text-[var(--ink-muted)]">{g.slug}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                {conceitosChave.length === 0 ? (
                  <p className="text-xs italic text-[var(--ink-muted)]">
                    Nenhum conceito conectado ainda.
                  </p>
                ) : (
                  conceitosChave.map((c) => (
                    <span
                      key={c}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 py-1 font-mono text-xs"
                    >
                      {c}
                      {!isLockedForWriter && (
                        <button
                          type="button"
                          aria-label={`Remover conceito ${c}`}
                          onClick={() =>
                            setConceitosChave((prev) => prev.filter((item) => item !== c))
                          }
                          className="text-[var(--accent)] hover:opacity-75"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))
                )}
              </div>
            </div>
          </section>

          <section className="cms-card p-6">
            <h3 className="font-display text-lg font-semibold">Obras relacionadas</h3>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Indique leituras complementares do acervo que dialogam com este texto.
            </p>

            <div className="mt-4">
              <label htmlFor="ed-obras-busca" className="visually-hidden">
                Buscar obra relacionada
              </label>
              <input
                id="ed-obras-busca"
                type="search"
                disabled={isLockedForWriter}
                value={worksQuery}
                onChange={(e) => setWorksQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && worksQuery.trim()) {
                    e.preventDefault();
                    const s = slugify(worksQuery);
                    if (s && !relacionados.includes(s)) {
                      setRelacionados((prev) => [...prev, s]);
                    }
                    setWorksQuery('');
                  }
                }}
                placeholder="Buscar obra publicada ou pressione Enter..."
                className="cms-input"
              />

              {filteredWorks.length > 0 && worksQuery.trim() && (
                <ul className="mt-2 overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-xs shadow-sm">
                  {filteredWorks.map((w) => (
                    <li key={w.slug}>
                      <button
                        type="button"
                        onClick={() => {
                          setRelacionados((prev) => [...prev, w.slug]);
                          setWorksQuery('');
                        }}
                        className="flex w-full justify-between px-3 py-2 text-left hover:bg-[var(--surface-subtle)]"
                      >
                        <span className="font-medium">{w.title}</span>
                        <span className="font-mono text-[var(--ink-muted)]">{w.slug}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                {relacionados.length === 0 ? (
                  <p className="text-xs italic text-[var(--ink-muted)]">
                    Nenhuma obra relacionada ainda.
                  </p>
                ) : (
                  relacionados.map((r) => (
                    <span
                      key={r}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3 py-1 font-mono text-xs"
                    >
                      {r}
                      {!isLockedForWriter && (
                        <button
                          type="button"
                          aria-label={`Remover obra ${r}`}
                          onClick={() =>
                            setRelacionados((prev) => prev.filter((item) => item !== r))
                          }
                          className="text-[var(--accent)] hover:opacity-75"
                        >
                          ×
                        </button>
                      )}
                    </span>
                  ))
                )}
              </div>
            </div>
          </section>
          </div>
        </div>
      )}

      {/* ABA 4: Código MDX (avançado) + Preview ao vivo (imports protegidos fora da caixa!) */}
      {activeTab === 'code' && (
        <div
          role="tabpanel"
          aria-labelledby="doc-tab-code"
          className="grid items-stretch gap-5 lg:grid-cols-2"
        >
          <div className="cms-card flex min-h-[36rem] flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-5 py-3">
              <label
                htmlFor="ed-body-mdx"
                className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]"
              >
                Corpo do Texto (MDX)
              </label>
              <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
                {recombinedImportsPreview.length} import(s) protegidos automaticamente
              </span>
            </div>

            <div className="flex-1 p-4">
              <textarea
                id="ed-body-mdx"
                rows={20}
                disabled={isLockedForWriter}
                value={editableBody}
                onChange={(e) => setEditableBody(e.target.value)}
                placeholder="Redija ou inspecione o MDX sem se preocupar com as linhas de import..."
                className="cms-input h-full min-h-[26rem] font-mono text-xs leading-relaxed"
              />
            </div>

            {recombinedImportsPreview.length > 0 && (
              <div className="border-t border-[var(--border-hairline)] bg-[var(--surface-card)] px-5 py-3 text-xs">
                <p className="font-medium text-[var(--ink-secondary)]">
                  Imports injetados automaticamente ao gravar (somente leitura):
                </p>
                <ul className="mt-1 space-y-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
                  {recombinedImportsPreview.map((stmt) => (
                    <li key={stmt}>{stmt}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="min-h-[36rem] min-w-0">
            <MdxPreview
              title={titulo}
              author={formattedAutor}
              year={ano}
              category={categoria}
              level={nivel}
              readingTimeMin={tempoLeitura}
              summary={resumo}
              bodyMdx={editableBody}
              glossaryItems={glossaryItems}
            />
          </div>
        </div>
      )}

      {historyOpen && (
        <DraftHistoryTimeline
          draftId={draft.id}
          draftTitle={titulo || draft.title}
          onClose={() => setHistoryOpen(false)}
        />
      )}
    </div>
  );
}
