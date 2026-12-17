import { AlertTriangle, CheckCircle2, RefreshCw, X } from 'lucide-react';

/**
 * Blocos de feedback visual do Acervo Publicado (`SiteCatalogView`).
 *
 * Extraídos do componente principal por dois motivos: (1) manter o render do
 * `SiteCatalogView` dentro do teto de complexidade ciclomática do gate de lint e
 * (2) reaproveitar o mesmo vocabulário visual (banner verde/vermelho, skeleton,
 * overlay) em qualquer outra tela que sincronize o acervo.
 */

/** Estilo dos botões secundários dos banners ("Tentar de novo" / fechar). */
export const BANNER_BUTTON_CLASS =
  'inline-flex items-center gap-1.5 rounded-lg border border-current/30 bg-[var(--surface-pure)] px-2.5 py-1 text-xs font-semibold transition-colors hover:bg-[var(--surface-card)] disabled:opacity-60';

/** Spinner inline reutilizável (respeita `prefers-reduced-motion`). */
function Spinner({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`${className} animate-spin rounded-full border-2 border-[var(--border-hairline)] border-t-[var(--accent)] motion-reduce:animate-none`}
    />
  );
}

interface SyncSuccessBannerProps {
  message: string;
  detail?: string;
  onDismiss: () => void;
}

/**
 * Estado do último sync, usado pelos banners de feedback (exportado para o
 * `SiteCatalogView` tipar o `useState`).
 *
 * - `success`: banner verde transitório (o chamador decide quando sumir);
 * - `error`: banner vermelho persistente com a mensagem acionável do `502`.
 */
export type SyncFeedback =
  | { tone: 'success'; message: string; detail?: string }
  | { tone: 'error'; message: string };


/**
 * Banner verde **transitório** de sucesso do sync. É um `role="status"` com
 * `aria-live="polite"`, então a contagem é anunciada por leitores de tela sem
 * interromper o usuário; o auto-dismiss é responsabilidade do chamador.
 */
export function SyncSuccessBanner({ message, detail, onDismiss }: SyncSuccessBannerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="sync-success-banner"
      className="flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950"
    >
      <div className="flex items-start gap-2">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
        <div>
          <p className="font-medium">{message}</p>
          {detail && <p className="mt-0.5 text-xs text-emerald-800">{detail}</p>}
        </div>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Fechar aviso de sincronização"
        className={`${BANNER_BUTTON_CLASS} text-emerald-800`}
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

interface SyncErrorBannerProps {
  /** Mensagem acionável vinda do `502` do endpoint (ou fallback da UI). */
  message: string;
  syncing: boolean;
  onRetry: () => void;
  onDismiss: () => void;
}

/**
 * Banner vermelho **persistente** de falha do sync (`role="alert"`), com a
 * mensagem acionável do backend e a ação "Tentar de novo" — só sai da tela se o
 * usuário fechar ou disparar um novo sync.
 */
export function SyncErrorBanner({ message, syncing, onRetry, onDismiss }: SyncErrorBannerProps) {
  return (
    <div
      role="alert"
      aria-atomic="true"
      data-testid="sync-error-banner"
      className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
        <div>
          <p className="font-medium">Não foi possível sincronizar o acervo</p>
          <p className="mt-0.5">{message}</p>
          <p className="mt-1 text-xs text-red-700">
            Nada foi alterado — você pode tentar de novo com segurança.
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={syncing}
          onClick={onRetry}
          data-testid="sync-retry-button"
          className={`${BANNER_BUTTON_CLASS} text-red-700`}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 motion-reduce:animate-none ${syncing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {syncing ? 'Tentando…' : 'Tentar de novo'}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fechar aviso de erro de sincronização"
          className={`${BANNER_BUTTON_CLASS} text-red-700`}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/**
 * Dispatcher dos banners de feedback do sync: escolhe entre o verde (sucesso) e
 * o vermelho (erro) a partir do `tone`, para o `SiteCatalogView` ter um único
 * ponto de render (mantém o render do componente dentro do teto de complexidade
 * do gate de lint).
 */
export function SyncFeedbackBanner({
  feedback,
  syncing,
  onRetry,
  onDismiss,
}: {
  feedback: SyncFeedback;
  syncing: boolean;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  if (feedback.tone === 'success') {
    return (
      <SyncSuccessBanner
        message={feedback.message}
        detail={feedback.detail}
        onDismiss={onDismiss}
      />
    );
  }
  return (
    <SyncErrorBanner
      message={feedback.message}
      syncing={syncing}
      onRetry={onRetry}
      onDismiss={onDismiss}
    />
  );
}

/**
 * Skeleton da primeira carga da lista do acervo — substitui o antigo texto solto
 * "Carregando..." por um estado visível e anunciado (`role="status"` +
 * `aria-live="polite"`).
 */
export function CatalogLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="catalog-loading"
      className="space-y-3 p-5"
    >
      <p className="text-sm text-[var(--ink-muted)]">Carregando acervo…</p>
      <div className="space-y-2" aria-hidden="true">
        {[0, 1, 2].map((row) => (
          <div
            key={row}
            className="h-9 animate-pulse rounded-lg bg-[var(--surface-card)] motion-reduce:animate-none"
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Overlay leve que cobre a lista enquanto o sync roda, deixando claro que o
 * conteúdo visto é o antigo até o recarregamento terminar.
 */
export function SyncInProgressOverlay() {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="sync-overlay"
      className="absolute inset-0 z-10 flex items-center justify-center gap-2.5 bg-[var(--surface-pure)]/75 backdrop-blur-[1px]"
    >
      <Spinner />
      <span className="text-sm text-[var(--ink-muted)]">Sincronizando acervo…</span>
    </div>
  );
}

/** Estado do último publish via PR, para os banners de feedback (sucesso/erro). */
export type PublishFeedback =
  | { tone: 'success'; prNumber: number; prUrl: string }
  | { tone: 'error'; message: string; details?: string[] };

interface PublishSuccessBannerProps {
  prNumber: number;
  prUrl: string;
  onDismiss: () => void;
}

/**
 * Banner verde **persistente** de sucesso da publicação via Pull Request, com o
 * **link direto para o PR** no GitHub (aberto em nova aba). É um `role="status"`
 * com `aria-live="polite"` para leitores de tela. Reutiliza o mesmo vocabulário
 * visual dos banners do acervo (`SyncSuccessBanner`).
 */
export function PublishSuccessBanner({ prNumber, prUrl, onDismiss }: PublishSuccessBannerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="publish-success-banner"
      className="flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950"
    >
      <div className="flex items-start gap-2">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
        <div>
          <p className="font-medium">Pull Request aberto no GitHub</p>
          <p className="mt-0.5 text-emerald-800">
            O conteúdo está em revisão como <strong>PR aberto</strong>. Revise e faça o merge no
            GitHub para publicar no site.
          </p>
          <a
            href={prUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="publish-pr-link"
            className="mt-1 inline-flex items-center gap-1 font-semibold text-emerald-800 underline decoration-emerald-700/40 underline-offset-2 hover:decoration-emerald-700"
          >
            Abrir PR #{prNumber} no GitHub
          </a>
        </div>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Fechar aviso de Pull Request aberto"
        className={`${BANNER_BUTTON_CLASS} text-emerald-800`}
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

interface PublishErrorBannerProps {
  /** Mensagem amigável vinda do `describePublishError` (ou fallback da UI). */
  message: string;
  /** Detalhes acionáveis (`astro check`, problemas do grafo) — opcional. */
  details?: string[];
  /** `true` enquanto uma nova tentativa de publicação está em andamento. */
  retrying?: boolean;
  onRetry: () => void;
  onDismiss: () => void;
}

/**
 * Banner vermelho **persistente** de falha da publicação (`role="alert"`), com a
 * mensagem acionável do backend, a lista de detalhes (quando houver) e a ação
 * "Tentar de novo".
 */
export function PublishErrorBanner({
  message,
  details,
  retrying = false,
  onRetry,
  onDismiss,
}: PublishErrorBannerProps) {
  return (
    <div
      role="alert"
      aria-atomic="true"
      data-testid="publish-error-banner"
      className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-medium">Não foi possível publicar via Pull Request</p>
          <p className="mt-0.5">{message}</p>
          {details && details.length > 0 && (
            <ul
              data-testid="publish-error-details"
              className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs text-red-700"
            >
              {details.map((detail, index) => (
                <li key={index} className="break-words">
                  {detail}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-xs text-red-700">
            Nada foi alterado no repositório — você pode tentar de novo com segurança.
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={retrying}
          onClick={onRetry}
          data-testid="publish-retry-button"
          className={`${BANNER_BUTTON_CLASS} text-red-700`}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 motion-reduce:animate-none ${retrying ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {retrying ? 'Publicando…' : 'Tentar de novo'}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fechar aviso de erro de publicação"
          className={`${BANNER_BUTTON_CLASS} text-red-700`}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/**
 * Dispatcher dos banners de publicação via PR: escolhe entre o verde (sucesso com
 * link do PR) e o vermelho (erro com detalhes/retry) a partir do `tone`, dando às
 * telas (lista editorial e editor) um único ponto de render.
 */
export function PublishFeedbackBanner({
  feedback,
  retrying,
  onRetry,
  onDismiss,
}: {
  feedback: PublishFeedback;
  retrying: boolean;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  if (feedback.tone === 'success') {
    return (
      <PublishSuccessBanner
        prNumber={feedback.prNumber}
        prUrl={feedback.prUrl}
        onDismiss={onDismiss}
      />
    );
  }
  return (
    <PublishErrorBanner
      message={feedback.message}
      details={feedback.details}
      retrying={retrying}
      onRetry={onRetry}
      onDismiss={onDismiss}
    />
  );
}
