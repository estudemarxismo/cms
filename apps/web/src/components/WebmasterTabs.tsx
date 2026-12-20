import { lazy, useEffect, useRef, useState, type ComponentType, type KeyboardEvent } from 'react';
import { DeferredBoundary } from './DeferredBoundary.js';
import { TabErrorBoundary } from './TabErrorBoundary.js';
import { WebmasterMaintenancePanel } from './WebmasterMaintenancePanel.js';

// Issue #153 — code-splitting preservado (Fase 4.7/#57): os 4 editores de estrutura
// continuam fora do chunk inicial; só o painel de manutenção é síncrono (aba padrão,
// leve e já no bundle — U3 da UX). Os imports foram movidos do `App.tsx` para cá para
// encapsular a montagem sob demanda junto do estado das abas.

/**
 * Slugs válidos do deep-link `?wm=<slug>` da Área do Webmaster.
 *
 * @example
 * ```ts
 * const slug: WebmasterTabSlug = 'footer';
 * ```
 */
export type WebmasterTabSlug = 'maintenance' | 'header' | 'footer' | 'categories' | 'faq';

/** Slugs das abas com painel carregado por `React.lazy` (fora do chunk inicial). */
type LazyTabSlug = Exclude<WebmasterTabSlug, 'maintenance'>;

/** Props comuns dos 4 painéis sob demanda. */
interface LazyPanelProps {
  canManage: boolean;
  isActive: boolean;
}

/**
 * Carregadores das 4 abas lazy: `label` é o texto do `DeferredBoundary`/alerta e `load`
 * é o `import()` dinâmico (o `React.lazy` é criado por aba, em `LazyTabPanel`).
 */
const LAZY_TABS: Record<
  LazyTabSlug,
  { label: string; load: () => Promise<{ default: ComponentType<LazyPanelProps> }> }
> = {
  header: {
    label: 'o editor de cabeçalho',
    load: () =>
      import('./WebmasterNavigationPanel.js').then((m) => ({ default: m.WebmasterNavigationPanel })),
  },
  footer: {
    label: 'o editor de rodapé',
    load: () => import('./WebmasterFooterPanel.js').then((m) => ({ default: m.WebmasterFooterPanel })),
  },
  categories: {
    label: 'o editor de categorias',
    load: () =>
      import('./WebmasterCategoriesPanel.js').then((m) => ({ default: m.WebmasterCategoriesPanel })),
  },
  faq: {
    label: 'o editor de FAQ',
    load: () => import('./WebmasterFaqPanel.js').then((m) => ({ default: m.WebmasterFaqPanel })),
  },
};

/** Ordem canônica das abas (UX §0.2): Operação → Conteúdo do site. */
const TAB_ORDER: readonly WebmasterTabSlug[] = ['maintenance', 'header', 'footer', 'categories', 'faq'];

/** Abas do grupo *Conteúdo do site* (as 4 carregadas via `lazy`). */
const SITE_TABS: readonly WebmasterTabSlug[] = ['header', 'footer', 'categories', 'faq'];

/** Rótulos finais das abas (microcopy congelada na UX §4). */
const TAB_LABELS: Record<WebmasterTabSlug, string> = {
  maintenance: 'Modo manutenção',
  header: 'Cabeçalho e menus',
  footer: 'Rodapé',
  categories: 'Categorias',
  faq: 'FAQ',
};

/**
 * Painel de uma aba lazy: cria um `React.lazy` novo por tentativa e isola a falha de
 * chunk na aba com `TabErrorBoundary` (spec B3 / UX §1 item 3). "Tentar de novo" troca
 * o `lazy` — obrigatório porque o `React.lazy` memoriza a rejeição do `import()`.
 *
 * @param props.slug Aba lazy dona (`header` | `footer` | `categories` | `faq`).
 * @param props.canManage Gate RBAC repassado ao painel.
 * @param props.isActive `true` quando a aba está visível (keep-alive / U2).
 * @returns O painel sob `DeferredBoundary`, ou o alerta de falha de chunk da aba.
 *
 * @example
 * ```tsx
 * <LazyTabPanel slug="footer" canManage={canManage} isActive={activeTab === 'footer'} />
 * ```
 */
function LazyTabPanel({
  slug,
  canManage,
  isActive,
}: {
  slug: LazyTabSlug;
  canManage: boolean;
  isActive: boolean;
}) {
  const { label, load } = LAZY_TABS[slug];
  const [Panel, setPanel] = useState(() => lazy(load));
  return (
    <TabErrorBoundary
      tabLabel={TAB_LABELS[slug]}
      chunkMessage={`Falha ao carregar ${label}.`}
      renderMessage={`Falha ao exibir ${label}.`}
      onRetry={() => setPanel(() => lazy(load))}
    >
      <DeferredBoundary label={label}>
        <Panel canManage={canManage} isActive={isActive} />
      </DeferredBoundary>
    </TabErrorBoundary>
  );
}

/**
 * Lê o `wm` da query string atual (deep-link da Área do Webmaster, issue #153).
 *
 * @returns O valor cru de `wm` (pode ser `''`); `null` quando ausente ou fora do browser.
 *
 * @example
 * ```ts
 * // URL: /?wm=footer
 * readWmParam(); // 'footer'
 * ```
 */
export function readWmParam(): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('wm');
}

/**
 * Parse estrito do deep-link: só os 5 slugs valem; ausente/vazio/desconhecido cai em
 * `maintenance` (determinístico, sem erro — spec B1).
 *
 * @param raw Valor cru de `wm` (tipicamente `readWmParam()`), ou `null`.
 * @returns O slug canônico da aba; `'maintenance'` para todo valor fora dos 5 slugs.
 *
 * @example
 * ```ts
 * parseWebmasterTab('faq'); // 'faq'
 * parseWebmasterTab('outro'); // 'maintenance'
 * ```
 */
export function parseWebmasterTab(raw: string | null): WebmasterTabSlug {
  return raw !== null && (TAB_ORDER as readonly string[]).includes(raw)
    ? (raw as WebmasterTabSlug)
    : 'maintenance';
}

/**
 * Escreve (ou remove, com `slug === null`) o parâmetro `wm` via `replaceState`, sem criar
 * entrada no histórico do navegador e preservando pathname, demais parâmetros e hash.
 */
function writeWmParam(slug: WebmasterTabSlug | null): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (slug === null) url.searchParams.delete('wm');
  else url.searchParams.set('wm', slug);
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

/**
 * Props de `WebmasterTabs`.
 *
 * @example
 * ```tsx
 * <ToastProvider>
 *   <WebmasterTabs canManage={permissions.canManageWebmaster} />
 * </ToastProvider>
 * ```
 */
export interface WebmasterTabsProps {
  /**
   * Gate RBAC defensivo; quando falso (default, fail-closed) nada é renderizado — o
   * backend segue autoritativo.
   */
  canManage?: boolean;
}

/**
 * Container de abas da Área do Webmaster (issue #153).
 *
 * - **5 abas** em `role="tablist"`: grupo *Operação* (`maintenance`, aba padrão) e grupo
 *   *Conteúdo do site* (`header`, `footer`, `categories`, `faq`) na ordem da UX §0.2.
 * - **Deep-link `?wm=<slug>`** em query string: ausente/vazio/desconhecido cai em
 *   `maintenance` sem banner de erro e normaliza a URL via `window.history.replaceState`;
 *   trocar de aba atualiza `?wm=` do mesmo modo; ao desmontar (sair da seção) o parâmetro
 *   é removido preservando os demais.
 * - **Montagem sob demanda + keep-alive**: só a aba ativa monta o painel na 1ª pintura
 *   (`WebmasterMaintenancePanel` síncrono — U3); os outros 4 usam `React.lazy` +
 *   `DeferredBoundary`. Os 5 wrappers `role="tabpanel"` ficam sempre no DOM (`hidden`
 *   quando inativos, logo `aria-controls` nunca aponta para id inexistente) e cada painel
 *   visitado permanece montado ao alternar de aba.
 * - **Teclado/foco**: roving tabindex (`0` só na aba ativa) e `←`/`→`/`Home`/`End` com
 *   wrap-around (ativação automática; o foco permanece no botão da aba).
 * - **Keep-alive seguro (U2)**: os painéis recebem `isActive`; confirmações `InlineConfirm`
 *   pendentes são fechadas ao ocultar a aba, para `Esc` não ser capturado à distância.
 * - **Falha de chunk isolada (B3)**: cada aba lazy tem `TabErrorBoundary` próprio — nav,
 *   tablist e as outras abas seguem clicáveis; a aba com falha mostra `role="alert"` +
 *   "Tentar de novo" (que recria o `lazy`).
 *
 * @param props.canManage Gate RBAC defensivo (ver `WebmasterTabsProps.canManage`).
 * @returns A barra de abas + os 5 wrappers `tabpanel`, ou `null` sem permissão.
 *
 * @example
 * ```tsx
 * <ToastProvider>
 *   <WebmasterTabs canManage={permissions.canManageWebmaster} />
 * </ToastProvider>
 * ```
 */
export function WebmasterTabs({ canManage = false }: WebmasterTabsProps) {
  const [activeTab, setActiveTab] = useState<WebmasterTabSlug>(() =>
    parseWebmasterTab(readWmParam()),
  );
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<WebmasterTabSlug>>(
    () => new Set<WebmasterTabSlug>([parseWebmasterTab(readWmParam())]),
  );
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Normaliza a URL no mount (ausente/vazio/desconhecido ⇒ `?wm=maintenance`) e a mantém
  // sincronizada a cada troca de aba (replaceState, sem poluir o histórico).
  useEffect(() => {
    if (!canManage) return;
    if (readWmParam() !== activeTab) writeWmParam(activeTab);
  }, [activeTab, canManage]);

  // Ao sair da seção (desmontar), remove `wm` da query string preservando o resto.
  useEffect(
    () => () => {
      if (canManage) writeWmParam(null);
    },
    [canManage],
  );

  /** Seleciona a aba, registra a visita (keep-alive) e sincroniza `?wm=` na URL. */
  function selectTab(slug: WebmasterTabSlug) {
    setActiveTab(slug);
    setVisitedTabs((prev) => (prev.has(slug) ? prev : new Set(prev).add(slug)));
    writeWmParam(slug);
  }

  /** Roving tabindex + setas com wrap-around + Home/End (ativação automática). */
  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = TAB_ORDER.length - 1;
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = index === last ? 0 : index + 1;
    else if (event.key === 'ArrowLeft') next = index === 0 ? last : index - 1;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    if (next === null) return;
    event.preventDefault();
    selectTab(TAB_ORDER[next]);
    tabRefs.current[next]?.focus();
  }

  /** Botão `role="tab"` de um slug (classe ativa/inativa idêntica à UX §2/§5). */
  function renderTab(slug: WebmasterTabSlug) {
    const index = TAB_ORDER.indexOf(slug);
    const selected = activeTab === slug;
    return (
      <button
        key={slug}
        ref={(element) => {
          tabRefs.current[index] = element;
        }}
        type="button"
        role="tab"
        id={`wm-tab-${slug}`}
        aria-selected={selected}
        aria-controls={`wm-panel-${slug}`}
        tabIndex={selected ? 0 : -1}
        onClick={() => selectTab(slug)}
        onKeyDown={(event) => handleTabKeyDown(event, index)}
        className={`min-h-11 scroll-mt-20 whitespace-nowrap rounded-t-md px-3 py-2 text-xs transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[var(--accent)] motion-reduce:transition-none sm:min-h-10 sm:text-sm lg:min-h-9 ${
          selected
            ? 'border-b-2 border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
            : 'border-b-2 border-transparent font-medium text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]'
        }`}
      >
        {TAB_LABELS[slug]}
      </button>
    );
  }

  /** Conteúdo interno da aba (montado apenas após a 1ª visita — keep-alive). */
  function renderPanelContent(slug: WebmasterTabSlug) {
    const isActive = activeTab === slug;
    return slug === 'maintenance' ? (
      <WebmasterMaintenancePanel canManage={canManage} isActive={isActive} />
    ) : (
      <LazyTabPanel slug={slug} canManage={canManage} isActive={isActive} />
    );
  }

  if (!canManage) return null;

  return (
    <div className="space-y-4" data-testid="webmaster-tabs">
      {/* Barra única: Operação × Conteúdo do site (divisor 1 px; grupos com role="none"
          + rótulos/divisor aria-hidden preservam aria-required-children do tablist). */}
      <div
        role="tablist"
        aria-label="Módulos da Área do Webmaster"
        className="flex flex-wrap items-center gap-x-1 gap-y-1.5 border-b border-[var(--border-hairline)] pb-2"
      >
        <div role="none" className="flex flex-wrap items-center gap-1">
          <span
            aria-hidden="true"
            className="px-1 font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] sm:text-[11px]"
          >
            Operação
          </span>
          {renderTab('maintenance')}
        </div>
        <span
          role="none"
          aria-hidden="true"
          className="hidden h-5 w-px bg-[var(--border-hairline)] sm:inline-block"
        />
        <div role="none" className="flex flex-wrap items-center gap-1">
          <span
            aria-hidden="true"
            className="px-1 font-mono text-[10px] uppercase tracking-wider text-[var(--ink-muted)] sm:text-[11px]"
          >
            Conteúdo do site
          </span>
          {SITE_TABS.map(renderTab)}
        </div>
      </div>

      {TAB_ORDER.map((slug) => (
        <div
          key={slug}
          role="tabpanel"
          id={`wm-panel-${slug}`}
          aria-labelledby={`wm-tab-${slug}`}
          tabIndex={0}
          hidden={activeTab !== slug}
          data-testid={`wm-panel-${slug}`}
          className="scroll-mt-20 outline-none focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          {visitedTabs.has(slug) ? renderPanelContent(slug) : null}
        </div>
      ))}
    </div>
  );
}
