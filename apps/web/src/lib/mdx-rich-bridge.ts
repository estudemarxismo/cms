import type { JSONContent } from '@tiptap/core';
import {
  parseSafeMdxPreview,
  type InlineNode,
  type PreviewBlock,
} from './mdx-preview.js';

/**
 * Escapa `&`, `<` e `>` para inserir texto em HTML com segurança.
 *
 * @param value Texto cru.
 * @returns Texto com as entidades HTML escapadas.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Escapa um valor para uso dentro de um atributo HTML (como `escapeHtml` + `"`).
 *
 * @param value Texto cru.
 * @returns Texto seguro para interpolação em atributos entre aspas duplas.
 */
export function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/"/g, '&quot;');
}

function inlineNodesToHtml(nodes: InlineNode[]): string {
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
          return escapeHtml(node.value);
        case 'strong':
          return `<strong>${inlineNodesToHtml(node.children)}</strong>`;
        case 'em':
          return `<em>${inlineNodesToHtml(node.children)}</em>`;
        case 'code':
          return `<code>${escapeHtml(node.value)}</code>`;
        case 'link':
          return `<a href="${escapeAttr(node.href)}">${escapeHtml(node.label)}</a>`;
        case 'termo':
          return `<span data-mdx-termo="" data-termo-id="${escapeAttr(node.id)}" data-termo-label="${escapeAttr(node.label)}">${escapeHtml(node.label)}</span>`;
        case 'notaref':
          return `<sup data-mdx-notaref="" data-nota-n="${node.n}">[${node.n}]</sup>`;
      }
    })
    .join('');
}

function blocksToHtml(blocks: PreviewBlock[]): string {
  return blocks
    .map((block) => {
      switch (block.type) {
        case 'heading':
          return `<h${block.level}>${inlineNodesToHtml(block.children)}</h${block.level}>`;
        case 'paragraph':
          return `<p>${inlineNodesToHtml(block.children)}</p>`;
        case 'blockquote':
          return `<blockquote><p>${inlineNodesToHtml(block.children)}</p></blockquote>`;
        case 'list': {
          const tag = block.ordered ? 'ol' : 'ul';
          const items = block.items
            .map((item) => `<li><p>${inlineNodesToHtml(item)}</p></li>`)
            .join('');
          return `<${tag}>${items}</${tag}>`;
        }
        case 'hr':
          return '<hr />';
        case 'parallel': {
          const inner =
            block.children.length > 0 ? blocksToHtml(block.children) : '<p></p>';
          return `<div data-mdx-parallel="" data-idioma-original="${escapeAttr(block.idiomaOriginal)}" data-lang-original="${escapeAttr(block.langOriginal)}" data-original="${escapeAttr(block.original)}" data-referencia="${escapeAttr(block.referencia ?? '')}">${inner}</div>`;
        }
        case 'footnotes':
          return block.items
            .map(
              (item) =>
                `<div data-mdx-notaitem="" data-nota-n="${item.n}">${inlineNodesToHtml(item.children)}</div>`,
            )
            .join('');
        case 'media':
          return `<div data-mdx-midia="" data-midia-kind="${escapeAttr(block.kind)}" data-midia-src="${escapeAttr(block.src)}" data-midia-title="${escapeAttr(block.title)}" data-midia-size="${escapeAttr(block.size ?? '')}" data-midia-ext="${escapeAttr(block.extension ?? '')}"></div>`;
        case 'embed':
          return `<div data-mdx-embed="" data-embed-provider="${escapeAttr(block.provider)}" data-embed-url="${escapeAttr(block.url)}" data-embed-title="${escapeAttr(block.title ?? '')}"></div>`;
      }
    })
    .join('');
}

/**
 * Converte MDX editável (sem linhas `import`) para HTML estruturado
 * compatível com o schema do TipTap + nós customizados do Atlas Dialético.
 */
export function mdxToEditorHtml(editableMdx: string): string {
  const parsed = parseSafeMdxPreview(editableMdx);
  if (parsed.blocks.length === 0) {
    return '<p></p>';
  }
  return blocksToHtml(parsed.blocks);
}

type InlineMode = 'markdown' | 'html';

function wrapWithWhitespacePreserved(text: string, open: string, close: string): string {
  const match = text.match(/^(\s*)([\s\S]*?)(\s*)$/);
  if (!match || !match[2]) return text;
  return `${match[1]}${open}${match[2]}${close}${match[3]}`;
}

function serializeTextWithMarks(node: JSONContent, mode: InlineMode): string {
  let out = node.text ?? '';
  const marks = node.marks ?? [];

  for (const mark of marks) {
    switch (mark.type) {
      case 'code':
        out = mode === 'html' ? `<code>${out}</code>` : `\`${out}\``;
        break;
      case 'bold':
        out =
          mode === 'html'
            ? wrapWithWhitespacePreserved(out, '<strong>', '</strong>')
            : wrapWithWhitespacePreserved(out, '**', '**');
        break;
      case 'italic':
        out =
          mode === 'html'
            ? wrapWithWhitespacePreserved(out, '<em>', '</em>')
            : wrapWithWhitespacePreserved(out, '*', '*');
        break;
      case 'link': {
        const href = String(mark.attrs?.href ?? '').trim();
        if (href && /^(https?:\/\/|\/|#)/i.test(href)) {
          out =
            mode === 'html'
              ? `<a href="${escapeAttr(href)}">${out}</a>`
              : `[${out}](${href})`;
        }
        break;
      }
    }
  }

  return out;
}

function serializeInline(nodes: JSONContent[] | undefined, mode: InlineMode): string {
  if (!nodes || nodes.length === 0) return '';

  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text':
          return serializeTextWithMarks(node, mode);
        case 'hardBreak':
          return mode === 'html' ? '<br />' : '  \n';
        case 'termo': {
          const id = escapeAttr(String(node.attrs?.id ?? '').trim());
          const label = String(node.attrs?.label ?? '').trim();
          if (!label) return '';
          return `<Termo id="${id}">${label}</Termo>`;
        }
        case 'notaRef': {
          const rawN = Number(node.attrs?.n ?? 1);
          const n = Number.isFinite(rawN) && rawN > 0 ? Math.floor(rawN) : 1;
          return `<NotaRef n={${n}} />`;
        }
        default:
          return node.text ?? '';
      }
    })
    .join('');
}

function serializeListItem(item: JSONContent): string {
  const parts = (item.content ?? [])
    .map((child) => {
      if (child.type === 'paragraph') {
        return serializeInline(child.content, 'markdown').trim();
      }
      return serializeBlockNode(child);
    })
    .filter(Boolean);
  return parts.join(' ');
}

function serializeBlockNode(node: JSONContent): string {
  switch (node.type) {
    case 'paragraph':
      return serializeInline(node.content, 'markdown').trim();
    case 'heading': {
      const level = Math.min(4, Math.max(1, Number(node.attrs?.level ?? 2)));
      const text = serializeInline(node.content, 'markdown').trim();
      return text ? `${'#'.repeat(level)} ${text}` : '';
    }
    case 'blockquote': {
      const inner = serializeBlocks(node.content ?? []);
      if (!inner) return '';
      return inner
        .split('\n')
        .map((line) => (line.trim() ? `> ${line}` : '>'))
        .join('\n');
    }
    case 'bulletList': {
      const items = (node.content ?? [])
        .map((item) => serializeListItem(item))
        .filter(Boolean);
      return items.map((line) => `- ${line}`).join('\n');
    }
    case 'orderedList': {
      const items = (node.content ?? [])
        .map((item) => serializeListItem(item))
        .filter(Boolean);
      return items.map((line, index) => `${index + 1}. ${line}`).join('\n');
    }
    case 'horizontalRule':
      return '---';
    case 'codeBlock': {
      const lang = String(node.attrs?.language ?? '').trim();
      const codeText = (node.content ?? []).map((n) => n.text ?? '').join('');
      return `\`\`\`${lang}\n${codeText}\n\`\`\``;
    }
    case 'textoParalelo': {
      const idiomaOriginal = escapeAttr(String(node.attrs?.idiomaOriginal || 'Alemão'));
      const langOriginal = escapeAttr(String(node.attrs?.langOriginal || 'de'));
      const original = escapeAttr(String(node.attrs?.original || ''));
      const referencia = String(node.attrs?.referencia ?? '').trim();
      const refAttr = referencia ? ` referencia="${escapeAttr(referencia)}"` : '';
      const inner = serializeBlocks(node.content ?? []).trim();
      return [
        `<TextoParalelo idiomaOriginal="${idiomaOriginal}" langOriginal="${langOriginal}" original="${original}"${refAttr}>`,
        inner,
        '</TextoParalelo>',
      ].join('\n');
    }
    case 'midia': {
      const kind = String(node.attrs?.kind ?? 'image');
      const src = String(node.attrs?.src ?? '').trim();
      const title = String(node.attrs?.title ?? '').trim();
      const size = String(node.attrs?.size ?? '').trim();
      const extension = String(node.attrs?.extension ?? '').trim();
      if (!src) return '';
      if (kind === 'image' || kind === 'gif') {
        const safeAlt = title.replace(/[[\]]/g, '');
        return `![${safeAlt}](${src})`;
      }
      const sizeAttr = size ? ` tamanho="${escapeAttr(size)}"` : '';
      const extAttr = extension ? ` extensao="${escapeAttr(extension)}"` : '';
      return `<Midia tipo="${escapeAttr(kind)}" src="${escapeAttr(src)}" titulo="${escapeAttr(title)}"${sizeAttr}${extAttr} />`;
    }
    case 'embedMidia': {
      const provider = String(node.attrs?.provider ?? '').trim();
      const url = String(node.attrs?.url ?? '').trim();
      const title = String(node.attrs?.title ?? '').trim();
      if (!provider || !url) return '';
      const titleAttr = title ? ` titulo="${escapeAttr(title)}"` : '';
      return `<EmbedMidia provedor="${escapeAttr(provider)}" url="${escapeAttr(url)}"${titleAttr} />`;
    }
    default:
      return '';
  }
}

function serializeBlocks(nodes: JSONContent[], collectFootnotes = false): string {
  const output: string[] = [];
  const footnoteItems: string[] = [];

  for (const node of nodes) {
    if (node.type === 'notaItem') {
      const rawN = Number(node.attrs?.n ?? footnoteItems.length + 1);
      const n = Number.isFinite(rawN) && rawN > 0 ? Math.floor(rawN) : footnoteItems.length + 1;
      const inner = serializeInline(node.content, 'html').trim();
      footnoteItems.push(`    <NotaItem n={${n}}>\n      ${inner}\n    </NotaItem>`);
      continue;
    }

    const serialized = serializeBlockNode(node);
    if (serialized) {
      output.push(serialized);
    }
  }

  if (footnoteItems.length > 0 && collectFootnotes) {
    output.push(
      [
        '<section class="footnotes" aria-label="Notas de rodapé">',
        '  <ol class="list-decimal space-y-2 pl-5">',
        ...footnoteItems,
        '  </ol>',
        '</section>',
      ].join('\n'),
    );
  }

  return output.join('\n\n');
}

/**
 * Serializa o documento JSON do TipTap de volta para Markdown + MDX canônico
 * (sem linhas `import`, que são recombinadas em camada separada).
 */
export function editorJsonToMdx(doc: JSONContent): string {
  return serializeBlocks(doc.content ?? [], true).trim();
}

/**
 * Calcula o próximo número sequencial de nota de rodapé a partir das
 * referências (<NotaRef>) e itens (<NotaItem>) existentes no documento.
 */
export function getNextFootnoteNumber(doc: JSONContent): number {
  let maxN = 0;
  const walk = (node: JSONContent | undefined) => {
    if (!node) return;
    if (node.type === 'notaRef' || node.type === 'notaItem') {
      const n = Number(node.attrs?.n ?? 0);
      if (Number.isFinite(n) && n > maxN) {
        maxN = Math.floor(n);
      }
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        walk(child);
      }
    }
  };
  walk(doc);
  return maxN + 1;
}
