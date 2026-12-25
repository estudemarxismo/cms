import { describe, expect, it } from 'vitest';
import {
  WORDS_PER_MINUTE,
  countEditorialWords,
  formatEditorialCount,
} from '../src/lib/editorial-text.js';

/**
 * Issue #198 — U3/R8: contagem editorial do rodapé do editor.
 * A contagem ignora marcação MDX/markdown e tags HTML/JSX (texto lido de verdade).
 */
describe('editorial-text — contagem de palavras, caracteres e tempo de leitura (U3/R8)', () => {
  it('conta palavras de texto simples e deriva o tempo de leitura (~200 ppm, arredondado para cima)', () => {
    const text = 'a '.repeat(WORDS_PER_MINUTE + 1).trim();
    const count = countEditorialWords(text);
    expect(count.words).toBe(WORDS_PER_MINUTE + 1);
    expect(count.readingMinutes).toBe(2);

    const small = countEditorialWords('Uma frase curta com seis palavras.');
    expect(small.words).toBe(6);
    expect(small.readingMinutes).toBe(1);
  });

  it('remove tags HTML/JSX, expressões JSX, imports/exports e marcação markdown antes de contar', () => {
    const raw = [
      `import Termo from '../../components/Termo.astro';`,
      `export const titulo = 'x';`,
      `## Título com <NotaRef n={1} /> e **ênfase**`,
      ``,
      `Texto com <Termo id="comuna-de-paris">Comuna de Paris</Termo> e fim.`,
    ].join('\n');

    const count = countEditorialWords(raw);
    expect(count.words).toBe(11); // Título com e ênfase Texto com Comuna de Paris e fim.
    expect(count.characters).toBe('Título com e ênfase Texto com Comuna de Paris e fim.'.length);
    // Nenhum vestígio de marcação crua no número de caracteres.
    expect(count.characters).toBeLessThan(raw.length);
  });

  it('texto vazio ou só marcação => zeros (sem NaN)', () => {
    expect(countEditorialWords('')).toEqual({ words: 0, characters: 0, readingMinutes: 0 });
    expect(countEditorialWords('   \n\n  ')).toEqual({ words: 0, characters: 0, readingMinutes: 0 });
    expect(countEditorialWords('<p></p>\n## ')).toEqual({ words: 0, characters: 0, readingMinutes: 0 });
  });

  it('formata em pt-BR com singular/plural e o separador "·"', () => {
    expect(formatEditorialCount({ words: 1, characters: 4, readingMinutes: 1 })).toBe(
      '1 palavra · 4 caracteres · ~1 min de leitura',
    );
    expect(formatEditorialCount({ words: 12, characters: 1, readingMinutes: 1 })).toBe(
      '12 palavras · 1 caractere · ~1 min de leitura',
    );
    expect(formatEditorialCount({ words: 0, characters: 0, readingMinutes: 0 })).toBe(
      '0 palavras · 0 caracteres · ~0 min de leitura',
    );
  });
});
