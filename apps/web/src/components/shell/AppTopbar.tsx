import { Menu, Plus, Search } from 'lucide-react';

/** Props de `AppTopbar`. */
export interface AppTopbarProps {
  /** Título da seção atual (última parte da trilha). */
  sectionTitle: string;
  /** `true` na Home (`Início` como única parte da trilha). */
  isHome: boolean;
  /** Volta à Home (guardado pelo `navigateWithEditorGuard` no App). */
  onGoHome: () => void;
  /** Termo da busca rápida da topbar (Onda 1 — P2). */
  searchValue: string;
  /** Atualiza o termo digitado. */
  onSearchChange: (value: string) => void;
  /** `Enter` no campo de busca: aplica/redireciona (P2/U5). */
  onSearchSubmit: () => void;
  /** Abre o editor virtual de novo conteúdo (botão único `+ Novo Conteúdo`). */
  onNewContent: () => void;
  /** Abre o drawer móvel (`☰`, só em `< 768px`). */
  onOpenDrawer: () => void;
  /** Estado do drawer (para `aria-expanded`/`aria-label` do `☰`). */
  drawerOpen: boolean;
}

/**
 * Barra superior do shell (56px): `☰` móvel, trilha de navegação
 * (`<nav aria-label="Trilha de navegação">`), busca rápida (`Enter` aplica —
 * P2/Onda 1, oculta em `< 768px`) e o botão único `+ Novo Conteúdo`
 * (visível em qualquer seção, inclusive no erro da Home).
 *
 * @param props Título, busca, navegação e ações (ver `AppTopbarProps`).
 * @returns O `<header>` do shell (landmark *banner*).
 * @example
 * ```tsx
 * <AppTopbar
 *   sectionTitle="Meus Rascunhos"
 *   isHome={false}
 *   onGoHome={goHome}
 *   searchValue={term}
 *   onSearchChange={setTerm}
 *   onSearchSubmit={applySearch}
 *   onNewContent={createNewDraft}
 *   onOpenDrawer={() => setDrawerOpen(true)}
 *   drawerOpen={drawerOpen}
 * />
 * ```
 */
export function AppTopbar({
  sectionTitle,
  isHome,
  onGoHome,
  searchValue,
  onSearchChange,
  onSearchSubmit,
  onNewContent,
  onOpenDrawer,
  drawerOpen,
}: AppTopbarProps) {
  return (
    <header
      data-testid="app-topbar"
      className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-[var(--border-hairline)] bg-[var(--surface-card)]/95 px-4 backdrop-blur-sm sm:px-6"
    >
      <button
        type="button"
        data-testid="mobile-nav-toggle"
        aria-expanded={drawerOpen}
        aria-controls="cms-sidebar-drawer"
        aria-label={drawerOpen ? 'Fechar menu de navegação' : 'Abrir menu de navegação'}
        onClick={onOpenDrawer}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink)] md:hidden"
      >
        <Menu className="h-4 w-4" aria-hidden="true" />
      </button>

      <nav aria-label="Trilha de navegação" className="min-w-0 flex-1">
        <ol className="flex min-w-0 items-center gap-1.5 text-sm">
          {isHome ? (
            <li
              aria-current="page"
              data-testid="topbar-section-title"
              className="truncate font-display font-bold tracking-tight text-[var(--ink)]"
            >
              Início
            </li>
          ) : (
            <>
              <li className="shrink-0">
                <button
                  type="button"
                  onClick={onGoHome}
                  className="rounded px-1 py-0.5 text-[var(--ink-secondary)] transition-colors hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                >
                  Início
                </button>
              </li>
              <li aria-hidden="true" className="shrink-0 text-[var(--ink-muted)]">
                /
              </li>
              <li
                aria-current="page"
                data-testid="topbar-section-title"
                className="truncate font-medium text-[var(--ink)]"
              >
                {sectionTitle}
              </li>
            </>
          )}
        </ol>
      </nav>

      <form
        role="search"
        aria-label="Busca rápida"
        className="hidden md:block"
        onSubmit={(event) => {
          event.preventDefault();
          onSearchSubmit();
        }}
      >
        <label htmlFor="topbar-search" className="sr-only">
          Buscar no acervo ou rascunhos
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]"
            aria-hidden="true"
          />
          <input
            id="topbar-search"
            type="search"
            value={searchValue}
            onChange={(event) => onSearchChange(event.target.value)}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Buscar no acervo ou rascunhos…"
            className="cms-input h-9 w-56 py-1.5 pl-8 text-xs lg:w-64"
          />
        </div>
      </form>

      <button
        type="button"
        data-testid="topbar-new-content"
        aria-label="Novo Conteúdo"
        onClick={onNewContent}
        className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] sm:px-4"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">Novo Conteúdo</span>
        <span className="sm:hidden">Novo</span>
      </button>
    </header>
  );
}
