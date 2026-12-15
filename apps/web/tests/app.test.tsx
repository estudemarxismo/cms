// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../src/App.js';

describe('CMS Web shell Fase 0', () => {
  it('renderiza as áreas Editorial e Webmaster (incluindo Cabeçalho e Rodapé)', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: 'ok' }) }),
    );
    render(<App />);
    expect(screen.getByText(/Estude Marxismo — Painel Editorial/i)).toBeInTheDocument();
    expect(screen.getByText(/Cabeçalho \(SiteHeader\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Rodapé \(SiteFooter\)/i)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
