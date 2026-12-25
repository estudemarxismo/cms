// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS, type User } from '@estudemarxismo/shared';
import { App } from '../src/App.js';
import { DRAFTS_PAGE_SIZE } from '../src/lib/api.js';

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
  if (!Range.prototype.getBoundingClientRect) Range.prototype.getBoundingClientRect = () => emptyRect;
  if (typeof Text !== 'undefined' && !(Text.prototype as unknown as { getClientRects?: unknown }).getClientRects) {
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

/** Item enxuto da listagem (`DraftListItem`, sem `bodyMdx`) — Fase 6 / #70. */
function makeDraftItem(index: number) {
  return {
    id: `d-${index}`,
    targetType: 'textos',
    slug: `conteudo-${index}`,
    title: `Rascunho ${index}`,
    payload: { categoria_principal: 'materialismo-historico' },
    status: 'draft',
    authorId: 'u-fe',
    authorName: 'Clara Escritora',
    reviewerId: null,
    prNumber: null,
    prUrl: null,
    createdAt: '2026-12-15T00:00:00Z',
    updatedAt: '2026-12-15T00:00:00Z',
  };
}

describe('Fase 6, #70 — paginação da lista de rascunhos no painel', () => {
  it('envia limit/offset explícitos e "Carregar mais" busca a próxima página', async () => {
    const user: User = {
      id: 'u-fe',
      email: 'fe@estudemarxismo.test',
      name: 'Clara Escritora',
      role: 'escritor',
      active: true,
      createdAt: '2026-12-15T00:00:00Z',
      updatedAt: '2026-12-15T00:00:00Z',
    };

    // Acervo simulado com > DRAFTS_PAGE_SIZE itens (primeira página cheia + resto).
    const allDrafts = Array.from({ length: DRAFTS_PAGE_SIZE + 2 }, (_, i) => makeDraftItem(i));
    const draftsUrls: string[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        const s = String(url);
        if (s === '/api/health') return mockJson({ status: 'ok' });
        if (s === '/api/auth/config') return mockJson({ mode: 'development', devUsers: [] });
        if (s === '/api/me') return mockJson({ user, permissions: ROLE_PERMISSIONS.escritor });
        if (s.startsWith('/api/drafts')) {
          const parsed = new URL(s, 'http://localhost');
          // A UI também consulta `status=archived` SÓ para contar arquivados ocultos
          // (banner "Ver arquivados") — não é uma página da lista paginada.
          if (parsed.searchParams.get('status') === 'archived') return mockJson({ drafts: [] });
          draftsUrls.push(s);
          const offset = Number(parsed.searchParams.get('offset') ?? '0');
          const limit = Number(parsed.searchParams.get('limit') ?? '0');
          return mockJson({ drafts: allDrafts.slice(offset, offset + limit) });
        }
        return mockJson({});
      }),
    );

    render(<App />);
    // #198 — a seção inicial é a Home; a lista de Rascunhos abre pela sidebar.
    const nav = await screen.findByRole('navigation', { name: 'Seções do CMS' });
    fireEvent.click(within(nav).getByRole('button', { name: /^Rascunhos/ }));

    // Primeira página carregada e renderizada.
    await waitFor(() => expect(screen.getByTestId('draft-row-d-0')).toBeInTheDocument());

    // A listagem recebeu `limit`/`offset` explícitos (não depende do default do backend).
    expect(draftsUrls).toHaveLength(1);
    const firstUrl = new URL(draftsUrls[0], 'http://localhost');
    expect(firstUrl.searchParams.get('limit')).toBe(String(DRAFTS_PAGE_SIZE));
    expect(firstUrl.searchParams.get('offset')).toBe('0');

    // Página cheia ⇒ existe "Carregar mais"; a linha além da primeira página ainda não veio.
    const loadMore = screen.getByTestId('load-more-drafts');
    expect(loadMore).toBeInTheDocument();
    expect(screen.queryByTestId(`draft-row-d-${DRAFTS_PAGE_SIZE}`)).not.toBeInTheDocument();

    // "Carregar mais" busca a PRÓXIMA página (offset = tamanho da primeira) e a anexa.
    fireEvent.click(loadMore);

    await waitFor(() =>
      expect(screen.getByTestId(`draft-row-d-${DRAFTS_PAGE_SIZE}`)).toBeInTheDocument(),
    );
    expect(draftsUrls).toHaveLength(2);
    const secondUrl = new URL(draftsUrls[1], 'http://localhost');
    expect(secondUrl.searchParams.get('limit')).toBe(String(DRAFTS_PAGE_SIZE));
    expect(secondUrl.searchParams.get('offset')).toBe(String(DRAFTS_PAGE_SIZE));

    // Última página veio incompleta ⇒ não há mais páginas e o botão some.
    await waitFor(() => expect(screen.queryByTestId('load-more-drafts')).not.toBeInTheDocument());
  });
});
