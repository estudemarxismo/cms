/**
 * Anti-drift do D8 — paleta v2.3.0 do portal no CMS (issue #200).
 *
 * Espelho do teste do site (`estudemarxismo-site/tests/unit/design-tokens.test.ts`),
 * descrito em `docs/design-system/README.md §8.4`:
 *  (a) zero `#fff` / `#ffffff` em `apps/web/src` (política "zero branco puro") — §8.5.1;
 *  (b) tokens do `:root` e os `--pv-*` dos 3 temas do preview = tabela §8.3;
 *  (c) todo par textual ≥ 4,5:1 e borda de controle ≥ 3:1 (WCAG 2.2 AA / SC 1.4.11) — §7.1;
 *  (d) itens 11–12 do §8.4: sem hex de marca em TSX e sem `text-white` (P-7).
 *
 * Falhou depois de uma mudança de paleta no site? O CMS está em **drift**: abra o PR
 * de espelho no CMS (§9, risco D8-R5) e atualize `docs/design-system/README.md` no
 * mesmo commit — nunca "conserte" o esperado aqui sem atualizar o doc.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const WEB_SRC = path.resolve('apps/web/src');
const INDEX_CSS = path.join(WEB_SRC, 'index.css');

/** Lê um arquivo relativo a `apps/web/src` com EOL normalizado para `\n`. */
function readSrc(rel: string): string {
  return fs.readFileSync(path.join(WEB_SRC, rel), 'utf-8').replace(/\r\n/g, '\n');
}

/** Lista todos os arquivos de `apps/web/src` (recursivo, ordem estável). */
function listSrcFiles(dir = WEB_SRC): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? listSrcFiles(full) : [full];
    })
    .sort();
}

/** Remove comentários CSS antes de extrair valores (um hex comentado não é cor). */
function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Normaliza um valor CSS para comparação (minúsculas, espaços colapsados). */
function normalizeValue(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Devolve o corpo da PRIMEIRA regra cujo seletor é exatamente `selector`. */
function cssRule(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  if (!match) throw new Error(`Regra CSS não encontrada: ${selector}`);
  return match[1];
}

/** Extrai as custom properties (`--nome: valor`) de um bloco CSS. */
function declarations(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [, name, value] of block.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    out[name] = normalizeValue(value);
  }
  return out;
}

/** Luminância relativa WCAG 2.x de um hex `#rrggbb`. */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razão de contraste WCAG 2.x entre dois hex `#rrggbb` (sempre ≥ 1). */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Valor hex `#rrggbb` de um token (falha alto se o token não for hex). */
function hexOf(tokens: Record<string, string>, token: string): string {
  const value = tokens[token];
  if (!value || !/^#[0-9a-f]{6}$/.test(value)) {
    throw new Error(`Token ${token} ausente ou não-hex: ${String(value)}`);
  }
  return value;
}

/** Tabela §8.3 — tokens do `:root` do CMS (espelho do tema Papel do site). */
const ROOT_TOKENS: Record<string, string> = {
  '--bg-paper': '#f2f2f0',
  '--surface-card': '#fafafa',
  '--surface-pure': '#fafafa',
  '--surface-subtle': '#e9e9e5',
  '--ink': '#191918',
  '--ink-secondary': '#585751',
  '--ink-muted': '#67665f',
  '--accent': '#9e1526',
  '--accent-hover': '#7a0f1c',
  '--accent-soft': 'rgb(158 21 38 / 0.09)',
  '--on-accent': '#faf6ef',
  '--border-hairline': '#c8c8c2',
  '--border-strong': '#a9a9a2',
  '--border-control': '#898884',
  '--border-control-hover': '#585751',
};

/** Tabela §8.3 — os 7 `--pv-*` de cada tema do preview (espelho exato do site). */
const PREVIEW_THEMES: Record<string, Record<string, string>> = {
  '.preview-theme-papel': {
    '--pv-bg': '#f2f2f0',
    '--pv-surface': '#fafafa',
    '--pv-ink': '#191918',
    '--pv-muted': '#67665f',
    '--pv-border': '#c8c8c2',
    '--pv-accent': '#9e1526',
    '--pv-accent-soft': 'rgb(158 21 38 / 0.08)',
  },
  '.preview-theme-escuro': {
    '--pv-bg': '#100f0a',
    '--pv-surface': '#1a1915',
    '--pv-ink': '#f5f0eb',
    '--pv-muted': '#a8a29a',
    '--pv-border': '#2f2c26',
    '--pv-accent': '#e85d75',
    '--pv-accent-soft': 'rgb(232 93 117 / 0.14)',
  },
  '.preview-theme-sepia': {
    '--pv-bg': '#fbf5e6',
    '--pv-surface': '#f4ebd6',
    '--pv-ink': '#2c241b',
    '--pv-muted': '#635647',
    '--pv-border': '#dfd3ba',
    '--pv-accent': '#a81831',
    '--pv-accent-soft': 'rgb(168 24 49 / 0.09)',
  },
};

const rawCss = fs.readFileSync(INDEX_CSS, 'utf-8').replace(/\r\n/g, '\n');
const css = stripCssComments(rawCss);
const root = declarations(cssRule(css, ':root'));

describe('D8 — anti-drift da paleta v2.3.0 (§8.4/§8.5)', () => {
  it('(a) zero `#fff`/`#ffffff` em apps/web/src — política zero branco puro', () => {
    const hits: string[] = [];
    for (const file of listSrcFiles()) {
      const lines = fs.readFileSync(file, 'utf-8').split(/\r?\n/);
      lines.forEach((line, index) => {
        if (/#(?:fff|ffffff)\b/i.test(line)) {
          hits.push(`${path.relative(WEB_SRC, file)}:${index + 1}: ${line.trim()}`);
        }
      });
    }
    expect(hits, `Branco puro encontrado:\n${hits.join('\n')}`).toEqual([]);
  });

  it('(b) `:root` = mapa de tokens do §8.3 (inclui `--on-accent` e sombras com tinta nova)', () => {
    for (const [token, expected] of Object.entries(ROOT_TOKENS)) {
      expect(root[token], token).toBe(expected);
    }
    for (const shadow of ['--shadow-card', '--shadow-popover']) {
      expect(root[shadow], shadow).toContain('rgb(25 25 24 /');
      expect(root[shadow], shadow).not.toContain('rgb(26 25 24 /');
    }
  });

  it('(b) `--pv-*` dos 3 temas do preview = tabela §8.3 (escuro inalterado)', () => {
    for (const [selector, expected] of Object.entries(PREVIEW_THEMES)) {
      expect(declarations(cssRule(css, selector)), selector).toEqual(expected);
    }
  });

  it('(c) pares textuais do `:root` ≥ 4,5:1 (WCAG 2.2 AA)', () => {
    const pairs: Array<[string, string]> = [
      ['--ink', '--bg-paper'],
      ['--ink-secondary', '--bg-paper'],
      ['--ink-muted', '--bg-paper'],
      ['--ink-muted', '--surface-pure'],
      ['--ink-muted', '--surface-subtle'],
      ['--accent', '--bg-paper'],
      ['--accent', '--surface-pure'],
      ['--accent-hover', '--bg-paper'],
      ['--on-accent', '--accent'],
    ];
    for (const [fg, bg] of pairs) {
      const ratio = contrast(hexOf(root, fg), hexOf(root, bg));
      expect(ratio, `${fg} sobre ${bg} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('(c) pares textuais dos 3 temas do preview ≥ 4,5:1 (inclui texto sobre o accent)', () => {
    for (const [selector, expected] of Object.entries(PREVIEW_THEMES)) {
      const tokens = declarations(cssRule(css, selector));
      expect(Object.keys(tokens).sort()).toEqual(Object.keys(expected).sort());
      const pairs: Array<[string, string]> = [
        ['--pv-ink', '--pv-bg'],
        ['--pv-ink', '--pv-surface'],
        ['--pv-muted', '--pv-bg'],
        ['--pv-muted', '--pv-surface'],
        ['--pv-accent', '--pv-bg'],
        ['--pv-accent', '--pv-surface'],
        // texto/ícone sobre o accent do tema (MdxPreview): o fundo do tema faz o papel de `on-accent`
        ['--pv-bg', '--pv-accent'],
      ];
      for (const [fg, bg] of pairs) {
        const ratio = contrast(hexOf(tokens, fg), hexOf(tokens, bg));
        expect(ratio, `${selector} ${fg} sobre ${bg} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('(c) borda de controle ≥ 3:1 nas duas superfícies (SC 1.4.11) e hover mais forte', () => {
    for (const surface of ['--surface-pure', '--bg-paper']) {
      const ratio = contrast(hexOf(root, '--border-control'), hexOf(root, surface));
      expect(ratio, `--border-control sobre ${surface} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(3);
    }
    const rest = contrast(hexOf(root, '--border-control'), hexOf(root, '--surface-pure'));
    const hover = contrast(hexOf(root, '--border-control-hover'), hexOf(root, '--surface-pure'));
    expect(hover, 'hover deve ser mais forte que o repouso').toBeGreaterThan(rest);
  });

  it('(d) `text-white` eliminado e `--on-accent` em uso (§8.4 item 12)', () => {
    const hits: string[] = [];
    let onAccentUses = 0;
    for (const file of listSrcFiles().filter((f) => /\.(?:tsx?|css)$/.test(f))) {
      const text = fs.readFileSync(file, 'utf-8');
      onAccentUses += text.match(/text-\[var\(--on-accent\)\]/g)?.length ?? 0;
      text.split(/\r?\n/).forEach((line, index) => {
        if (/\btext-white\b/.test(line)) {
          hits.push(`${path.relative(WEB_SRC, file)}:${index + 1}: ${line.trim()}`);
        }
      });
    }
    expect(hits, `text-white encontrado:\n${hits.join('\n')}`).toEqual([]);
    expect(onAccentUses).toBeGreaterThanOrEqual(23);
  });

  it('(d) ConnectionsGraph sem hex de marca; usa `--accent`/`--bg-paper` (§8.4 item 11)', () => {
    const source = readSrc('components/ConnectionsGraph.tsx');
    expect(source).not.toMatch(/#(?:C41E3A|FAF6EF)/i);
    expect(source).toContain('bg-[var(--accent)]');
    expect(source).toContain('bg-[var(--bg-paper)]');
    expect(source).toContain("'var(--accent)'");
    expect(source).toContain('stroke="var(--bg-paper)"');
  });

  it('item 1 — cabeçalho do index.css cita a v2.3.0 e o doc do design system', () => {
    const header = rawCss.slice(0, rawCss.indexOf(':root'));
    expect(header).toContain('v2.3.0');
    expect(header).toContain('docs/design-system/README.md');
    expect(header).not.toContain('v2.2.1');
  });

  it('itens 6–10 — anel de foco, estado inválido, segmentado, thumb e chip', () => {
    expect(cssRule(css, '.cms-input:focus-visible')).toContain('rgb(158 21 38 / 0.14)');
    expect(cssRule(css, ".cms-segmented-option:has(input:checked)")).toContain('rgb(158 21 38 / 0.2)');
    expect(cssRule(css, '.cms-switch-thumb')).toContain('background-color: var(--surface-pure);');
    const chip = cssRule(css, '.mdx-chip-termo');
    expect(chip).toContain('color: var(--accent-hover);');
    const chipHover = cssRule(css, '.mdx-chip-termo:hover');
    expect(chipHover).toContain('rgb(158 21 38 / 0.16)');
    expect(chipHover).toContain('rgb(158 21 38 / 0.35)');
    // Nenhum resquício da tinta antiga (C41E3A) no CSS.
    expect(css).not.toContain('196 30 58');
    expect(css.toUpperCase()).not.toContain('#8E1B2B');
  });

  it('item 7 — estado inválido do input usa tokens semânticos de erro', () => {
    expect(root['--state-error']).toBe('#b91c1c');
    expect(root['--state-error-soft']).toBe('#fef2f2');
    expect(root['--state-error-strong']).toBe('#991b1b');
    expect(css).toMatch(
      /\.cms-input\[aria-invalid='true'\],\s*\.cms-input:user-invalid:not\(\[aria-invalid='false'\]\)\s*\{\s*border-color: var\(--state-error\);\s*background-color: var\(--state-error-soft\);/,
    );
    expect(cssRule(css, ".cms-input[aria-invalid='true']:focus-visible")).toContain(
      'border-color: var(--state-error-strong);',
    );
  });
});
