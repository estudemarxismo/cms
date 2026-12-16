import { useEffect, type RefObject } from 'react';

/** Elementos que participam da ordem natural de tabulação dentro do container. */
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'iframe',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function getFocusable(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true',
  );
}

/**
 * Prende o foco do teclado dentro de `containerRef` enquanto `active` for `true`
 * (Issue #54 — Fase 4.4).
 *
 * Comportamento (padrão WAI-ARIA para diálogos modais):
 * 1. ao ativar, move o foco para o primeiro elemento focável do container
 *    (o container em si, se não houver nenhum — por isso ele deve aceitar foco
 *    com `tabIndex={-1}`);
 * 2. `Tab` no último elemento volta ao primeiro; `Shift+Tab` no primeiro vai ao
 *    último — o foco nunca escapa do container;
 * 3. ao desativar/desmontar, devolve o foco ao elemento que estava focado antes
 *    (o gatilho que abriu o diálogo).
 *
 * `Esc` permanece responsabilidade de cada diálogo (o handler fica no componente),
 * o que evita conflito com overlays aninhados.
 */
export function useFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  active: boolean = true,
): void {
  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;

    // 1. Foco inicial dentro do diálogo.
    const initial = getFocusable(container);
    (initial[0] ?? container).focus();

    // 2. Ciclo de foco no Tab/Shift+Tab.
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Tab') return;
      const focusable = getFocusable(container!);
      if (focusable.length === 0) {
        event.preventDefault();
        container!.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const current = document.activeElement as HTMLElement | null;
      const insideContainer = current !== null && container!.contains(current);

      if (event.shiftKey) {
        if (!insideContainer || current === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!insideContainer || current === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true);
      // 3. Devolve o foco ao gatilho.
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [containerRef, active]);
}
