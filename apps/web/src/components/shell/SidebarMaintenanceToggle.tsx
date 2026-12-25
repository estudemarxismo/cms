import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, cmsApi } from '../../lib/api.js';
import { InlineConfirm } from '../forms/index.js';
import { useToast } from '../ToastProvider.js';

/** Estado do modo manutenção devolvido por `GET /api/webmaster/maintenance`. */
interface MaintenanceState {
  /** Regra ativa na Cloudflare; `null` quando `configured` é falso. */
  enabled: boolean | null;
  /** `false` quando as três envs da Cloudflare estão ausentes no ambiente. */
  configured: boolean;
  /** Id da regra de manutenção na Cloudflare (quando configurado). */
  ruleId?: string;
}

/** Mensagem de erro do toggle/leitura + dica/detalhe acionável opcional. */
interface MaintenanceErrorInfo {
  message: string;
  hint?: string;
  detail?: string;
}

/** Fallback de mensagem do estado `Indisponível` (UX §4). */
const UNAVAILABLE_MESSAGE = 'Não foi possível verificar o modo manutenção agora.';

/**
 * Aviso quando o `POST` foi aceito (200) mas a releitura do `GET` falhou: o
 * estado exibido é `Indisponível` e não há toast de sucesso (achado A12).
 */
const UNCONFIRMED_AFTER_TOGGLE_MESSAGE =
  'A mudança foi enviada, mas não foi possível confirmar o estado agora. Use "Tentar de novo" para reler.';

/** Passo a passo exibido quando o toggle não está configurado no ambiente. */
const ENV_HINT =
  'Defina CLOUDFLARE_API_TOKEN, CLOUDFLARE_ZONE_ID e CLOUDFLARE_MAINTENANCE_RULE_ID no ambiente do CMS para habilitar o toggle.';

/**
 * Monta o detalhe técnico (pt-BR) de um erro `502 CLOUDFLARE_API_ERROR` a partir do
 * corpo devolvido pela API: a `message` real da Cloudflare (já redigida como `***`
 * pelo backend — o token nunca chega aqui) e, quando presente, o `cfCode`.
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
 * Aviso quando a releitura pós-POST confirmou um estado diferente do alvo
 * (ex.: a Cloudflare ainda não refletiu a mudança) — nunca anuncia sucesso.
 */
function describeToggleMismatch(observedEnabled: boolean): string {
  return `A mudança foi enviada, mas a releitura ainda mostra "${
    observedEnabled ? 'Em manutenção' : 'Site no ar'
  }". Tente novamente.`;
}

/**
 * Traduz um erro do toggle/leitura para uma mensagem acionável em pt-BR, sem
 * expor token. Cobre `503 MAINTENANCE_NOT_CONFIGURED` (com `hint`),
 * `502 CLOUDFLARE_API_ERROR` (com detalhe redigido + `cfCode`) e `403`.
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

/** Props de `SidebarMaintenanceToggle`. */
export interface SidebarMaintenanceToggleProps {
  /** Gate RBAC defensivo; falso ⇒ nada é renderizado nem buscado (fail-closed). */
  canManage?: boolean;
  /** Sidebar recolhida (trilho 64px): exibe só o switch, sem rótulo textual. */
  collapsed?: boolean;
}

/**
 * Controle rápido de Modo manutenção na base da sidebar (R7/B4/D2 — só
 * `canManageWebmaster`).
 *
 * - Lê o estado real em `GET /api/webmaster/maintenance` (fonte de verdade é a
 *   regra na Cloudflare); `502`/`503`/não configurado ⇒ estado `Indisponível`
 *   com switch `disabled`, mensagem acionável e `Tentar de novo` (sem travar a
 *   navegação).
 * - Clique no switch **nunca** dispara `POST`: abre `InlineConfirm`; o `POST
 *   /api/webmaster/maintenance/toggle` só sai com `{ enabled, confirm: true }`.
 * - Após o `POST` relê o `GET` (sem otimismo) antes do toast de sucesso; se a
 *   releitura falhar (ou não confirmar o estado alvo), avisa sem anunciar sucesso.
 *
 * @param props Gate RBAC (`canManage`) e estado `collapsed` da sidebar.
 * @returns O bloco de manutenção, ou `null` sem permissão.
 * @example
 * ```tsx
 * <SidebarMaintenanceToggle canManage={permissions.canManageWebmaster} collapsed={collapsed} />
 * ```
 */
export function SidebarMaintenanceToggle({
  canManage = false,
  collapsed = false,
}: SidebarMaintenanceToggleProps) {
  const { notify } = useToast();
  const [state, setState] = useState<MaintenanceState | null>(null);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorInfo, setErrorInfo] = useState<MaintenanceErrorInfo>({ message: UNAVAILABLE_MESSAGE });
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /**
   * Lê o estado da API. `silent` mantém o bloco visível (usado após o toggle,
   * quando queremos reler o estado real sem piscar `Verificando…`).
   *
   * @param silent Evita o estado `Verificando…` durante a releitura.
   * @returns O estado confirmado (`configured: true`), ou `null` quando a leitura
   *   falhou, não está configurada ou o componente desmontou (bloco vai para `Indisponível`).
   */
  const load = useCallback(async (silent = false): Promise<MaintenanceState | null> => {
    if (!silent) setPhase('loading');
    try {
      const next = await cmsApi.getMaintenance();
      if (!mountedRef.current) return null;
      if (!next || next.configured !== true) {
        // Sem envs configuradas (ou resposta incompleta): o controle não é operável.
        setState(next ?? null);
        setErrorInfo({ message: UNAVAILABLE_MESSAGE, hint: ENV_HINT });
        setPhase('error');
        return null;
      }
      setState(next);
      setPhase('ready');
      return next;
    } catch (err) {
      if (!mountedRef.current) return null;
      const info = describeMaintenanceError(err);
      setErrorInfo({ message: info.message, hint: info.hint, detail: info.detail });
      setPhase('error');
      return null;
    }
  }, []);

  useEffect(() => {
    // Fail-closed: sem permissão não busca nada.
    if (!canManage) return;
    void load();
  }, [canManage, load]);

  if (!canManage) return null;

  const enabled = state?.enabled === true;
  const statusId = 'sidebar-maintenance-status';
  const stateLabel =
    phase === 'loading'
      ? 'Verificando…'
      : phase === 'error'
        ? 'Indisponível'
        : enabled
          ? 'Em manutenção'
          : 'Site no ar';

  async function handleConfirmToggle() {
    if (!state || state.enabled === null || busy) return;
    const target = !state.enabled;
    setConfirming(false);
    setBusy(true);
    try {
      await cmsApi.toggleMaintenance(target);
      // Relê o estado REAL da fonte de verdade antes de anunciar o sucesso (sem otimismo).
      const reloaded = await load(true);
      if (!mountedRef.current) return;
      if (reloaded?.enabled === target) {
        notify({
          message: target
            ? 'Modo manutenção ATIVADO. O portal público agora redireciona para /manutencao.'
            : 'Modo manutenção desativado. O portal público voltou ao normal.',
          tone: 'success',
        });
      } else if (reloaded) {
        // A releitura funcionou, mas não confirmou o alvo: o bloco já mostra o estado real.
        notify({ message: describeToggleMismatch(reloaded.enabled === true), tone: 'error' });
      } else {
        // POST 200, mas a releitura falhou: estado Indisponível + aviso próprio, sem sucesso.
        setErrorInfo({ message: UNCONFIRMED_AFTER_TOGGLE_MESSAGE });
        notify({ message: UNCONFIRMED_AFTER_TOGGLE_MESSAGE, tone: 'error' });
      }
    } catch (err) {
      const info = describeMaintenanceError(err);
      setErrorInfo({ message: info.message, hint: info.hint, detail: info.detail });
      setPhase('error');
      notify({ message: info.message, tone: 'error' });
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  const dotClass =
    phase === 'error' ? 'text-[var(--state-error)]' : enabled ? 'text-amber-700' : 'text-emerald-700';

  return (
    <div
      data-testid="sidebar-maintenance"
      tabIndex={-1}
      aria-busy={busy}
      className="border-t border-[var(--border-hairline)] px-3 py-3 outline-none focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
    >
      {!collapsed && (
        <p className="text-[11px] font-semibold tracking-wide text-[var(--ink-secondary)]">
          Modo manutenção
        </p>
      )}

      {phase === 'loading' ? (
        <p
          data-testid="sidebar-maintenance-loading"
          className="mt-1.5 flex items-center gap-2 text-xs text-[var(--ink-muted)]"
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
          <span>Verificando…</span>
        </p>
      ) : phase === 'error' ? (
        <div className="mt-1.5 space-y-1.5" data-testid="sidebar-maintenance-unavailable">
          {!collapsed && (
            <p
              id={statusId}
              data-testid="maintenance-status"
              data-state="unavailable"
              data-enabled="false"
              title={errorInfo.message}
              className="flex items-start gap-1.5 text-xs font-semibold text-[var(--state-error)]"
            >
              <span aria-hidden="true" className={`mt-1 h-2 w-2 shrink-0 rounded-full bg-red-600`} />
              <span>Indisponível</span>
            </p>
          )}
          {!collapsed && (
            <>
              <p className="text-[11px] leading-snug text-[var(--ink-muted)]">
                {errorInfo.message}
              </p>
              {errorInfo.hint && (
                <p className="text-[11px] leading-snug text-[var(--ink-muted)]">{errorInfo.hint}</p>
              )}
              {errorInfo.detail && (
                <p
                  data-testid="maintenance-error-detail"
                  className="text-[11px] leading-snug text-[var(--ink-muted)]"
                >
                  <span className="font-medium">Detalhe da Cloudflare:</span> {errorInfo.detail}
                </p>
              )}
            </>
          )}
          {collapsed && (
            <span
              id={statusId}
              data-testid="maintenance-status"
              data-state="unavailable"
              data-enabled="false"
              className="sr-only"
            >
              Indisponível — {errorInfo.message}
            </span>
          )}
          <button
            type="button"
            data-testid="maintenance-retry-button"
            aria-label="Tentar de novo"
            onClick={() => void load()}
            className="rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            {collapsed ? '↻' : 'Tentar de novo'}
          </button>
        </div>
      ) : (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
          <p
            id={statusId}
            data-testid="maintenance-status"
            data-state="ready"
            data-enabled={enabled ? 'true' : 'false'}
            className={`flex items-center gap-1.5 text-xs font-semibold ${dotClass}`}
          >
            <span aria-hidden="true" className="text-[10px]">
              ●
            </span>
            {collapsed ? <span className="sr-only">{stateLabel}</span> : <span>{stateLabel}</span>}
          </p>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Modo manutenção"
            aria-describedby={statusId}
            data-testid="maintenance-toggle"
            disabled={busy}
            onClick={() => setConfirming(true)}
            className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-[var(--border-control)] p-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60 ${
              enabled ? 'bg-red-700' : 'bg-[var(--surface-subtle)]'
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-4 w-4 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none ${
                enabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      )}

      {confirming && state && state.enabled !== null && (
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
          onConfirm={() => void handleConfirmToggle()}
          onCancel={() => setConfirming(false)}
          className="mt-2"
        />
      )}
    </div>
  );
}
