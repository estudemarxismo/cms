import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, GitBranch, RefreshCw, X } from 'lucide-react';
import type { PublishConflict } from '../lib/api.js';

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

/**
 * Spinner inline reutilizável (respeita `prefers-reduced-motion`).
 *
 * `animate=false` desliga a rotação — usado quando a preferência de movimento
 * reduzido é detectada via `matchMedia` (a classe `motion-reduce:animate-none`
 * cobre o mesmo caso puramente por CSS, mas não é observável em teste).
 */
function Spinner({ className = 'h-4 w-4', animate = true }: { className?: string; animate?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`${className} rounded-full border-2 border-[var(--border-hairline)] border-t-[var(--accent)] ${
        animate ? 'animate-spin motion-reduce:animate-none' : ''
      }`}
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

/**
 * Lista de **detalhes acionáveis** do banner de outcome de um painel estrutural
 * (`bypassUrl`, `outputSummary`, `errors`) — S2 do review do PR #180. Não renderiza
 * nada quando a lista está vazia.
 *
 * @param props.details Detalhes já prontos para exibição (vindos de `describePublishError`).
 * @param props.testId `data-testid` da lista (um por painel: `nav-`, `footer-`, `faq-`, `categories-`).
 * @returns A lista `<ul>` com os detalhes, ou `null` quando não há detalhes.
 */
export function PublishOutcomeDetails({
  details,
  testId,
}: {
  details?: string[];
  testId: string;
}) {
  if (!details || details.length === 0) return null;
  return (
    <ul data-testid={testId} className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs">
      {details.map((detail, index) => (
        <li key={index} className="break-words">
          {detail}
        </li>
      ))}
    </ul>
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
 * Rodapé do `PublishErrorBanner`: **condicional** — um 500 depois de `createPullRequest`
 * (ex.: falha no bookkeeping da publicação) deixa o Pull Request aberto, então o banner
 * não pode afirmar que nenhum PR existe (S1 do review do PR #186). O estado específico
 * do erro (branch compensada, limpeza manual…) vem na `message` do servidor.
 */
const PUBLISH_ERROR_FOOTER =
  'Se o Pull Request já tiver sido aberto, confira-o no GitHub antes de tentar de novo.';

/**
 * Banner vermelho **persistente** de falha da publicação (`role="alert"`), com a
 * mensagem acionável do backend, a lista de detalhes (quando houver), o rodapé
 * condicional (`PUBLISH_ERROR_FOOTER`) e a ação "Tentar de novo".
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
          <p className="mt-1 text-xs text-red-700">{PUBLISH_ERROR_FOOTER}</p>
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
 * Formata segundos decorridos no padrão `m:ss` (ex.: `0` → `"0:00"`,
 * `65` → `"1:05"`). Não exportado: é detalhe de apresentação do banner de
 * progresso.
 */
function formatElapsedTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Detecta `prefers-reduced-motion: reduce` via `matchMedia`, reagindo a
 * mudanças em tempo real e limpando o listener no unmount. Retorna `false` em
 * ambientes sem `matchMedia` (ex.: jsdom), mantendo o comportamento padrão
 * animado — o CSS `motion-reduce:animate-none` continua cobrindo o navegador.
 */
function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(query.matches);
    const handleChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener?.('change', handleChange);
    return () => query.removeEventListener?.('change', handleChange);
  }, []);

  return reduced;
}

interface PublishProgressBannerProps {
  /** Título do rascunho em publicação, para contextualizar o anúncio no leitor de tela. */
  draftTitle?: string;
}

/**
 * Banner **rolante** exibido enquanto a publicação via Pull Request está em
 * andamento (`publishing`).
 *
 * Motivação (pedido do dono, 17/12): o `publish` é um único `POST` que roda
 * `npm ci` + `astro check` no backend e pode levar 30–90s; só o texto do botão
 * mudar dá a sensação de travamento. Esta é a única área onde o resultado
 * (sucesso/erro) já aparece, então o progresso vive aqui também.
 *
 * - **Barra indeterminada** (a API não expõe progresso real) — nunca um `%`
 *   falso — animada por CSS (`.cms-progress-indeterminate`;
 *   `motion-reduce:animate-none` + `prefers-reduced-motion` deixam a barra cheia
 *   e estática).
 * - **Contador de tempo decorrido** (`setInterval` de 1s, limpo no unmount).
 * - `role="status"` + `aria-live="polite"` + `aria-busy="true"` para o leitor de
 *   tela anunciar "Publicando…" sem interromper o usuário.
 */
export function PublishProgressBanner({ draftTitle }: PublishProgressBannerProps) {
  const reducedMotion = usePrefersReducedMotion();
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSeconds((seconds) => seconds + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      aria-busy="true"
      data-testid="publish-progress-banner"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className="flex flex-col gap-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950"
    >
      <div className="flex items-start gap-2">
        <Spinner className="mt-0.5 h-4 w-4" animate={!reducedMotion} />
        <div className="min-w-0">
          <p className="font-medium" data-testid="publish-progress-message">
            Publicando… enviando conteúdo e verificando o site (pode levar até 1 min)
          </p>
          <p className="mt-0.5 text-xs text-sky-800">
            Tempo decorrido:{' '}
            <span data-testid="publish-elapsed" className="font-mono tabular-nums">
              {formatElapsedTime(elapsedSeconds)}
            </span>
            {draftTitle ? <span className="text-sky-700"> — {draftTitle}</span> : null}
          </p>
        </div>
      </div>
      <div
        role="progressbar"
        aria-label="Progresso da publicação via Pull Request"
        aria-valuetext="Em andamento"
        data-testid="publish-progress-track"
        className="relative h-1.5 w-full overflow-hidden rounded-full bg-sky-200/70"
      >
        <span
          data-testid="publish-progress-bar"
          className={`absolute inset-y-0 left-0 rounded-full bg-sky-600 ${
            reducedMotion ? 'w-full' : 'cms-progress-indeterminate w-2/5'
          }`}
        />
      </div>
    </div>
  );
}

/**
 * Formata um timestamp ISO em `dd/mm/aaaa hh:mm` (pt-BR). Devolve `null` quando o
 * valor está ausente ou é inválido — o banner então omite o trecho "quem/quando".
 */
export function formatConflictTimestamp(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** Texto acessível + rótulo de ação do banner de conflito, derivados do `kind`. */
export interface PublishConflictContent {
  title: string;
  message: string;
  note?: string;
  actionLabel: string;
}

/**
 * Monta o texto do banner de conflito (ADR-0010d) a partir do `PublishConflict`.
 * Exportado para o editor reaproveitar o mesmo texto no toast de erro (fonte única
 * de verdade da cópia).
 */
export function describePublishConflictContent(
  conflict: PublishConflict,
): PublishConflictContent {
  if (conflict.kind === 'stale_draft') {
    const when = formatConflictTimestamp(conflict.lastEditedAt);
    const attribution =
      conflict.lastEditedBy && when
        ? ` (${conflict.lastEditedBy} às ${when})`
        : conflict.lastEditedBy
          ? ` (${conflict.lastEditedBy})`
          : when
            ? ` (às ${when})`
            : '';
    return {
      title: 'Rascunho desatualizado',
      message: `Outra pessoa alterou este rascunho${attribution}. Recarregue para ver a versão atual antes de publicar.`,
      note: 'Nada foi enviado ao repositório.',
      actionLabel: 'Recarregar rascunho',
    };
  }

  if (conflict.kind === 'publish_in_progress') {
    const since = formatConflictTimestamp(conflict.startedAt);
    return {
      title: 'Publicação em andamento',
      message: `Já existe uma publicação em andamento para este rascunho${
        since ? ` (desde ${since})` : ''
      }. Aguarde concluir.`,
      actionLabel: 'Atualizar status',
    };
  }

  return {
    title: 'Conflito no branch de publicação',
    message:
      'O branch de publicação diverge no GitHub — outra publicação alterou ou removeu o mesmo branch. Nada foi sobrescrito.',
    note: 'Republicar do zero reenviaria este conteúdo ignorando o branch remoto divergente.',
    actionLabel: 'Republicar do zero',
  };
}

interface PublishConflictBannerProps {
  /** Conflito normalizado (`describePublishConflict`). */
  conflict: PublishConflict;
  /** `true` enquanto o recarregamento/atualização de status está em andamento. */
  loading?: boolean;
  /** Ação do banner para `stale_draft`/`publish_in_progress` (recarregar/atualizar). */
  onReload: () => void;
  /**
   * `branch_conflict`: habilita "Republicar do zero". Enquanto o backend não
   * expuser o parâmetro (ADR-0010c), fica `false` e o CTA aparece desabilitado
   * com o tooltip "em breve".
   */
  republishAvailable?: boolean;
  onRepublish?: () => void;
  onDismiss: () => void;
}

/**
 * Banner **acionável** dos conflitos `409` do publish (ADR-0010d). Reaproveita a
 * chrome/a11y dos demais banners (`role="alert"`, `aria-atomic`, `BANNER_BUTTON_CLASS`),
 * com tom âmbar (ação necessária — nada foi publicado, não é uma falha dura).
 *
 * - `stale_draft` / `publish_in_progress` → botão de recarregar/atualizar;
 * - `branch_conflict` → botão "Republicar do zero" (desabilitado enquanto
 *   `republishAvailable` for `false`, com tooltip "em breve").
 */
export function PublishConflictBanner({
  conflict,
  loading = false,
  onReload,
  republishAvailable = false,
  onRepublish,
  onDismiss,
}: PublishConflictBannerProps) {
  const content = describePublishConflictContent(conflict);
  const isBranchConflict = conflict.kind === 'branch_conflict';

  return (
    <div
      role="alert"
      aria-atomic="true"
      data-testid="publish-conflict-banner"
      data-conflict-kind={conflict.kind}
      className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-medium" data-testid="publish-conflict-title">
            {content.title}
          </p>
          <p className="mt-0.5" data-testid="publish-conflict-message">
            {content.message}
          </p>
          {content.note && (
            <p className="mt-1 text-xs text-amber-800" data-testid="publish-conflict-note">
              {content.note}
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {isBranchConflict ? (
          <button
            type="button"
            data-testid="publish-conflict-republish-button"
            disabled={!republishAvailable || loading}
            title={
              republishAvailable
                ? 'Republicar do zero (ignora o branch remoto divergente)'
                : 'Republicar do zero — em breve'
            }
            onClick={() => onRepublish?.()}
            className={`${BANNER_BUTTON_CLASS} text-amber-800`}
          >
            <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
            Republicar do zero
          </button>
        ) : (
          <button
            type="button"
            data-testid="publish-conflict-reload-button"
            disabled={loading}
            onClick={onReload}
            className={`${BANNER_BUTTON_CLASS} text-amber-800`}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 motion-reduce:animate-none ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {loading ? 'Atualizando…' : content.actionLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fechar aviso de conflito de publicação"
          data-testid="publish-conflict-dismiss"
          className={`${BANNER_BUTTON_CLASS} text-amber-800`}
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
