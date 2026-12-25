import type { ComponentType, ReactNode, RefObject } from 'react';
import {
  BookOpen,
  ClipboardCheck,
  FileEdit,
  FolderOpen,
  House,
  LogOut,
  SlidersHorizontal,
  Users,
  X,
  type LucideProps,
} from 'lucide-react';
import type { User } from '@estudemarxismo/shared';
import { AppVersionFooter, type ApiStatus } from '../AppVersionFooter.js';

/** Ordem e rótulo dos grupos da sidebar (UX §4 — microcopy final). */
export const SIDEBAR_GROUPS = ['CONTEÚDO', 'PUBLICAÇÃO', 'SITE', 'ADMINISTRAÇÃO'] as const;

/** Grupo semântico de um item da sidebar. */
export type SidebarGroup = (typeof SIDEBAR_GROUPS)[number];

/** Item de navegação exibido na sidebar (filtrado pelo RBAC no App). */
export interface SidebarNavEntry {
  /** Id da seção (`home`, `drafts`, `catalog`, `files`, `review`, `webmaster`, `users`). */
  id: string;
  /** Rótulo visível e nome acessível (com contagem quando houver badge). */
  label: string;
  /** Grupo de exibição (`CONTEÚDO`, `PUBLICAÇÃO`, `SITE`, `ADMINISTRAÇÃO`). */
  group: SidebarGroup;
  /** Contagem do badge; `0`/`null`/`undefined` não renderiza badge. */
  badge?: number | null;
}

/** Props de `AppSidebar`. */
export interface AppSidebarProps {
  /** Sidebar recolhida (trilho 64px). */
  collapsed: boolean;
  /** Alterna 256px ↔ 64px (botão «/»). */
  onToggleCollapsed: () => void;
  /** Itens visíveis do papel da sessão (já filtrados pelo RBAC). */
  entries: SidebarNavEntry[];
  /** Seção ativa. */
  activeSection: string;
  /** `true` com editor aberto (o item ativo deixa de ser `aria-current`). */
  isEditorOpen: boolean;
  /** `true` enquanto o resumo da Home (badges) ainda não chegou. */
  badgesLoading?: boolean;
  /** Usuário da sessão. */
  user: User;
  /** Estado do `/api/health` para o rodapé. */
  apiStatus: ApiStatus;
  /** Logout em curso (desabilita o botão). */
  loggingOut: boolean;
  /** Navegação guardada (`navigateWithEditorGuard` no App). */
  onNavigate: (id: string, label: string) => void;
  /** Logout guardado. */
  onLogout: () => void;
  /** Slot do `SidebarMaintenanceToggle` (só `webmaster`). */
  maintenanceSlot?: ReactNode;
  /** Ref do bloco de manutenção (foco do deep-link `?wm=maintenance` — D2). */
  maintenanceRef?: RefObject<HTMLDivElement | null>;
  /** `true` quando renderizada dentro do drawer móvel. */
  drawer?: boolean;
  /** Fecha o drawer (botão `✕` — primeiro focável do drawer). */
  onCloseDrawer?: () => void;
}

/** Ícones por seção (reaproveita os lucide já presentes no chunk inicial). */
const SECTION_ICONS: Record<string, ComponentType<LucideProps>> = {
  home: House,
  drafts: FileEdit,
  catalog: BookOpen,
  files: FolderOpen,
  review: ClipboardCheck,
  webmaster: SlidersHorizontal,
  users: Users,
};

const DASHBOARD_ROLE_LABELS: Record<User['role'], string> = {
  escritor: 'Escritor',
  revisor: 'Editor',
  webmaster: 'Webmaster',
};

/** Rótulo do papel exibido ao lado do nome do usuário na sidebar. */
function roleLabel(role: User['role']): string {
  return DASHBOARD_ROLE_LABELS[role] ?? role;
}

/**
 * Barra lateral principal do shell (256px expandida / 64px trilho / drawer
 * móvel) — substitui o `<header>` horizontal (ADR-0019).
 *
 * Grupos por domínio (`CONTEÚDO`, `PUBLICAÇÃO`, `SITE`, `ADMINISTRAÇÃO`) com
 * `aria-label` próprio; item ativo com `aria-current="page"`; badge só quando
 * há contagem (`0` nunca aparece); no trilho o `aria-label`/tooltip carrega o
 * rótulo e a contagem (`Rascunhos (12)`). Rodapé com status/versão
 * (`AppVersionFooter`) e usuário + `Sair` (`aria-label="Sair do CMS"`).
 *
 * @param props Navegação visível, estado recolhido, usuário e slots (ver `AppSidebarProps`).
 * @returns O conteúdo da sidebar (sem o `<aside>`/drawer — o App decide o container).
 * @example
 * ```tsx
 * <aside id="cms-sidebar" aria-label="Navegação principal">
 *   <AppSidebar
 *     collapsed={collapsed}
 *     onToggleCollapsed={toggleSidebar}
 *     entries={entries}
 *     activeSection={activeSection}
 *     isEditorOpen={Boolean(activeDraft)}
 *     user={user}
 *     apiStatus={apiStatus}
 *     loggingOut={loggingOut}
 *     onNavigate={navigateSection}
 *     onLogout={handleLogout}
 *   />
 * </aside>
 * ```
 */
export function AppSidebar({
  collapsed,
  onToggleCollapsed,
  entries,
  activeSection,
  isEditorOpen,
  badgesLoading = false,
  user,
  apiStatus,
  loggingOut,
  onNavigate,
  onLogout,
  maintenanceSlot,
  maintenanceRef,
  drawer = false,
  onCloseDrawer,
}: AppSidebarProps) {
  const compact = !drawer && collapsed;
  const initials =
    user.name.trim().length > 0
      ? user.name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part[0]?.toUpperCase() ?? '')
          .join('')
      : 'EM';

  return (
    <div className="flex h-full min-h-0 flex-col">
      {drawer && (
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-3 py-2.5">
          <span className="font-display text-sm font-bold tracking-tight text-[var(--ink)]">
            Estude Marxismo
          </span>
          <button
            type="button"
            data-testid="sidebar-drawer-close"
            aria-label="Fechar menu"
            onClick={onCloseDrawer}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border-hairline)] text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div
        className={`flex shrink-0 items-center gap-2.5 border-b border-[var(--border-hairline)] px-3 py-3 ${
          compact ? 'flex-col' : 'justify-between'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] p-1.5">
            <img src="/brand/logo-simbolo.svg" alt="" className="h-5 w-5" />
          </span>
          {!compact && (
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-display text-sm font-bold tracking-tight text-[var(--ink)]">
                Estude Marxismo
              </span>
              <span className="block text-[11px] text-[var(--ink-muted)]">Central Editorial</span>
            </span>
          )}
        </div>

        {!drawer && (
          <button
            type="button"
            data-testid="sidebar-collapse-toggle"
            aria-expanded={!collapsed}
            aria-controls="cms-sidebar"
            aria-label={collapsed ? 'Expandir menu lateral' : 'Recolher menu lateral'}
            title={collapsed ? 'Expandir menu lateral (Ctrl+B / Ctrl+\\)' : 'Recolher menu lateral (Ctrl+B / Ctrl+\\)'}
            onClick={onToggleCollapsed}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-base leading-none font-semibold text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] max-md:h-11 max-md:w-11"
          >
            <span aria-hidden="true">{collapsed ? '»' : '«'}</span>
          </button>
        )}
      </div>

      <nav
        aria-label="Seções do CMS"
        className="min-h-0 flex-1 overflow-y-auto px-2 py-3"
        data-testid="app-sidebar-nav"
      >
        {SIDEBAR_GROUPS.map((group) => {
          const groupEntries = entries.filter((entry) => entry.group === group);
          if (groupEntries.length === 0) return null;
          return (
            <div key={group} role="group" aria-label={group} className="mb-3 last:mb-0">
              {!compact && (
                <p
                  aria-hidden="true"
                  className="px-2 pb-1 font-mono text-[11px] font-semibold tracking-wider text-[var(--ink-muted)]"
                >
                  {group}
                </p>
              )}
              <ul className="space-y-0.5">
                {groupEntries.map((entry) => {
                  const Icon = SECTION_ICONS[entry.id] ?? FileEdit;
                  const isCurrent = activeSection === entry.id && !isEditorOpen;
                  const count = typeof entry.badge === 'number' && entry.badge > 0 ? entry.badge : 0;
                  const accessibleName = count > 0 ? `${entry.label} (${count})` : entry.label;
                  return (
                    <li key={entry.id}>
                      <button
                        type="button"
                        data-testid={`sidebar-item-${entry.id}`}
                        aria-current={isCurrent ? 'page' : undefined}
                        aria-label={accessibleName}
                        title={compact ? accessibleName : undefined}
                        onClick={() => onNavigate(entry.id, entry.label)}
                        className={`relative flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-[-2px] ${
                          compact ? 'justify-center px-0' : ''
                        } ${
                          isCurrent
                            ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent)]'
                            : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        {!compact && <span className="min-w-0 flex-1 truncate text-left">{entry.label}</span>}
                        {badgesLoading && !compact ? (
                          <span
                            aria-hidden="true"
                            data-testid={`sidebar-badge-loading-${entry.id}`}
                            className="h-5 w-5 animate-pulse rounded bg-[var(--surface-subtle)] motion-reduce:animate-none"
                          />
                        ) : count > 0 && !compact ? (
                          <span
                            data-testid={`sidebar-badge-${entry.id}`}
                            aria-hidden="true"
                            className="rounded-full bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--ink-secondary)]"
                          >
                            {count}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {maintenanceSlot && (
        <div
          ref={maintenanceRef}
          data-testid="sidebar-maintenance-region"
          tabIndex={-1}
          className="shrink-0 outline-none"
        >
          {maintenanceSlot}
        </div>
      )}

      <div className="shrink-0 border-t border-[var(--border-hairline)]">
        <div
          data-testid="sidebar-user"
          className={`flex items-center gap-2 px-3 py-3 ${compact ? 'flex-col' : 'justify-between'}`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--ink)] font-mono text-[10px] font-semibold text-[var(--on-accent)]"
            >
              {initials}
            </span>
            {!compact && (
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-xs font-semibold text-[var(--ink)]">
                  {user.name}
                </span>
                <span className="block text-[11px] text-[var(--ink-muted)]">{roleLabel(user.role)}</span>
              </span>
            )}
          </div>
          <button
            type="button"
            data-testid="logout-button"
            disabled={loggingOut}
            title="Sair / trocar usuário"
            aria-label="Sair do CMS"
            onClick={onLogout}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-[var(--accent)] disabled:opacity-60 ${
              compact ? 'h-8 w-8 justify-center' : 'px-2.5 py-1.5'
            }`}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            {!compact && <span>{loggingOut ? 'Saindo...' : 'Sair'}</span>}
          </button>
        </div>
        <AppVersionFooter apiStatus={apiStatus} collapsed={compact} />
      </div>
    </div>
  );
}
