import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  ClipboardCheck,
  Eye,
  GitPullRequest,
  History,
  MessageSquareWarning,
  Pencil,
  RotateCcw,
  Search,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  CATEGORY_META,
  CONTENT_TYPES,
  EDITORIAL_STATUSES,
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
import { AppSidebar, type SidebarNavEntry } from './components/shell/AppSidebar.js';
import { AppTopbar } from './components/shell/AppTopbar.js';
import { IconActionButton } from './components/ui/IconActionButton.js';
import {
  FilterBar,
  InlineConfirm,
  RejectReasonPanel,
} from './components/forms/index.js';
import { ToastProvider, useToast } from './components/ToastProvider.js';
import { WebmasterTabs } from './components/WebmasterTabs.js';
import { useWebmasterDeepLink } from './components/useWebmasterDeepLink.js';
import { PublishFeedbackBanner, PublishProgressBanner } from './components/SiteCatalogFeedback.js';
import { ApiError, DRAFTS_PAGE_SIZE, cmsApi, describePublishError, onAuthFailure, resolvePublishExpectedVersion, type DashboardSummaryResponse, type DraftListItem } from './lib/api.js';
import { useFocusTrap } from './lib/focus-trap.js';
import { readSidebarCollapsed, writeSidebarCollapsed } from './lib/shell-preferences.js';
import {
  STATUS_BADGE_STYLES,
  STATUS_LABELS,
  canEditDraftContent,
  canPublishDraftViaPr,
  describePrStatus,
  publishActionLabel,
  readOnlyStatusNotice,
} from './lib/editorial-status.js';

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
// Issue #15 — tela de Revisão Editorial (abas + thread + aprovação). Fica no
// chunk sob demanda, como os demais workspaces pesados.
const ReviewWorkspace = lazy(() =>
  import('./components/review/ReviewWorkspace.js').then((m) => ({
    default: m.ReviewWorkspace,
  })),
);
// Issue #198 — Home (dashboard) e toggle de manutenção da sidebar ficam fora do
// chunk inicial (orçamento de bundle: check:bundle 460 kB brutos / 140 kB gzip).
const DashboardHome = lazy(() =>
  import('./components/dashboard/DashboardHome.js').then((m) => ({ default: m.DashboardHome })),
);
const SidebarMaintenanceToggle = lazy(() =>
  import('./components/shell/SidebarMaintenanceToggle.js').then((m) => ({
    default: m.SidebarMaintenanceToggle,
  })),
);
// Tela de login (tela 11) fora do chunk inicial: só usuários sem sessão a baixam.
const LoginScreen = lazy(() =>
  import('./components/LoginScreen.js').then((m) => ({ default: m.LoginScreen })),
);

type ActiveSection = 'home' | 'drafts' | 'catalog' | 'files' | 'review' | 'webmaster' | 'users';

/** Títulos de seção exibidos na trilha da topbar (UX `redesign-shell-dashboard.md` §4). */
const SECTION_TITLES: Record<ActiveSection, string> = {
  home: 'Início',
  drafts: 'Meus Rascunhos',
  catalog: 'Acervo Publicado',
  files: 'Arquivos e Mídia',
  review: 'Fila de Revisão',
  webmaster: 'Área do Webmaster',
  users: 'Equipe e Permissões',
};

/** `true` quando o alvo do evento é campo editável (input/textarea/contenteditable). */
function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable === true;
}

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

// Issue #15 — os mapas de rótulo/cor do status editorial saíram para
// `lib/editorial-status.ts` (fonte única usada pela listagem e pela revisão).

const ROLE_DISPLAY: Record<UserRole, string> = {
  escritor: 'Escritor',
  revisor: 'Editor',
  webmaster: 'Webmaster',
};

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
  const [activeSection, setActiveSection] = useState<ActiveSection>('home');
  // Issue #198 — shell com sidebar colapsável (256 ↔ 64px) + drawer móvel.
  const [sidebarPref, setSidebarPref] = useState<boolean>(() => readSidebarCollapsed());
  const [editorSidebarOverride, setEditorSidebarOverride] = useState<boolean | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [topbarSearch, setTopbarSearch] = useState('');
  const [catalogSearchRequest, setCatalogSearchRequest] = useState<{
    term: string;
    id: number;
  } | null>(null);
  // Resumo da Home (`GET /api/dashboard/summary`) — badges da sidebar + KPIs.
  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [summaryPhase, setSummaryPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [summaryError, setSummaryError] = useState<string | null>(null);
  // D2 — `?wm=maintenance` abre Webmaster em `header` e foca o toggle da sidebar.
  const [maintenanceFocusTick, setMaintenanceFocusTick] = useState(0);
  const [wmMaintenanceAnnounce, setWmMaintenanceAnnounce] = useState(false);
  const maintenanceRegionRef = useRef<HTMLDivElement | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  // Issue #153 — título da Área do Webmaster recebe o foco ao ENTRAR na seção.
  const webmasterTitleRef = useRef<HTMLHeadingElement | null>(null);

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
  // Issue #153/#198 — abrir a Área do Webmaster (deep-link `?wm=`); callback estável
  // para o hook. `maintenance` (D2) liga o anúncio e agenda o foco no toggle da sidebar.
  const openWebmasterSection = useCallback((options?: { maintenance?: boolean }) => {
    setActiveSection('webmaster');
    if (options?.maintenance) {
      setWmMaintenanceAnnounce(true);
      setMaintenanceFocusTick((tick) => tick + 1);
    }
  }, []);

  /** Colapsa/expande a sidebar: em editor, override local; fora, persiste a preferência. */
  const toggleSidebar = useCallback(() => {
    if (activeDraft) {
      setEditorSidebarOverride((prev) => !(prev ?? true));
      return;
    }
    setSidebarPref((prev) => {
      const next = !prev;
      writeSidebarCollapsed(next);
      return next;
    });
  }, [activeDraft]);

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
    // R3 — fechar o editor restaura o estado salvo da sidebar (sem sobrescrever a pref).
    setEditorSidebarOverride(null);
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
      setActiveSection('home');
      setStatusFilter('all');
      setDrawerOpen(false);
      setDevLoginError(null);
      setSummary(null);
      setSummaryPhase('loading');
      setSummaryError(null);
      setTopbarSearch('');
      setCatalogSearchRequest(null);
      setWmMaintenanceAnnounce(false);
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

  // Issue #153 — deep-link `?wm=<slug>` (gate RBAC antes do parse) e foco no `<h2>` ao
  // entrar na Área do Webmaster; os efeitos vivem em `useWebmasterDeepLink`.
  useWebmasterDeepLink({
    sessionChecked,
    session,
    activeSection,
    titleRef: webmasterTitleRef,
    onOpenWebmaster: openWebmasterSection,
    skipTitleFocus: maintenanceFocusTick > 0,
  });

  // Issue #198 — foco no toggle de manutenção da sidebar no deep-link ?wm=maintenance (D2).
  useEffect(() => {
    if (maintenanceFocusTick === 0 || activeSection !== 'webmaster') return;
    maintenanceRegionRef.current?.focus();
  }, [maintenanceFocusTick, activeSection]);

  // Resumo da Home: uma leitura por sessão + retry manual no banner de erro (B3).
  const sessionUserId = session?.user.id ?? null;
  const loadSummary = useCallback(async () => {
    setSummaryPhase('loading');
    setSummaryError(null);
    try {
      const data = await cmsApi.getDashboardSummary();
      if (!data || typeof data !== 'object' || !data.kpis || !data.sidebarBadges) {
        throw new ApiError(
          500,
          'DASHBOARD_SUMMARY_FAILED',
          'Não foi possível carregar o resumo do painel. Tente novamente.',
        );
      }
      setSummary(data);
      setSummaryPhase('ready');
    } catch (err) {
      setSummary(null);
      setSummaryError(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível carregar os dados agora. Verifique sua conexão e tente novamente.',
      );
      setSummaryPhase('error');
    }
  }, []);

  useEffect(() => {
    if (!sessionUserId) return;
    void loadSummary();
  }, [sessionUserId, loadSummary]);

  // Drawer móvel (B6): foco preso (`useFocusTrap`) e `Esc` fecha SÓ o drawer.
  useFocusTrap(drawerRef, drawerOpen);
  useEffect(() => {
    if (!drawerOpen) return;
    const handleDrawerEsc = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      // Hierarquia do `Esc`: InlineConfirm/RejectReason (nível 4) antes do drawer (5b).
      if (drawerRef.current?.querySelector('[role="alertdialog"]')) return;
      event.preventDefault();
      setDrawerOpen(false);
    };
    document.addEventListener('keydown', handleDrawerEsc);
    return () => document.removeEventListener('keydown', handleDrawerEsc);
  }, [drawerOpen]);

  // D1 — `Ctrl+B` colapsa a sidebar só fora de campo editável; `Ctrl+\` é global.
  useEffect(() => {
    if (!session) return;
    const handleShellShortcut = (event: KeyboardEvent) => {
      if (event.isComposing || event.altKey || (!event.ctrlKey && !event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === 'b') {
        if (isEditableTarget(event.target)) return;
        event.preventDefault();
        toggleSidebar();
      } else if (key === '\\') {
        event.preventDefault();
        toggleSidebar();
      }
    };
    document.addEventListener('keydown', handleShellShortcut);
    return () => document.removeEventListener('keydown', handleShellShortcut);
  }, [session, toggleSidebar]);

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
    setDrawerOpen(false);
    if (activeDraft && editorDirty) {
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
      setActiveSection('home');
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

  function handleCreateNewDraft(kind?: 'textos' | 'analises') {
    if (!session) return;
    setDashboardError(null);
    setReviewTarget(null);
    setDrawerOpen(false);
    const now = new Date().toISOString();
    const suffix = Date.now().toString(36);
    const slug = `novo-conteudo-${suffix}`;
    const virtualKey = `virtual:new:${suffix}`;
    const targetType: ContentType = kind === 'analises' ? 'analises' : 'textos';

    setActiveDraftIsVirtual(true);
    setActiveDraftVirtualOrigin('new');
    setEditorSessionKey(virtualKey);
    setEditorInitialTab('editor');
    setActiveDraft({
      id: virtualKey,
      targetType,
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
        ...(targetType === 'analises' ? { tipo: 'ensaio' } : {}),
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

  /** Abre um rascunho pelo id (linhas da Home e ação `Corrigir` da fila). */
  function handleOpenDraftById(draftId: string) {
    void cmsApi
      .getDraft(draftId)
      .then(({ draft }) => {
        setReviewTarget(null);
        setActiveDraftIsVirtual(false);
        setEditorSessionKey(draft.id);
        setEditorInitialTab('editor');
        setActiveDraft(draft);
      })
      .catch((err: unknown) => {
        notify({
          message: err instanceof Error ? err.message : 'Falha ao abrir o rascunho.',
          tone: 'error',
        });
      });
  }

  /** Navegação pelo shell (sidebar, topbar, atalhos da Home) com a guarda de alterações. */
  function navigateSection(id: string, label: string) {
    navigateWithEditorGuard(label, () => {
      closeActiveDraft();
      setReviewTarget(null);
      setActiveSection(id as ActiveSection);
      setDrawerOpen(false);
    });
  }

  /** `Enter` na busca da topbar: filtra Rascunhos/Acervo ou redireciona (P2/U5). */
  function handleTopbarSearchSubmit() {
    const term = topbarSearch.trim();
    if (!term) return;
    navigateWithEditorGuard('Buscar', () => {
      closeActiveDraft();
      setReviewTarget(null);
      setSearchQuery(term);
      if (activeSection === 'catalog') {
        setCatalogSearchRequest({ term, id: Date.now() });
      } else if (activeSection !== 'drafts') {
        setActiveSection('drafts');
      }
      setDrawerOpen(false);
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
      <Suspense
        fallback={
          <div
            data-testid="cms-auth-checking"
            className="flex min-h-screen items-center justify-center bg-[var(--bg-paper)] px-6 text-[var(--ink)]"
          >
            <p role="status" className="text-xs text-[var(--ink-muted)]">
              Verificando sessão...
            </p>
          </div>
        }
      >
        <LoginScreen
          apiStatus={apiStatus}
          authNotice={authNotice}
          authConfig={authConfig}
          devLoginEmail={devLoginEmail}
          devLoginError={devLoginError}
          signingInEmail={signingInEmail}
          onDevLoginEmailChange={(value) => {
            setDevLoginEmail(value);
            if (devLoginError) setDevLoginError(null);
          }}
          onDevLogin={(email) => void handleDevLogin(email)}
        />
      </Suspense>
    );
  }

    const { user, permissions } = session;
  // Issue #198 / R3 — em editor a sidebar auto-colapsa para 64px sem sobrescrever a
  // preferência salva; ao fechar o editor o estado salvo é restaurado.
  const sidebarCollapsed = activeDraft ? (editorSidebarOverride ?? true) : sidebarPref;
  const sidebarEntries: SidebarNavEntry[] = [
    { id: 'home', label: 'Início', group: 'CONTEÚDO' },
    {
      id: 'drafts',
      label: 'Rascunhos',
      group: 'CONTEÚDO',
      badge: summary?.sidebarBadges.drafts ?? null,
    },
    { id: 'catalog', label: 'Acervo', group: 'CONTEÚDO' },
    { id: 'files', label: 'Arquivos', group: 'CONTEÚDO' },
  ];
  if (permissions.canReview) {
    sidebarEntries.push({
      id: 'review',
      label: 'Revisão',
      group: 'PUBLICAÇÃO',
      badge: summary?.sidebarBadges.review ?? null,
    });
  }
  if (permissions.canManageWebmaster) {
    sidebarEntries.push({ id: 'webmaster', label: 'Webmaster', group: 'SITE' });
  }
  if (permissions.canManageUsers) {
    sidebarEntries.push({ id: 'users', label: 'Equipe', group: 'ADMINISTRAÇÃO' });
  }

  const handleLogoutGuarded = () =>
    navigateWithEditorGuard('Sair do CMS', () => {
      void handleLogout();
    });

  const sidebarProps = {
    onToggleCollapsed: toggleSidebar,
    entries: sidebarEntries,
    activeSection,
    isEditorOpen: Boolean(activeDraft),
    badgesLoading: summaryPhase === 'loading',
    user,
    apiStatus,
    loggingOut,
    onNavigate: navigateSection,
    onLogout: handleLogoutGuarded,
  };

  const renderMaintenanceSlot = (compact: boolean) =>
    permissions.canManageWebmaster ? (
      <Suspense fallback={<div aria-busy="true" className="h-10" />}>
        <SidebarMaintenanceToggle canManage collapsed={compact} />
      </Suspense>
    ) : undefined;

  return (
    // Issue #198 — shell em duas colunas: sidebar fixa (256/64px) + coluna
    // topbar/main. A linha única do root (`flex min-h-dvh`) mantém a sidebar com
    // altura total e o `<main flex-[1_0_auto]>` ocupa o restante da coluna direita.
    <div data-testid="cms-shell" className="flex min-h-dvh bg-[var(--bg-paper)] text-[var(--ink)]">
      <a
        href="#cms-main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-[var(--accent)] focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-[var(--on-accent)]"
      >
        Pular para o conteúdo principal
      </a>

      <aside
        id="cms-sidebar"
        data-testid="app-sidebar"
        data-collapsed={sidebarCollapsed ? 'true' : 'false'}
        aria-label="Navegação principal"
        className={`sticky top-0 hidden h-dvh shrink-0 border-r border-[var(--border-hairline)] bg-[var(--surface-card)] md:block ${
          sidebarCollapsed ? 'w-16' : 'w-64'
        }`}
      >
        <AppSidebar
          {...sidebarProps}
          collapsed={sidebarCollapsed}
          maintenanceSlot={renderMaintenanceSlot(sidebarCollapsed)}
          maintenanceRef={maintenanceRegionRef}
        />
      </aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-40 md:hidden" data-testid="sidebar-drawer-layer">
          <div
            data-testid="sidebar-drawer-overlay"
            aria-hidden="true"
            className="absolute inset-0 bg-black/40"
            onClick={() => setDrawerOpen(false)}
          />
          <div
            ref={drawerRef}
            id="cms-sidebar-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Menu de navegação"
            tabIndex={-1}
            data-testid="sidebar-drawer"
            className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-[var(--surface-card)] shadow-[var(--shadow-popover)]"
          >
            <AppSidebar
              {...sidebarProps}
              collapsed={false}
              drawer
              onCloseDrawer={() => setDrawerOpen(false)}
              maintenanceSlot={renderMaintenanceSlot(false)}
            />
          </div>
        </div>
      )}

      <div className="flex min-h-dvh min-w-0 flex-1 flex-col" inert={drawerOpen ? true : undefined}>
        <AppTopbar
          sectionTitle={
            activeDraft
              ? 'Editor'
              : reviewTarget
                ? `Revisão — ${reviewTarget.title}`
                : SECTION_TITLES[activeSection]
          }
          isHome={activeSection === 'home' && !activeDraft && !reviewTarget}
          onGoHome={() => navigateSection('home', 'Início')}
          searchValue={topbarSearch}
          onSearchChange={setTopbarSearch}
          onSearchSubmit={handleTopbarSearchSubmit}
          onNewContent={() => handleCreateNewDraft()}
          onOpenDrawer={() => setDrawerOpen((prev) => !prev)}
          drawerOpen={drawerOpen}
        />

        <p role="status" aria-live="polite" data-testid="wm-maintenance-announcement" className="sr-only">
          {wmMaintenanceAnnounce ? 'Modo manutenção: controle movido para a barra lateral.' : ''}
        </p>

        <main
          id="cms-main"
          tabIndex={-1}
          className={`mx-auto w-full flex-[1_0_auto] scroll-mt-20 px-4 outline-none sm:px-6 lg:px-8 ${
            activeDraft ? 'max-w-[1600px] py-4' : 'max-w-[1400px] py-7'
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
        ) : activeSection === 'home' ? (
          <DeferredBoundary label="o início">
            <DashboardHome
              user={user}
              summary={summary}
              phase={summaryPhase}
              errorMessage={summaryError}
              onRetry={() => void loadSummary()}
              onOpenDraft={handleOpenDraftById}
              onOpenReview={(draftId, title) => {
                closeActiveDraft();
                setReviewTarget({ id: draftId, title });
              }}
              onCreateContent={(kind) => handleCreateNewDraft(kind)}
              onOpenFiles={() => navigateSection('files', 'Arquivos')}
              onOpenWebmaster={() => navigateSection('webmaster', 'Webmaster')}
              onOpenDrafts={() => navigateSection('drafts', 'Rascunhos')}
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
              searchRequest={catalogSearchRequest}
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
          <section className="cms-card space-y-5 p-4 sm:p-6" data-testid="webmaster-section">
            <div className="border-b border-[var(--border-hairline)] pb-4">
              <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">
                Estrutura do Portal
              </p>
              <h1
                ref={webmasterTitleRef}
                tabIndex={-1}
                className="mt-1 scroll-mt-20 font-display text-2xl font-bold outline-none focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              >
                Área do Webmaster
              </h1>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                Configurações de estrutura, navegação e páginas institucionais do portal.
              </p>
            </div>
            <p
              role="note"
              data-testid="wm-maintenance-moved-note"
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--ink-secondary)]"
            >
              <span aria-hidden="true">ℹ </span>
              O controle rápido de Modo manutenção agora fica na barra lateral (abaixo dos menus),
              acessível de qualquer tela.
            </p>
            {/* Issue #153/#198 — 4 abas estruturais (`header` é a padrão); o Modo manutenção
                saiu do tablist e vive na sidebar (R11/D2). */}
            <WebmasterTabs canManage={permissions.canManageWebmaster} />
          </section>
        ) : (
          <div className="space-y-5">
            {/* Cabeçalho de página (h1 — UX §5) */}
            <div>
              <h1
                data-testid="section-title"
                className="font-display text-2xl font-bold tracking-tight text-[var(--ink)]"
              >
                {activeSection === 'review' ? 'Fila de Revisão' : 'Meus Rascunhos'}
              </h1>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                {activeSection === 'review'
                  ? 'Conteúdos enviados por escritores aguardando revisão editorial e abertura de PR.'
                  : 'Gerencie rascunhos locais, envios para revisão e PRs abertos no site.'}
              </p>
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
                <div data-testid="drafts-loading" aria-busy="true" className="space-y-3 p-5">
                  {[0, 1, 2, 3].map((row) => (
                    <div
                      key={row}
                      className="h-14 animate-pulse rounded-lg bg-[var(--surface-subtle)] motion-reduce:animate-none"
                    />
                  ))}
                  <span className="sr-only">Carregando rascunhos…</span>
                </div>
              ) : visibleDrafts.length === 0 ? (
                <div data-testid="drafts-empty" className="p-10 text-center">
                  <p className="text-sm font-medium text-[var(--ink)]">
                    Nenhum rascunho encontrado para os filtros atuais.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setTypeFilter('all');
                      setCategoryFilter('all');
                      setStatusFilter('all');
                    }}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    Limpar filtros
                  </button>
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
                            {/* UX #198: chip de status à esquerda ACIMA do título */}
                            <div className="mb-1 flex flex-wrap items-center gap-2">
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
                                message="Mover para a lixeira?"
                                confirmLabel="Mover para a lixeira"
                                cancelLabel="Cancelar"
                                disabled={isBusy}
                                onConfirm={() => void handleListDeleteDraft(d)}
                                onCancel={() => setConfirmDeleteId(null)}
                              />
                            ) : d.deletedAt ? (
                              <>
                                <IconActionButton
                                  icon={History}
                                  label="Ver histórico"
                                  disabled={isBusy}
                                  onClick={() => setHistoryTarget({ id: d.id, title: d.title })}
                                />
                                {actions.canRestoreDeleted && (
                                  <IconActionButton
                                    icon={RotateCcw}
                                    label="Restaurar da lixeira"
                                    tone="success"
                                    disabled={isBusy}
                                    onClick={() => void handleListRestoreDeletedDraft(d)}
                                  />
                                )}
                              </>
                            ) : (
                              <>
                                {canReviewRow && (
                                  <IconActionButton
                                    icon={ClipboardCheck}
                                    label="Abrir revisão"
                                    tone="accent"
                                    testId={`review-open-${d.id}`}
                                    disabled={isBusy}
                                    onClick={() => {
                                      setConfirmDeleteId(null);
                                      setRejectingDraftId(null);
                                      setRejectReason('');
                                      setReviewTarget({ id: d.id, title: d.title });
                                    }}
                                  />
                                )}
                                <IconActionButton
                                  icon={History}
                                  label="Ver histórico"
                                  disabled={isBusy}
                                  onClick={() => setHistoryTarget({ id: d.id, title: d.title })}
                                />
                                {canEditRow ? (
                                  <IconActionButton
                                    icon={Pencil}
                                    label="Editar rascunho"
                                    disabled={isBusy}
                                    onClick={() => openPersistedDraft(d, 'editor')}
                                  />
                                ) : (
                                  <IconActionButton
                                    icon={Eye}
                                    label="Visualizar"
                                    tone="muted"
                                    disabled={isBusy}
                                    onClick={() => openPersistedDraft(d, 'editor')}
                                  />
                                )}
                                {actions.canSubmitForReview && (
                                  <IconActionButton
                                    icon={Send}
                                    label="Enviar para revisão"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleListStatusAction(
                                        d,
                                        'in_review',
                                        `"${d.title}" enviado para revisão.`,
                                      )
                                    }
                                  />
                                )}
                                {canPublishRow && (
                                  <IconActionButton
                                    icon={GitPullRequest}
                                    label={publishActionLabel(d.status)}
                                    tone="accent"
                                    testId={`publish-pr-${d.id}`}
                                    disabled={isBusy}
                                    onClick={() => void handleListPublishViaPr(d)}
                                  />
                                )}
                                {actions.canRequestChanges && (
                                  <IconActionButton
                                    icon={XCircle}
                                    label="Recusar e solicitar ajustes"
                                    tone="danger"
                                    ariaExpanded={isRejecting}
                                    disabled={isBusy}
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
                                  />
                                )}
                                {actions.canArchive && (
                                  <IconActionButton
                                    icon={Archive}
                                    label="Arquivar"
                                    tone="warning"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleListStatusAction(
                                        d,
                                        'archived',
                                        `"${d.title}" arquivado. Use o filtro "Arquivado" para restaurar.`,
                                      )
                                    }
                                  />
                                )}
                                {actions.canRestore && (
                                  <IconActionButton
                                    icon={ArchiveRestore}
                                    label="Restaurar rascunho"
                                    tone="success"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleListStatusAction(
                                        d,
                                        'draft',
                                        `"${d.title}" restaurado para rascunho.`,
                                      )
                                    }
                                  />
                                )}
                                {actions.canDelete && (
                                  <IconActionButton
                                    icon={Trash2}
                                    label="Mover para a lixeira"
                                    tone="muted"
                                    disabled={isBusy}
                                    onClick={() => {
                                      setRejectingDraftId(null);
                                      setConfirmDeleteId(d.id);
                                    }}
                                  />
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
      </div>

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
