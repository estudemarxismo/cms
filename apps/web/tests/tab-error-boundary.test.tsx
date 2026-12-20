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

const CHUNK_ERROR = new Error('Loading chunk WebmasterFooterPanel failed');

describe('TabErrorBoundary — follow-ups R2-1/R2-3/N-1', () => {
  it('R2-1: com o retry falhando de novo, o foco fica no tabpanel da aba (não em body)', () => {
    // A rejeição do lazy também é logada pelo React; silencia o console do teste.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onRetry = vi.fn();
    renderInPanel(
      <TabErrorBoundary
        tabLabel="Rodapé"
        chunkMessage="Falha ao carregar o editor de rodapé."
        renderMessage="Falha ao exibir o editor de rodapé."
        onRetry={onRetry}
      >
        <Boom error={CHUNK_ERROR} />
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
          tabLabel="Rodapé"
          chunkMessage="Falha ao carregar o editor de rodapé."
          renderMessage="Falha ao exibir o editor de rodapé."
          onRetry={vi.fn()}
        >
          <Boom error={CHUNK_ERROR} />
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

  it('N-1: falha de chunk mostra a mensagem de carregamento; erro de render mostra a mensagem de exibição', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const props = {
      tabLabel: 'Rodapé',
      chunkMessage: 'Falha ao carregar o editor de rodapé.',
      renderMessage: 'Falha ao exibir o editor de rodapé.',
      onRetry: vi.fn(),
    };
    const { unmount } = renderInPanel(
      <TabErrorBoundary {...props}>
        <Boom error={CHUNK_ERROR} />
      </TabErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Falha ao carregar o editor de rodapé.');
    unmount();

    renderInPanel(
      <TabErrorBoundary {...props}>
        <Boom error={new Error('Cannot read properties of undefined')} />
      </TabErrorBoundary>,
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Falha ao exibir o editor de rodapé.');
    expect(alert).not.toHaveTextContent('Falha ao carregar');
  });

  it('N-1: componentDidCatch loga só o nome do erro e o rótulo da aba — sem URL com query nem dado de usuário', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const leakyError = new Error(
      'Falha ao ler https://central.estudemarxismo.com.br/?wm=footer&token=SEGREDO usuario@x.test',
    );
    leakyError.name = 'TypeError';
    renderInPanel(
      <TabErrorBoundary
        tabLabel="Rodapé"
        chunkMessage="Falha ao carregar o editor de rodapé."
        renderMessage="Falha ao exibir o editor de rodapé."
        onRetry={vi.fn()}
      >
        <Boom error={leakyError} />
      </TabErrorBoundary>,
    );

    // O React também loga o erro capturado no console em modo de teste; filtra só o nosso log.
    const ours = log.mock.calls.filter((args) =>
      args.some((arg) => typeof arg === 'string' && arg.startsWith('[TabErrorBoundary]')),
    );
    expect(ours).toHaveLength(1);
    const logged = ours[0].map(String).join(' ');
    expect(logged).toContain('Rodapé');
    expect(logged).toContain('TypeError');
    expect(logged).not.toContain('SEGREDO');
    expect(logged).not.toContain('wm=');
    expect(logged).not.toContain('usuario@x.test');
    expect(logged).not.toContain('central.estudemarxismo');
  });
});

describe('TabErrorBoundary — N-10: cadeia `cause` de isChunkLoadError', () => {
  const props = {
    tabLabel: 'Rodapé',
    chunkMessage: 'Falha ao carregar o editor de rodapé.',
    renderMessage: 'Falha ao exibir o editor de rodapé.',
    onRetry: vi.fn(),
  };

  it('N-10: erro embrulhado com `cause` de import dinâmico mostra a mensagem de chunk', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderInPanel(
      <TabErrorBoundary {...props}>
        <Boom
          error={
            new Error('wrapper', {
              cause: new Error('Failed to fetch dynamically imported module'),
            })
          }
        />
      </TabErrorBoundary>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Falha ao carregar o editor de rodapé.');
    expect(alert).not.toHaveTextContent('Falha ao exibir o editor de rodapé.');
  });

  it('N-10: erro embrulhado com `cause` que não é de chunk (TypeError) mostra a mensagem de render', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderInPanel(
      <TabErrorBoundary {...props}>
        <Boom
          error={
            new Error('wrapper', {
              cause: new TypeError('Cannot read properties of undefined'),
            })
          }
        />
      </TabErrorBoundary>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Falha ao exibir o editor de rodapé.');
    expect(alert).not.toHaveTextContent('Falha ao carregar o editor de rodapé.');
  });
});
