/**
 * Rodapé discreto com a versão do CMS no ar (`GET /api/version`, issue #64).
 *
 * ## Comportamento
 * - Consulta o endpoint **uma única vez no boot do shell** (guard por `useRef`:
 *   um segundo `useEffect` do StrictMode não dispara uma segunda rede).
 * - **Tolerante a falha:** se o endpoint não responder (offline, 5xx, JSON
 *   inesperado) o rodapé simplesmente **não renderiza** — é informação acessória,
 *   nunca deve poluir o painel nem virar erro visível.
 * - Formato: `v0.1.0 · 1577e3d · 16/12 15:42`, omitindo as partes indisponíveis
 *   (`commit`/`builtAt` são `null` quando o build não os injetou).
 *
 * Respeita os tokens de design (`--ink-muted`, `--border-hairline`) e os 3 temas.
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

export function AppVersionFooter() {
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
        // Silencioso por design: sem versão, o rodapé não aparece.
      });
    return () => {
      active = false;
    };
  }, []);

  if (!info) return null;

  const label = formatVersionLabel(info);
  const title = [
    `Versão ${info.version}`,
    info.commit ? `commit ${info.commit}` : null,
    info.builtAt ? `build ${info.builtAt}` : null,
    `ambiente ${info.env}`,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <footer
      data-testid="app-version-footer"
      className="shrink-0 border-t border-[var(--border-hairline)] bg-[var(--surface-card)]/60 px-4 py-3 sm:px-6"
    >
      <div className="mx-auto flex max-w-[1600px] items-center justify-end">
        <span title={title} className="font-mono text-[11px] text-[var(--ink-muted)]">
          {label}
        </span>
      </div>
    </footer>
  );
}
