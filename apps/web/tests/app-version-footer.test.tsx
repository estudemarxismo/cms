// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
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

describe('Issue #64 — rodapé de versão do painel', () => {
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

    render(<AppVersionFooter />);

    const footer = await screen.findByTestId('app-version-footer');
    expect(footer).toBeInTheDocument();
    expect(screen.getByText('v0.1.0 · 1577e3d · 16/12 15:42')).toBeInTheDocument();
  });

  it('consulta o endpoint uma única vez no boot', async () => {
    const fetchMock = vi.fn(async () =>
      mockJson({ version: '0.1.0', commit: '1577e3d', builtAt: null, env: 'production' }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<AppVersionFooter />);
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

    render(<AppVersionFooter />);

    expect(await screen.findByText('v0.1.0')).toBeInTheDocument();
  });

  it('esconde o rodapé quando o endpoint falha na rede (tolerante a falha)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      }),
    );

    render(<AppVersionFooter />);

    await waitFor(() => {
      expect(screen.queryByTestId('app-version-footer')).not.toBeInTheDocument();
    });
  });

  it('esconde o rodapé quando o endpoint responde erro HTTP (5xx)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => mockJson({ error: 'BOOM' }, 500)),
    );

    render(<AppVersionFooter />);

    await waitFor(() => {
      expect(screen.queryByTestId('app-version-footer')).not.toBeInTheDocument();
    });
  });

  it('formatBuiltAt/formato toleram data inválida', () => {
    expect(formatBuiltAt(null)).toBeNull();
    expect(formatBuiltAt('não-é-data')).toBeNull();
    expect(
      formatVersionLabel({ version: '0.1.0', commit: null, builtAt: null, env: 'production' }),
    ).toBe('v0.1.0');
  });
});
