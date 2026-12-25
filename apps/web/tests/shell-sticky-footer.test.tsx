// @vitest-environment jsdom
/**
 * Estrutura do shell após o redesign #198 (R1 do doc de UX / spec §1):
 *
 *   1. o shell raiz (`#cms-shell`) é uma linha flex com `min-height: 100dvh`
 *      (`flex min-h-dvh`) — sidebar fixa (`h-dvh sticky`) + coluna da direita;
 *   2. a coluna da direita é `flex min-h-dvh min-w-0 flex-1 flex-col` e o
 *      `<main>` usa `flex-[1_0_auto]` (ocupa o restante da coluna);
 *   3. o rodapé de versão/status (`AppVersionFooter`) **migrou para o rodapé da
 *      sidebar** (R1): vive dentro de `<aside id="cms-sidebar">`, é `shrink-0` e
 *      nunca `position: fixed`. Com a lista de Rascunhos vazia o shell continua
 *      íntegro (a coluna da direita mantém `min-h-dvh`).
 *
 * A prova visual (prints 1440px) é manual no `npm run dev:web` / `vite preview`.
 */
import '@testing-library/jest-dom/vitest';
import { installMemoryStorage } from './helpers/storage.js';

installMemoryStorage();
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS, type Draft, type User } from '@estudemarxismo/shared';
import { App } from '../src/App.js';

beforeAll(() => {
  const emptyRectList = {
    length: 0,
    item: () => null,
    [Symbol.iterator]: function* () {},
  } as unknown as DOMRectList;
  const emptyRect = {
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    bottom: 0,
    right: 0,
    width: 0,
    height: 0,
    toJSON: () => ({}),
  } as DOMRect;
  if (!Range.prototype.getClientRects) Range.prototype.getClientRects = () => emptyRectList;
  if (!Range.prototype.getBoundingClientRect)
    Range.prototype.getBoundingClientRect = () => emptyRect;
  if (
    typeof Text !== 'undefined' &&
    !(Text.prototype as unknown as { getClientRects?: unknown }).getClientRects
  ) {
    (Text.prototype as unknown as { getClientRects: () => DOMRectList }).getClientRects = () =>
      emptyRectList;
  }
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

function mockJson(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const webmaster: User = {
  id: 'u-1',
  email: 'webmaster@estudemarxismo.test',
  name: 'Wanda Webmaster',
  role: 'webmaster',
  active: true,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

function stubShellFetch(drafts: Draft[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL) => {
      const s = String(url);
      if (s === '/api/health') return mockJson({ status: 'ok' });
      if (s === '/api/me') return mockJson({ user: webmaster, permissions: ROLE_PERMISSIONS.webmaster });
      if (s === '/api/version')
        return mockJson({ version: '0.1.0', commit: '1577e3d', builtAt: null, env: 'test' });
      if (s === '/api/webmaster/maintenance')
        return mockJson({ enabled: false, configured: true, ruleId: 'rule-1' });
      if (s === '/api/dashboard/summary') return mockJson({}, 500);
      if (s.startsWith('/api/drafts')) return mockJson({ drafts });
      return mockJson({});
    }),
  );
}

const sampleDraft: Draft = {
  id: 'd-1',
  targetType: 'textos',
  title: 'O Capital — Capítulo 1',
  slug: 'o-capital-capitulo-1',
  payload: { categoria_principal: 'questao-nacional-colonial' },
  bodyMdx: 'Conteúdo.',
  status: 'draft',
  authorId: 'u-1',
  reviewerId: null,
  prNumber: null,
  prUrl: null,
  createdAt: '2026-12-15T00:00:00Z',
  updatedAt: '2026-12-15T00:00:00Z',
};

async function renderShell(drafts: Draft[]): Promise<HTMLElement> {
  stubShellFetch(drafts);
  render(<App />);
  const shell = await screen.findByTestId('cms-shell');
  await screen.findByTestId('app-version-footer');
  return shell;
}

describe('Shell em duas colunas + rodapé de versão na sidebar (#198 R1)', () => {
  it('shell é linha flex com min-height 100dvh; a coluna da direita é flex-col e o <main> usa flex: 1 0 auto', async () => {
    const shell = await renderShell([sampleDraft]);

    expect(shell.className).toContain('flex');
    expect(shell.className).toContain('min-h-dvh');

    const main = within(shell).getByRole('main');
    expect(main.className).toContain('flex-[1_0_auto]');

    const column = main.parentElement as HTMLElement;
    expect(column.className).toContain('flex');
    expect(column.className).toContain('flex-col');
    expect(column.className).toContain('min-h-dvh');
    expect(column.className).toContain('flex-1');
    // `<main>` é o último filho da coluna (topbar + anúncio + main).
    expect(column.lastElementChild).toBe(main);
  });

  it('rodapé de versão/status mora no rodapé da sidebar: shrink-0, no fluxo (sem position:fixed)', async () => {
    await renderShell([sampleDraft]);

    const sidebar = screen.getByTestId('app-sidebar');
    expect(sidebar.tagName).toBe('ASIDE');
    expect(sidebar).toHaveAttribute('id', 'cms-sidebar');
    expect(sidebar).toHaveAttribute('aria-label', 'Navegação principal');

    const footer = screen.getByTestId('app-version-footer');
    expect(within(sidebar).getByTestId('app-version-footer')).toBe(footer);
    expect(footer.className).toContain('shrink-0');
    expect(footer.className).not.toContain('fixed');
    expect(footer).toHaveTextContent('Sistema no ar');
  });

  it('com a lista de Rascunhos VAZIA a coluna da direita mantém min-h-dvh e o empty state aparece', async () => {
    await renderShell([]);

    const nav = screen.getByRole('navigation', { name: 'Seções do CMS' });
    fireEvent.click(within(nav).getByRole('button', { name: /^Rascunhos/ }));

    expect(await screen.findByText(/Nenhum rascunho encontrado/i)).toBeInTheDocument();

    const main = screen.getByRole('main');
    const column = main.parentElement as HTMLElement;
    expect(column.className).toContain('min-h-dvh');
    expect(main.className).toContain('flex-[1_0_auto]');
    await waitFor(() => expect(screen.getByTestId('app-version-footer')).toBeInTheDocument());
  });
});
