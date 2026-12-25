/**
 * Contagem editorial do corpo de um texto (palavras, caracteres e tempo estimado
 * de leitura) — spec `docs/specs/redesign-shell-dashboard.md` R8/§3.2 e U3.
 *
 * O corpo chega em MDX/HTML cru do editor rico (`RichMdxEditor` guarda o markup
 * TipTap + marcação MDX). A contagem remove imports/exports, tags HTML/JSX e a
 * marcação markdown antes de contar, para que o número reflita o texto lido —
 * e não os delimitadores.
 */

/** Palavras por minuto usados no tempo estimado de leitura (U3/R8). */
export const WORDS_PER_MINUTE = 200;

/** Resultado da contagem editorial de um corpo de texto. */
export interface EditorialTextCount {
  /** Quantidade de palavras (texto sem marcação). */
  words: number;
  /** Quantidade de caracteres do texto limpo (espaços simples colapsados). */
  characters: number;
  /** Tempo estimado de leitura em minutos (`0` quando não há palavras). */
  readingMinutes: number;
}

/** Remove tags HTML/JSX, expressões `{...}` e marcação MDX/markdown do corpo. */
function stripEditorialMarkup(raw: string): string {
  return raw
    // Linhas de import/export do MDX não são conteúdo lido.
    .replace(/^\s*(?:import|export)\s.+$/gm, ' ')
    // Tags HTML/JSX (abertura, fechamento e auto-fechadas).
    .replace(/<[^>]+>/g, ' ')
    // Expressões JSX simples `{...}` (ex.: `<NotaRef n={1} />` já saiu na tag).
    .replace(/\{[^{}]*\}/g, ' ')
    // Marcação markdown: títulos, ênfase, listas, links e código.
    .replace(/[#*_`>()[\]~|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Conta palavras, caracteres e minutos de leitura de um corpo MDX/HTML,
 * ignorando a marcação do editor. Função pura (alvo `< 5 ms` em 15.000 palavras).
 *
 * @param text Corpo em MDX/HTML do editor (ou texto simples).
 * @returns Contagem editorial pronta para o rodapé do editor.
 * @example
 * ```ts
 * countEditorialWords('## Título\n\nTexto com <Termo id="x">quatro</Termo> palavras');
 * // { words: 6, characters: 31, readingMinutes: 1 }
 * ```
 */
export function countEditorialWords(text: string): EditorialTextCount {
  const clean = stripEditorialMarkup(text ?? '');
  const words = clean ? clean.split(' ').filter(Boolean).length : 0;
  return {
    words,
    characters: clean.length,
    readingMinutes: words === 0 ? 0 : Math.ceil(words / WORDS_PER_MINUTE),
  };
}

/**
 * Formata a contagem editorial no rodapé do editor (U3):
 * `{W} palavras · {C} caracteres · ~{M} min de leitura`.
 *
 * @param count Contagem devolvida por `countEditorialWords`.
 * @returns Linha pronta em pt-BR (singular em 1 palavra / 1 caractere).
 * @example
 * ```ts
 * formatEditorialCount({ words: 1, characters: 4, readingMinutes: 1 });
 * // "1 palavra · 4 caracteres · ~1 min de leitura"
 * ```
 */
export function formatEditorialCount(count: EditorialTextCount): string {
  const wordsLabel = count.words === 1 ? 'palavra' : 'palavras';
  const charsLabel = count.characters === 1 ? 'caractere' : 'caracteres';
  return `${count.words} ${wordsLabel} · ${count.characters} ${charsLabel} · ~${count.readingMinutes} min de leitura`;
}
