/**
 * Preferências visuais do shell persistidas em `localStorage` — spec
 * `docs/specs/redesign-shell-dashboard.md` §2.1 (chaves `cms.sidebar.collapsed`
 * e `cms.files.viewMode`). Leitura defensiva com fallback (expandida / Blocos).
 */

/** Chave da preferência de sidebar recolhida (`'true' | 'false'`). */
export const SIDEBAR_COLLAPSED_STORAGE_KEY = 'cms.sidebar.collapsed';

/** Chave da preferência de visualização em Arquivos (`'grid' | 'list'`). */
export const FILES_VIEW_MODE_STORAGE_KEY = 'cms.files.viewMode';

/** Modo de visualização da biblioteca de arquivos (`Blocos` = grid, `Lista` = list). */
export type FilesViewMode = 'grid' | 'list';

/** Lê uma chave de `localStorage` sem lançar (modo privado / storage bloqueado). */
function safeGet(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Grava uma chave de `localStorage` sem lançar. */
function safeSet(key: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch {
    // Preferência visual não é crítica: storage indisponível mantém o default.
  }
}

/**
 * Lê a preferência de sidebar recolhida. Só `'true'` recolhe; qualquer outro
 * valor (ausente, inválido, storage bloqueado) cai em expandida (`false`).
 *
 * @returns `true` quando a sidebar deve nascer recolhida.
 * @example
 * ```ts
 * window.localStorage.setItem('cms.sidebar.collapsed', 'true');
 * readSidebarCollapsed(); // true
 * ```
 */
export function readSidebarCollapsed(): boolean {
  return safeGet(SIDEBAR_COLLAPSED_STORAGE_KEY) === 'true';
}

/**
 * Persiste a preferência de sidebar recolhida (`'true'` / `'false'`).
 *
 * @param collapsed Novo estado da preferência (expandida = `false`).
 * @returns Nada — grava em `localStorage` quando disponível.
 * @example
 * ```ts
 * writeSidebarCollapsed(true);
 * window.localStorage.getItem('cms.sidebar.collapsed'); // 'true'
 * ```
 */
export function writeSidebarCollapsed(collapsed: boolean): void {
  safeSet(SIDEBAR_COLLAPSED_STORAGE_KEY, collapsed ? 'true' : 'false');
}

/**
 * Lê a preferência de visualização de Arquivos (`'list'` só quando salvo; o
 * resto cai em `'grid'` = Blocos).
 *
 * @returns `'grid'` ou `'list'`.
 * @example
 * ```ts
 * readFilesViewMode(); // 'grid' (default)
 * ```
 */
export function readFilesViewMode(): FilesViewMode {
  return safeGet(FILES_VIEW_MODE_STORAGE_KEY) === 'list' ? 'list' : 'grid';
}

/**
 * Persiste a preferência de visualização de Arquivos.
 *
 * @param mode `'grid'` (Blocos) ou `'list'` (Lista).
 * @returns Nada — grava em `localStorage` quando disponível.
 * @example
 * ```ts
 * writeFilesViewMode('list');
 * window.localStorage.getItem('cms.files.viewMode'); // 'list'
 * ```
 */
export function writeFilesViewMode(mode: FilesViewMode): void {
  safeSet(FILES_VIEW_MODE_STORAGE_KEY, mode);
}
