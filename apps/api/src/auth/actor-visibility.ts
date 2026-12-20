import type { UserRole } from '@estudemarxismo/shared';

/**
 * Resolve o ator de um evento de histórico aplicando o menor privilégio de PII:
 * só o `webmaster` recebe o e-mail; os demais papéis (papéis de conteúdo)
 * recebem apenas o nome, suficiente para a linha do tempo.
 *
 * Um nome nunca é derivado do e-mail quando o leitor não pode vê-lo — se o
 * `LEFT JOIN users` não resolver nome nem e-mail visível, devolve `null` e o
 * evento cai no fallback pelo id do ator (`mapRevisionEventToHistory`).
 *
 * @param role Papel de quem está lendo o histórico (`c.get('user').role`).
 * @param actor Nome/e-mail crus do `LEFT JOIN users` (ambos podem vir nulos).
 * @returns Ator pronto para `mapRevisionEventToHistory`, ou `null` sem ator visível.
 * @example
 * ```ts
 * resolveHistoryActor('revisor', { name: 'Ana', email: 'ana@estudemarxismo.test' });
 * // → { name: 'Ana', email: '' }
 * resolveHistoryActor('webmaster', { name: 'Ana', email: 'ana@estudemarxismo.test' });
 * // → { name: 'Ana', email: 'ana@estudemarxismo.test' }
 * ```
 */
export function resolveHistoryActor(
  role: UserRole,
  actor: { name: string | null; email: string | null },
): { name: string; email: string } | null {
  const email = role === 'webmaster' ? (actor.email ?? '') : '';
  const name = actor.name || email;
  return name ? { name, email } : null;
}
