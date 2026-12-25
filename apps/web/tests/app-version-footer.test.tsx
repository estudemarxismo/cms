// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppVersionFooter, formatBuiltAt, formatVersionLabel } from '../src/components/AppVersionFooter.js';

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

describe('Issue #64 + #198 — rodapé de status/versão do rodapé da sidebar', () => {
  it('mostra versão, commit e data quando o endpoint responde (fetch ok)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        expect(String(url)).toBe('/api/version');
        return mockJson({
          version: '0.1.0',
          commit: '1577e3d',
          // Sem sufixo de fuso → interpretado como hora local (teste determinístico).
          builtAt: '2026-12-16T15:42:00',
          env: 'production',
        });
      }),
    );

    render(<AppVersionFooter apiStatus="online" />);

    const footer = await screen.findByTestId('app-version-footer');
    expect(footer).toBeInTheDocument();
    expect(await screen.findByText('v0.1.0 · 1577e3d · 16/12 15:42')).toBeInTheDocument();
    // UX #198 §4 — status textual + versão curta (`Sistema no ar · v{semver}`).
    expect(screen.getByTestId('api-status')).toHaveTextContent('Sistema no ar · v0.1.0');
    const title = screen.getByTestId('api-status').getAttribute('title') ?? '';
    expect(title).toContain('Versão 0.1.0');
    expect(title).toContain('1577e3d');
    // `title` sem as palavras “commit/build/ambiente” (UX §2.3/§4).
    expect(title).not.toMatch(/commit|build|ambiente/i);
  });

  it('consulta o endpoint uma única vez no boot', async () => {
    const fetchMock = vi.fn(async () =>
      mockJson({ version: '0.1.0', commit: '1577e3d', builtAt: null, env: 'production' }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<AppVersionFooter apiStatus="online" />);
    await screen.findByTestId('app-version-footer');

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('omite commit e data quando são null (só a versão)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        mockJson({ version: '0.1.0', commit: null, builtAt: null, env: 'development' }),
      ),
    );

    render(<AppVersionFooter apiStatus="online" />);

    expect(await screen.findByText('v0.1.0')).toBeInTheDocument();
    expect(screen.getByTestId('api-status')).toHaveTextContent('Sistema no ar · v0.1.0');
  });

  it('falha de rede no /api/version mantém o status (a versão some, o rodapé não)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      }),
    );

    render(<AppVersionFooter apiStatus="online" />);

    expect(await screen.findByTestId('app-version-footer')).toHaveTextContent('Sistema no ar');
    expect(screen.queryByTestId('app-version-label')).not.toBeInTheDocument();
  });

  it('erro HTTP (5xx) no /api/version mantém o status e esconde a versão', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => mockJson({ error: 'BOOM' }, 500)),
    );

    render(<AppVersionFooter apiStatus="online" />);

    expect(await screen.findByTestId('app-version-footer')).toHaveTextContent('Sistema no ar');
    expect(screen.queryByTestId('app-version-label')).not.toBeInTheDocument();
  });

  it('mostra “Sistema indisponível” / “Verificando sistema…” conforme o /api/health', () => {
    vi.stubGlobal('fetch', vi.fn(async () => mockJson({ version: '0.1.0', commit: null, builtAt: null, env: 'production' })));
    const { rerender } = render(<AppVersionFooter apiStatus="offline" />);
    expect(screen.getByTestId('api-status')).toHaveTextContent('Sistema indisponível');

    rerender(<AppVersionFooter apiStatus="checking" />);
    expect(screen.getByTestId('api-status')).toHaveTextContent('Verificando sistema…');

    // Sidebar recolhida: só o ponto, com rótulo acessível (role="img" + aria-label).
    rerender(<AppVersionFooter apiStatus="online" collapsed />);
    expect(screen.getByTestId('api-status')).toHaveAttribute('role', 'img');
    expect(screen.getByTestId('api-status')).toHaveAttribute('aria-label', 'Sistema no ar');
  });

  it('formatBuiltAt/formato toleram data inválida', () => {
    expect(formatBuiltAt(null)).toBeNull();
    expect(formatBuiltAt('não-é-data')).toBeNull();
    expect(
      formatVersionLabel({ version: '0.1.0', commit: null, builtAt: null, env: 'production' }),
    ).toBe('v0.1.0');
  });
});
