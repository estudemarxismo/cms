import { Component, createRef, type ReactNode } from 'react';

/** Props de `TabErrorBoundary`. */
export interface TabErrorBoundaryProps {
  /** Mensagem do alerta (ex.: "Falha ao carregar o editor de rodapé."). */
  message: string;
  /** Chamado no "Tentar de novo" antes de limpar o erro: recria o `React.lazy`. */
  onRetry: () => void;
  children: ReactNode;
}

interface TabErrorBoundaryState {
  failed: boolean;
}

/**
 * Isola a falha de carregamento de um chunk `React.lazy` na aba dona (issue #153, spec
 * B3 e UX §1 item 3 / §3): a nav, o tablist e as demais abas continuam montados e
 * clicáveis, e a aba com falha mostra `role="alert"` + botão "Tentar de novo".
 *
 * `React.lazy` memoriza a rejeição do `import()`; por isso o retry chama `onRetry` (o
 * pai cria um `lazy` novo) na mesma transição em que limpa o estado de erro.
 *
 * @param props.message Mensagem exibida no alerta.
 * @param props.onRetry Recria a instância `lazy` da aba (o retry de fato).
 * @param props.children Conteúdo da aba (`DeferredBoundary` + painel lazy).
 * @returns O conteúdo da aba ou o alerta com o botão "Tentar de novo".
 *
 * @example
 * ```tsx
 * <TabErrorBoundary message="Falha ao carregar o editor de rodapé." onRetry={retry}>
 *   <DeferredBoundary label="o editor de rodapé">
 *     <WebmasterFooterPanel canManage={canManage} isActive={isActive} />
 *   </DeferredBoundary>
 * </TabErrorBoundary>
 * ```
 */
export class TabErrorBoundary extends Component<TabErrorBoundaryProps, TabErrorBoundaryState> {
  override state: TabErrorBoundaryState = { failed: false };

  private alertRef = createRef<HTMLDivElement>();

  /** Qualquer erro de render (inclusive promise rejeitada do `lazy`) vira o alerta da aba. */
  static getDerivedStateFromError(): TabErrorBoundaryState {
    return { failed: true };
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
   * Renderiza o conteúdo da aba ou o alerta de falha de chunk.
   *
   * @returns `children` enquanto não houve erro; senão o banner `role="alert"`.
   */
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        ref={this.alertRef}
        role="alert"
        data-testid="wm-tab-load-error"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-950"
      >
        <span>{this.props.message}</span>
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
