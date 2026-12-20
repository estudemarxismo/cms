import { lazy, useCallback, useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  ChevronDown,
  ClipboardCheck,
  Eye,
  FileEdit,
  FolderOpen,
  GitBranch,
  GitPullRequest,
  History,
  LogIn,
  LogOut,
  Menu,
  MessageSquareWarning,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  CATEGORY_META,
  CONTENT_TYPES,
  EDITORIAL_STATUSES,
  WEBMASTER_AREAS,
  formatAuthorsList,
  getAvailableDraftActions,
  parseAuthorsFromPayload,
  validateSiteContentPayload,
  type AuthConfigResponse,
  type CategoryId,
  type ContentType,
  type Draft,
  type EditorialStatus,
  type MeResponse,
  type UserRole,
} from '@estudemarxismo/shared';
import { DeferredBoundary } from './components/DeferredBoundary.js';
import { AppVersionFooter } from './components/AppVersionFooter.js';
import {
  FilterBar,
  FormField,
  InlineConfirm,
  RejectReasonPanel,
  buildDescribedBy,
} from './components/forms/index.js';
import { ToastProvider, useToast } from './components/ToastProvider.js';
import { WebmasterMaintenancePanel } from './components/WebmasterMaintenancePanel.js';
import { PublishFeedbackBanner, PublishProgressBanner } from './components/SiteCatalogFeedback.js';
import { ApiError, DRAFTS_PAGE_SIZE, cmsApi, describePublishError, onAuthFailure, resolvePublishExpectedVersion, type DraftListItem } from './lib/api.js';
import {
  STATUS_BADGE_STYLES,
  STATUS_LABELS,
  canEditDraftContent,
  canPublishDraftViaPr,
  describePrStatus,
  publishActionLabel,
  readOnlyStatusNotice,
} from './lib/editorial-status.js';
import { isPrimaryActionShortcut } from './lib/shortcuts.js';

// Fase 4.7 (#57) — code-splitting do chunk inicial (entry).
// As telas e editores pesados saem do bundle carregado na primeira pintura e passam
// a ser buscados sob demanda (`import()` dinâmico + `React.lazy`). O comportamento é
// idêntico: muda apenas o instante em que o módulo é baixado — o editor rico (tiptap)
// só chega à rede quando o usuário abre um conteúdo.
const DraftEditor = lazy(() =>
  import('./components/DraftEditor.js').then((m) => ({ default: m.DraftEditor })),
);
const SiteCatalogView = lazy(() =>
  import('./components/SiteCatalogView.js').then((m) => ({ default: m.SiteCatalogView })),
);
const FilesView = lazy(() =>
  import('./components/FilesView.js').then((m) => ({ default: m.FilesView })),
);
const UsersView = lazy(() =>
  import('./components/UsersView.js').then((m) => ({ default: m.UsersView })),
);
const DraftHistoryTimeline = lazy(() =>
  import('./components/DraftHistoryTimeline.js').then((m) => ({ default: m.DraftHistoryTimeline })),
);
const WebmasterNavigationPanel = lazy(() =>
  import('./components/WebmasterNavigationPanel.js').then((m) => ({
    default: m.WebmasterNavigationPanel,
  })),
);
const WebmasterFooterPanel = lazy(() =>
  import('./components/WebmasterFooterPanel.js').then((m) => ({
    default: m.WebmasterFooterPanel,
  })),
);
const WebmasterFaqPanel = lazy(() =>
  import('./components/WebmasterFaqPanel.js').then((m) => ({
    default: m.WebmasterFaqPanel,
  })),
);
const WebmasterCategoriesPanel = lazy(() =>
  import('./components/WebmasterCategoriesPanel.js').then((m) => ({
    default: m.WebmasterCategoriesPanel,
  })),
);
// Issue #15 — tela de Revisão Editorial (abas + thread + aprovação). Fica no
// chunk sob demanda, como os demais workspaces pesados.
const ReviewWorkspace = lazy(() =>
  import('./components/review/ReviewWorkspace.js').then((m) => ({
    default: m.ReviewWorkspace,
  })),
);

type ActiveSection = 'drafts' | 'catalog' | 'files' | 'review' | 'webmaster' | 'users';

/** Teto de `limit` da API — usado ao contar arquivados ocultos numa tacada. */
const ARCHIVED_DRAFTS_COUNT_LIMIT = 500;

/** Valores do dropdown "Status editorial" que NÃO são status editoriais do servidor. */
const NON_SERVER_STATUS_FILTERS = new Set(['all', 'deleted']);

/**
 * Traduz o filtro "Status editorial" da UI no parâmetro `status` de `GET /api/drafts`.
 *
 * O backend passou a devolver APENAS os status ATIVOS por padrão (sem `status`):
 * `published`/`archived` (e também `pr_open`) só voltam com filtro explícito. Sem
 * este mapeamento, escolher "Arquivado"/"Publicado" no dropdown mostraria lista
 * vazia (os itens nunca são baixados). A "Fila de Revisão" continua fixa em
 * `in_review` (comportamento preservado); "Todos os ativos"/"Excluídos" caem no
 * default do backend (status ativos / visão de lixeira).
 */
function resolveDraftsStatusParam(
  section: ActiveSection,
  statusFilter: string,
): EditorialStatus | undefined {
  if (section === 'review') return 'in_review';
  if (NON_SERVER_STATUS_FILTERS.has(statusFilter)) return undefined;
  return (EDITORIAL_STATUSES as readonly string[]).includes(statusFilter)
    ? (statusFilter as EditorialStatus)
    : undefined;
}

const CONTENT_LABELS: Record<ContentType, string> = {
  textos: 'Textos Clássicos',
  analises: 'Análises & Dossiês',
  glossario: 'Glossário',
  trilhas: 'Trilhas & Quizzes',
  timeline: 'Linha do Tempo',
};

const WEBMASTER_LABELS: Record<(typeof WEBMASTER_AREAS)[number], string> = {
  header: 'Cabeçalho (SiteHeader)',
  footer: 'Rodapé (SiteFooter)',
  navigation: 'Menus & Navegação',
  categories: 'Categorias & Cores',
  faq: 'FAQ & Institucionais',
};

// Issue #15 — os mapas de rótulo/cor do status editorial saíram para
// `lib/editorial-status.ts` (fonte única usada pela listagem e pela revisão).

const ROLE_DISPLAY: Record<UserRole, string> = {
  escritor: 'Escritor',
  revisor: 'Editor',
  webmaster: 'Webmaster',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'EM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatListDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/**
 * Resultado da última tentativa de publicação via PR na listagem. Carrega o
 * rascunho-alvo para permitir "Tentar de novo" sem depender da linha ainda estar
 * visível (o item `pr_open` sai da Fila de Revisão depois do publish).
 */
type PublishAttempt =
  | { tone: 'success'; draft: DraftListItem; prNumber: number; prUrl: string }
  | { tone: 'error'; draft: DraftListItem; message: string; details: string[] };

function AppShell() {
  const { notify } = useToast();
  const [apiStatus, setApiStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [session, setSession] = useState<MeResponse | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [authConfig, setAuthConfig] = useState<AuthConfigResponse | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [devLoginEmail, setDevLoginEmail] = useState('');
  const [devLoginError, setDevLoginError] = useState<string | null>(null);
  const [signingInEmail, setSigningInEmail] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<ActiveSection>('drafts');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Estado do dashboard editorial
  const [drafts, setDrafts] = useState<DraftListItem[]>([]);
  const [loadingDrafts, setLoadingDrafts] = useState(false);
  // Paginação incremental da lista (Issue #70): `loadingMoreDrafts` cobre o rodapé
  // "Carregar mais"; `draftsHasMore` indica se a última página veio cheia (pode haver
  // mais); `draftsOffset` é o cursor de offset já consumido do backend.
  const [loadingMoreDrafts, setLoadingMoreDrafts] = useState(false);
  const [draftsHasMore, setDraftsHasMore] = useState(false);
  const [draftsOffset, setDraftsOffset] = useState(0);
  // Contagem de arquivados "ocultos" (banner "Ver arquivados"). Vem de uma consulta
  // própria porque o default do backend já não devolve `archived` em "Meus Rascunhos".
  const [archivedDraftsCount, setArchivedDraftsCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [activeDraft, setActiveDraft] = useState<Draft | null>(null);
  const [activeDraftIsVirtual, setActiveDraftIsVirtual] = useState(false);
  const [activeDraftVirtualOrigin, setActiveDraftVirtualOrigin] = useState<'catalog' | 'new'>(
    'catalog',
  );
  const [editorSessionKey, setEditorSessionKey] = useState<string>('');
  const [editorInitialTab, setEditorInitialTab] = useState<'editor' | 'metadata'>('editor');
  const [editorDirty, setEditorDirty] = useState(false);
  const [pendingEditorLeave, setPendingEditorLeave] = useState<{
    label: string;
    action: () => void;
  } | null>(null);
  const [busyDraftId, setBusyDraftId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [rejectingDraftId, setRejectingDraftId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [historyTarget, setHistoryTarget] = useState<{ id: string; title: string } | null>(null);
  // Issue #15 — alvo da tela de Revisão Editorial (aberta pela linha da fila).
  const [reviewTarget, setReviewTarget] = useState<{ id: string; title: string } | null>(null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  // Etapa 0.7 (#42): publicação via Pull Request. `publishingDraftId` controla o
  // spinner/`aria-busy` do botão; `publishAttempt` guarda o último resultado para o
  // banner (link do PR no sucesso; mensagem + detalhes + retry no erro).
  const [publishingDraftId, setPublishingDraftId] = useState<string | null>(null);
  const [publishAttempt, setPublishAttempt] = useState<PublishAttempt | null>(null);

  const loadAuthConfig = useCallback(async () => {
    try {
      const cfg = await cmsApi.authConfig();
      if (cfg && (cfg.mode === 'development' || cfg.mode === 'cloudflare')) {
        setAuthConfig(cfg);
      }
    } catch {
      // Silencioso para ambientes onde /api/auth/config não está disponível
    }
  }, []);

  const closeActiveDraft = useCallback(() => {
    setActiveDraft(null);
    setActiveDraftIsVirtual(false);
    setActiveDraftVirtualOrigin('catalog');
    setEditorSessionKey('');
    setEditorInitialTab('editor');
    setEditorDirty(false);
    setPendingEditorLeave(null);
  }, []);

  const redirectToLogin = useCallback(
    (notice?: string | null) => {
      setSession(null);
      setSessionChecked(true);
      closeActiveDraft();
      setDrafts([]);
      setDraftsHasMore(false);
      setDraftsOffset(0);
      setDashboardError(null);
      setHistoryTarget(null);
      setReviewTarget(null);
      setConfirmDeleteId(null);
      setRejectingDraftId(null);
      setRejectReason('');
      setActiveSection('drafts');
      setStatusFilter('all');
      setMobileMenuOpen(false);
      setDevLoginError(null);
      if (notice !== undefined) {
        setAuthNotice(notice);
      }
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.history.replaceState(null, '', '/login');
      }
    },
    [closeActiveDraft],
  );

  useEffect(() => {
    const unsubscribe = onAuthFailure((err) => {
      redirectToLogin(err.message);
      void loadAuthConfig();
    });
    return unsubscribe;
  }, [redirectToLogin, loadAuthConfig]);

  useEffect(() => {
    if (!sessionChecked || typeof window === 'undefined') return;
    if (!session && window.location.pathname !== '/login') {
      window.history.replaceState(null, '', '/login');
    } else if (session && window.location.pathname === '/login') {
      window.history.replaceState(null, '', '/');
    }
  }, [session, sessionChecked]);

  useEffect(() => {
    fetch('/api/health')
      .then((res) => (res.ok ? setApiStatus('online') : setApiStatus('offline')))
      .catch(() => setApiStatus('offline'));

    void loadAuthConfig();

    cmsApi
      .me()
      .then((me) => {
        setSession(me);
        setSessionChecked(true);
        setAuthNotice(null);
      })
      .catch((err) => {
        redirectToLogin(
          err instanceof ApiError
            ? err.message
            : 'Autenticação obrigatória para acessar o painel editorial.',
        );
      });
  }, [loadAuthConfig, redirectToLogin]);

  function openPersistedDraft(item: DraftListItem, tab: 'editor' | 'metadata' = 'editor') {
    setEditorInitialTab(tab);
    // A listagem (`GET /api/drafts`) é enxuta e NÃO traz `bodyMdx` (Issue #70):
    // ao abrir um item vindo da lista, busca o detalhe completo por id. Itens
    // recém-criados/atualizados já carregam `bodyMdx` e abrem sem round-trip.
    if (typeof (item as Partial<Draft>).bodyMdx === 'string') {
      setActiveDraftIsVirtual(false);
      setEditorSessionKey(item.id);
      setActiveDraft(item as Draft);
      return;
    }
    void cmsApi
      .getDraft(item.id)
      .then(({ draft }) => {
        setActiveDraftIsVirtual(false);
        setEditorSessionKey(draft.id);
        setActiveDraft(draft);
      })
      .catch((err: unknown) => {
        notify({
          message: err instanceof Error ? err.message : 'Falha ao abrir o rascunho.',
          tone: 'error',
        });
      });
  }

  /**
   * ADR-0010d — recarrega o rascunho aberto após um `409` do publish
   * (`STALE_DRAFT`/`PUBLISH_IN_PROGRESS`). Refaz o `GET` e **re-monta** o editor
   * (nova `key`) para reidratar o estado local com a versão atual — publicar
   * reutilizando o corpo velho com a versão nova está justamente descartado. A
   * linha correspondente na listagem também é atualizada. Lança em caso de falha
   * (o editor trata e mantém o banner acionável).
   */
  async function handleReloadActiveDraft() {
    if (!activeDraft) return;
    const { draft } = await cmsApi.getDraft(activeDraft.id);
    setActiveDraftIsVirtual(false);
    setActiveDraft(draft);
    setDrafts((prev) =>
      prev.some((d) => d.id === draft.id)
        ? prev.map((d) => (d.id === draft.id ? draft : d))
        : prev,
    );
    // Nova `key` força o remount do editor com o estado local reidratado.
    setEditorSessionKey(`${draft.id}:${draft.version}:${Date.now()}`);
    setEditorDirty(false);
  }

  function navigateWithEditorGuard(label: string, action: () => void) {
    if (activeDraft && editorDirty) {
      setMobileMenuOpen(false);
      setPendingEditorLeave({ label, action });
      return;
    }
    action();
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      const res = await cmsApi.logout();
      if (res.mode === 'cloudflare') {
        window.location.assign(res.logoutUrl || '/cdn-cgi/access/logout');
        return;
      }
      redirectToLogin('Sessão encerrada. Faça login novamente para continuar.');
      await loadAuthConfig();
      notify({ message: 'Você saiu da sessão local.', tone: 'info' });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Não foi possível encerrar a sessão.';
      notify({ message: msg, tone: 'error' });
    } finally {
      setLoggingOut(false);
    }
  }

  async function handleDevLogin(targetEmail: string) {
    const clean = targetEmail.trim().toLowerCase();
    if (!clean) {
      setDevLoginError('Informe um e-mail cadastrado no CMS.');
      return;
    }
    setSigningInEmail(clean);
    setDevLoginError(null);
    try {
      const nextSession = await cmsApi.devLogin(clean);
      setSession(nextSession);
      setAuthNotice(null);
      setDevLoginEmail('');
      closeActiveDraft();
      setActiveSection('drafts');
      setStatusFilter('all');
      notify({
        message: `Sessão iniciada como ${nextSession.user.name} (${ROLE_DISPLAY[nextSession.user.role]}).`,
        tone: 'success',
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Falha ao iniciar sessão local.';
      setDevLoginError(msg);
      notify({ message: msg, tone: 'error' });
    } finally {
      setSigningInEmail(null);
    }
  }

  const viewingDeletedDrafts = activeSection === 'drafts' && statusFilter === 'deleted';

  const loadDrafts = useCallback(async () => {
    if (!session) return;
    setLoadingDrafts(true);
    setDashboardError(null);
    try {
      // Issue #70: a listagem é paginada. A UI envia `limit`/`offset` explícitos
      // (primeira página começa em 0) para não depender do default do backend.
      const res = await cmsApi.listDrafts({
        mine: activeSection === 'drafts' ? true : undefined,
        status: resolveDraftsStatusParam(activeSection, statusFilter),
        onlyDeleted: viewingDeletedDrafts ? true : undefined,
        limit: DRAFTS_PAGE_SIZE,
        offset: 0,
      });
      setDrafts(res.drafts);
      setDraftsOffset(res.drafts.length);
      setDraftsHasMore(res.drafts.length === DRAFTS_PAGE_SIZE);
    } catch (err) {
      setDashboardError(err instanceof Error ? err.message : 'Falha ao carregar rascunhos.');
      setDraftsHasMore(false);
    } finally {
      setLoadingDrafts(false);
    }
  }, [session, activeSection, statusFilter, viewingDeletedDrafts]);

  /**
   * Carrega a próxima página de rascunhos (rodapé "Carregar mais") e a acrescenta à
   * lista atual, deduplicando por id. O cursor (`offset`) avança pelo tamanho da
   * página efetivamente retornada, e `hasMore` é `true` apenas quando a página veio
   * cheia (pode haver itens além dos devolvidos).
   */
  const loadMoreDrafts = useCallback(async () => {
    if (!session || loadingMoreDrafts || !draftsHasMore) return;
    setLoadingMoreDrafts(true);
    setDashboardError(null);
    try {
      const res = await cmsApi.listDrafts({
        mine: activeSection === 'drafts' ? true : undefined,
        status: resolveDraftsStatusParam(activeSection, statusFilter),
        onlyDeleted: viewingDeletedDrafts ? true : undefined,
        limit: DRAFTS_PAGE_SIZE,
        offset: draftsOffset,
      });
      setDrafts((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const next = res.drafts.filter((item) => !seen.has(item.id));
        return [...prev, ...next];
      });
      setDraftsOffset((prev) => prev + res.drafts.length);
      setDraftsHasMore(res.drafts.length === DRAFTS_PAGE_SIZE);
    } catch (err) {
      setDashboardError(
        err instanceof Error ? err.message : 'Falha ao carregar mais rascunhos.',
      );
    } finally {
      setLoadingMoreDrafts(false);
    }
  }, [session, activeSection, statusFilter, viewingDeletedDrafts, draftsOffset, draftsHasMore, loadingMoreDrafts]);

  useEffect(() => {
    if (session && (activeSection === 'drafts' || activeSection === 'review')) {
      void loadDrafts();
    }
  }, [session, activeSection, loadDrafts]);

  /**
   * Recarrega a contagem de arquivados ocultos exibida no rodapé do FilterBar
   * ("N arquivados ocultos · Ver arquivados"). Necessário após o default do
   * backend passar a devolver só status ativos: `archived` só vem com filtro
   * explícito, então a contagem precisa de uma consulta própria. Só faz sentido
   * em "Meus Rascunhos" (a Fila de Revisão nunca mostra o atalho de arquivados).
   */
  const refreshArchivedCount = useCallback(async () => {
    if (!session) return;
    try {
      const res = await cmsApi.listDrafts({
        mine: true,
        status: 'archived',
        limit: ARCHIVED_DRAFTS_COUNT_LIMIT,
      });
      setArchivedDraftsCount(
        res.drafts.filter((d) => !d.deletedAt && d.status === 'archived').length,
      );
    } catch {
      setArchivedDraftsCount(0);
    }
  }, [session]);

  useEffect(() => {
    if (session && activeSection === 'drafts') {
      void refreshArchivedCount();
    } else {
      setArchivedDraftsCount(0);
    }
  }, [session, activeSection, refreshArchivedCount]);

  function handleCreateNewDraft() {
    if (!session) return;
    setDashboardError(null);
    const now = new Date().toISOString();
    const suffix = Date.now().toString(36);
    const slug = `novo-conteudo-${suffix}`;
    const virtualKey = `virtual:new:${suffix}`;

    setActiveDraftIsVirtual(true);
    setActiveDraftVirtualOrigin('new');
    setEditorSessionKey(virtualKey);
    setEditorInitialTab('editor');
    setActiveDraft({
      id: virtualKey,
      targetType: 'textos',
      slug,
      title: '',
      payload: {
        titulo: '',
        categoria_principal: 'materialismo-historico',
        nivel_leitura: 'iniciante',
        tempo_leitura_min: 10,
        licenca: 'CC BY-SA 4.0',
        fonte_nome: 'Redação Estude Marxismo',
        revisao_direitos_autorais: false,
        status: 'rascunho',
      },
      bodyMdx: '',
      status: 'draft',
      authorId: session.user.id,
      authorName: session.user.name,
      reviewerId: null,
      prNumber: null,
      prUrl: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  async function handleListStatusAction(
    draft: DraftListItem,
    nextStatus: EditorialStatus,
    successMessage: string,
    comment?: string,
  ) {
    if (
      (nextStatus === 'in_review' || nextStatus === 'published') &&
      (draft.targetType === 'textos' || draft.targetType === 'analises')
    ) {
      const check = validateSiteContentPayload(draft.targetType, draft.payload);
      if (!check.success) {
        notify({
          message:
            nextStatus === 'published'
              ? 'Preencha os campos obrigatórios e a revisão de direitos autorais antes de aprovar.'
              : 'Preencha os campos obrigatórios e a revisão de direitos autorais antes de enviar para revisão.',
          tone: 'error',
        });
        openPersistedDraft(draft, 'metadata');
        return;
      }
    }

    setBusyDraftId(draft.id);
    setDashboardError(null);
    try {
      const trimmedComment = comment?.trim();
      const res = await cmsApi.transitionDraftStatus(draft.id, {
        status: nextStatus,
        ...(trimmedComment ? { comment: trimmedComment } : {}),
      });
      setDrafts((prev) =>
        activeSection === 'review' && res.draft.status !== 'in_review'
          ? prev.filter((item) => item.id !== draft.id)
          : prev.map((item) => (item.id === draft.id ? res.draft : item)),
      );
      if (rejectingDraftId === draft.id) {
        setRejectingDraftId(null);
        setRejectReason('');
      }
      notify({ message: successMessage, tone: 'success' });
      if (activeSection === 'drafts') void refreshArchivedCount();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Não foi possível concluir a ação.';
      setDashboardError(msg);
      notify({ message: msg, tone: 'error' });
    } finally {
      setBusyDraftId(null);
    }
  }

  /**
   * Etapa 0.7 (#42) — publica via Pull Request (`POST /api/drafts/:id/publish`).
   *
   * Substitui o antigo "Aprovar" que transicionava DIRETO para `published` no
   * SQLite, deixando o conteúdo fora do Git (que é a fonte da verdade do site).
   * O backend valida o Grafo, roda `astro check`, cria a branch `editorial/<slug>`
   * e abre/atualiza o PR; a UI passa a mostrar o estado `pr_open` + link do PR.
   */
  async function handleListPublishViaPr(draft: DraftListItem) {
    setBusyDraftId(draft.id);
    setPublishingDraftId(draft.id);
    setPublishAttempt(null);
    setDashboardError(null);
    try {
      // ADR-0010a — concorrência otimista: enviamos a versão da revisão carregada
      // (a linha da lista já traz `version`; se faltar no payload, o helper lê no fetch).
      const expectedVersion = await resolvePublishExpectedVersion(draft.id, draft.version);
      const res = await cmsApi.publishDraft(draft.id, expectedVersion);
      // `pr_open` não é mais `in_review`: o item sai da Fila de Revisão. Nas demais
      // seções mantemos a linha visível já com o status/badge atualizados + link.
      setDrafts((prev) =>
        activeSection === 'review'
          ? prev.filter((item) => item.id !== draft.id)
          : prev.map((item) =>
              item.id === draft.id
                ? { ...item, status: 'pr_open', prNumber: res.pr.number, prUrl: res.pr.url }
                : item,
            ),
      );
      setPublishAttempt({ tone: 'success', draft, prNumber: res.pr.number, prUrl: res.pr.url });
      notify({
        message: `Pull Request #${res.pr.number} aberto para "${draft.title}".`,
        tone: 'success',
      });
    } catch (err) {
      const info =
        err instanceof ApiError
          ? describePublishError(err)
          : { message: 'Não foi possível publicar via Pull Request.', details: [] };
      setPublishAttempt({ tone: 'error', draft, message: info.message, details: info.details });
      notify({ message: info.message, tone: 'error' });
    } finally {
      setBusyDraftId(null);
      setPublishingDraftId(null);
    }
  }

  async function handleListDeleteDraft(draft: DraftListItem) {
    setBusyDraftId(draft.id);
    setDashboardError(null);
    try {
      await cmsApi.deleteDraft(draft.id);
      setDrafts((prev) => prev.filter((item) => item.id !== draft.id));
      setConfirmDeleteId(null);
      if (activeSection === 'drafts') void refreshArchivedCount();
      notify({
        message: `Rascunho "${draft.title}" movido para a lixeira (exclusão lógica).`,
        tone: 'info',
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Não foi possível excluir o rascunho.';
      setDashboardError(msg);
      notify({ message: msg, tone: 'error' });
    } finally {
      setBusyDraftId(null);
    }
  }

  async function handleListRestoreDeletedDraft(draft: DraftListItem) {
    setBusyDraftId(draft.id);
    setDashboardError(null);
    try {
      await cmsApi.restoreDraft(draft.id);
      setDrafts((prev) => prev.filter((item) => item.id !== draft.id));
      if (activeSection === 'drafts') void refreshArchivedCount();
      notify({
        message: `Rascunho "${draft.title}" restaurado da lixeira.`,
        tone: 'success',
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Não foi possível restaurar o rascunho.';
      setDashboardError(msg);
      notify({ message: msg, tone: 'error' });
    } finally {
      setBusyDraftId(null);
    }
  }

  const scopedDrafts = drafts.filter((d) => {
    if (statusFilter === 'deleted') {
      return Boolean(d.deletedAt);
    }
    if (d.deletedAt) return false;
    if (statusFilter === 'archived') {
      return d.status === 'archived';
    }
    if (activeSection !== 'review' && d.status === 'archived') {
      return false;
    }
    return true;
  });

  const visibleDrafts = scopedDrafts.filter((d) => {
    if (typeFilter !== 'all' && d.targetType !== typeFilter) return false;
    if (
      statusFilter !== 'all' &&
      statusFilter !== 'deleted' &&
      statusFilter !== 'archived' &&
      d.status !== statusFilter
    ) {
      return false;
    }
    const cat = String(d.payload.categoria_principal ?? '');
    if (categoryFilter !== 'all' && cat !== categoryFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return d.title.toLowerCase().includes(q) || d.slug.toLowerCase().includes(q);
    }
    return true;
  });

  // Enquanto verifica sessão inicial, não exibe nenhum conteúdo ou estrutura do CMS
  if (!sessionChecked) {
    return (
      <div
        data-testid="cms-auth-checking"
        className="flex min-h-screen items-center justify-center bg-[var(--bg-paper)] px-6 text-[var(--ink)]"
      >
        <div className="cms-card flex flex-col items-center gap-3 px-8 py-7 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--accent-soft)] p-2">
            <img src="/brand/logo-simbolo.svg" alt="" className="h-6 w-6" />
          </div>
          <p className="font-display text-base font-semibold">Estude Marxismo · CMS</p>
          <p role="status" className="text-xs text-[var(--ink-muted)]">
            Verificando sessão...
          </p>
        </div>
      </div>
    );
  }

  // Sem sessão ativa: usuário não vê nenhum conteúdo nem estrutura do CMS — apenas a tela de login (/login)
  if (!session) {
    return (
      <div
        data-testid="cms-login-screen"
        className="flex min-h-screen flex-col bg-[var(--bg-paper)] text-[var(--ink)]"
      >
        <header className="border-b border-[var(--border-hairline)] bg-[var(--surface-card)]">
          <div className="mx-auto flex max-w-3xl items-center justify-between px-6 py-3.5">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent-soft)] p-1.5">
                <img src="/brand/logo-simbolo.svg" alt="" className="h-6 w-6" />
              </div>
              <div>
                <h1 className="font-display text-base font-semibold tracking-tight">
                  Estude Marxismo — Painel Editorial
                </h1>
                <p className="text-xs text-[var(--ink-muted)]">Atlas Dialético · Acesso restrito</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3 py-1 font-mono text-xs">
              <span
                className={`h-2 w-2 rounded-full ${
                  apiStatus === 'online'
                    ? 'bg-emerald-500'
                    : apiStatus === 'offline'
                      ? 'bg-red-500'
                      : 'bg-amber-400'
                }`}
              />
              API: {apiStatus}
            </span>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-5 px-6 py-10">
          {authNotice && (
            <div
              role="status"
              className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
            >
              <strong>Autenticação necessária:</strong> {authNotice}
            </div>
          )}

          {authConfig?.mode === 'development' ? (
            <section data-testid="dev-user-switcher" className="cms-card p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-semibold">
                    Entrar no CMS (Modo Desenvolvimento)
                  </h2>
                  <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
                    Faça login com um colaborador cadastrado para acessar o painel editorial.
                  </p>
                </div>
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-amber-900">
                  DEV LOCAL
                </span>
              </div>

              {authConfig.devUsers && authConfig.devUsers.length > 0 && (
                <ul className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-pure)]">
                  {authConfig.devUsers.map((candidate) => (
                    <li
                      key={candidate.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--surface-card)]"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] font-mono text-xs font-semibold text-[var(--accent)]">
                          {getInitials(candidate.name)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[var(--ink)]">
                            {candidate.name}
                          </p>
                          <p className="truncate font-mono text-xs text-[var(--ink-muted)]">
                            {candidate.email}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--ink-secondary)]">
                          {ROLE_DISPLAY[candidate.role]}
                        </span>
                        <button
                          type="button"
                          disabled={signingInEmail !== null}
                          aria-label={`Entrar como ${candidate.name}`}
                          onClick={() => void handleDevLogin(candidate.email)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
                        >
                          <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                          {signingInEmail === candidate.email ? 'Entrando...' : 'Entrar'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleDevLogin(devLoginEmail);
                }}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  if (isPrimaryActionShortcut(e) && signingInEmail === null) {
                    e.preventDefault();
                    e.stopPropagation();
                    void handleDevLogin(devLoginEmail);
                  }
                }}
                noValidate
                className="mt-4 flex flex-wrap items-end gap-2.5"
              >
                <FormField
                  id="dev-login-email"
                  label="Ou informe outro e-mail cadastrado"
                  error={devLoginError ?? undefined}
                  className="min-w-[240px] flex-1"
                >
                  <input
                    id="dev-login-email"
                    type="email"
                    value={devLoginEmail}
                    onChange={(e) => {
                      setDevLoginEmail(e.target.value);
                      if (devLoginError) setDevLoginError(null);
                    }}
                    autoComplete="email"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-invalid={devLoginError ? 'true' : 'false'}
                    aria-describedby={buildDescribedBy('dev-login-email', {
                      hasError: Boolean(devLoginError),
                    })}
                    placeholder="colaborador@estudemarxismo.com.br"
                    className="cms-input"
                  />
                </FormField>
                <button
                  type="submit"
                  disabled={signingInEmail !== null}
                  title="Entrar com e-mail (Ctrl+Enter)"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  Entrar com e-mail
                </button>
              </form>
            </section>
          ) : (
            <section className="cms-card space-y-4 p-7 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--accent-soft)] p-2.5">
                <img src="/brand/logo-simbolo.svg" alt="" className="h-7 w-7" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-xl font-semibold">Entrar no Painel Editorial</h2>
                <p className="text-sm text-[var(--ink-muted)]">
                  Este ambiente é restrito a colaboradores autenticados do Estude Marxismo. Nenhum
                  conteúdo é exibido antes do login.
                </p>
              </div>
              <div className="pt-1">
                <a
                  href="/"
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--accent-hover)]"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  Entrar via Cloudflare Access
                </a>
              </div>
            </section>
          )}
        </main>
      </div>
    );
  }

  const { user, permissions } = session;

  const navItems: {
    id: ActiveSection;
    label: string;
    visible: boolean;
    Icon: typeof FileEdit;
  }[] = [
    { id: 'drafts', label: 'Rascunhos', visible: true, Icon: FileEdit },
    { id: 'catalog', label: 'Acervo', visible: true, Icon: BookOpen },
    { id: 'files', label: 'Arquivos', visible: true, Icon: FolderOpen },
    { id: 'review', label: 'Revisão', visible: permissions.canReview, Icon: ClipboardCheck },
    {
      id: 'webmaster',
      label: 'Webmaster',
      visible: permissions.canManageWebmaster,
      Icon: SlidersHorizontal,
    },
    { id: 'users', label: 'Equipe', visible: permissions.canManageUsers, Icon: Users },
  ];

  const visibleNav = navItems.filter((item) => item.visible);

  return (
    // Shell da app: coluna flex ocupando no mínimo a viewport (100dvh) para que o
    // AppVersionFooter permaneça colado à base do documento mesmo com conteúdo curto
    // (ex.: lista de Rascunhos vazia). O <main> usa flex: 1 0 auto para empurrar o rodapé.
    <div
      data-testid="cms-shell"
      className="flex min-h-dvh flex-col bg-[var(--bg-paper)] text-[var(--ink)]"
    >
      {/* Navegação horizontal superior — Estúdio Modular Git-Backed (Conceito 3) */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--surface-card)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex h-full min-w-0 items-center gap-5">
            <button
              type="button"
              onClick={() => {
                navigateWithEditorGuard('Rascunhos', () => {
                  closeActiveDraft();
                  setActiveSection('drafts');
                });
              }}
              className="flex shrink-0 items-center gap-2.5 rounded-lg py-1 pr-2 text-left transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] p-1.5">
                <img src="/brand/logo-simbolo.svg" alt="" className="h-5 w-5" />
              </span>
              <span className="leading-tight">
                <span className="block font-display text-sm font-semibold tracking-tight text-[var(--ink)]">
                  Estude Marxismo
                </span>
                <span className="block text-[11px] text-[var(--ink-muted)]">Atlas Dialético</span>
              </span>
            </button>

            <span
              className="hidden h-5 w-px bg-[var(--border-hairline)] md:inline-block"
              aria-hidden="true"
            />

            <nav
              aria-label="Navegação do CMS"
              className="hidden h-full items-stretch gap-1 md:flex"
            >
              {visibleNav.map(({ id, label }) => {
                const isCurrent = activeSection === id && !activeDraft;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={() => {
                      navigateWithEditorGuard(label, () => {
                        closeActiveDraft();
                        setActiveSection(id);
                      });
                    }}
                    className="cms-nav-link h-full px-3.5 text-sm font-medium"
                  >
                    {label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              title={`Status da API: ${apiStatus}`}
              className="hidden items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2.5 py-1 font-mono text-[11px] text-[var(--ink-muted)] sm:inline-flex"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  apiStatus === 'online'
                    ? 'bg-emerald-500'
                    : apiStatus === 'offline'
                      ? 'bg-red-500'
                      : 'bg-amber-400'
                }`}
              />
              {apiStatus}
            </span>

            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] py-1 pl-1.5 pr-3 text-xs">
              <span
                aria-hidden="true"
                className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--ink)] font-mono text-[10px] font-semibold text-[#FAF6EF]"
              >
                {getInitials(user.name)}
              </span>
              <span className="max-w-[140px] truncate font-medium text-[var(--ink)]">
                {user.name}
              </span>
              <span className="hidden text-[var(--ink-muted)] sm:inline">
                · {ROLE_DISPLAY[user.role]}
              </span>
            </div>

            <a
              href="https://github.com/estudemarxismo/site"
              target="_blank"
              rel="noopener noreferrer"
              title="Repositório estudemarxismo/site no GitHub"
              aria-label="Abrir repositório estudemarxismo/site no GitHub"
              className="hidden h-8 w-8 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)] sm:inline-flex"
            >
              <GitBranch className="h-4 w-4" aria-hidden="true" />
            </a>

            <button
              type="button"
              data-testid="logout-button"
              disabled={loggingOut}
              title="Sair / trocar usuário"
              aria-label="Sair do CMS"
              onClick={() =>
                navigateWithEditorGuard('Sair do CMS', () => {
                  void handleLogout();
                })
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{loggingOut ? 'Saindo...' : 'Sair'}</span>
            </button>

            <button
              type="button"
              data-testid="mobile-nav-toggle"
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Fechar menu de navegação' : 'Abrir menu de navegação'}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink)] md:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Menu className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Menu móvel colapsável */}
        {mobileMenuOpen && (
          <nav
            aria-label="Navegação móvel do CMS"
            className="border-t border-[var(--border-hairline)] bg-[var(--surface-pure)] px-4 py-2 md:hidden"
          >
            <div className="flex flex-col gap-1">
              {visibleNav.map(({ id, label, Icon }) => {
                const isCurrent = activeSection === id && !activeDraft;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={() => {
                      navigateWithEditorGuard(label, () => {
                        closeActiveDraft();
                        setActiveSection(id);
                        setMobileMenuOpen(false);
                      });
                    }}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium ${
                      isCurrent
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {label}
                  </button>
                );
              })}
              <button
                type="button"
                disabled={loggingOut}
                onClick={() =>
                  navigateWithEditorGuard('Sair do CMS', () => {
                    void handleLogout();
                  })
                }
                className="mt-1 flex items-center gap-2.5 border-t border-[var(--border-hairline)] px-3 pt-2.5 pb-2 text-left text-sm font-medium text-red-700 hover:bg-red-50"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                {loggingOut ? 'Saindo...' : 'Sair / trocar usuário'}
              </button>
            </div>
          </nav>
        )}
      </header>

      <main
        className={`mx-auto w-full flex-[1_0_auto] px-4 sm:px-6 ${
          activeDraft ? 'max-w-[1600px] py-4' : 'max-w-6xl py-7'
        }`}
      >
        {reviewTarget ? (
          <DeferredBoundary label="a revisão editorial">
            <ReviewWorkspace
              key={reviewTarget.id}
              draftId={reviewTarget.id}
              initialTitle={reviewTarget.title}
              currentUser={user}
              onClose={() => {
                setReviewTarget(null);
                void loadDrafts();
              }}
              onDraftChanged={(updated) =>
                setDrafts((prev) =>
                  prev.some((item) => item.id === updated.id)
                    ? prev.map((item) => (item.id === updated.id ? updated : item))
                    : prev,
                )
              }
            />
          </DeferredBoundary>
        ) : activeDraft ? (
          <DeferredBoundary label="o editor de conteúdo">
            <DraftEditor
              key={editorSessionKey || activeDraft.id}
              draft={activeDraft}
              currentUser={user}
              existingDrafts={drafts}
              isVirtualDraft={activeDraftIsVirtual}
              virtualOrigin={activeDraftVirtualOrigin}
              initialTab={editorInitialTab}
              onDirtyChange={setEditorDirty}
              pendingExternalLeave={
                pendingEditorLeave
                  ? {
                      label: pendingEditorLeave.label,
                      onConfirm: () => {
                        const next = pendingEditorLeave.action;
                        setPendingEditorLeave(null);
                        next();
                      },
                      onCancel: () => setPendingEditorLeave(null),
                    }
                  : null
              }
              onBack={() => {
                closeActiveDraft();
                void loadDrafts();
              }}
              onDraftUpdated={(updated) => {
                setActiveDraft(updated);
                setDrafts((prev) =>
                  prev.some((d) => d.id === updated.id)
                    ? prev.map((d) => (d.id === updated.id ? updated : d))
                    : [updated, ...prev],
                );
              }}
              onReloadDraft={handleReloadActiveDraft}
              onVirtualDraftPromoted={(created) => {
                setActiveDraftIsVirtual(false);
                setActiveDraft(created);
                setDrafts((prev) =>
                  prev.some((d) => d.id === created.id)
                    ? prev.map((d) => (d.id === created.id ? created : d))
                    : [created, ...prev],
                );
              }}
              onDraftDeleted={(deletedId) => {
                setDrafts((prev) => prev.filter((d) => d.id !== deletedId));
                closeActiveDraft();
              }}
            />
          </DeferredBoundary>
        ) : activeSection === 'users' && permissions.canManageUsers ? (
          <DeferredBoundary label="a equipe">
            <UsersView currentUser={user} />
          </DeferredBoundary>
        ) : activeSection === 'files' ? (
          <DeferredBoundary label="os arquivos">
            <FilesView currentUser={user} />
          </DeferredBoundary>
        ) : activeSection === 'catalog' ? (
          <DeferredBoundary label="o acervo publicado">
            <SiteCatalogView
              canSync={permissions.canReview}
              canArchive={permissions.canReview}
              onOpenCatalogEntry={(entry) => {
                const now = new Date().toISOString();
                const virtualKey = `virtual:${entry.type}:${entry.slug}`;
                setActiveDraftIsVirtual(true);
                setActiveDraftVirtualOrigin('catalog');
                setEditorSessionKey(virtualKey);
                setEditorInitialTab('editor');
                setActiveDraft({
                  id: virtualKey,
                  targetType: entry.type,
                  slug: entry.slug,
                  title: entry.title,
                  payload: { ...entry.data },
                  bodyMdx: entry.bodyMdx,
                  status: 'draft',
                  authorId: user.id,
                  authorName: user.name,
                  reviewerId: null,
                  prNumber: null,
                  prUrl: null,
                  createdAt: now,
                  updatedAt: now,
                });
              }}
              onDraftCreated={(created) => {
                setDrafts((prev) =>
                  prev.some((d) => d.id === created.id)
                    ? prev.map((d) => (d.id === created.id ? created : d))
                    : [created, ...prev],
                );
                openPersistedDraft(created, 'editor');
              }}
            />
          </DeferredBoundary>
        ) : activeSection === 'webmaster' && permissions.canManageWebmaster ? (
          <section className="cms-card space-y-5 p-6">
            <div className="border-b border-[var(--border-hairline)] pb-4">
              <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">
                Estrutura do Portal
              </p>
              <h2 className="mt-1 font-display text-2xl font-semibold">Área do Webmaster</h2>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                Módulos estruturais planejados para a Fase 3: gestão visual do cabeçalho, rodapé,
                menus de navegação, categorias e FAQ.
              </p>
            </div>
            {/* Issue #30 — toggle de modo manutenção do portal (estado real + confirmação). */}
            <WebmasterMaintenancePanel canManage={permissions.canManageWebmaster} />
            {/* Issue #12 — editor de Cabeçalho/Menus (navigation.ts + preview + PR). */}
            <DeferredBoundary label="o editor de cabeçalho">
              <WebmasterNavigationPanel canManage={permissions.canManageWebmaster} />
            </DeferredBoundary>
            {/* Issue #13 — editor de Rodapé (footer.ts + preview + PR). */}
            <DeferredBoundary label="o editor de rodapé">
              <WebmasterFooterPanel canManage={permissions.canManageWebmaster} />
            </DeferredBoundary>
            {/* Issue #14 — editor de Categorias do Atlas (category-meta.ts + preview + PR). */}
            <DeferredBoundary label="o editor de categorias">
              <WebmasterCategoriesPanel canManage={permissions.canManageWebmaster} />
            </DeferredBoundary>
            {/* Issue #14 — editor de FAQ (faq.ts + preview + PR). */}
            <DeferredBoundary label="o editor de FAQ">
              <WebmasterFaqPanel canManage={permissions.canManageWebmaster} />
            </DeferredBoundary>
            <ul className="grid gap-3 sm:grid-cols-2">
              {WEBMASTER_AREAS.map((area) => (
                <li
                  key={area}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-4 py-3.5"
                >
                  <span className="text-sm font-medium text-[var(--ink)]">
                    {WEBMASTER_LABELS[area]}
                  </span>
                  <span className="rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
                    {area}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <div className="space-y-5">
            {/* Cabeçalho de página limpo */}
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-semibold tracking-tight text-[var(--ink)]">
                  {activeSection === 'review' ? 'Fila de Revisão' : 'Meus Rascunhos'}
                </h2>
                <p className="mt-1 text-sm text-[var(--ink-muted)]">
                  {activeSection === 'review'
                    ? 'Conteúdos enviados por escritores aguardando revisão editorial e abertura de PR.'
                    : 'Rascunhos salvos no estúdio antes de seguir para revisão e publicação no GitHub.'}
                </p>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => handleCreateNewDraft()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-hover)]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Novo Conteúdo
                </button>
              </div>
            </div>

            {/* Barra de filtros unificada com landmark <search> */}
            <FilterBar
              ariaLabel="Filtrar rascunhos"
              totalCount={scopedDrafts.length}
              filteredCount={visibleDrafts.length}
              itemSingular="rascunho"
              itemPlural="rascunhos"
              statusSuffix={
                activeSection !== 'review' &&
                statusFilter === 'all' &&
                archivedDraftsCount > 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-[var(--ink-muted)]">
                    <span aria-hidden="true">·</span>
                    <span>
                      {archivedDraftsCount}{' '}
                      {archivedDraftsCount === 1 ? 'arquivado oculto' : 'arquivados ocultos'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setStatusFilter('archived')}
                      className="font-medium text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-2 hover:decoration-[var(--accent)]"
                    >
                      Ver arquivados
                    </button>
                  </span>
                ) : undefined
              }
              hasActiveFilters={
                Boolean(searchQuery.trim()) ||
                typeFilter !== 'all' ||
                categoryFilter !== 'all' ||
                statusFilter !== 'all'
              }
              onClearFilters={() => {
                setSearchQuery('');
                setTypeFilter('all');
                setCategoryFilter('all');
                setStatusFilter('all');
              }}
              className="cms-card p-4"
              gridClassName="grid gap-3 md:grid-cols-4"
            >
              <div>
                <label htmlFor="filter-search" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                  Buscar
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    id="filter-search"
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="Título ou slug..."
                    className="cms-input pl-9"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="filter-type" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                  Tipo
                </label>
                <select
                  id="filter-type"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="cms-input"
                >
                  <option value="all">Todos os tipos</option>
                  {CONTENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {CONTENT_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="filter-category" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                  Categoria
                </label>
                <select
                  id="filter-category"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="cms-input"
                >
                  <option value="all">Todas as categorias</option>
                  {(Object.keys(CATEGORY_META) as CategoryId[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_META[cat].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="filter-status" className="mb-1 block text-xs font-medium text-[var(--ink-secondary)]">
                  Status editorial
                </label>
                <select
                  id="filter-status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="cms-input"
                >
                  <option value="all">Todos os ativos</option>
                  {EDITORIAL_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {STATUS_LABELS[st]}
                    </option>
                  ))}
                  {activeSection === 'drafts' && (
                    <option value="deleted">Excluídos (Lixeira)</option>
                  )}
                </select>
              </div>
            </FilterBar>

            {dashboardError && (
              <p
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                {dashboardError}
              </p>
            )}

            {/* UX 17/12 — feedback do "Publicar via PR": enquanto o POST único
                (npm ci + astro check, 30–90s) roda, mostra spinner + barra
                indeterminada + contador no lugar do banner de resultado (que só
                existe depois de resolver). Mesma área do erro/sucesso. */}
            {publishingDraftId && (
              <PublishProgressBanner
                draftTitle={drafts.find((d) => d.id === publishingDraftId)?.title}
              />
            )}

            {!publishingDraftId && publishAttempt && (
              <PublishFeedbackBanner
                feedback={
                  publishAttempt.tone === 'success'
                    ? {
                        tone: 'success',
                        prNumber: publishAttempt.prNumber,
                        prUrl: publishAttempt.prUrl,
                      }
                    : {
                        tone: 'error',
                        message: publishAttempt.message,
                        details: publishAttempt.details,
                      }
                }
                retrying={publishingDraftId === publishAttempt.draft.id}
                onRetry={() => void handleListPublishViaPr(publishAttempt.draft)}
                onDismiss={() => setPublishAttempt(null)}
              />
            )}

            {/* Lista editorial limpa */}
            <div className="cms-card overflow-hidden">
              {loadingDrafts ? (
                <p className="p-6 text-sm text-[var(--ink-muted)]">Carregando rascunhos...</p>
              ) : visibleDrafts.length === 0 ? (
                <div className="p-10 text-center">
                  <p className="text-sm font-medium text-[var(--ink)]">
                    Nenhum rascunho encontrado para os filtros atuais.
                  </p>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    Crie um novo conteúdo acima ou abra uma cópia a partir do Acervo publicado.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-[var(--border-hairline)]">
                  {visibleDrafts.map((d) => {
                    const catKey = d.payload.categoria_principal as CategoryId | undefined;
                    const catMeta = catKey ? CATEGORY_META[catKey] : undefined;
                    const workAuthors = formatAuthorsList(parseAuthorsFromPayload(d.payload));
                    const actions = getAvailableDraftActions(user, d);
                    // Edição bloqueada em `pr_open`/`published` (o backend recusa o PATCH);
                    // publicar via PR só é oferecido em `in_review`/`pr_open` (revisor/webmaster).
                    const canEditRow = canEditDraftContent(user, d);
                    const canPublishRow = canPublishDraftViaPr(user, d);
                    const readOnlyNotice = readOnlyStatusNotice(d.status);
                    // Issue #15 — a tela de Revisão atende rascunhos que já saíram do
                    // estúdio (em revisão, com ajustes pedidos ou com PR aberto).
                    const canReviewRow =
                      permissions.canReview &&
                      !d.deletedAt &&
                      (d.status === 'in_review' ||
                        d.status === 'changes_requested' ||
                        d.status === 'pr_open');
                    const prInfo = describePrStatus(d);
                    const hasPrIntel = Boolean(d.prUrl || d.prNumber || d.prStatus);
                    const isBusy = busyDraftId === d.id;
                    const isPublishingRow = publishingDraftId === d.id;
                    const isConfirmingDelete = confirmDeleteId === d.id;
                    const isRejecting = rejectingDraftId === d.id;

                    return (
                      <li
                        key={d.id}
                        data-testid={`draft-row-${d.id}`}
                        className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-[var(--surface-card)]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {d.deletedAt ? (
                                <span className="font-display text-base font-semibold text-[var(--ink-muted)] line-through">
                                  {d.title}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    openPersistedDraft(d, 'editor');
                                  }}
                                  className="text-left font-display text-base font-semibold text-[var(--ink)] transition-colors hover:text-[var(--accent)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                                >
                                  {d.title}
                                </button>
                              )}
                              {d.deletedAt ? (
                                <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-medium text-red-800">
                                  Excluído (Lixeira)
                                </span>
                              ) : (
                                <span
                                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${STATUS_BADGE_STYLES[d.status]}`}
                                >
                                  {STATUS_LABELS[d.status]}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                              {workAuthors && (
                                <>
                                  <span className="font-medium text-[var(--ink-secondary)]">
                                    {workAuthors}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                </>
                              )}
                              <span className="font-mono">
                                {d.targetType}/{d.slug}
                              </span>
                              {catMeta && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1.5">
                                    <span
                                      className="h-2 w-2 rounded-full"
                                      style={{ backgroundColor: catMeta.color }}
                                    />
                                    {catMeta.label}
                                  </span>
                                </>
                              )}
                            </div>

                            <div
                              data-testid={`draft-meta-${d.id}`}
                              className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--ink-muted)]"
                            >
                              <span>
                                <strong className="font-medium text-[var(--ink-secondary)]">
                                  Criado por:
                                </strong>{' '}
                                {d.authorName ?? '—'} em {formatListDate(d.createdAt)}
                              </span>
                              <span>
                                <strong className="font-medium text-[var(--ink-secondary)]">
                                  Última edição:
                                </strong>{' '}
                                {d.lastEditorName
                                  ? `${d.lastEditorName} (${formatListDate(d.lastEditedAt)})`
                                  : '—'}
                              </span>
                              <span>
                                <strong className="font-medium text-[var(--ink-secondary)]">
                                  Última revisão:
                                </strong>{' '}
                                {d.reviewerName
                                  ? `${d.reviewerName} (${formatListDate(d.lastReviewedAt)})`
                                  : '—'}
                              </span>
                            </div>

                            {!d.deletedAt && hasPrIntel && (
                              <p
                                data-testid={`draft-pr-status-${d.id}`}
                                className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-sky-800"
                              >
                                <GitPullRequest className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span className="font-medium">{prInfo.description}</span>
                                {d.prUrl && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <a
                                      href={d.prUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      data-testid={`draft-pr-link-${d.id}`}
                                      aria-label={
                                        d.prNumber
                                          ? `Abrir Pull Request #${d.prNumber} no GitHub (nova aba)`
                                          : 'Abrir Pull Request no GitHub (nova aba)'
                                      }
                                      className="font-semibold underline decoration-sky-600/40 underline-offset-2 hover:decoration-sky-600"
                                    >
                                      Ver no GitHub
                                    </a>
                                  </>
                                )}
                              </p>
                            )}

                            {!d.deletedAt && readOnlyNotice && (
                              <p
                                data-testid={`draft-readonly-${d.id}`}
                                className="mt-2 flex items-start gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-2.5 py-1.5 text-[11px] text-[var(--ink-secondary)]"
                              >
                                <GitPullRequest className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>{readOnlyNotice}</span>
                              </p>
                            )}

                            {d.status === 'changes_requested' && (
                              <div
                                data-testid={`draft-review-reason-${d.id}`}
                                className="mt-2.5 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs text-rose-950"
                              >
                                <MessageSquareWarning
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-700"
                                  aria-hidden="true"
                                />
                                <div className="min-w-0">
                                  <p className="font-semibold text-rose-900">
                                    Ajustes solicitados
                                    {d.latestReviewComment?.authorName
                                      ? ` por ${d.latestReviewComment.authorName}`
                                      : ''}
                                  </p>
                                  <p className="mt-0.5 whitespace-pre-wrap text-rose-900/90">
                                    {d.latestReviewComment?.body ??
                                      'Devolvido pela revisão para ajustes. Abra o editor para corrigir e reenviar.'}
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>

                          <div
                            className="flex flex-wrap items-center gap-1.5"
                            role="group"
                            aria-busy={isPublishingRow}
                            aria-label={`Ações para ${d.title}`}
                          >
                            {isConfirmingDelete ? (
                              <InlineConfirm
                                message="Excluir?"
                                disabled={isBusy}
                                onConfirm={() => void handleListDeleteDraft(d)}
                                onCancel={() => setConfirmDeleteId(null)}
                              />
                            ) : d.deletedAt ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  title="Histórico de criação, edição e revisão"
                                  aria-label={`Ver histórico de ${d.title}`}
                                  onClick={() => setHistoryTarget({ id: d.id, title: d.title })}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-50"
                                >
                                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                {actions.canRestoreDeleted && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    title="Restaurar da lixeira"
                                    aria-label={`Restaurar ${d.title} da lixeira`}
                                    onClick={() => void handleListRestoreDeletedDraft(d)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 transition-colors hover:bg-emerald-100 disabled:opacity-50"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                    Restaurar
                                  </button>
                                )}
                              </>
                            ) : (
                              <>
                                {canReviewRow && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    data-testid={`review-open-${d.id}`}
                                    title="Revisar: prévia, comparação, checklist e comentários"
                                    aria-label={`Revisar ${d.title}`}
                                    onClick={() => {
                                      setConfirmDeleteId(null);
                                      setRejectingDraftId(null);
                                      setRejectReason('');
                                      setReviewTarget({ id: d.id, title: d.title });
                                    }}
                                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 text-xs font-semibold text-[var(--accent)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
                                  >
                                    <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>Revisar</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  title="Histórico de criação, edição e revisão"
                                  aria-label={`Ver histórico de ${d.title}`}
                                  onClick={() => setHistoryTarget({ id: d.id, title: d.title })}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-50"
                                >
                                  <History className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                {canEditRow ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    title="Editar"
                                    aria-label={`Editar ${d.title}`}
                                    onClick={() => {
                                      openPersistedDraft(d, 'editor');
                                    }}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-50"
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    title="Visualizar (somente leitura)"
                                    aria-label={`Visualizar ${d.title}`}
                                    onClick={() => {
                                      openPersistedDraft(d, 'editor');
                                    }}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--ink)] disabled:opacity-50"
                                  >
                                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                )}

                                {actions.canSubmitForReview && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    title="Enviar para revisão"
                                    aria-label={`Enviar ${d.title} para revisão`}
                                    onClick={() =>
                                      void handleListStatusAction(
                                        d,
                                        'in_review',
                                        `"${d.title}" enviado para revisão.`,
                                      )
                                    }
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] disabled:opacity-50"
                                  >
                                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                )}

                                {canPublishRow && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    data-testid={`publish-pr-${d.id}`}
                                    title={
                                      d.status === 'pr_open'
                                        ? 'Atualizar o Pull Request existente no GitHub'
                                        : 'Publicar via PR (abre Pull Request no GitHub)'
                                    }
                                    aria-label={`${publishActionLabel(d.status)} ${d.title}`}
                                    onClick={() => void handleListPublishViaPr(d)}
                                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 text-xs font-semibold text-sky-900 transition-colors hover:border-sky-400 hover:bg-sky-100 disabled:opacity-50"
                                  >
                                    <GitPullRequest
                                      className={`h-3.5 w-3.5 ${isPublishingRow ? 'animate-pulse motion-reduce:animate-none' : ''}`}
                                      aria-hidden="true"
                                    />
                                    <span>{isPublishingRow ? 'Publicando…' : publishActionLabel(d.status)}</span>
                                  </button>
                                )}

                                {actions.canRequestChanges && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    title="Recusar / Solicitar ajustes"
                                    aria-label={`Recusar ${d.title}`}
                                    aria-expanded={isRejecting}
                                    onClick={() => {
                                      setConfirmDeleteId(null);
                                      if (isRejecting) {
                                        setRejectingDraftId(null);
                                        setRejectReason('');
                                      } else {
                                        setRejectingDraftId(d.id);
                                        setRejectReason('');
                                      }
                                    }}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/70 text-rose-800 transition-colors hover:border-rose-400 hover:bg-rose-100 disabled:opacity-50"
                                  >
                                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                )}

                                {actions.canArchive && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    title="Arquivar"
                                    aria-label={`Arquivar ${d.title}`}
                                    onClick={() =>
                                      void handleListStatusAction(
                                        d,
                                        'archived',
                                        `"${d.title}" arquivado. Use o filtro "Arquivado" para restaurar.`,
                                      )
                                    }
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)] transition-colors hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900 disabled:opacity-50"
                                  >
                                    <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                )}

                                {actions.canRestore && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    title="Restaurar rascunho"
                                    aria-label={`Restaurar ${d.title}`}
                                    onClick={() =>
                                      void handleListStatusAction(
                                        d,
                                        'draft',
                                        `"${d.title}" restaurado para rascunho.`,
                                      )
                                    }
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)] transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 disabled:opacity-50"
                                  >
                                    <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                )}

                                {actions.canDelete && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    title="Excluir"
                                    aria-label={`Excluir ${d.title}`}
                                    onClick={() => {
                                      setRejectingDraftId(null);
                                      setConfirmDeleteId(d.id);
                                    }}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-muted)] transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>

                        {isRejecting && actions.canRequestChanges && (
                          <RejectReasonPanel
                            id={`list-reject-reason-${d.id}`}
                            testId={`list-reject-panel-${d.id}`}
                            compact
                            disabled={isBusy}
                            value={rejectReason}
                            onChange={setRejectReason}
                            onCancel={() => {
                              setRejectingDraftId(null);
                              setRejectReason('');
                            }}
                            onConfirm={() =>
                              void handleListStatusAction(
                                d,
                                'changes_requested',
                                `"${d.title}" devolvido ao escritor com status "Ajustes solicitados".`,
                                rejectReason,
                              )
                            }
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {!loadingDrafts && draftsHasMore && (
                <div
                  data-testid="drafts-pagination"
                  className="flex flex-col items-center gap-1.5 border-t border-[var(--border-hairline)] px-5 py-3.5"
                >
                  <button
                    type="button"
                    data-testid="load-more-drafts"
                    disabled={loadingMoreDrafts}
                    aria-label="Carregar mais rascunhos"
                    onClick={() => void loadMoreDrafts()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-4 py-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
                  >
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    {loadingMoreDrafts ? 'Carregando...' : 'Carregar mais rascunhos'}
                  </button>
                  <p className="text-[11px] text-[var(--ink-muted)]" aria-live="polite">
                    Exibindo {drafts.length} {drafts.length === 1 ? 'rascunho' : 'rascunhos'} · há
                    mais itens neste acervo
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      <AppVersionFooter />

      {historyTarget && (
        <DeferredBoundary label="o histórico editorial" fallbackClassName="fixed inset-0 z-50 items-center justify-center bg-black/35">
          <DraftHistoryTimeline
            draftId={historyTarget.id}
            draftTitle={historyTarget.title}
            onClose={() => setHistoryTarget(null)}
          />
        </DeferredBoundary>
      )}
    </div>
  );
}

export function App() {
  return (
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
}
