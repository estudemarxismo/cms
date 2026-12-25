/**
 * Anti-drift dos assets de fonte do CMS (achado A9 do parecer
 * `docs/reviews/redesign-shell-dashboard-review.md`, issue #198).
 *
 * Invariante nos dois sentidos entre `apps/web/public/fonts/` (o que o build copia
 * para `dist/fonts/` e é servido) e `apps/web/src/fonts.css` (o que o browser pede):
 *  (a) todo `.woff2` em `public/fonts/` é referenciado por um `url(/fonts/…)` do
 *      `fonts.css` — nenhum asset órfão trafega no bundle;
 *  (b) todo `url(/fonts/…)` do `fonts.css` existe em `public/fonts/` — nenhum
 *      `@font-face` aponta para arquivo ausente (404 silencioso).
 *
 * Um asset novo (ou removido) sem o par correspondente derruba este teste:
 * atualize os dois lados no mesmo commit.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const WEB = path.resolve('apps/web');
const FONTS_CSS = path.join(WEB, 'src', 'fonts.css');
const PUBLIC_FONTS = path.join(WEB, 'public', 'fonts');

/** Remove comentários CSS para que um `url()` comentado não conte como referência. */
function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Nomes de arquivo (ex.: `archivo-latin-normal-400-900.woff2`) pedidos pelo `fonts.css`. */
function referencedFonts(): Set<string> {
  const css = stripCssComments(fs.readFileSync(FONTS_CSS, 'utf-8'));
  return new Set([...css.matchAll(/url\(\s*['"]?\/fonts\/([^'")]+\.woff2)['"]?\s*\)/g)].map((m) => m[1]));
}

/** Nomes de arquivo presentes em `apps/web/public/fonts/` (ordem estável). */
function fontsOnDisk(): Set<string> {
  return new Set(
    fs
      .readdirSync(PUBLIC_FONTS)
      .filter((name) => name.endsWith('.woff2'))
      .sort(),
  );
}

describe('assets de fonte (public/fonts ↔ src/fonts.css)', () => {
  it('todo woff2 em public/fonts é referenciado por fonts.css (sem assets órfãos)', () => {
    const referenced = referencedFonts();
    const orphans = [...fontsOnDisk()].filter((file) => !referenced.has(file));
    expect(orphans).toEqual([]);
  });

  it('todo url(/fonts/…) de fonts.css existe em public/fonts (sem @font-face quebrado)', () => {
    const onDisk = fontsOnDisk();
    const missing = [...referencedFonts()].filter((file) => !onDisk.has(file));
    expect(missing).toEqual([]);
  });
});
