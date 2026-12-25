import { lazy, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  ChevronDown,
  Code2,
  ExternalLink,
  GitPullRequest,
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
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import {
  CATEGORY_META,
  FONTES_ORIGEM,
  IDIOMAS,
  LEVEL_LABELS,
  LICENCAS,
  NIVEIS_LEITURA,
  formatAuthorsList,
  getAvailableDraftActions,
  isMiaSource as checkMiaSource,
  parseAuthorsFromPayload,
  validateSiteContentPayload,
  type AuthorRef,
  type CategoryId,
  type Draft,
  type EditorialStatus,
  type FonteOrigem,
  type IdiomaConteudo,
  type LicencaConteudo,
  type NivelLeitura,
  type ReviewComment,
} from '@estudemarxismo/shared';
import {
  ApiError,
  cmsApi,
  describePublishConflict,
  describePublishError,
  resolvePublishExpectedVersion,
  type PublishConflict,
  type SiteContentSummary,
} from '../lib/api.js';
import type { DraftEditorCommonProps } from '../lib/draft-editor-props.js';
import {
  canPublishDraftViaPr,
  isReadOnlyWorkflowStatus,
  publishActionLabel,
  readOnlyStatusNotice,
} from '../lib/editorial-status.js';
import { countEditorialWords, formatEditorialCount } from '../lib/editorial-text.js';
import { extractMdxImports, recombineMdxImports } from '../lib/mdx-imports.js';
import { isPrimaryActionShortcut } from '../lib/shortcuts.js';
import { AuthorsListField } from './AuthorsListField.js';
import { DeferredBoundary } from './DeferredBoundary.js';
import {
  PublishConflictBanner,
  PublishFeedbackBanner,
  PublishProgressBanner,
  describePublishConflictContent,
  type PublishFeedback,
} from './SiteCatalogFeedback.js';
import {
  AutocompleteInput,
  FormField,
  InlineConfirm,
  RejectReasonPanel,
  RequiredFieldsLegend,
  SegmentedRadioGroup,
  TagAutocompleteField,
  ValidationSummary,
  buildDescribedBy,
  focusFieldById,
  type SegmentedOption,
  type ValidationSummaryItem,
} from './forms/index.js';
import { useToast } from './ToastProvider.js';

// Fase 4.7 (#57) — dentro do editor, os blocos pesados também entram sob demanda:
// o tiptap (`RichMdxEditor`), o compilador/preview MDX (`MdxPreview`), o grafo de
// conexões e a linha do tempo do histórico só são baixados quando a aba/bloco
// correspondente é efetivamente exibido. Fora isso, carregar um rascunho não custa
// nenhum byte de editor rico.
const RichMdxEditor = lazy(() =>
  import('./RichMdxEditor.js').then((m) => ({ default: m.RichMdxEditor })),
);
const MdxPreview = lazy(() =>
  import('./MdxPreview.js').then((m) => ({ default: m.MdxPreview })),
);
const ConnectionsGraph = lazy(() =>
  import('./ConnectionsGraph.js').then((m) => ({ default: m.ConnectionsGraph })),
);
const DraftHistoryTimeline = lazy(() =>
  import('./DraftHistoryTimeline.js').then((m) => ({ default: m.DraftHistoryTimeline })),
);

function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function countBodyWords(mdx: string): number {
  const plain = mdx
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_`>[\]()]/g, ' ')
    .trim();
  return plain ? plain.split(/\s+/).filter(Boolean).length : 0;
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const IDIOMA_LABELS: Record<IdiomaConteudo, string> = {
  'pt-br': 'Português (BR)',
  en: 'Inglês',
  es: 'Espanhol',
};

const IDIOMA_OPTIONS: SegmentedOption<IdiomaConteudo>[] = IDIOMAS.map((lang) => ({
  value: lang,
  label: IDIOMA_LABELS[lang] ?? lang,
}));

const NIVEL_OPTIONS: SegmentedOption<NivelLeitura>[] = NIVEIS_LEITURA.map((n) => ({
  value: n,
  label: LEVEL_LABELS[n],
}));

const ANALISE_TIPO_OPTIONS: SegmentedOption<'guia' | 'dossie' | 'biografia' | 'ensaio'>[] = [
  { value: 'guia', label: 'Guia de leitura' },
  { value: 'dossie', label: 'Dossiê temático' },
  { value: 'biografia', label: 'Biografia' },
  { value: 'ensaio', label: 'Ensaio' },
];

// Issue #52 — a origem da proveniência é **declarada** (não inferida do texto
// livre de `fonte_nome`). Os rótulos são humanos; os valores são o enum canônico
// `FONTES_ORIGEM` do shared.
const FONTE_ORIGEM_LABELS: Record<FonteOrigem, string> = {
  mia: 'Marxists Internet Archive (MIA)',
  autoral: 'Produção própria (Estude Marxismo)',
  outro: 'Outra fonte de terceiros',
};

const CONTENT_KIND_OPTIONS: SegmentedOption<EditorKind>[] = [
  { value: 'textos', label: 'Texto Clássico' },
  { value: 'analises', label: 'Análise & Dossiê' },
];

type MetadataGroupKey = 'identificacao' | 'resumo' | 'proveniencia';

const FIELD_META: Record<
  string,
  { id: string; label: string; group: MetadataGroupKey }
> = {
  titulo: { id: 'meta-titulo', label: 'Título completo', group: 'identificacao' },
  slug: { id: 'ed-slug', label: 'Slug (URL)', group: 'identificacao' },
  titulo_curto: { id: 'ed-titulo-curto', label: 'Título curto', group: 'identificacao' },
  tipo: { id: 'ed-tipo', label: 'Formato da Análise', group: 'identificacao' },
  autor: { id: 'ed-autor', label: 'Autores da obra', group: 'identificacao' },
  autor_slug: { id: 'ed-autor', label: 'Autores da obra', group: 'identificacao' },
  autores: { id: 'ed-autor', label: 'Autores da obra', group: 'identificacao' },
  ano: { id: 'ed-ano', label: 'Ano original', group: 'identificacao' },
  tempo_leitura_min: { id: 'ed-tempo', label: 'Tempo de leitura', group: 'identificacao' },
  categoria_principal: { id: 'ed-cat', label: 'Categoria Principal', group: 'identificacao' },
  nivel_leitura: { id: 'ed-nivel', label: 'Nível de leitura', group: 'identificacao' },
  idioma: { id: 'ed-idioma', label: 'Idioma', group: 'identificacao' },
  resumo: { id: 'ed-resumo', label: 'Resumo Editorial', group: 'resumo' },
  licenca: { id: 'ed-licenca', label: 'Licença', group: 'proveniencia' },
  fonte_origem: { id: 'ed-fonte-origem', label: 'Origem da Fonte', group: 'proveniencia' },
  fonte_nome: { id: 'ed-fonte-nome', label: 'Nome da Fonte', group: 'proveniencia' },
  fonte_url: { id: 'ed-fonte-url', label: 'URL da Fonte', group: 'proveniencia' },
  tradutores: { id: 'ed-tradutores', label: 'Tradutores', group: 'proveniencia' },
  transcritores_mia: { id: 'ed-transcritores', label: 'Transcritores MIA', group: 'proveniencia' },
  obra_terceiros: {
    id: 'ed-obra-terceiros',
    label: 'Obra de terceiros',
    group: 'identificacao',
  },
  revisao_direitos_autorais: {
    id: 'ed-direitos',
    label: 'Revisão de direitos autorais',
    group: 'proveniencia',
  },
};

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
export type WorkspaceTab = 'editor' | 'metadata' | 'graph' | 'code';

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

interface TextAnalysisEditorProps extends DraftEditorCommonProps {
  /** Rascunhos existentes, usados para autocomplete de autores/tradutores/fontes. */
  existingDrafts?: Pick<Draft, 'payload'>[];
  /** Aba inicial do workspace do documento. */
  initialTab?: WorkspaceTab;
}

export function TextAnalysisEditor({
  draft,
  currentUser,
  existingDrafts = [],
  isVirtualDraft = false,
  virtualOrigin = 'catalog',
  initialTab = 'editor',
  onBack,
  onDraftUpdated,
  onReloadDraft,
  onVirtualDraftPromoted,
  onDraftDeleted,
  onDirtyChange,
  pendingExternalLeave = null,
}: TextAnalysisEditorProps) {
  const { notify } = useToast();
  const isNewVirtualDraft = isVirtualDraft && virtualOrigin === 'new';
  const [kind, setKind] = useState<EditorKind>(
    draft.targetType === 'analises' ? 'analises' : 'textos',
  );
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
  const [anoInput, setAnoInput] = useState<string>(
    initial.ano !== undefined && initial.ano !== null ? String(initial.ano) : '1848',
  );
  const [idioma, setIdioma] = useState<IdiomaConteudo>(
    (initial.idioma as IdiomaConteudo) ?? 'pt-br',
  );
  const [categoria, setCategoria] = useState<CategoryId>(
    (initial.categoria_principal as CategoryId) ?? 'materialismo-historico',
  );
  const [nivel, setNivel] = useState<NivelLeitura>(
    (initial.nivel_leitura as NivelLeitura) ?? 'iniciante',
  );
  const [tempoLeituraInput, setTempoLeituraInput] = useState<string>(
    initial.tempo_leitura_min !== undefined && initial.tempo_leitura_min !== null
      ? String(initial.tempo_leitura_min)
      : '10',
  );
  const [licenca, setLicenca] = useState<LicencaConteudo>(
    (initial.licenca as LicencaConteudo) ?? 'CC BY-SA 4.0',
  );
  const [fonteNome, setFonteNome] = useState(
    String(initial.fonte_nome ?? 'Redação Estude Marxismo'),
  );
  const [fonteUrl, setFonteUrl] = useState(String(initial.fonte_url ?? ''));
  // Issue #52 — a origem da proveniência passa a ser **declarada** via `fonte_origem`
  // (enum canônico `FONTES_ORIGEM`), substituindo a heurística por regex do MIA. Para
  // rascunhos legados sem o campo, semeamos uma única vez a partir da heurística
  // histórica; a partir daí o valor declarado no select governa.
  const [fonteOrigem, setFonteOrigem] = useState<FonteOrigem>(() => {
    const declared = initial.fonte_origem;
    if (typeof declared === 'string' && (FONTES_ORIGEM as readonly string[]).includes(declared)) {
      return declared as FonteOrigem;
    }
    return checkMiaSource(String(initial.fonte_nome ?? '')) ? 'mia' : 'autoral';
  });
  const [tradutores, setTradutores] = useState<string[]>(() =>
    Array.isArray(initial.tradutores)
      ? initial.tradutores.map((t) => String(t).trim()).filter(Boolean)
      : [],
  );
  const [transcritoresMia, setTranscritoresMia] = useState<string[]>(() =>
    Array.isArray(initial.transcritores_mia)
      ? initial.transcritores_mia.map((t) => String(t).trim()).filter(Boolean)
      : [],
  );
  const [revisaoDireitos, setRevisaoDireitos] = useState<boolean>(
    Boolean(initial.revisao_direitos_autorais),
  );
  // Issue #52 — obra que reproduz integralmente uma obra de terceiros: quando
  // marcada, o schema exige `tipo: 'guia'` (a UI trava o select de tipo). Só é
  // oferecida no editor de análises.
  const [obraTerceiros, setObraTerceiros] = useState<boolean>(
    kind === 'analises' && Boolean(initial.obra_terceiros),
  );
  const [conceitosChave, setConceitosChave] = useState<string[]>(
    Array.isArray(initial.conceitos_chave) ? (initial.conceitos_chave as string[]) : [],
  );
  const [relacionados, setRelacionados] = useState<string[]>(
    Array.isArray(initial.relacionados) ? (initial.relacionados as string[]) : [],
  );

  // Glossário, textos e análises disponíveis para autocomplete do grafo, fontes e preview de <Termo>
  const [glossaryItems, setGlossaryItems] = useState<SiteContentSummary[]>([]);
  const [worksItems, setWorksItems] = useState<SiteContentSummary[]>([]);
  const [analysesItems, setAnalysesItems] = useState<SiteContentSummary[]>([]);

  // Abas do documento (Conceito 3) e foco opcional do editor
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  // U2 (GATE 1 #198): Preview ligado em ≥ 1024px e desligado em < 1024px; o toggle
  // continua disponível em qualquer breakpoint.
  const [showPreviewSplit, setShowPreviewSplit] = useState<boolean>(
    () => typeof window === 'undefined' || window.innerWidth >= 1024,
  );

  // Estado de salvamento, validação progressiva (on-blur / submit) e envio
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [saveMessage, setSaveMessage] = useState(
    isNewVirtualDraft
      ? 'Novo rascunho ainda não salvo (clique em Salvar para criar)'
      : isVirtualDraft
        ? 'Visualizando acervo (nenhuma cópia criada ainda)'
        : 'Todas as alterações salvas',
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
  const [publishFeedback, setPublishFeedback] = useState<PublishFeedback | null>(null);
  // UX 17/12 — flag dedicada do publish via PR (o `submittingAction` é
  // compartilhado com enviar-para-revisão/excluir/arquivar; o banner de
  // progresso só deve aparecer na publicação, não nas outras ações).
  const [isPublishingViaPr, setIsPublishingViaPr] = useState(false);
  // ADR-0010d — conflito `409` do publish normalizado (banner acionável) e o
  // estado de "recarregando" enquanto a versão atual é buscada.
  const [publishConflict, setPublishConflict] = useState<PublishConflict | null>(null);
  const [reloadingDraft, setReloadingDraft] = useState(false);
  const [showValidationSummary, setShowValidationSummary] = useState(initialTab === 'metadata');
  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>({});

  const tabRefs = useRef<Partial<Record<WorkspaceTab, HTMLButtonElement | null>>>({});
  const validationSummaryRef = useRef<HTMLDivElement | null>(null);
  const identificacaoDetailsRef = useRef<HTMLDetailsElement | null>(null);
  const resumoDetailsRef = useRef<HTMLDetailsElement | null>(null);
  const provenienciaDetailsRef = useRef<HTMLDetailsElement | null>(null);

  const parsedAno = /^\d+$/.test(anoInput.trim()) ? Number(anoInput.trim()) : NaN;
  const parsedTempoLeitura = /^\d+$/.test(tempoLeituraInput.trim())
    ? Number(tempoLeituraInput.trim())
    : NaN;
  // Issue #52 — a obrigatoriedade da URL e o crédito de tradução passam a depender
  // da **origem declarada** (não mais do nome da fonte). A regra em si (o schema do
  // shared) é a fonte da verdade; aqui refletimos o estado para a UX.
  const requiresFonteUrl = fonteOrigem === 'mia';
  const requiresMiaCreditos = fonteOrigem === 'mia' && licenca === 'CC BY-SA 4.0';
  const bodyWordCount = useMemo(() => countBodyWords(editableBody), [editableBody]);

  function markTouched(fieldKey: string) {
    setTouchedFields((prev) => (prev[fieldKey] ? prev : { ...prev, [fieldKey]: true }));
  }

  function isFieldErrorVisible(fieldKey: string): boolean {
    return showValidationSummary || Boolean(touchedFields[fieldKey]);
  }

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

  // Etapa 0.7 (#42) — máquina de estados na UI. `pr_open`/`published` já saíram
  // para o Git: o editor entra em somente leitura (o backend recusa o PATCH) e
  // mostra o aviso correspondente, em vez de oferecer edição fadada ao 409.
  const isReadOnlyStatus = !isVirtualDraft && isReadOnlyWorkflowStatus(draft.status);
  const canEditContent = availableActions.canEdit && !isReadOnlyStatus;
  const isLockedForWriter = !canEditContent;
  // Publicar via PR: revisor/webmaster em `in_review` (novo PR) ou `pr_open`
  // (atualização idempotente) — espelha `canPublishViaPullRequest` do backend.
  const canPublishViaPr = !isVirtualDraft && canPublishDraftViaPr(currentUser, draft);
  // Issue #52 / D1 (ADR-0016 §8) — a revisão de direitos é ATESTADA por quem
  // revisa/publica (`revisor`/`webmaster`). O `escritor` declara a proveniência
  // (fonte, créditos, obra de terceiros), mas não marca o carimbo: o backend
  // responde 403 `FORBIDDEN_COPYRIGHT_REVIEW` e o campo fica somente leitura.
  const canAttestCopyright = currentUser.role !== 'escritor';
  const readOnlyNotice = isVirtualDraft ? null : readOnlyStatusNotice(draft.status);
  // Item 4 do #52 — em modo leitura exibimos o **responsável + data** da revisão
  // de direitos autorais (contrato `copyrightReviewedByName`/`copyrightReviewedAt`
  // do `Draft` hidratado). Guarda por presença de dado: rascunho virtual nasce sem
  // o par, então o bloco simplesmente não aparece (renderização defensiva).
  const copyrightReviewLabel = useMemo(() => {
    if (!isReadOnlyStatus && !isVirtualDraft) return null;
    const reviewer = draft.copyrightReviewedByName?.trim() || null;
    const reviewedAt = draft.copyrightReviewedAt
      ? formatReviewDate(draft.copyrightReviewedAt)
      : '';
    if (reviewer && reviewedAt) return `Revisado por ${reviewer} em ${reviewedAt}`;
    if (reviewer) return `Revisado por ${reviewer}`;
    if (reviewedAt) return `Revisado em ${reviewedAt}`;
    return null;
  }, [draft, isReadOnlyStatus, isVirtualDraft]);

  useEffect(() => {
    void cmsApi
      .listSiteContent('glossario')
      .then((res) => setGlossaryItems(Array.isArray(res.items) ? res.items : []))
      .catch(() => setGlossaryItems([]));
    void cmsApi
      .listSiteContent('textos')
      .then((res) => setWorksItems(Array.isArray(res.items) ? res.items : []))
      .catch(() => setWorksItems([]));
    void cmsApi
      .listSiteContent('analises')
      .then((res) => setAnalysesItems(Array.isArray(res.items) ? res.items : []))
      .catch(() => setAnalysesItems([]));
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
    for (const work of [...worksItems, ...analysesItems]) {
      for (const ref of parseAuthorsFromPayload(work.data)) {
        if (!map.has(ref.slug)) {
          map.set(ref.slug, ref);
        }
      }
    }
    for (const item of existingDrafts) {
      for (const ref of parseAuthorsFromPayload(item.payload)) {
        if (!map.has(ref.slug)) {
          map.set(ref.slug, ref);
        }
      }
    }
    return [...map.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [worksItems, analysesItems, existingDrafts]);

  const translatorSuggestions = useMemo(() => {
    const byKey = new Map<string, string>();
    const addName = (raw: unknown) => {
      const clean = typeof raw === 'string' ? raw.trim() : '';
      if (!clean) return;
      const key = clean
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (!byKey.has(key)) byKey.set(key, clean);
    };

    for (const item of [...worksItems, ...analysesItems, ...glossaryItems]) {
      if (Array.isArray(item.data.tradutores)) {
        for (const entry of item.data.tradutores) addName(entry);
      }
    }
    for (const item of existingDrafts) {
      if (Array.isArray(item.payload.tradutores)) {
        for (const entry of item.payload.tradutores) addName(entry);
      }
    }
    return [...byKey.values()]
      .sort((a, b) => a.localeCompare(b, 'pt-BR'))
      .map((name) => ({ value: name, label: name }));
  }, [worksItems, analysesItems, glossaryItems, existingDrafts]);

  const transcriberSuggestions = useMemo(() => {
    const byKey = new Map<string, string>();
    const addName = (raw: unknown) => {
      const clean = typeof raw === 'string' ? raw.trim() : '';
      if (!clean) return;
      const key = clean
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (!byKey.has(key)) byKey.set(key, clean);
    };

    for (const item of [...worksItems, ...analysesItems, ...glossaryItems]) {
      if (Array.isArray(item.data.transcritores_mia)) {
        for (const entry of item.data.transcritores_mia) addName(entry);
      }
    }
    for (const item of existingDrafts) {
      if (Array.isArray(item.payload.transcritores_mia)) {
        for (const entry of item.payload.transcritores_mia) addName(entry);
      }
    }
    return [...byKey.values()]
      .sort((a, b) => a.localeCompare(b, 'pt-BR'))
      .map((name) => ({ value: name, label: name }));
  }, [worksItems, analysesItems, glossaryItems, existingDrafts]);

  const sourceSuggestions = useMemo(() => {
    const byKey = new Map<string, string>();
    const addSource = (raw: unknown) => {
      const clean = typeof raw === 'string' ? raw.trim() : '';
      if (clean.length < 2) return;
      const key = clean
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (!byKey.has(key)) byKey.set(key, clean);
    };

    for (const item of [...worksItems, ...analysesItems, ...glossaryItems]) {
      addSource(item.data.fonte_nome);
    }
    for (const item of existingDrafts) {
      addSource(item.payload.fonte_nome);
    }
    addSource('Redação Estude Marxismo');
    addSource('Marxists Internet Archive (MIA)');

    return [...byKey.values()]
      .sort((a, b) => a.localeCompare(b, 'pt-BR'))
      .map((name) => ({ value: name, label: name }));
  }, [worksItems, analysesItems, glossaryItems, existingDrafts]);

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
      ano: Number.isFinite(parsedAno) ? parsedAno : 0,
      idioma,
      categoria_principal: categoria,
      nivel_leitura: nivel,
      tempo_leitura_min: Number.isFinite(parsedTempoLeitura) ? parsedTempoLeitura : 0,
      conceitos_chave: conceitosChave,
      relacionados,
      status: preservedStatus,
      ...(preservedStatus === 'excluido' && typeof initial.deleted_at === 'string'
        ? { deleted_at: initial.deleted_at }
        : {}),
      licenca,
      fonte_origem: fonteOrigem,
      fonte_nome: fonteNome.trim(),
      ...(fonteUrl.trim() ? { fonte_url: fonteUrl.trim() } : {}),
      tradutores,
      transcritores_mia: transcritoresMia,
      revisao_direitos_autorais: revisaoDireitos,
    };

    if (kind === 'analises') {
      // Issue #52 — obra de terceiros é publicada como guia de leitura (o schema
      // rejeita outro `tipo`); a UI trava o select, mas garantimos aqui também.
      base.tipo = obraTerceiros ? 'guia' : tipoAnalise;
      base.obra_terceiros = obraTerceiros;
    }

    return base;
  }, [
    titulo,
    tituloCurto,
    resumo,
    autores,
    formattedAutor,
    combinedAuthorSlug,
    parsedAno,
    idioma,
    categoria,
    nivel,
    parsedTempoLeitura,
    conceitosChave,
    relacionados,
    licenca,
    fonteOrigem,
    fonteNome,
    fonteUrl,
    tradutores,
    transcritoresMia,
    revisaoDireitos,
    kind,
    tipoAnalise,
    obraTerceiros,
    initial.status,
    initial.deleted_at,
  ]);

  const validation = useMemo(
    () => validateSiteContentPayload(kind, assembledPayload),
    [kind, assembledPayload],
  );

  const fieldErrors = useMemo(() => {
    const merged: Record<string, string[]> = {};
    if (!validation.success) {
      for (const [key, messages] of Object.entries(validation.fieldErrors)) {
        if (!messages || messages.length === 0) continue;
        if (key === 'revisao_direitos_autorais') {
          // `escritor` não atesta direitos (D1): a pendência é do revisor, não um
          // campo obrigatório do formulário do autor.
          if (!canAttestCopyright) continue;
          merged[key] = [
            'Confirme a revisão de direitos autorais e proveniência antes de publicar.',
          ];
          continue;
        }
        merged[key] = messages.map((msg) => {
          if (key === 'fonte_url') {
            if (/obrigat[óo]ria/i.test(msg)) {
              return 'A URL da Fonte é obrigatória quando a fonte for o Marxists Internet Archive (MIA).';
            }
            if (/URL v[áa]lida/i.test(msg)) {
              return 'Informe uma URL válida para a fonte (ex.: https://www.marxists.org/...).';
            }
          }
          if (key === 'tipo' && /obra_terceiros/i.test(msg)) {
            return 'Obra de terceiros deve ser publicada como Guia de leitura.';
          }
          return msg
            .replace(/\s*\(POLITICA_VERSOES_SEGURANCA\.md[^)]*\)/gi, '')
            .replace(/\brevisao_direitos_autorais:\s*true\b/gi, 'confirmação de direitos autorais')
            .replace(/\bfonte_url\b/gi, 'URL da Fonte')
            .replace(/\bfonte_nome\b/gi, 'Nome da Fonte')
            .replace(/\btranscritores_mia\b/gi, 'Transcritores MIA')
            .replace(/\btradutores\b/gi, 'Tradutores')
            .replace(/\bautor_slug\b/gi, 'slug do autor')
            .replace(/\bcategoria_principal\b/gi, 'Categoria Principal')
            .replace(/\btempo_leitura_min\b/gi, 'Tempo de leitura')
            .replace(/\bnivel_leitura\b/gi, 'Nível de leitura')
            .trim();
        });
      }
    }

    const cleanSlug = slug.trim();
    if (!cleanSlug) {
      merged.slug = ['Informe um slug para a URL (ex.: manifesto-comunista).'];
    } else if (!SLUG_PATTERN.test(cleanSlug)) {
      merged.slug = ['Use apenas letras minúsculas, números e hífens (sem espaços ou acentos).'];
    }

    if (!anoInput.trim() || !Number.isFinite(parsedAno)) {
      merged.ano = ['Informe um ano válido com 4 dígitos (ex.: 1848).'];
    }

    if (!tempoLeituraInput.trim() || !Number.isFinite(parsedTempoLeitura) || parsedTempoLeitura < 1) {
      merged.tempo_leitura_min = ['Informe o tempo estimado em minutos (mínimo 1).'];
    }

    if (canAttestCopyright && !revisaoDireitos) {
      merged.revisao_direitos_autorais = [
        'Confirme a revisão de direitos autorais e proveniência antes de enviar para revisão.',
      ];
    }

    return merged;
  }, [
    validation,
    slug,
    anoInput,
    parsedAno,
    tempoLeituraInput,
    parsedTempoLeitura,
    revisaoDireitos,
    canAttestCopyright,
  ]);

  const isFormValid = Object.keys(fieldErrors).length === 0;

  const validationSummaryItems = useMemo<ValidationSummaryItem[]>(() => {
    const items: ValidationSummaryItem[] = [];
    const seenIds = new Set<string>();
    for (const [key, messages] of Object.entries(fieldErrors)) {
      if (!messages || messages.length === 0) continue;
      const meta = FIELD_META[key] ?? { id: 'meta-titulo', label: key, group: 'identificacao' };
      if (seenIds.has(meta.id)) continue;
      seenIds.add(meta.id);
      items.push({
        fieldKey: key,
        fieldId: meta.id,
        label: meta.label,
        message: messages[0],
      });
    }
    return items;
  }, [fieldErrors]);

  const totalPendingFields = validationSummaryItems.length;

  const recombinedImportsPreview = useMemo(() => {
    const full = recombineMdxImports(preservedImports, editableBody);
    return extractMdxImports(full).preservedImports;
  }, [preservedImports, editableBody]);

  const identificationErrorCount = validationSummaryItems.filter(
    (item) => (FIELD_META[item.fieldKey]?.group ?? 'identificacao') === 'identificacao',
  ).length;

  const summaryErrorCount = fieldErrors.resumo ? 1 : 0;

  const provenanceErrorCount = validationSummaryItems.filter(
    (item) => FIELD_META[item.fieldKey]?.group === 'proveniencia',
  ).length;

  const currentSnapshot = useMemo(
    () =>
      JSON.stringify({
        kind,
        slug,
        anoInput,
        tempoLeituraInput,
        payload: assembledPayload,
        body: editableBody,
      }),
    [kind, slug, anoInput, tempoLeituraInput, assembledPayload, editableBody],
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

  function openErrorAccordionsAndFocusSummary() {
    requestAnimationFrame(() => {
      if (identificationErrorCount > 0 && identificacaoDetailsRef.current) {
        identificacaoDetailsRef.current.open = true;
      }
      if (summaryErrorCount > 0 && resumoDetailsRef.current) {
        resumoDetailsRef.current.open = true;
      }
      if (provenanceErrorCount > 0 && provenienciaDetailsRef.current) {
        provenienciaDetailsRef.current.open = true;
      }
      validationSummaryRef.current?.focus();
    });
  }

  function handleJumpToField(fieldId: string) {
    if (activeTab !== 'metadata') {
      setActiveTab('metadata');
      requestAnimationFrame(() => focusFieldById(fieldId));
      return;
    }
    focusFieldById(fieldId);
  }

  function handleRequestClose() {
    if (isDirty) {
      setConfirmingDelete(false);
      setRejectPanelOpen(false);
      setConfirmingDiscard(true);
      return;
    }
    onBack();
  }

  const handleRequestCloseRef = useRef(handleRequestClose);
  handleRequestCloseRef.current = handleRequestClose;

  // Escape fecha o editor e volta para a listagem (respeitando overlays/menus/confirmações internas)
  useEffect(() => {
    const handleGlobalEscape = (e: globalThis.KeyboardEvent) => {
      if (e.isComposing || e.key !== 'Escape' || e.defaultPrevented) return;
      if (
        confirmingDelete ||
        confirmingDiscard ||
        Boolean(pendingExternalLeave) ||
        rejectPanelOpen ||
        historyOpen
      ) {
        return;
      }
      e.preventDefault();
      handleRequestCloseRef.current();
    };
    window.addEventListener('keydown', handleGlobalEscape);
    return () => window.removeEventListener('keydown', handleGlobalEscape);
  }, [confirmingDelete, confirmingDiscard, pendingExternalLeave, rejectPanelOpen, historyOpen]);

  async function persistNow(manual = false): Promise<Draft | null> {
    if (isLockedForWriter) return draft;
    if (!isFormValid) {
      setShowValidationSummary(true);
      setActionError(
        'Corrija os campos obrigatórios e a revisão de direitos autorais antes de salvar.',
      );
      const hasOnlyTitleError =
        validationSummaryItems.length === 1 && validationSummaryItems[0]?.fieldKey === 'titulo';
      if (activeTab === 'editor' && hasOnlyTitleError) {
        markTouched('titulo');
        document.getElementById('ed-titulo')?.focus();
      } else {
        setActiveTab('metadata');
        openErrorAccordionsAndFocusSummary();
      }
      if (manual) {
        notify({
          message: 'Preencha os campos obrigatórios antes de salvar.',
          tone: 'error',
        });
      }
      return null;
    }

    setSaveState('saving');
    setSaveMessage(
      isNewVirtualDraft
        ? 'Criando rascunho...'
        : isVirtualDraft
          ? 'Criando cópia em rascunho...'
          : 'Salvando...',
    );
    setActionError(null);
    const snapshotBeingSaved = currentSnapshot;
    try {
      const fullBodyMdx = recombineMdxImports(preservedImports, editableBody);
      let persisted: Draft;
      if (isVirtualDraft) {
        const res = await cmsApi.createDraft({
          targetType: kind,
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
          message: isNewVirtualDraft
            ? 'Rascunho criado e salvo com sucesso.'
            : isVirtualDraft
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

  // Sincroniza estado visual de salvamento (salvamento estritamente manual via Salvar ou Ctrl+Enter)
  useEffect(() => {
    if (isLockedForWriter) return;
    if (!isDirty) {
      setSaveState('saved');
      if (isNewVirtualDraft) {
        setSaveMessage('Novo rascunho ainda não salvo (clique em Salvar para criar)');
      } else if (isVirtualDraft) {
        setSaveMessage('Visualizando acervo (nenhuma cópia criada ainda)');
      }
      return;
    }

    setSaveState('dirty');
    if (isNewVirtualDraft) {
      setSaveMessage('Alterações não salvas (clique em Salvar para criar o rascunho)');
      return;
    }
    if (isVirtualDraft) {
      setSaveMessage('Alterações não salvas (salve para criar cópia em rascunho)');
      return;
    }
    setSaveMessage('Alterações não salvas (use Salvar ou Ctrl+Enter)');
  }, [currentSnapshot, isDirty, isLockedForWriter, isVirtualDraft, isNewVirtualDraft]);

  async function handleSubmitForReview() {
    setShowValidationSummary(true);
    setActionError(null);
    if (!isFormValid) {
      setActiveTab('metadata');
      const msg =
        'Corrija os campos obrigatórios e a revisão de direitos autorais antes de enviar para revisão.';
      setActionError(msg);
      notify({ message: msg, tone: 'error' });
      openErrorAccordionsAndFocusSummary();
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
      if (!isFormValid) {
        setActiveTab('metadata');
        const msg = 'Corrija os campos obrigatórios antes de aprovar o conteúdo.';
        setActionError(msg);
        notify({ message: msg, tone: 'error' });
        openErrorAccordionsAndFocusSummary();
        return;
      }
    }

    setSubmittingAction(true);
    try {
      if (canEditContent) {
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

  /**
   * Etapa 0.7 (#42) — publica a revisão via Pull Request (`POST /api/drafts/:id/publish`).
   *
   * Antes de abrir o PR, persiste edições pendentes quando o status ainda permite
   * (o commit leva o conteúdo atual). Sucesso → estado `pr_open` + link do PR;
   * erro → mensagem mapeada (`astro check`/grafo/config do publicador) + detalhes.
   */
  async function handlePublishViaPr() {
    setActionError(null);
    setPublishFeedback(null);
    setPublishConflict(null);
    setShowValidationSummary(true);
    if (canEditContent && !isFormValid) {
      setActiveTab('metadata');
      const msg =
        'Corrija os campos obrigatórios e a revisão de direitos autorais antes de publicar.';
      setActionError(msg);
      notify({ message: msg, tone: 'error' });
      openErrorAccordionsAndFocusSummary();
      return;
    }

    setSubmittingAction(true);
    setIsPublishingViaPr(true);
    try {
      let current = draft;
      if (canEditContent) {
        const persisted = await persistNow(false);
        if (!persisted) return;
        current = persisted;
      }
      // ADR-0010a — concorrência otimista: enviamos a versão da revisão que o editor
      // carregou (`current` já é o rascunho recém-persistido quando houve edição).
      const expectedVersion = await resolvePublishExpectedVersion(current.id, current.version);
      const res = await cmsApi.publishDraft(current.id, expectedVersion);
      onDraftUpdated({
        ...current,
        status: 'pr_open',
        prNumber: res.pr.number,
        prUrl: res.pr.url,
      });
      setPublishFeedback({ tone: 'success', prNumber: res.pr.number, prUrl: res.pr.url });
      notify({
        message: `Pull Request #${res.pr.number} aberto no GitHub.`,
        tone: 'success',
      });
    } catch (err) {
      // ADR-0010d — os `409` de concorrência (STALE_DRAFT/PUBLISH_IN_PROGRESS/
      // PUBLISH_BRANCH_CONFLICT) têm banner acionável próprio; os demais erros
      // continuam no banner genérico com detalhes.
      const conflict = err instanceof ApiError ? describePublishConflict(err) : null;
      if (conflict) {
        setPublishConflict(conflict);
        setPublishFeedback(null);
        notify({ message: describePublishConflictContent(conflict).title, tone: 'error' });
      } else {
        const info =
          err instanceof ApiError
            ? describePublishError(err)
            : { message: 'Não foi possível publicar via Pull Request.', details: [] };
        setActionError(info.message);
        setPublishFeedback({ tone: 'error', message: info.message, details: info.details });
        notify({ message: info.message, tone: 'error' });
      }
    } finally {
      setSubmittingAction(false);
      setIsPublishingViaPr(false);
    }
  }

  /**
   * ADR-0010d — ação do banner de conflito: recarrega o rascunho do servidor para
   * obter a versão atual (`STALE_DRAFT`) ou o status do publish em voo
   * (`PUBLISH_IN_PROGRESS`). Delega ao pai (`onReloadDraft`), que refaz o `GET` e
   * re-monta o editor; sem o prop, cai num refetch local (a versão em memória é
   * atualizada — suficiente para republicar).
   */
  async function handleReloadDraft() {
    setReloadingDraft(true);
    try {
      if (onReloadDraft) {
        await onReloadDraft();
      } else {
        const { draft: fresh } = await cmsApi.getDraft(draft.id);
        onDraftUpdated(fresh);
      }
      setPublishConflict(null);
      notify({ message: 'Rascunho recarregado com a versão atual.', tone: 'info' });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : 'Não foi possível recarregar o rascunho.';
      notify({ message: msg, tone: 'error' });
    } finally {
      setReloadingDraft(false);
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

  const glossarySuggestions = useMemo(
    () =>
      glossaryItems.map((item) => ({
        value: item.slug,
        label: item.title,
        secondary: item.slug,
      })),
    [glossaryItems],
  );

  const worksSuggestions = useMemo(
    () =>
      worksItems
        .filter((item) => item.slug !== slug)
        .map((item) => ({
          value: item.slug,
          label: item.title,
          secondary: item.slug,
        })),
    [worksItems, slug],
  );

  const graphCount = conceitosChave.length + relacionados.length;

  return (
    <div
      className="space-y-4"
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape') {
          if (confirmingDiscard) {
            e.preventDefault();
            setConfirmingDiscard(false);
            return;
          }
          if (pendingExternalLeave) {
            e.preventDefault();
            pendingExternalLeave.onCancel();
            return;
          }
        }
        if (
          isPrimaryActionShortcut(e) &&
          !rejectPanelOpen &&
          !confirmingDelete &&
          !confirmingDiscard &&
          !pendingExternalLeave &&
          canEditContent &&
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
              {isNewVirtualDraft
                ? 'Novo rascunho (não salvo)'
                : isVirtualDraft
                  ? isDirty
                    ? 'Cópia não salva'
                    : 'Acervo Publicado'
                  : STATUS_LABELS[draft.status]}
            </span>
            {!isVirtualDraft && draft.prUrl && (
              <a
                href={draft.prUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="editor-pr-link"
                className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-sky-900 transition-colors hover:border-sky-400"
              >
                <GitPullRequest className="h-3 w-3" aria-hidden="true" />
                {draft.prNumber ? `PR #${draft.prNumber}` : 'Pull Request'}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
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
                  {id === 'metadata' && !isFormValid && (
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

          <div
            className="flex flex-wrap items-center gap-2 pb-2"
            aria-busy={submittingAction}
          >
            {/* Pílula ao vivo de status do schema Zod */}
            <button
              type="button"
              data-testid="zod-schema-pill"
              onClick={() => {
                setShowValidationSummary(true);
                setActiveTab('metadata');
                if (!isFormValid) {
                  openErrorAccordionsAndFocusSummary();
                }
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
                  Pronto para revisão · Direitos autorais confirmados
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
                title={showPreviewSplit ? 'Ocultar pré-visualização' : 'Mostrar pré-visualização'}
                onClick={() => setShowPreviewSplit((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  showPreviewSplit
                    ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)] hover:border-[var(--accent)]'
                    : 'border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]'
                }`}
              >
                {showPreviewSplit ? (
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Preview</span>
              </button>
            )}

            {canEditContent && (
              <button
                type="button"
                disabled={submittingAction || (isVirtualDraft && !isNewVirtualDraft && !isDirty)}
                title={
                  isVirtualDraft && !isNewVirtualDraft && !isDirty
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
                disabled={submittingAction || (isVirtualDraft && !isNewVirtualDraft && !isDirty)}
                title={
                  isVirtualDraft && !isNewVirtualDraft && !isDirty
                    ? 'Faça alguma alteração antes de enviar para revisão'
                    : undefined
                }
                onClick={() => void handleSubmitForReview()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                {submittingAction ? 'Enviando...' : 'Enviar para revisão'}
              </button>
            )}

            {canPublishViaPr && (
              <button
                type="button"
                data-testid="editor-publish-button"
                disabled={submittingAction}
                aria-busy={isPublishingViaPr}
                title={
                  draft.status === 'pr_open'
                    ? 'Atualizar o Pull Request existente no GitHub'
                    : 'Publicar via PR (abre Pull Request no GitHub)'
                }
                onClick={() => void handlePublishViaPr()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-[var(--on-accent)] transition-colors hover:bg-emerald-800 disabled:opacity-60"
              >
                <GitPullRequest
                  className={`h-3.5 w-3.5 ${isPublishingViaPr ? 'animate-pulse motion-reduce:animate-none' : ''}`}
                  aria-hidden="true"
                />
                {isPublishingViaPr ? 'Publicando…' : publishActionLabel(draft.status)}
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
                <InlineConfirm
                  message="Excluir?"
                  disabled={submittingAction}
                  onConfirm={() => void handleDeleteDraft()}
                  onCancel={() => setConfirmingDelete(false)}
                />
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

      {(confirmingDiscard || pendingExternalLeave) && (
        <InlineConfirm
          layout="banner"
          variant="warning"
          testId="editor-discard-panel"
          confirmTestId="confirm-discard-close"
          message="Há alterações não salvas. Deseja descartar as alterações?"
          description={
            pendingExternalLeave
              ? `Se sair agora para "${pendingExternalLeave.label}", as alterações não salvas serão descartadas.`
              : isNewVirtualDraft
                ? 'Se fechar agora, este novo rascunho será descartado e não será criado.'
                : isVirtualDraft
                  ? 'Se fechar agora, as alterações serão descartadas e nenhuma cópia em rascunho será criada.'
                  : 'Se fechar agora, as alterações feitas desde o último salvamento serão descartadas.'
          }
          cancelLabel="Continuar editando"
          confirmLabel={
            pendingExternalLeave
              ? 'Descartar alterações e sair'
              : 'Descartar alterações e fechar'
          }
          onCancel={() => {
            setConfirmingDiscard(false);
            pendingExternalLeave?.onCancel();
          }}
          onConfirm={() => {
            setConfirmingDiscard(false);
            if (pendingExternalLeave) {
              pendingExternalLeave.onConfirm();
            } else {
              onBack();
            }
          }}
        />
      )}

      {rejectPanelOpen && availableActions.canRequestChanges && (
        <RejectReasonPanel
          id="editor-reject-reason"
          testId="editor-reject-panel"
          title="Recusar e devolver ao escritor para ajustes"
          description="O material voltará ao escritor com status Ajustes solicitados e o motivo informado ficará visível no topo do editor."
          placeholder="Explique o que deve ser revisado ou complementado antes do reenvio..."
          value={rejectReason}
          onChange={setRejectReason}
          disabled={submittingAction}
          onCancel={() => {
            setRejectPanelOpen(false);
            setRejectReason('');
          }}
          onConfirm={() => void handleRequestChanges()}
        />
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

      {readOnlyNotice && (
        <div
          role="note"
          data-testid="read-only-status-banner"
          className="flex items-start gap-2 rounded-xl border border-[var(--border-hairline)] border-l-4 border-l-sky-500 bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--ink-secondary)]"
        >
          <GitPullRequest className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[var(--ink)]">
              {draft.status === 'pr_open' ? 'Em PR — aguardando merge' : 'Publicado'}
            </p>
            <p className="mt-0.5">{readOnlyNotice}</p>
          </div>
        </div>
      )}

      {/* ADR-0010d — banner acionável dos `409` do publish (concorrência). Fica
          acima do progresso/resultado: recarregar/atualizar status é a ação. */}
      {publishConflict && (
        <PublishConflictBanner
          conflict={publishConflict}
          loading={reloadingDraft}
          onReload={() => void handleReloadDraft()}
          onDismiss={() => setPublishConflict(null)}
        />
      )}

      {/* UX 17/12 — durante o publish via PR (POST único, 30–90s) mostramos o
          progresso (spinner + barra indeterminada + contador) no lugar do banner
          de resultado, que só existe depois de resolver. */}
      {isPublishingViaPr ? (
        <PublishProgressBanner draftTitle={titulo || draft.title} />
      ) : (
        publishFeedback && (
          <PublishFeedbackBanner
            feedback={publishFeedback}
            retrying={submittingAction && publishFeedback.tone === 'error'}
            onRetry={() => void handlePublishViaPr()}
            onDismiss={() => setPublishFeedback(null)}
          />
        )
      )}

      {(actionError || (showValidationSummary && validationSummaryItems.length > 0)) && (
        <ValidationSummary
          summaryRef={validationSummaryRef}
          title={
            actionError ??
            'Corrija os campos pendentes abaixo antes de enviar ou aprovar:'
          }
          items={showValidationSummary ? validationSummaryItems : []}
          onSelectField={handleJumpToField}
        />
      )}

      {/* ABA 1: Editor & Preview — Split View 50/50 generoso */}
      {activeTab === 'editor' && (
        <div role="tabpanel" aria-labelledby="doc-tab-editor" className="space-y-4">
          {isNewVirtualDraft && (
            <div
              data-testid="new-content-kind-bar"
              className="cms-card grid gap-4 p-4 sm:grid-cols-2"
            >
              <SegmentedRadioGroup
                id="ed-kind-editor"
                name="ed-tipo-conteudo-editor"
                legend="Tipo de conteúdo"
                required
                value={kind}
                onChange={setKind}
                options={CONTENT_KIND_OPTIONS}
                disabled={isLockedForWriter}
                className={kind === 'analises' ? '' : 'sm:col-span-2'}
              />
              {kind === 'analises' && (
                <SegmentedRadioGroup
                  id="ed-tipo-editor"
                  name="ed-formato-analise-editor"
                  legend="Formato da Análise"
                  required
                  value={tipoAnalise}
                  onChange={(next) => {
                    setTipoAnalise(next);
                    markTouched('tipo');
                  }}
                  options={ANALISE_TIPO_OPTIONS}
                  disabled={isLockedForWriter || obraTerceiros}
                />
              )}
            </div>
          )}

          <div
            className={`grid items-stretch gap-5 ${
              showPreviewSplit ? 'lg:grid-cols-2' : 'mx-auto max-w-4xl grid-cols-1'
            }`}
          >
            <div data-testid="editor-main-column" className="min-h-[38rem] min-w-0">
              <DeferredBoundary label="o editor rico">
                <RichMdxEditor
                  title={titulo}
                  onTitleChange={setTitulo}
                  onTitleBlur={() => markTouched('titulo')}
                  titleError={isFieldErrorVisible('titulo') ? fieldErrors.titulo?.[0] : undefined}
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
                      canEditContent &&
                      !submittingAction
                    ) {
                      void persistNow(true);
                    }
                  }}
                />
              </DeferredBoundary>
              {/* U3 (GATE 1 #198) — rodapé do painel de edição (sem aria-live). */}
              <p
                data-testid="editor-text-counter"
                className="mt-2 text-right font-mono text-[11px] text-[var(--ink-muted)]"
              >
                {formatEditorialCount(countEditorialWords(editableBody))}
              </p>
            </div>

            {showPreviewSplit && (
              <div data-testid="editor-preview-column" className="min-h-[38rem] min-w-0">
                <DeferredBoundary label="o preview ao vivo">
                  <MdxPreview
                    title={titulo}
                    author={formattedAutor}
                    year={Number.isFinite(parsedAno) ? parsedAno : 0}
                    category={categoria}
                    level={nivel}
                    readingTimeMin={Number.isFinite(parsedTempoLeitura) ? parsedTempoLeitura : 0}
                    summary={resumo}
                    bodyMdx={editableBody}
                    glossaryItems={glossaryItems}
                  />
                </DeferredBoundary>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ABA 2: Ficha & Metadados — Blocos lógicos recolhíveis respiráveis */}
      {activeTab === 'metadata' && (
        <div
          role="tabpanel"
          aria-labelledby="doc-tab-metadata"
          data-testid="metadata-panel"
          className="mx-auto max-w-4xl space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <RequiredFieldsLegend />
            <span className="text-xs text-[var(--ink-muted)]">
              Os campos são validados ao sair do campo e antes do envio para revisão.
            </span>
          </div>

          <fieldset disabled={isLockedForWriter} className="space-y-4">
            {/* Bloco 1: Identificação & Classificação */}
            <details
              ref={identificacaoDetailsRef}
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
                <SegmentedRadioGroup
                  id="ed-kind"
                  name="ed-tipo-conteudo"
                  legend="Tipo de conteúdo"
                  required
                  value={kind}
                  onChange={setKind}
                  options={CONTENT_KIND_OPTIONS}
                  disabled={isLockedForWriter || !isNewVirtualDraft}
                  hint={
                    isNewVirtualDraft
                      ? 'Defina se o conteúdo é um texto clássico do acervo ou uma análise editorial.'
                      : 'O tipo de conteúdo é definido no momento da criação do rascunho.'
                  }
                  className="sm:col-span-2"
                />

                <FormField
                  id="meta-titulo"
                  label="Título completo"
                  required
                  error={isFieldErrorVisible('titulo') ? fieldErrors.titulo?.[0] : undefined}
                  className="sm:col-span-2"
                >
                  <input
                    id="meta-titulo"
                    type="text"
                    required
                    value={titulo}
                    onChange={(e) => setTitulo(e.target.value)}
                    onBlur={() => markTouched('titulo')}
                    aria-invalid={
                      isFieldErrorVisible('titulo') && fieldErrors.titulo ? 'true' : 'false'
                    }
                    aria-describedby={buildDescribedBy('meta-titulo', {
                      hasError: Boolean(isFieldErrorVisible('titulo') && fieldErrors.titulo),
                    })}
                    className="cms-input"
                  />
                </FormField>

                <FormField
                  id="ed-slug"
                  label="Slug (URL)"
                  required
                  hint="Apenas letras minúsculas, números e hífens."
                  error={isFieldErrorVisible('slug') ? fieldErrors.slug?.[0] : undefined}
                >
                  <div className="flex gap-2">
                    <input
                      id="ed-slug"
                      type="text"
                      required
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      onBlur={() => markTouched('slug')}
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-invalid={
                        isFieldErrorVisible('slug') && fieldErrors.slug ? 'true' : 'false'
                      }
                      aria-describedby={buildDescribedBy('ed-slug', {
                        hasHint: true,
                        hasError: Boolean(isFieldErrorVisible('slug') && fieldErrors.slug),
                      })}
                      className="cms-input font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSlug(slugify(titulo));
                        markTouched('slug');
                      }}
                      className="shrink-0 rounded-lg border border-[var(--border-control)] bg-[var(--surface-card)] px-3 text-xs font-medium hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      Auto
                    </button>
                  </div>
                </FormField>

                <FormField
                  id="ed-titulo-curto"
                  label="Título curto"
                  hint="Opcional — usado em breadcrumbs e cards compactos."
                  error={
                    isFieldErrorVisible('titulo_curto') ? fieldErrors.titulo_curto?.[0] : undefined
                  }
                >
                  <input
                    id="ed-titulo-curto"
                    type="text"
                    value={tituloCurto}
                    onChange={(e) => setTituloCurto(e.target.value)}
                    onBlur={() => markTouched('titulo_curto')}
                    aria-invalid={
                      isFieldErrorVisible('titulo_curto') && fieldErrors.titulo_curto
                        ? 'true'
                        : 'false'
                    }
                    aria-describedby={buildDescribedBy('ed-titulo-curto', {
                      hasHint: true,
                      hasError: Boolean(
                        isFieldErrorVisible('titulo_curto') && fieldErrors.titulo_curto,
                      ),
                    })}
                    className="cms-input"
                  />
                </FormField>

                {kind === 'analises' && (
                  <SegmentedRadioGroup
                    id="ed-tipo"
                    name="ed-tipo-analise"
                    legend="Formato da Análise"
                    required
                    value={tipoAnalise}
                    onChange={(next) => {
                      setTipoAnalise(next);
                      markTouched('tipo');
                    }}
                    options={ANALISE_TIPO_OPTIONS}
                    disabled={isLockedForWriter || obraTerceiros}
                    hint={
                      obraTerceiros
                        ? 'Travado em Guia de leitura: obra de terceiros é publicada como guia (desmarque “Obra de terceiros” para escolher outro formato).'
                        : undefined
                    }
                    error={isFieldErrorVisible('tipo') ? fieldErrors.tipo?.[0] : undefined}
                    className="sm:col-span-2"
                  />
                )}

                {kind === 'analises' && (
                  <div className="sm:col-span-2">
                    <label
                      className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3.5 text-sm transition-colors ${
                        obraTerceiros
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-control)] bg-[var(--surface-card)]'
                      }`}
                    >
                      <input
                        id="ed-obra-terceiros"
                        type="checkbox"
                        checked={obraTerceiros}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setObraTerceiros(next);
                          if (next) setTipoAnalise('guia');
                          markTouched('obra_terceiros');
                        }}
                        aria-describedby={buildDescribedBy('ed-obra-terceiros', {})}
                        className="mt-0.5 h-4 w-4 shrink-0"
                      />
                      <span>
                        Esta análise reproduz integralmente uma <strong>obra de terceiros</strong>{' '}
                        (será publicada como <strong>Guia de leitura</strong>).
                      </span>
                    </label>
                  </div>
                )}

                <AuthorsListField
                  authors={autores}
                  onChange={setAutores}
                  suggestions={authorSuggestions}
                  disabled={isLockedForWriter}
                  required
                  onBlur={() => markTouched('autor')}
                  error={
                    isFieldErrorVisible('autor') ||
                    isFieldErrorVisible('autores') ||
                    isFieldErrorVisible('autor_slug')
                      ? (fieldErrors.autores?.[0] ??
                        fieldErrors.autor?.[0] ??
                        fieldErrors.autor_slug?.[0])
                      : undefined
                  }
                />

                <FormField
                  id="ed-ano"
                  label="Ano original"
                  required
                  hint="Ano de publicação ou redação (ex.: 1848)."
                  error={isFieldErrorVisible('ano') ? fieldErrors.ano?.[0] : undefined}
                >
                  <input
                    id="ed-ano"
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={4}
                    value={anoInput}
                    onChange={(e) => setAnoInput(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                    onBlur={() => markTouched('ano')}
                    aria-invalid={isFieldErrorVisible('ano') && fieldErrors.ano ? 'true' : 'false'}
                    aria-describedby={buildDescribedBy('ed-ano', {
                      hasHint: true,
                      hasError: Boolean(isFieldErrorVisible('ano') && fieldErrors.ano),
                    })}
                    placeholder="1848"
                    className="cms-input font-mono"
                  />
                </FormField>

                <FormField
                  id="ed-tempo"
                  label="Tempo de leitura (min)"
                  required
                  hint="Estimativa em minutos (~200 palavras/min)."
                  error={
                    isFieldErrorVisible('tempo_leitura_min')
                      ? fieldErrors.tempo_leitura_min?.[0]
                      : undefined
                  }
                  action={
                    !isLockedForWriter && (
                      <button
                        type="button"
                        data-testid="estimate-reading-time"
                        onClick={() => {
                          const estimated = Math.max(1, Math.ceil(bodyWordCount / 200));
                          setTempoLeituraInput(String(estimated));
                          markTouched('tempo_leitura_min');
                        }}
                        className="inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium leading-none text-[var(--accent)] transition-colors hover:bg-[var(--accent-soft)]"
                      >
                        <Calculator className="h-3 w-3" aria-hidden="true" />
                        Estimar pelo texto
                      </button>
                    )
                  }
                >
                  <input
                    id="ed-tempo"
                    type="text"
                    inputMode="numeric"
                    required
                    maxLength={4}
                    value={tempoLeituraInput}
                    onChange={(e) =>
                      setTempoLeituraInput(e.target.value.replace(/[^\d]/g, '').slice(0, 4))
                    }
                    onBlur={() => markTouched('tempo_leitura_min')}
                    aria-invalid={
                      isFieldErrorVisible('tempo_leitura_min') && fieldErrors.tempo_leitura_min
                        ? 'true'
                        : 'false'
                    }
                    aria-describedby={buildDescribedBy('ed-tempo', {
                      hasHint: true,
                      hasError: Boolean(
                        isFieldErrorVisible('tempo_leitura_min') && fieldErrors.tempo_leitura_min,
                      ),
                    })}
                    placeholder="10"
                    className="cms-input font-mono"
                  />
                </FormField>

                <FormField
                  id="ed-cat"
                  label="Categoria Principal"
                  required
                  error={
                    isFieldErrorVisible('categoria_principal')
                      ? fieldErrors.categoria_principal?.[0]
                      : undefined
                  }
                  className="sm:col-span-2"
                >
                  <select
                    id="ed-cat"
                    required
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value as CategoryId)}
                    onBlur={() => markTouched('categoria_principal')}
                    aria-invalid={
                      isFieldErrorVisible('categoria_principal') &&
                      fieldErrors.categoria_principal
                        ? 'true'
                        : 'false'
                    }
                    aria-describedby={buildDescribedBy('ed-cat', {
                      hasError: Boolean(
                        isFieldErrorVisible('categoria_principal') &&
                          fieldErrors.categoria_principal,
                      ),
                    })}
                    className="cms-input"
                  >
                    {(Object.keys(CATEGORY_META) as CategoryId[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_META[cat].label}
                      </option>
                    ))}
                  </select>
                </FormField>

                <SegmentedRadioGroup
                  id="ed-nivel"
                  name="ed-nivel-leitura"
                  legend="Nível de leitura"
                  required
                  value={nivel}
                  onChange={setNivel}
                  options={NIVEL_OPTIONS}
                  disabled={isLockedForWriter}
                  error={
                    isFieldErrorVisible('nivel_leitura') ? fieldErrors.nivel_leitura?.[0] : undefined
                  }
                />

                <SegmentedRadioGroup
                  id="ed-idioma"
                  name="ed-idioma-conteudo"
                  legend="Idioma"
                  required
                  value={idioma}
                  onChange={setIdioma}
                  options={IDIOMA_OPTIONS}
                  disabled={isLockedForWriter}
                  error={isFieldErrorVisible('idioma') ? fieldErrors.idioma?.[0] : undefined}
                />
              </div>
            </details>

            {/* Bloco 2: Resumo Editorial */}
            <details
              ref={resumoDetailsRef}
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
                <FormField
                  id="ed-resumo"
                  label="Resumo editorial"
                  required
                  hint="Descrição exibida nas listagens, cards e metadados de SEO (mínimo 20 caracteres)."
                  error={isFieldErrorVisible('resumo') ? fieldErrors.resumo?.[0] : undefined}
                  counter={{
                    current: resumo.trim().length,
                    min: 20,
                    recommendedMin: 120,
                    recommendedMax: 160,
                  }}
                >
                  <textarea
                    id="ed-resumo"
                    rows={3}
                    required
                    value={resumo}
                    onChange={(e) => setResumo(e.target.value)}
                    onBlur={() => markTouched('resumo')}
                    aria-invalid={
                      isFieldErrorVisible('resumo') && fieldErrors.resumo ? 'true' : 'false'
                    }
                    aria-describedby={buildDescribedBy('ed-resumo', {
                      hasHint: true,
                      hasError: Boolean(isFieldErrorVisible('resumo') && fieldErrors.resumo),
                    })}
                    className="cms-input"
                  />
                </FormField>
              </div>
            </details>

            {/* Bloco 3: Proveniência & Direitos Autorais */}
            <details
              ref={provenienciaDetailsRef}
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
                <FormField
                  id="ed-licenca"
                  label="Licença"
                  required
                  hint="Regime de direitos autorais aplicável ao conteúdo."
                  error={isFieldErrorVisible('licenca') ? fieldErrors.licenca?.[0] : undefined}
                >
                  <select
                    id="ed-licenca"
                    required
                    value={licenca}
                    onChange={(e) => setLicenca(e.target.value as LicencaConteudo)}
                    onBlur={() => markTouched('licenca')}
                    aria-invalid={
                      isFieldErrorVisible('licenca') && fieldErrors.licenca ? 'true' : 'false'
                    }
                    aria-describedby={buildDescribedBy('ed-licenca', {
                      hasHint: true,
                      hasError: Boolean(isFieldErrorVisible('licenca') && fieldErrors.licenca),
                    })}
                    className="cms-input"
                  >
                    {LICENCAS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </FormField>

                <FormField
                  id="ed-fonte-origem"
                  label="Origem da Fonte"
                  required
                  hint="Declare a origem para a auditoria de direitos autorais. O valor pré-selecionado é o padrão da redação — altere quando a obra vier de terceiros."
                  error={
                    isFieldErrorVisible('fonte_origem') ? fieldErrors.fonte_origem?.[0] : undefined
                  }
                >
                  <select
                    id="ed-fonte-origem"
                    required
                    value={fonteOrigem}
                    onChange={(e) => {
                      setFonteOrigem(e.target.value as FonteOrigem);
                      markTouched('fonte_origem');
                    }}
                    onBlur={() => markTouched('fonte_origem')}
                    aria-invalid={
                      isFieldErrorVisible('fonte_origem') && fieldErrors.fonte_origem
                        ? 'true'
                        : 'false'
                    }
                    aria-describedby={buildDescribedBy('ed-fonte-origem', {
                      hasHint: true,
                      hasError: Boolean(
                        isFieldErrorVisible('fonte_origem') && fieldErrors.fonte_origem,
                      ),
                    })}
                    className="cms-input"
                  >
                    {FONTES_ORIGEM.map((fonte) => (
                      <option key={fonte} value={fonte}>
                        {FONTE_ORIGEM_LABELS[fonte]}
                      </option>
                    ))}
                  </select>
                </FormField>

                <AutocompleteInput
                  id="ed-fonte-nome"
                  testId="source-name-autocomplete"
                  label="Nome da Fonte"
                  required
                  disabled={isLockedForWriter}
                  value={fonteNome}
                  onChange={setFonteNome}
                  onBlur={() => markTouched('fonte_nome')}
                  suggestions={sourceSuggestions}
                  hint="Selecione uma fonte já usada no acervo ou digite uma nova."
                  placeholder="Ex.: Redação Estude Marxismo ou Marxists Internet Archive (MIA)"
                  error={
                    isFieldErrorVisible('fonte_nome') ? fieldErrors.fonte_nome?.[0] : undefined
                  }
                />

                <FormField
                  id="ed-fonte-url"
                  label="URL da Fonte"
                  required={requiresFonteUrl}
                  hint={
                    requiresFonteUrl
                      ? 'Obrigatória porque a Origem da Fonte é o MIA / Marxists.org.'
                      : 'Opcional — torna-se obrigatória quando a Origem da Fonte for o MIA.'
                  }
                  error={isFieldErrorVisible('fonte_url') ? fieldErrors.fonte_url?.[0] : undefined}
                  className="sm:col-span-2"
                >
                  <input
                    id="ed-fonte-url"
                    type="url"
                    required={requiresFonteUrl}
                    value={fonteUrl}
                    onChange={(e) => setFonteUrl(e.target.value)}
                    onBlur={() => markTouched('fonte_url')}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    autoComplete="url"
                    placeholder="https://www.marxists.org/portugues/..."
                    aria-invalid={
                      isFieldErrorVisible('fonte_url') && fieldErrors.fonte_url ? 'true' : 'false'
                    }
                    aria-describedby={buildDescribedBy('ed-fonte-url', {
                      hasHint: true,
                      hasError: Boolean(isFieldErrorVisible('fonte_url') && fieldErrors.fonte_url),
                    })}
                    className="cms-input"
                  />
                </FormField>

                <TagAutocompleteField
                  id="ed-tradutores"
                  testId="tradutores-chips-field"
                  label="Tradutores"
                  required={requiresMiaCreditos}
                  hint={
                    requiresMiaCreditos
                      ? 'Obrigatório: conteúdo do MIA sob CC BY-SA 4.0 exige crédito a tradutores e/ou transcritores.'
                      : 'Selecione tradutores já cadastrados ou digite e pressione Enter/vírgula.'
                  }
                  placeholder="Ex.: José Barata-Moura..."
                  values={tradutores}
                  onChange={setTradutores}
                  suggestions={translatorSuggestions}
                  addOnComma
                  emptyMessage="Nenhum tradutor informado."
                  removeAriaPrefix="Remover tradutor"
                  disabled={isLockedForWriter}
                  error={
                    isFieldErrorVisible('tradutores') ? fieldErrors.tradutores?.[0] : undefined
                  }
                />

                <TagAutocompleteField
                  id="ed-transcritores"
                  testId="transcritores-chips-field"
                  label="Transcritores MIA"
                  required={requiresMiaCreditos}
                  hint={
                    requiresMiaCreditos
                      ? 'Obrigatório: conteúdo do MIA sob CC BY-SA 4.0 exige crédito a tradutores e/ou transcritores.'
                      : 'Selecione transcritores já cadastrados ou digite e pressione Enter/vírgula.'
                  }
                  placeholder="Ex.: Nuno Martins..."
                  values={transcritoresMia}
                  onChange={setTranscritoresMia}
                  suggestions={transcriberSuggestions}
                  addOnComma
                  emptyMessage="Nenhum transcritor informado."
                  removeAriaPrefix="Remover transcritor"
                  disabled={isLockedForWriter}
                  error={
                    isFieldErrorVisible('transcritores_mia')
                      ? fieldErrors.transcritores_mia?.[0]
                      : undefined
                  }
                />

                {requiresMiaCreditos && (
                  <p
                    data-testid="mia-creditos-notice"
                    role="note"
                    className="sm:col-span-2 rounded-xl border border-amber-200 border-l-4 border-l-amber-500 bg-amber-50/80 px-4 py-3 text-xs text-amber-950"
                  >
                    Esta obra vem do <strong>MIA</strong> sob <strong>CC BY-SA 4.0</strong>: informe ao
                    menos um nome em <strong>Tradutores</strong> ou <strong>Transcritores MIA</strong>{' '}
                    para publicar com o crédito correto.
                  </p>
                )}

                <div className="sm:col-span-2">
                  <label
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3.5 text-sm transition-colors ${
                      isFieldErrorVisible('revisao_direitos_autorais') &&
                      fieldErrors.revisao_direitos_autorais
                        ? 'border-red-400 bg-red-50/70'
                        : 'border-[var(--border-control)] bg-[var(--surface-card)]'
                    }`}
                  >
                    <input
                      id="ed-direitos"
                      type="checkbox"
                      required
                      checked={revisaoDireitos}
                      disabled={!canAttestCopyright}
                      onChange={(e) => {
                        setRevisaoDireitos(e.target.checked);
                        markTouched('revisao_direitos_autorais');
                      }}
                      aria-invalid={
                        isFieldErrorVisible('revisao_direitos_autorais') &&
                        fieldErrors.revisao_direitos_autorais
                          ? 'true'
                          : 'false'
                      }
                      aria-describedby={buildDescribedBy('ed-direitos', {
                        hasError: Boolean(
                          isFieldErrorVisible('revisao_direitos_autorais') &&
                            fieldErrors.revisao_direitos_autorais,
                        ),
                      })}
                      className="mt-0.5 h-4 w-4 shrink-0"
                    />
                    <span>
                      Confirmo que o conteúdo está em domínio público ou possui licença aberta
                      verificada para publicação no portal.
                      <span
                        aria-hidden="true"
                        className="ml-0.5 font-semibold text-[var(--accent)]"
                      >
                        *
                      </span>
                      {!canAttestCopyright && (
                        <span className="mt-1 block text-xs font-normal text-[var(--ink-muted)]">
                          A revisão de direitos autorais é confirmada por um revisor ou webmaster
                          antes da publicação.
                        </span>
                      )}
                    </span>
                  </label>
                  {isFieldErrorVisible('revisao_direitos_autorais') &&
                    fieldErrors.revisao_direitos_autorais && (
                      <p
                        id="ed-direitos-error"
                        className="mt-1 inline-flex items-start gap-1 text-xs font-medium text-red-700"
                      >
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{fieldErrors.revisao_direitos_autorais[0]}</span>
                      </p>
                    )}
                  {copyrightReviewLabel && (
                    <p
                      data-testid="copyright-review-audit"
                      className="mt-2 inline-flex items-start gap-1.5 text-xs text-[var(--ink-muted)]"
                    >
                      <UserCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{copyrightReviewLabel}</span>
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
          <DeferredBoundary label="o grafo de conexões">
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
          </DeferredBoundary>

          <div className="grid gap-5 md:grid-cols-2">
            <section className="cms-card p-6">
              <h3 className="font-display text-lg font-semibold">Conceitos-chave (Glossário)</h3>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Conecte verbetes centrais abordados nesta obra para enriquecer o grafo do Atlas.
              </p>

              <div className="mt-4">
                <TagAutocompleteField
                  id="ed-glossario-busca"
                  label="Buscar verbete do glossário"
                  hideLabel
                  inputType="search"
                  autoCorrectOff
                  chipMonospace
                  placeholder="Buscar verbete ou pressione Enter para incluir..."
                  values={conceitosChave}
                  onChange={setConceitosChave}
                  suggestions={glossarySuggestions}
                  normalizeValue={slugify}
                  emptyMessage="Nenhum conceito conectado ainda."
                  removeAriaPrefix="Remover conceito"
                  disabled={isLockedForWriter}
                />
              </div>
            </section>

            <section className="cms-card p-6">
              <h3 className="font-display text-lg font-semibold">Obras relacionadas</h3>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Indique leituras complementares do acervo que dialogam com este texto.
              </p>

              <div className="mt-4">
                <TagAutocompleteField
                  id="ed-obras-busca"
                  label="Buscar obra relacionada"
                  hideLabel
                  inputType="search"
                  autoCorrectOff
                  chipMonospace
                  placeholder="Buscar obra publicada ou pressione Enter..."
                  values={relacionados}
                  onChange={setRelacionados}
                  suggestions={worksSuggestions}
                  normalizeValue={slugify}
                  emptyMessage="Nenhuma obra relacionada ainda."
                  removeAriaPrefix="Remover obra"
                  disabled={isLockedForWriter}
                />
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
                spellCheck={false}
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
            <DeferredBoundary label="o preview">
              <MdxPreview
                title={titulo}
                author={formattedAutor}
                year={Number.isFinite(parsedAno) ? parsedAno : 0}
                category={categoria}
                level={nivel}
                readingTimeMin={Number.isFinite(parsedTempoLeitura) ? parsedTempoLeitura : 0}
                summary={resumo}
                bodyMdx={editableBody}
                glossaryItems={glossaryItems}
              />
            </DeferredBoundary>
          </div>
        </div>
      )}

      {historyOpen && (
        <DeferredBoundary label="o histórico editorial">
          <DraftHistoryTimeline
            draftId={draft.id}
            draftTitle={titulo || draft.title}
            onClose={() => setHistoryOpen(false)}
          />
        </DeferredBoundary>
      )}
    </div>
  );
}
