/**
 * Rótulo de papel exibido na sidebar, no login dev e nas mensagens do App —
 * fonte única do mapa `{ escritor: 'Escritor', revisor: 'Editor', webmaster: 'Webmaster' }`
 * (achado A13 do parecer `redesign-shell-dashboard`, issue #198).
 *
 * `UsersView` mantém o seu próprio `Revisor / Editor`: é o rótulo da tela de
 * administração de equipe, não uma cópia deste mapa.
 */
import type { UserRole } from '@estudemarxismo/shared';

/**
 * Rótulos de exibição dos papéis do contrato (`UserRole`). Fonte única: use
 * este mapa (ou `roleLabel`) em vez de recriar o literal em cada tela.
 *
 * @example
 * ```ts
 * ROLE_LABELS.revisor; // 'Editor'
 * ```
 */
export const ROLE_LABELS: Record<UserRole, string> = {
  escritor: 'Escritor',
  revisor: 'Editor',
  webmaster: 'Webmaster',
};

/**
 * Devolve o rótulo visível do papel; valor fora do contrato cai no código cru
 * (defensivo para sessão/cache antigos).
 *
 * @param role Papel do usuário (`escritor`, `revisor` ou `webmaster`).
 * @returns Rótulo de exibição (`Escritor`, `Editor` ou `Webmaster`), ou o próprio `role` quando fora do contrato.
 * @example
 * ```ts
 * roleLabel('revisor'); // 'Editor'
 * roleLabel('desconhecido' as UserRole); // 'desconhecido'
 * ```
 */
export function roleLabel(role: UserRole): string {
  return ROLE_LABELS[role] ?? role;
}
