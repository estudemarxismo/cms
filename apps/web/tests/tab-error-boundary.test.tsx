// @vitest-environment jsdom
// Issue #153 — `TabErrorBoundary` isolado (follow-ups do review `webmaster-reorganizacao`
// rodada 2: R2-1 foco no retry, R2-3 recarga após chunk 404, N-1 mensagem/log mínimos).
import '@testing-library/jest-dom/vitest';
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TabErrorBoundary } from '../src/components/TabErrorBoundary.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Filho que sempre lança no render (simula erro de render ou promise rejeitada do lazy). */
function Boom({ error }: { error: Error }): never {
  throw error;
}

/** Renderiza o boundary dentro de um `role="tabpanel"` como o `WebmasterTabs` faz. */
function renderInPanel(node: ReactNode) {
  return render(
    <div role="tabpanel" id="wm-panel-footer" tabIndex={0}>
      {node}
    </div>,
  );
}

describe('TabErrorBoundary — follow-ups R2-1/R2-3/N-1', () => {
  it('R2-1: com o retry falhando de novo, o foco fica no tabpanel da aba (não em body)', () => {
    // A rejeição do lazy também é logada pelo React; silencia o console do teste.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onRetry = vi.fn();
    renderInPanel(
      <TabErrorBoundary
        message="Falha ao carregar o editor de rodapé."
        onRetry={onRetry}
      >
        <Boom error={new Error('Loading chunk WebmasterFooterPanel failed')} />
      </TabErrorBoundary>,
    );

    const retry = screen.getByRole('button', { name: 'Tentar de novo' });
    retry.focus();
    expect(retry).toHaveFocus();
    fireEvent.click(retry);

    expect(onRetry).toHaveBeenCalledTimes(1);
    const panel = document.getElementById('wm-panel-footer')!;
    expect(panel).toHaveFocus();
  });

  it('R2-3: o alerta de chunk 404 oferece "Recarregar a página" ao lado de "Tentar de novo" e o clique chama window.location.reload()', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const originalLocation = window.location;
    const reload = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, reload },
    });
    try {
      renderInPanel(
        <TabErrorBoundary
          message="Falha ao carregar o editor de rodapé."
          onRetry={vi.fn()}
        >
          <Boom error={new Error('Loading chunk WebmasterFooterPanel failed')} />
        </TabErrorBoundary>,
      );

      const retry = screen.getByRole('button', { name: 'Tentar de novo' });
      const reloadButton = screen.getByRole('button', { name: 'Recarregar a página' });
      // Mesma caixa de ações: as duas saídas ficam lado a lado no alerta.
      expect(reloadButton.parentElement).toBe(retry.parentElement);
      fireEvent.click(reloadButton);
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
    }
  });
});
