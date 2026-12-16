/** Mínimo de um evento de teclado para reconhecer o atalho de ação principal. */
export interface PrimaryShortcutEventLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

/**
 * Identifica Ctrl+Enter (Windows/Linux) ou Cmd+Enter (macOS) para disparar
 * a ação principal do contexto ativo sem interferir no Enter simples
 * (que quebra linha normalmente em campos <textarea> e no editor).
 */
export function isPrimaryActionShortcut(event: PrimaryShortcutEventLike): boolean {
  return event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.altKey;
}
