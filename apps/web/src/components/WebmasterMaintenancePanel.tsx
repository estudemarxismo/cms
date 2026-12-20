import { useCallback, useEffect, useState } from 'react';
import { Loader2, ShieldAlert, ShieldCheck, TriangleAlert, Wrench } from 'lucide-react';
import { ApiError, cmsApi } from '../lib/api.js';
import { InlineConfirm } from './forms/index.js';
import { useResetWhenHidden, whenActiveTab } from './useResetWhenHidden.js';
import { useToast } from './ToastProvider.js';

/** Estado do modo manutenção devolvido por `GET /api/webmaster/maintenance`. */
interface MaintenanceState {
  /** Regra ativa na Cloudflare; `null` quando `configured` é falso. */
  enabled: boolean | null;
  /** `false` quando as três envs da Cloudflare estão ausentes no ambiente. */
  configured: boolean;
  /** Id da regra de manutenção na Cloudflare (quando configurado). */
  ruleId?: string;
}

/** Mensagem de erro do toggle/leitura + dica acionável opcional + detalhe técnico. */
interface MaintenanceErrorInfo {
  message: string;
  hint?: string;
  /**
   * Detalhe técnico secundário (ex.: a `message` real da Cloudflare + `cfCode`) para
   * não esconder a causa atrás de um "502" genérico. Já vem redigido pelo backend.
   */
  detail?: string;
}

/** Passo a passo exibido quando o toggle não está configurado no ambiente. */
const ENV_HINT =
  'Defina CLOUDFLARE_API_TOKEN, CLOUDFLARE_ZONE_ID e CLOUDFLARE_MAINTENANCE_RULE_ID no ambiente do CMS para habilitar o toggle.';

/**
 * Monta o detalhe técnico (pt-BR) de um erro `502 CLOUDFLARE_API_ERROR` a partir do
 * corpo devolvido pela API: a `message` real da Cloudflare (já redigida como `***`
 * pelo backend — o token nunca chega aqui) e, quando presente, o `cfCode` (ex.: o
 * `20015` que o dono não viu durante o incidente). Devolve `undefined` quando não
 * há nada legível a mostrar.
 *
 * @param error Erro normalizado da API (`ApiError`).
 * @returns Linha de detalhe pronta para exibição, ou `undefined`.
 */
function describeCloudflareDetail(error: ApiError): string | undefined {
  const parts: string[] = [];
  const rawMessage = typeof error.message === 'string' ? error.message.trim() : '';
  if (rawMessage) parts.push(rawMessage);
  const cfCode = error.details?.cfCode;
  if (typeof cfCode === 'number' && Number.isInteger(cfCode)) {
    parts.push(`Código de erro da Cloudflare: ${cfCode}`);
  }
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

/**
 * Traduz um erro do toggle/leitura para uma mensagem acionável em pt-BR, sem expor
 * o token (a API já devolve tudo redigido). Cobre os contratos documentados:
 * `503 MAINTENANCE_NOT_CONFIGURED` (com `hint`), `502 CLOUDFLARE_API_ERROR` e `403`.
 *
 * @param error Erro capturado do `cmsApi` (normalmente `ApiError`).
 * @returns Mensagem pronta para exibição + dica opcional (envs ou detalhe técnico).
 */
function describeMaintenanceError(error: unknown): MaintenanceErrorInfo {
  if (!(error instanceof ApiError)) {
    return { message: 'Não foi possível alterar o modo manutenção. Tente novamente.' };
  }
  if (error.status === 503 || error.code === 'MAINTENANCE_NOT_CONFIGURED') {
    const backendHint = error.details?.hint;
    return {
      message:
        'O toggle de manutenção não está configurado neste ambiente. Nenhum estado foi alterado.',
      hint: typeof backendHint === 'string' && backendHint.trim() ? backendHint : ENV_HINT,
    };
  }
  if (error.status === 502 || error.code === 'CLOUDFLARE_API_ERROR') {
    return {
      message:
        'A Cloudflare não respondeu à mudança (falha de comunicação). O estado NÃO foi confirmado — verifique no painel da Cloudflare e tente novamente.',
      // Mantém a manchete amigável e acrescenta a causa REAL (message/cfCode) como
      // detalhe secundário — foi a ausência disso que escondeu o erro `20015` do dono.
      detail: describeCloudflareDetail(error),
    };
  }
  if (error.status === 403) {
    return {
      message:
        'Sua conta não tem permissão para alterar o modo manutenção (ação restrita ao webmaster).',
    };
  }
  return { message: error.message };
}

/** Faixa âmbar exibida quando o toggle de manutenção não está configurado no ambiente. */
function NotConfiguredNotice() {
  return (
    <div
      data-testid="maintenance-not-configured"
      className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-3 text-sm text-amber-950"
    >
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-semibold">Toggle de manutenção não configurado neste ambiente</p>
        <p className="mt-0.5 text-xs text-amber-900/90">{ENV_HINT}</p>
      </div>
    </div>
  );
}

/** Badge de estado atual: "ATIVO" (vermelho/âmbar) vs. "inativo" (neutro). */
function MaintenanceStatusBadge({ enabled }: { enabled: boolean }) {
  const activeClasses = 'border-red-300 bg-red-50 text-red-800';
  const idleClasses = 'border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-[var(--ink-secondary)]';
  return (
    <div
      data-testid="maintenance-status"
      data-enabled={enabled ? 'true' : 'false'}
      role="status"
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-semibold ${
        enabled ? activeClasses : idleClasses
      }`}
    >
      {enabled ? (
        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
      ) : (
        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
      )}
      <span className="font-display uppercase tracking-wide">{enabled ? 'ATIVO' : 'inativo'}</span>
    </div>
  );
}

/** Switch do modo manutenção (abre a confirmação inline; não aplica direto). */
function MaintenanceSwitch({
  enabled,
  busy,
  onRequest,
}: {
  enabled: boolean;
  busy: boolean;
  onRequest: () => void;
}) {
  const label = busy ? 'Aplicando…' : enabled ? 'Desativar manutenção' : 'Ativar manutenção';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      aria-label="Modo manutenção do site"
      data-testid="maintenance-toggle"
      disabled={busy}
      onClick={onRequest}
      className="inline-flex items-center gap-2.5 rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] py-1.5 pr-3.5 pl-2 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
    >
      <span
        aria-hidden="true"
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
          enabled ? 'bg-red-600' : 'bg-[var(--border-strong)]'
        }`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-all ${
            enabled ? 'left-[1.125rem]' : 'left-0.5'
          }`}
        />
      </span>
      {label}
    </button>
  );
}

/** Banner persistente e acionável de erro do toggle. */
function ToggleErrorNotice({ info }: { info: MaintenanceErrorInfo }) {
  const detailId = 'maintenance-toggle-error-detail';
  return (
    <div
      role="alert"
      data-testid="maintenance-toggle-error"
      aria-describedby={info.detail ? detailId : undefined}
      className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-950"
    >
      <p className="font-semibold">{info.message}</p>
      {info.hint && <p className="mt-1 text-xs text-red-900/90">{info.hint}</p>}
      {info.detail && (
        <p data-testid="maintenance-toggle-error-detail" id={detailId} className="mt-1 text-xs text-red-900/90">
          <span className="font-medium">Detalhe da Cloudflare:</span> {info.detail}
        </p>
      )}
    </div>
  );
}

/** Confirmação inline do toggle, com o texto dependente do estado-alvo. */
function MaintenanceConfirmBanner({
  enabled,
  busy,
  onConfirm,
  onCancel,
}: {
  enabled: boolean;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <InlineConfirm
      layout="banner"
      variant={enabled ? 'warning' : 'danger'}
      testId="maintenance-confirm"
      confirmTestId="maintenance-confirm-button"
      disabled={busy}
      message={enabled ? 'Desativar o modo manutenção?' : 'Ativar o modo manutenção do site?'}
      description={
        enabled
          ? 'O portal público voltará a ficar disponível para todos os visitantes.'
          : 'Todo o portal público passará a redirecionar para /manutencao. Nenhum visitante verá o site normal até o modo manutenção ser desativado.'
      }
      confirmLabel={enabled ? 'Desativar manutenção' : 'Ativar manutenção'}
      cancelLabel="Cancelar"
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

/**
 * Painel "Modo manutenção do site" da Área do Webmaster (Issue #30).
 *
 * - Mostra o **estado real** lido de `GET /api/webmaster/maintenance` (ATIVO / inativo,
 *   ou "não configurado" sem quebrar a tela) e re-lê da API após cada toggle (sem
 *   otimismo cego — a fonte de verdade é a regra na Cloudflare).
 * - O toggle exige **confirmação inline** (`InlineConfirm`), avisando que todo o portal
 *   público passará a redirecionar para `/manutencao`.
 * - Feedback por Toast (sucesso/erro) + banner de erro persistente e acionável em 502/503.
 * - Só renderiza para quem pode gerenciar o webmaster (o backend também bloqueia por papel).
 *
 * @param props.canManage Quando falso (default, fail-closed), o painel não é renderizado (RBAC defensivo na UI).
 * @param props.isActive Quando falso (aba oculta no keep-alive), fecha as confirmações
 *   pendentes para o `InlineConfirm` não capturar `Esc` fora da aba ativa (UX U2).
 * @returns O painel de manutenção, ou `null` sem permissão.
 */
export function WebmasterMaintenancePanel({
  canManage = false,
  isActive,
}: {
  canManage?: boolean;
  isActive?: boolean;
}) {
  // Default `true` sem parâmetro default na desestruturação (que somaria +1 no ESLint
  // `complexity`); `!== false` mantém o painel utilizável sem a prop.
  const tabActive = isActive !== false;
  const { notify } = useToast();
  const [state, setState] = useState<MaintenanceState | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [toggleError, setToggleError] = useState<MaintenanceErrorInfo | null>(null);

  /**
   * Lê o estado da API. `silent` mantém o painel visível (usado após o toggle, quando
   * queremos reler o estado real sem piscar o "Carregando…").
   */
  const load = useCallback(async (silent = false) => {
    if (!silent) setPhase('loading');
    setLoadError(null);
    try {
      setState(await cmsApi.getMaintenance());
      setPhase('ready');
    } catch (err) {
      setLoadError(
        err instanceof ApiError ? err.message : 'Falha ao carregar o estado do modo manutenção.',
      );
      if (!silent) setPhase('error');
    }
  }, []);

  useEffect(() => {
    // Default fail-closed (N-2): sem permissão o painel não renderiza e não faz GET.
    if (!canManage) return;
    void load();
  }, [canManage, load]);

  // U2 (keep-alive, issue #153): aba oculta fecha a confirmação pendente — o
  // `InlineConfirm` ouve `keydown` no `document` e capturaria `Esc` à distância.
  useResetWhenHidden<boolean>(tabActive, false, setConfirming);

  if (!canManage) return null;

  const enabled = state?.enabled === true;

  async function handleConfirmToggle() {
    if (!state || state.enabled === null) return;
    const target = !state.enabled;
    setConfirming(false);
    setBusy(true);
    setToggleError(null);
    try {
      await cmsApi.toggleMaintenance(target);
      // Relê o estado REAL da fonte de verdade antes de anunciar o sucesso.
      await load(true);
      notify({
        message: target
          ? 'Modo manutenção ATIVADO. O portal público agora redireciona para /manutencao.'
          : 'Modo manutenção desativado. O portal público voltou ao normal.',
        tone: 'success',
      });
    } catch (err) {
      const info = describeMaintenanceError(err);
      setToggleError(info);
      notify({ message: info.message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      data-testid="webmaster-maintenance-panel"
      aria-busy={busy}
      className="rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
          <Wrench className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-lg font-semibold text-[var(--ink)]">
            Modo manutenção do site
          </h3>
          <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
            Liga/desliga a página de manutenção do portal inteiro — todas as rotas públicas passam
            a redirecionar para <span className="font-mono">/manutencao</span>.
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {phase === 'loading' && !state && (
          <p
            role="status"
            data-testid="webmaster-maintenance-loading"
            className="flex items-center gap-2 text-sm text-[var(--ink-muted)]"
          >
            <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            Carregando estado do modo manutenção…
          </p>
        )}

        {phase === 'error' && (
          <div
            role="alert"
            data-testid="webmaster-maintenance-load-error"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-950"
          >
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-950 transition-colors hover:bg-red-100"
            >
              Tentar de novo
            </button>
          </div>
        )}

        {state && !state.configured && <NotConfiguredNotice />}

        {state && state.configured && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <MaintenanceStatusBadge enabled={enabled} />
            <MaintenanceSwitch
              enabled={enabled}
              busy={busy}
              onRequest={() => {
                setToggleError(null);
                setConfirming(true);
              }}
            />
          </div>
        )}

        {whenActiveTab(tabActive, confirming && state) && (
          <MaintenanceConfirmBanner
            enabled={enabled}
            busy={busy}
            onConfirm={() => void handleConfirmToggle()}
            onCancel={() => setConfirming(false)}
          />
        )}

        {toggleError && <ToggleErrorNotice info={toggleError} />}
      </div>
    </section>
  );
}
