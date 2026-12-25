// @vitest-environment jsdom
// A8 do parecer redesign-shell-dashboard (cms#198, card t_055d0192) — contraste
// do rótulo "Exibir Original" do MdxPreview quando o switch está desabilitado
// (rascunho sem bloco <TextoParalelo>).
//
// O jsdom não tem layout/pintura: o axe-core fica com `color-contrast`
// desligado (`tests/helpers/a11y.ts`) e não mede razão de contraste. A medição
// real em Chromium é o e2e `editor com sidebar auto-colapsada (64px), Preview
// OFF/ON…` (sem exclusões). Este arquivo trava a causa no nível do DOM: o
// rótulo desabilitado NÃO pode receber opacidade — `--ink-muted` cheio é
// 5,52:1 sobre `--surface-card` (#fafafa, SC 1.4.3 AA ≥ 4,5:1); com
// `opacity-60` virava 2,47:1 (achado A8).
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MdxPreview } from '../src/components/MdxPreview.js';

afterEach(cleanup);

/** Devolve o `<label>` que envolve o switch "Exibir Original". */
function parallelLabel(): HTMLLabelElement {
  const label = screen.getByTestId('preview-parallel-toggle').closest('label');
  if (!label) throw new Error('switch "Exibir Original" sem <label> associado');
  return label as HTMLLabelElement;
}

const PARALLEL_BODY = [
  'Texto em português.',
  '',
  '<TextoParalelo idiomaOriginal="Alemão" langOriginal="de" original="Proletarier aller Länder">',
  'Proletários de todos os países',
  '</TextoParalelo>',
].join('\n');

describe('MdxPreview — contraste do rótulo "Exibir Original" (A8, t_055d0192)', () => {
  it('desabilitado (sem bloco Paralelo) mantém --ink-muted cheio, sem opacidade', () => {
    render(<MdxPreview title="A Guerra Civil na França" bodyMdx="Texto simples em português." />);

    const toggle = screen.getByTestId('preview-parallel-toggle');
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute('aria-checked', 'false');

    const label = parallelLabel();
    expect(label).toHaveClass('text-[var(--ink-muted)]');
    expect(label.className).not.toMatch(/(^|\s)opacity-\d/);
    expect(label).not.toHaveClass('cursor-pointer');
    // O texto visível é o nó que o axe mede (antes: `.opacity-60 > span`).
    const textSpan = screen.getByText('Exibir Original');
    expect(textSpan.tagName).toBe('SPAN');
    expect(label.contains(textSpan)).toBe(true);
  });

  it('habilitado (com bloco Paralelo) usa --ink-secondary e cursor-pointer, sem opacidade', () => {
    render(<MdxPreview title="A Guerra Civil na França" bodyMdx={PARALLEL_BODY} />);

    const toggle = screen.getByTestId('preview-parallel-toggle');
    expect(toggle).not.toBeDisabled();

    const label = parallelLabel();
    expect(label).toHaveClass('cursor-pointer', 'text-[var(--ink-secondary)]');
    expect(label.className).not.toMatch(/(^|\s)opacity-\d/);
  });
});
