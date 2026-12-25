// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SiteCatalogView } from '../src/components/SiteCatalogView.js';
import { ToastProvider } from '../src/components/ToastProvider.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Mensagem acionável real do `502` do `POST /api/site/sync` (rotas `site-content.ts`). */
const SYNC_502_MESSAGE =
  'Não foi possível atualizar o clone do site. Tente novamente; se persistir, verifique os logs do servidor pelo request id.';

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Stub de `fetch` roteado por URL; devolve o `vi.fn` para inspeções de chamada. */
function stubFetch(handler: (url: string, init?: RequestInit) => Promise<Response>) {
  const fn = vi.fn(async (input: unknown, init?: RequestInit) => handler(String(input), init));
  vi.stubGlobal('fetch', fn);
  return fn;
}

function renderView() {
  return render(
    <ToastProvider>
      <SiteCatalogView canSync canArchive={false} onDraftCreated={() => {}} />
    </ToastProvider>,
  );
}

/** Rotas padrão: listagem vazia e sincronizada. */
function listOnlyHandler(url: string) {
  if (url === '/api/site/sync') throw new Error('sync inesperado neste teste');
  return Promise.resolve(jsonResponse({ items: [], synced: true }));
}

describe('SiteCatalogView — feedback visual do Sincronizar', () => {
  it('mostra skeleton "Carregando acervo…" na primeira carga da lista', async () => {
    let resolveList!: (res: Response) => void;
    const pending = new Promise<Response>((resolve) => {
      resolveList = resolve;
    });
    stubFetch(() => pending);

    renderView();

    const loading = screen.getByTestId('catalog-loading');
    expect(loading).toHaveAttribute('role', 'status');
    expect(loading).toHaveAttribute('aria-live', 'polite');
    expect(loading).toHaveTextContent('Carregando acervo…');

    await act(async () => {
      resolveList(jsonResponse({ items: [], synced: true }));
    });

    await waitFor(() =>
      expect(screen.queryByTestId('catalog-loading')).not.toBeInTheDocument(),
    );
    expect(screen.getByText(/Nenhum conteúdo publicado encontrado/i)).toBeInTheDocument();
  });

  it('idle → syncing → sucesso: botão disabled + overlay + banner verde com a contagem real', async () => {
    let resolveSync!: (res: Response) => void;
    const pendingSync = new Promise<Response>((resolve) => {
      resolveSync = resolve;
    });
    const fetchMock = stubFetch((url) =>
      url === '/api/site/sync' ? pendingSync : listOnlyHandler(url),
    );

    renderView();
    await screen.findByText(/Nenhum conteúdo publicado encontrado/i);

    const button = screen.getByTestId('site-sync-button');
    expect(button).toHaveTextContent('Sincronizar acervo');
    expect(button).not.toBeDisabled();

    fireEvent.click(button);

    // Estado `syncing`: botão bloqueado + label + aria-busy, overlay na lista.
    await waitFor(() => expect(button).toBeDisabled());
    expect(button).toHaveTextContent('Sincronizando…');
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('sync-overlay')).toBeInTheDocument();
    expect(screen.getByText(/Sincronizando acervo…/)).toBeInTheDocument();

    // Clique repetido durante o sync não dispara um segundo POST.
    fireEvent.click(button);

    await act(async () => {
      resolveSync(
        jsonResponse({
          synced: true,
          headSha: 'abcdef1234567890',
          catalog: {
            syncedItems: 7,
            byType: { textos: 5, analises: 2, glossario: 0, trilhas: 0, timeline: 0 },
          },
        }),
      );
    });

    const banner = await screen.findByTestId('sync-success-banner');
    expect(banner).toHaveAttribute('role', 'status');
    expect(banner).toHaveAttribute('aria-live', 'polite');
    // UX #198 §4 — `Acervo atualizado ({N} conteúdos publicados · {HH:MM})`, sem commit.
    expect(banner).toHaveTextContent(
      /Acervo atualizado \(7 conteúdos publicados · \d{2}:\d{2}\)/,
    );
    expect(banner).toHaveTextContent('Textos Clássicos: 5');
    expect(banner).toHaveTextContent('Análises & Dossiês: 2');
    expect(banner).not.toHaveTextContent('commit');
    // Coleções zeradas não poluem o resumo.
    expect(banner).not.toHaveTextContent('Glossário: 0');

    await waitFor(() => expect(screen.queryByTestId('sync-overlay')).not.toBeInTheDocument());
    expect(button).not.toBeDisabled();
    expect(button).toHaveTextContent('Sincronizar acervo');

    const syncCalls = fetchMock.mock.calls.filter(([url]) => String(url) === '/api/site/sync');
    expect(syncCalls).toHaveLength(1);
  });

  it('cai no fallback do SHA quando a resposta do sync não traz `catalog`', async () => {
    stubFetch((url) =>
      url === '/api/site/sync'
        ? Promise.resolve(jsonResponse({ synced: true, headSha: 'a1b2c3d4e5f6' }))
        : listOnlyHandler(url),
    );

    renderView();
    await screen.findByText(/Nenhum conteúdo publicado encontrado/i);
    fireEvent.click(screen.getByTestId('site-sync-button'));

    const banner = await screen.findByTestId('sync-success-banner');
    expect(banner).toHaveTextContent('Acervo atualizado.');
    expect(banner).not.toHaveTextContent('commit');
    expect(banner).not.toHaveTextContent('GitHub');
  });

  it('idle → syncing → erro: banner vermelho persistente com a mensagem do 502 e "Tentar de novo"', async () => {
    let attempts = 0;
    stubFetch((url) => {
      if (url !== '/api/site/sync') return listOnlyHandler(url);
      attempts += 1;
      return Promise.resolve(
        attempts === 1
          ? jsonResponse({ error: 'SYNC_FAILED', message: SYNC_502_MESSAGE }, 502)
          : jsonResponse({ synced: true, headSha: 'feed1234', catalog: { syncedItems: 3, byType: { textos: 3 } } }),
      );
    });

    renderView();
    await screen.findByText(/Nenhum conteúdo publicado encontrado/i);
    fireEvent.click(screen.getByTestId('site-sync-button'));

    const alert = await screen.findByTestId('sync-error-banner');
    expect(alert).toHaveAttribute('role', 'alert');
    expect(alert).toHaveTextContent(SYNC_502_MESSAGE);
    expect(alert).toHaveTextContent('Nada foi alterado');
    expect(screen.queryByTestId('sync-success-banner')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('sync-retry-button'));

    const success = await screen.findByTestId('sync-success-banner');
    expect(success).toHaveTextContent(/Acervo atualizado \(3 conteúdos publicados · \d{2}:\d{2}\)/);
    expect(screen.queryByTestId('sync-error-banner')).not.toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it('o banner verde some sozinho depois de ~5s (transitório)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubFetch((url) =>
      url === '/api/site/sync'
        ? Promise.resolve(jsonResponse({ synced: true, headSha: 'abc1234', catalog: { syncedItems: 1, byType: { textos: 1 } } }))
        : listOnlyHandler(url),
    );

    renderView();
    await screen.findByText(/Nenhum conteúdo publicado encontrado/i);
    fireEvent.click(screen.getByTestId('site-sync-button'));

    expect(await screen.findByTestId('sync-success-banner')).toBeInTheDocument();

    // Endurecimento anti-flake (CI 50108392867). O `findBy*` do RTL resolve com o
    // `IS_REACT_ACT_ENVIRONMENT` desligado, então o efeito que ARMA o `setTimeout`
    // de auto-dismiss pode ainda não ter rodado quando chegamos aqui — sob carga,
    // o `advanceTimersByTime` podia disparar ANTES de o timer existir, e o banner
    // "sobrevivia". Um `act` vazio drena esses efeitos pendentes e garante o timer
    // armado…
    await act(async () => {});

    // …só então avançamos o relógio, dentro de `act`, para o `setSyncFeedback(null)`
    // ser aplicado de forma síncrona e determinística.
    await act(async () => {
      vi.advanceTimersByTime(5000);
    });

    expect(screen.queryByTestId('sync-success-banner')).not.toBeInTheDocument();
  });

  it('o banner de erro permanece na tela (persistente) após o mesmo intervalo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubFetch((url) =>
      url === '/api/site/sync'
        ? Promise.resolve(jsonResponse({ error: 'SYNC_FAILED', message: SYNC_502_MESSAGE }, 502))
        : listOnlyHandler(url),
    );

    renderView();
    await screen.findByText(/Nenhum conteúdo publicado encontrado/i);
    fireEvent.click(screen.getByTestId('site-sync-button'));

    expect(await screen.findByTestId('sync-error-banner')).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(15000);
    });

    expect(screen.getByTestId('sync-error-banner')).toBeInTheDocument();
    // O erro não esconde a lista: o usuário segue navegando no acervo.
    expect(screen.getByText(/Nenhum conteúdo publicado encontrado/i)).toBeInTheDocument();
  });
});
