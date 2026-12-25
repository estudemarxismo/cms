import { useEffect, type RefObject } from 'react';
import type { MeResponse } from '@estudemarxismo/shared';

/**
 * Contexto de `useWebmasterDeepLink` — estado do App necessário aos efeitos de entrada.
 *
 * @example
 * ```tsx
 * const context: WebmasterDeepLinkContext = {
 *   sessionChecked,
 *   session,
 *   activeSection,
 *   titleRef,
 *   onOpenWebmaster: openWebmaster,
 * };
 * ```
 */
export interface WebmasterDeepLinkContext {
  /** `true` depois que o `GET /api/me` resolveu (com ou sem sessão). */
  sessionChecked: boolean;
  /** Sessão atual (`null` antes do login) — só `permissions` importa aqui. */
  session: Pick<MeResponse, 'permissions'> | null;
  /** Seção ativa do painel; o foco no título só dispara ao entrar em `webmaster`. */
  activeSection: string;
  /** Ref do `<h1>` da Área do Webmaster (recebe foco ao entrar na seção). */
  titleRef: RefObject<HTMLHeadingElement | null>;
  /**
   * Abre a seção Webmaster (callback estável — `useCallback` no chamador).
   * `maintenance: true` sinaliza o bookmark legado `?wm=maintenance` (D2): o App
   * foca o toggle de manutenção da sidebar em vez do título.
   */
  onOpenWebmaster: (options: { maintenance: boolean }) => void;
  /**
   * Quando `true`, o foco do deep-link foi pedido para o toggle da sidebar (D2) —
   * o `<h1>` não rouba o foco.
   */
  skipTitleFocus?: boolean;
}

/**
 * Efeitos de entrada da Área do Webmaster (issue #153 / #198): deep-link
 * `?wm=<slug>` e foco inicial no `<h1>` da seção.
 *
 * - **Deep-link:** entra direto na seção quando a URL tem `wm`, mas SÓ com
 *   `canManageWebmaster` — o gate RBAC precede o parse e `?wm=` nunca concede acesso.
 * - **`?wm=maintenance` (D2):** abre a seção (aba `header` pelo parse do
 *   `WebmasterTabs`) e sinaliza `maintenance: true` para o foco no toggle da sidebar.
 * - **Foco:** o `<h1>` (`tabIndex=-1`) recebe o foco só ao ENTRAR na seção; com o
 *   foco pedido para a sidebar (`skipTitleFocus`) ele não rouba o foco.
 *
 * @param context Sessão, seção ativa, ref do título e abridor da seção Webmaster.
 * @returns Nada — os efeitos são o próprio contrato.
 * @example
 * ```tsx
 * const titleRef = useRef<HTMLHeadingElement | null>(null);
 * const openWebmaster = useCallback((opts?: { maintenance?: boolean }) => {
 *   setActiveSection('webmaster');
 * }, []);
 * useWebmasterDeepLink({
 *   sessionChecked,
 *   session,
 *   activeSection,
 *   titleRef,
 *   onOpenWebmaster: openWebmaster,
 * });
 * ```
 */
export function useWebmasterDeepLink({
  sessionChecked,
  session,
  activeSection,
  titleRef,
  onOpenWebmaster,
  skipTitleFocus = false,
}: WebmasterDeepLinkContext): void {
  useEffect(() => {
    if (!sessionChecked || !session || typeof window === 'undefined') return;
    if (!session.permissions.canManageWebmaster) return;
    const params = new URLSearchParams(window.location.search);
    if (params.has('wm')) {
      onOpenWebmaster({ maintenance: params.get('wm') === 'maintenance' });
    }
  }, [sessionChecked, session, onOpenWebmaster]);

  useEffect(() => {
    if (skipTitleFocus) return;
    if (activeSection === 'webmaster' && session?.permissions.canManageWebmaster) {
      titleRef.current?.focus();
    }
  }, [activeSection, session?.permissions.canManageWebmaster, titleRef, skipTitleFocus]);
}
