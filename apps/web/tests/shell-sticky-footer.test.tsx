// @vitest-environment jsdom
/**
 * Regressão do bug de rodapé flutuante (sticky footer do shell).
 *
 * testing-library/DOM **não mede layout** (não há viewport real), então este teste
 * cobre apenas a ESTRUTURA/CSS que garante o comportamento na tela real:
 *   1. o shell raiz é uma coluna flex com `min-height: 100dvh` (`flex min-h-dvh flex-col`);
 *   2. o `<main>` empurra o rodapé com `flex: 1 0 auto` (`flex-[1_0_auto]`);
 *   3. o rodapé é `flex-shrink: 0` (`shrink-0`) e permanece no fluxo do documento,
 *      sendo o **último** elemento do shell (nunca `position: fixed`).
 *
 * A prova visual (prints 1440px, lista vazia + com itens) é feita manualmente no
 * `npm run dev:web` / `vite preview` — documentada no CHANGELOG e em
 * docs/padroes-componentes-e-decisoes.md.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS, type Draft, type User } from '@estudemarxismo/shared';
import { App } from '../src/App.js';

beforeAll(() => {
  // Range/Text shims exigidos pelo ProseMirror (TipTap) no jsdom — mesmo padrão de app.test.tsx.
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

describe('Sticky footer do shell — regressão do rodapé flutuante (lista vazia)', () => {
  it('shell é coluna flex com min-height 100dvh e o <main> usa flex: 1 0 auto', async () => {
    const shell = await renderShell([sampleDraft]);

    expect(shell.className).toContain('flex');
    expect(shell.className).toContain('flex-col');
    expect(shell.className).toContain('min-h-dvh');
    // Não deve manter o antigo min-h-screen isolado (sem coluna flex o rodapé sobe).
    expect(shell.className).not.toContain('min-h-screen');

    const main = within(shell).getByRole('main');
    expect(main.className).toContain('flex-[1_0_auto]');
  });

  it('rodapé é flex-shrink:0, fica no fluxo (sem position:fixed) e é o último filho do shell', async () => {
    const shell = await renderShell([sampleDraft]);

    const footer = screen.getByTestId('app-version-footer');
    expect(footer.className).toContain('shrink-0');
    expect(footer.className).not.toContain('fixed');

    expect(shell.lastElementChild).toBe(footer);
  });

  it('com a lista de Rascunhos VAZIA o rodapé continua sendo o último filho do shell', async () => {
    const shell = await renderShell([]);

    // Cenário do bug reportado: "Nenhum rascunho encontrado".
    expect(await screen.findByText(/Nenhum rascunho/i)).toBeInTheDocument();

    const footer = screen.getByTestId('app-version-footer');
    expect(shell.lastElementChild).toBe(footer);
    expect(footer.className).toContain('shrink-0');
  });
});
