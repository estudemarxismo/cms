import { describe, expect, it } from 'vitest';
import { extractMdxImports, recombineMdxImports } from '../src/lib/mdx-imports.js';
import { parseSafeMdxPreview } from '../src/lib/mdx-preview.js';
import {
  editorJsonToMdx,
  getNextFootnoteNumber,
  mdxToEditorHtml,
} from '../src/lib/mdx-rich-bridge.js';

const REAL_SAMPLE_MDX = `import Termo from '../../../components/Termo.astro';
import NotaRef from '../../../components/mdx/NotaRef.astro';
import NotaItem from '../../../components/mdx/NotaItem.astro';

Redigida após a repressão à <Termo id="comuna-de-paris">Comuna de Paris</Termo>, a obra analisa o Estado.<NotaRef n={1} />

## Medidas democráticas

- **Mandatos revogáveis:** controle popular permanente.

<section class="footnotes" aria-label="Notas de rodapé">
  <ol class="list-decimal space-y-2 pl-5">
    <NotaItem n={1}>
      No prefácio de 1872 ao <em>Manifesto do Partido Comunista</em>, Marx destaca esta lição.
    </NotaItem>
  </ol>
</section>`;

describe('Pipeline MDX — imports ocultos, preview de componentes e ponte TipTap', () => {
  it('extrai linhas import sem exibi-las e adiciona import canônico automaticamente ao salvar', () => {
    const extracted = extractMdxImports(REAL_SAMPLE_MDX);
    expect(extracted.preservedImports).toHaveLength(3);
    expect(extracted.editableBody).not.toContain('import Termo');
    expect(extracted.editableBody).not.toContain('import NotaRef');
    expect(extracted.editableBody).not.toContain('import NotaItem');
    expect(extracted.editableBody).toContain('<Termo id="comuna-de-paris">Comuna de Paris</Termo>');

    const updatedBody = `${extracted.editableBody}\n\n<TextoParalelo idiomaOriginal="Alemão" langOriginal="de" original="Proletarier">\nProletários\n</TextoParalelo>`;
    const recombined = recombineMdxImports(extracted.preservedImports, updatedBody);

    expect(recombined).toContain("import Termo from '../../../components/Termo.astro';");
    expect(recombined).toContain("import NotaRef from '../../../components/mdx/NotaRef.astro';");
    expect(recombined).toContain("import NotaItem from '../../../components/mdx/NotaItem.astro';");
    expect(recombined).toContain(
      "import TextoParalelo from '../../../components/mdx/TextoParalelo.astro';",
    );
    // Sem duplicação
    expect(recombined.match(/import Termo/g)?.length).toBe(1);
  });

  it('interpreta <Termo>, <NotaRef> e <section class="footnotes"><NotaItem> sem avisos falsos', () => {
    const parsed = parseSafeMdxPreview(REAL_SAMPLE_MDX);
    expect(parsed.diagnostics).toHaveLength(0);

    const firstParagraph = parsed.blocks[0];
    expect(firstParagraph.type).toBe('paragraph');
    if (firstParagraph.type === 'paragraph') {
      expect(firstParagraph.children).toContainEqual({
        type: 'termo',
        id: 'comuna-de-paris',
        label: 'Comuna de Paris',
      });
      expect(firstParagraph.children).toContainEqual({
        type: 'notaref',
        n: 1,
      });
    }

    const footnotesBlock = parsed.blocks.find((b) => b.type === 'footnotes');
    expect(footnotesBlock).toBeDefined();
    if (footnotesBlock && footnotesBlock.type === 'footnotes') {
      expect(footnotesBlock.items).toHaveLength(1);
      expect(footnotesBlock.items[0].n).toBe(1);
      expect(footnotesBlock.items[0].children).toContainEqual({
        type: 'em',
        children: [{ type: 'text', value: 'Manifesto do Partido Comunista' }],
      });
    }
  });

  it('converte MDX para HTML do TipTap e serializa JSON de volta para MDX canônico', () => {
    const { editableBody } = extractMdxImports(REAL_SAMPLE_MDX);
    const html = mdxToEditorHtml(editableBody);
    expect(html).toContain('data-mdx-termo=""');
    expect(html).toContain('data-termo-id="comuna-de-paris"');
    expect(html).toContain('data-mdx-notaref=""');
    expect(html).toContain('data-mdx-notaitem=""');

    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Sobre a ' },
            { type: 'termo', attrs: { id: 'comuna-de-paris', label: 'Comuna de Paris' } },
            { type: 'text', text: ' em ' },
            { type: 'text', text: '1871 ', marks: [{ type: 'bold' }] },
            { type: 'notaRef', attrs: { n: 2 } },
          ],
        },
        {
          type: 'textoParalelo',
          attrs: {
            idiomaOriginal: 'Alemão',
            langOriginal: 'de',
            original: 'Die "Kommune" in Paris.',
            referencia: 'MEW 17',
          },
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'A Comuna em Paris.' }],
            },
          ],
        },
        {
          type: 'notaItem',
          attrs: { n: 2 },
          content: [
            { type: 'text', text: 'Ver ' },
            { type: 'text', text: 'A Guerra Civil na França', marks: [{ type: 'italic' }] },
            { type: 'text', text: '.' },
          ],
        },
      ],
    };

    expect(getNextFootnoteNumber(doc)).toBe(3);

    const mdx = editorJsonToMdx(doc);
    expect(mdx).toContain(
      'Sobre a <Termo id="comuna-de-paris">Comuna de Paris</Termo> em **1871** <NotaRef n={2} />',
    );
    expect(mdx).toContain(
      '<TextoParalelo idiomaOriginal="Alemão" langOriginal="de" original="Die &quot;Kommune&quot; in Paris." referencia="MEW 17">',
    );
    expect(mdx).toContain('<section class="footnotes" aria-label="Notas de rodapé">');
    expect(mdx).toContain('<NotaItem n={2}>');
    expect(mdx).toContain('Ver <em>A Guerra Civil na França</em>.');
  });
});
