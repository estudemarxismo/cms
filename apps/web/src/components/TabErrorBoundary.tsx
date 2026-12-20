import { Component, createRef, type ReactNode } from 'react';

/**
 * Props de `TabErrorBoundary`.
 *
 * @example
 * ```tsx
 * <TabErrorBoundary
 *   tabLabel="Rodapé"
 *   chunkMessage="Falha ao carregar o editor de rodapé."
 *   renderMessage="Falha ao exibir o editor de rodapé."
 *   onRetry={recriarLazy}
 * >
 *   <DeferredBoundary label="o editor de rodapé">
 *     <WebmasterFooterPanel canManage={canManage} isActive={isActive} />
 *   </DeferredBoundary>
 * </TabErrorBoundary>
 * ```
 */
export interface TabErrorBoundaryProps {
  /** Rótulo curto da aba (ex.: "Rodapé") — usado só no log, sem URL nem dado de usuário. */
  tabLabel: string;
  /** Mensagem do alerta quando o chunk da aba não carrega (rede/deploy). */
  chunkMessage: string;
  /** Mensagem do alerta quando o painel já carregado lança erro de renderização. */
  renderMessage: string;
  /** Chamado no "Tentar de novo" antes de limpar o erro: recria o `React.lazy`. */
  onRetry: () => void;
  children: ReactNode;
}

/** Causa do alerta: falha de carregamento do chunk (`lazy`) ou erro de render do painel. */
type FailureKind = 'chunk' | 'render';

interface TabErrorBoundaryState {
  failed: boolean;
  kind: FailureKind;
}

/**
 * Reconhece a falha de carregamento do chunk (rede/deploy) pela forma do erro (e da
 * cadeia `cause`, ex.: erro de `import()` embrulhado pelo bundler) — sem inspecionar
 * dado de usuário.
 *
 * @param error Erro capturado pelo boundary.
 * @returns `true` para erro de import dinâmico/chunk; `false` para erro de render.
 *
 * @example
 * ```ts
 * isChunkLoadError(new Error('Loading chunk WebmasterFooterPanel failed')); // true
 * isChunkLoadError(new TypeError('Cannot read properties of undefined')); // false
 * ```
 */
function isChunkLoadError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current instanceof Error; depth += 1) {
    if (
      current.name === 'ChunkLoadError' ||
      /Loading (?:CSS )?chunk [\w-]+ failed|dynamically imported module|Importing a module script failed/i.test(
        current.message,
      )
    ) {
      return true;
    }
    current = current.cause;
  }
  return false;
}

/**
 * Isola a falha de carregamento de um chunk `React.lazy` (ou de render do painel) na aba
 * dona (issue #153, spec B3 e UX §1 item 3 / §3): a nav, o tablist e as demais abas
 * continuam montados e clicáveis, e a aba com falha mostra `role="alert"` com "Tentar de
 * novo" e "Recarregar a página".
 *
 * `React.lazy` memoriza a rejeição do `import()`; por isso o retry chama `onRetry` (o
 * pai cria um `lazy` novo) na mesma transição em que limpa o estado de erro. O retry
 * devolve o foco ao `role="tabpanel"` da aba (R2-1) e "Recarregar a página" chama
 * `window.location.reload()` — saída para chunk 404 depois de um deploy (R2-3). A causa
 * (chunk × render) escolhe a mensagem e o `componentDidCatch` loga apenas o nome do erro
 * e o rótulo da aba, nunca URL com query nem dado de usuário (N-1).
 *
 * @param props.tabLabel Rótulo curto da aba (só para o log).
 * @param props.chunkMessage Mensagem exibida quando o chunk não carrega.
 * @param props.renderMessage Mensagem exibida quando o painel lança erro de render.
 * @param props.onRetry Recria a instância `lazy` da aba (o retry de fato).
 * @param props.children Conteúdo da aba (`DeferredBoundary` + painel lazy).
 * @returns O conteúdo da aba ou o alerta com as ações de recuperação.
 *
 * @example
 * ```tsx
 * <TabErrorBoundary
 *   tabLabel="Rodapé"
 *   chunkMessage="Falha ao carregar o editor de rodapé."
 *   renderMessage="Falha ao exibir o editor de rodapé."
 *   onRetry={retry}
 * >
 *   <DeferredBoundary label="o editor de rodapé">
 *     <WebmasterFooterPanel canManage={canManage} isActive={isActive} />
 *   </DeferredBoundary>
 * </TabErrorBoundary>
 * ```
 */
export class TabErrorBoundary extends Component<TabErrorBoundaryProps, TabErrorBoundaryState> {
  override state: TabErrorBoundaryState = { failed: false, kind: 'chunk' };

  private alertRef = createRef<HTMLDivElement>();

  /** Classifica a falha (chunk × render) para escolher a mensagem do alerta. */
  static getDerivedStateFromError(error: unknown): TabErrorBoundaryState {
    return { failed: true, kind: isChunkLoadError(error) ? 'chunk' : 'render' };
  }

  /** Log mínimo (N-1): nome do erro + rótulo da aba; nunca mensagem, URL com query ou PII. */
  override componentDidCatch(error: unknown): void {
    const name = error instanceof Error ? error.name : typeof error;
    console.error(`[TabErrorBoundary] aba "${this.props.tabLabel}": ${name}`);
  }

  /** Limpa o erro, pede ao pai uma instância nova do `lazy` e devolve o foco ao tabpanel. */
  private handleRetry = () => {
    // O botão "Tentar de novo" sai do DOM no retry; sem isto o foco cai em `body` (R2-1).
    const panel = this.alertRef.current?.closest<HTMLElement>('[role="tabpanel"]') ?? null;
    this.props.onRetry();
    this.setState({ failed: false }, () => panel?.focus());
  };

  /** Recarrega o documento: saída para chunk 404 depois de um deploy (R2-3). */
  private handleReload = () => {
    window.location.reload();
  };

  /**
   * Renderiza o conteúdo da aba ou o alerta de falha.
   *
   * @returns `children` enquanto não houve erro; senão o banner `role="alert"`.
   */
  override render() {
    if (!this.state.failed) return this.props.children;
    const message = this.state.kind === 'chunk' ? this.props.chunkMessage : this.props.renderMessage;
    return (
      <div
        ref={this.alertRef}
        role="alert"
        data-testid="wm-tab-load-error"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-950"
      >
        <span>{message}</span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={this.handleRetry}
            className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-950 transition-colors hover:bg-red-100"
          >
            Tentar de novo
          </button>
          <button
            type="button"
            onClick={this.handleReload}
            className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-950 transition-colors hover:bg-red-100"
          >
            Recarregar a página
          </button>
        </div>
      </div>
    );
  }
}
