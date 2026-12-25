// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SiteCatalogView } from '../src/components/SiteCatalogView.js';
import { ToastProvider } from '../src/components/ToastProvider.js';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockListResponse(payload: { items: unknown[]; synced: boolean }) {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderView() {
  return render(
    <ToastProvider>
      <SiteCatalogView canSync canArchive={false} onDraftCreated={() => {}} />
    </ToastProvider>,
  );
}

describe('SiteCatalogView — estado "nunca sincronizado" (incidente 16/12)', () => {
  it('mostra o aviso "Catálogo ainda não sincronizado" quando o backend responde synced:false', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => mockListResponse({ items: [], synced: false })),
    );

    renderView();

    expect(await screen.findByText(/Acervo ainda não sincronizado/i)).toBeInTheDocument();
    // Não mostra a lista vazia "normal" quando é o estado "nunca sincronizado".
    expect(screen.queryByText(/Nenhum conteúdo publicado encontrado/i)).not.toBeInTheDocument();
  });

  it('com synced:true mantém a lista vazia normal (sem o aviso)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => mockListResponse({ items: [], synced: true })),
    );

    renderView();

    expect(await screen.findByText(/Nenhum conteúdo publicado encontrado/i)).toBeInTheDocument();
    expect(screen.queryByText(/Acervo ainda não sincronizado/i)).not.toBeInTheDocument();
  });
});
