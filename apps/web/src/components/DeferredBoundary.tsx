import { Suspense, type ReactNode } from 'react';

export interface DeferredBoundaryProps {
  /** Nome legível do módulo sob demanda, usado no texto do fallback (ex.: "o editor rico"). */
  label: string;
  /**
   * Classe extra aplicada ao container do fallback. Útil para blocos que não são
   * cards de conteúdo (ex.: overlay de histórico).
   */
  fallbackClassName?: string;
  children: ReactNode;
}

/**
 * Boundary de carregamento dos módulos pesados carregados sob demanda (`React.lazy`).
 *
 * Fase 4.7 (#57) — o bundle do CMS web carregava ~1 MB em um único chunk, com o editor
 * rico (tiptap) e o preview MDX no caminho crítico da primeira pintura. Com o *lazy*,
 * o carregamento desses módulos vira um `import()` dinâmico e este boundary é o que o
 * usuário vê no intervalo.
 *
 * Acessibilidade: `role="status"` + `aria-live="polite"` anunciam o carregamento sem
 * roubar o foco; o spinner é decorativo (`aria-hidden`) e o texto descreve o que está
 * chegando. O fallback ocupa o lugar do conteúdo final (mesma região do layout), então
 * não há salto de layout perceptível.
 */
export function DeferredBoundary({ label, fallbackClassName = '', children }: DeferredBoundaryProps) {
  return (
    <Suspense
      fallback={
        <div
          role="status"
          aria-live="polite"
          data-testid="deferred-boundary-fallback"
          className={`cms-card flex min-h-40 w-full items-center justify-center gap-2.5 p-8 text-sm text-[var(--ink-muted)] ${fallbackClassName}`.trim()}
        >
          <span
            aria-hidden="true"
            className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--border-hairline)] border-t-[var(--accent)] motion-reduce:animate-none"
          />
          <span>Carregando {label}…</span>
        </div>
      }
    >
      {children}
    </Suspense>
  );
}
