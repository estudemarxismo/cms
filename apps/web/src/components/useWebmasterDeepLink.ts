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
  /** Ref do `<h2>` da Área do Webmaster (recebe foco ao entrar na seção). */
  titleRef: RefObject<HTMLHeadingElement | null>;
  /** Abre a seção Webmaster (callback estável — `useCallback` no chamador). */
  onOpenWebmaster: () => void;
}

/**
 * Efeitos de entrada da Área do Webmaster (issue #153): deep-link `?wm=<slug>` e foco
 * inicial no `<h2>` da seção.
 *
 * - **Deep-link:** entra direto na seção quando a URL tem `wm`, mas SÓ com
 *   `canManageWebmaster` — o gate RBAC precede o parse e `?wm=` nunca concede acesso.
 *   Sem `?wm=` na URL inicial o CMS continua abrindo em "Meus Rascunhos".
 * - **Foco:** o `<h2>` (`tabIndex=-1`) recebe o foco só ao ENTRAR na seção; alternar de
 *   aba não re-dispara (a seção não muda), preservando o foco no botão da aba.
 *
 * @param context Sessão, seção ativa, ref do título e abridor da seção Webmaster.
 * @returns Nada — os dois efeitos são o próprio contrato.
 *
 * @example
 * ```tsx
 * const titleRef = useRef<HTMLHeadingElement | null>(null);
 * const openWebmaster = useCallback(() => setActiveSection('webmaster'), []);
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
}: WebmasterDeepLinkContext): void {
  useEffect(() => {
    if (!sessionChecked || !session || typeof window === 'undefined') return;
    if (!session.permissions.canManageWebmaster) return;
    if (new URLSearchParams(window.location.search).has('wm')) onOpenWebmaster();
  }, [sessionChecked, session, onOpenWebmaster]);

  useEffect(() => {
    if (activeSection === 'webmaster' && session?.permissions.canManageWebmaster) {
      titleRef.current?.focus();
    }
  }, [activeSection, session?.permissions.canManageWebmaster, titleRef]);
}
