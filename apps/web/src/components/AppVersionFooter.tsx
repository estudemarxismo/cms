/**
 * Rodapé de status/versão do CMS (`GET /api/version`, issue #64) — migrado para
 * o rodapé da barra lateral no redesign do shell (R1 / UX `redesign-shell-dashboard.md` §4).
 *
 * ## Comportamento
 * - Consulta o endpoint **uma única vez no boot do shell** (guard por `useRef`:
 *   um segundo `useEffect` do StrictMode não dispara uma segunda rede).
 * - **Tolerante a falha:** se o endpoint não responder (offline, 5xx, JSON
 *   inesperado) o estado do sistema continua visível — a versão apenas não aparece.
 * - Formato da versão: `v0.1.0 · 1577e3d · 16/12 15:42`, omitindo as partes
 *   indisponíveis (`commit`/`builtAt` são `null` quando o build não os injetou).
 */
import { useEffect, useRef, useState } from 'react';
import { fetchApiVersion, type ApiVersionInfo } from '../lib/api.js';

/** `2026-12-16T15:42:00Z` → `16/12 15:42` (hora local), ou `null` se inválido. */
export function formatBuiltAt(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mi = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${mi}`;
}

/** Monta as partes visíveis: `vX.Y.Z` sempre; `commit` e data só quando existem. */
export function formatVersionLabel(info: ApiVersionInfo): string {
  const parts = [`v${info.version}`];
  if (info.commit) parts.push(info.commit);
  const builtAt = formatBuiltAt(info.builtAt);
  if (builtAt) parts.push(builtAt);
  return parts.join(' · ');
}

/** Estado do healthcheck da API exibido no rodapé da sidebar. */
export type ApiStatus = 'checking' | 'online' | 'offline';

/** Props do `AppVersionFooter`. */
export interface AppVersionFooterProps {
  /** Estado do `/api/health` (default `'online'`). */
  apiStatus?: ApiStatus;
  /** Quando `true` (trilho de 64px), exibe só o indicador com rótulo acessível. */
  collapsed?: boolean;
}

/**
 * Rodapé de status/versão exibido no pé da sidebar: `Sistema no ar · v{semver}`,
 * `Sistema indisponível` ou `Verificando sistema…`.
 *
 * @param props Estado da API e flag de sidebar recolhida.
 * @returns O bloco de status (sempre presente) + a linha de versão quando disponível.
 * @example
 * ```tsx
 * <AppVersionFooter apiStatus="online" collapsed={false} />
 * // "Sistema no ar · v0.15.0"
 * ```
 */
export function AppVersionFooter({ apiStatus = 'online', collapsed = false }: AppVersionFooterProps) {
  const [info, setInfo] = useState<ApiVersionInfo | null>(null);
  const fetchedRef = useRef(false);

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    let active = true;
    fetchApiVersion()
      .then((result) => {
        if (active && result) setInfo(result);
      })
      .catch(() => {
        // Silencioso por design: sem versão, o status do sistema segue visível.
      });
    return () => {
      active = false;
    };
  }, []);

  const statusLabel =
    apiStatus === 'checking'
      ? 'Verificando sistema…'
      : apiStatus === 'offline'
        ? 'Sistema indisponível'
        : 'Sistema no ar';
  const dotClass =
    apiStatus === 'online'
      ? 'bg-emerald-600'
      : apiStatus === 'offline'
        ? 'bg-red-600'
        : 'bg-amber-400';

  const label = info ? formatVersionLabel(info) : null;
  const visibleText =
    apiStatus === 'online' && label ? `${statusLabel} · v${info!.version}` : statusLabel;
  const title = info
    ? [`Versão ${info.version}`, info.commit ?? null, formatBuiltAt(info.builtAt)]
        .filter(Boolean)
        .join(' · ')
    : statusLabel;

  return (
    <div
      data-testid="app-version-footer"
      className="shrink-0 border-t border-[var(--border-hairline)] px-3 py-2.5"
    >
      {collapsed ? (
        <span
          data-testid="api-status"
          role="img"
          aria-label={visibleText}
          title={`${visibleText} · ${title}`}
          className={`mx-auto block h-2.5 w-2.5 rounded-full ${dotClass}`}
        />
      ) : (
        <div className="flex min-w-0 flex-col gap-0.5">
          <span
            data-testid="api-status"
            title={title}
            className="flex items-center gap-1.5 font-mono text-[11px] text-[var(--ink-secondary)]"
          >
            <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
            <span className="truncate">{visibleText}</span>
          </span>
          {label && info && (
            <span
              data-testid="app-version-label"
              title={title}
              className="truncate font-mono text-[10px] text-[var(--ink-muted)]"
            >
              {label}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
