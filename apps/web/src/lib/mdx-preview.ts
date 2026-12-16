import {
  parseExternalEmbedUrl,
  type EmbedProvider,
  type MediaKind,
} from '@estudemarxismo/shared';

/** Nó de markdown inline reconhecido pelo preview (texto, ênfase, link, Termo, nota). */
export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'em'; children: InlineNode[] }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; href: string }
  | { type: 'termo'; id: string; label: string; definicao?: string }
  | { type: 'notaref'; n: number };

/** Bloco de nível superior do preview MDX (título, parágrafo, lista, mídia, embed…). */
export type PreviewBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; children: InlineNode[] }
  | { type: 'paragraph'; children: InlineNode[] }
  | { type: 'blockquote'; children: InlineNode[] }
  | { type: 'list'; ordered: boolean; items: InlineNode[][] }
  | { type: 'hr' }
  | {
      type: 'parallel';
      idiomaOriginal: string;
      langOriginal: string;
      original: string;
      referencia?: string;
      children: PreviewBlock[];
    }
  | {
      type: 'footnotes';
      items: { n: number; children: InlineNode[] }[];
    }
  | {
      type: 'media';
      kind: MediaKind;
      src: string;
      title: string;
      size?: string;
      extension?: string;
    }
  | {
      type: 'embed';
      provider: EmbedProvider;
      url: string;
      embedUrl: string;
      aspect: 'video' | 'audio';
      title?: string;
    };

/** Aviso/erro produzido ao interpretar o MDX para o preview. */
export interface MdxPreviewDiagnostic {
  severity: 'error' | 'warning';
  message: string;
}

/** Resultado do parse seguro do MDX: blocos, diagnósticos e flag de passagens paralelas. */
export interface ParsedMdxPreview {
  blocks: PreviewBlock[];
  diagnostics: MdxPreviewDiagnostic[];
  hasParallelPassages: boolean;
}

const ALLOWED_LINK_PROTOCOL = /^(https?:\/\/|\/|#)/i;
const ALLOWED_MEDIA_SRC = /^(https?:\/\/|\/)/i;
const DANGEROUS_TAG_RE = /<\s*(script|iframe|object|embed|style|svg|math|form)\b[^>]*>/gi;
const EVENT_HANDLER_RE = /\bon[a-z]+\s*=/gi;
const PARALLEL_OPEN_RE = /^<TextoParalelo\b([^>]*)>\s*$/;
const PARALLEL_CLOSE_RE = /^<\/TextoParalelo>\s*$/;
const FOOTNOTES_OPEN_RE = /^<section\b[^>]*class\s*=\s*["'][^"']*footnotes[^"']*["'][^>]*>\s*$/i;
const FOOTNOTES_CLOSE_RE = /^<\/section>\s*$/i;
const MIDIA_TAG_RE = /^<Midia\b([^>]*)\/>\s*$/;
const EMBED_TAG_RE = /^<EmbedMidia\b([^>]*)\/>\s*$/;
const MARKDOWN_IMAGE_RE = /^!\[([^\]]*)\]\(([^)\s]+)\)\s*$/;

const KNOWN_JSX_COMPONENTS = new Set([
  'TextoParalelo',
  'Termo',
  'NotaRef',
  'NotaItem',
  'HeadingH2',
  'HeadingH3',
  'Midia',
  'EmbedMidia',
]);

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function parseTagAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|\{([^}]*)\})/g;
  let match: RegExpExecArray | null;
  while ((match = attrRe.exec(rawAttrs)) !== null) {
    attrs[match[1]] = decodeHtmlEntities((match[2] ?? match[3] ?? match[4] ?? '').trim());
  }
  return attrs;
}

function normalizeMediaKind(raw: string, src: string): MediaKind {
  const v = raw.toLowerCase().trim();
  if (v === 'image' || v === 'imagem') return /\.gif(\?|$)/i.test(src) ? 'gif' : 'image';
  if (v === 'gif') return 'gif';
  if (v === 'audio' || v === 'áudio') return 'audio';
  if (v === 'video' || v === 'vídeo') return 'video';
  if (v === 'document' || v === 'documento') return 'document';
  return /\.gif(\?|$)/i.test(src) ? 'gif' : 'image';
}

/**
 * Interpreta markdown inline (negrito, itálico, `code`, links, `<Termo>`, `<NotaRef/>`)
 * em uma lista de `InlineNode` para o preview.
 *
 * @param text Trecho inline (sem blocos).
 * @returns Nós inline na ordem de aparição.
 */
export function parseInlineMarkdown(text: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  const tokenRe =
    /(<Termo\b[^>]*>[\s\S]*?<\/Termo>|<NotaRef\b[^>]*\/>|<em>[\s\S]*?<\/em>|<strong>[\s\S]*?<\/strong>|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }

    const token = match[0];
    if (token.startsWith('<Termo')) {
      const m = token.match(/^<Termo\b([^>]*)>([\s\S]*?)<\/Termo>$/);
      if (m) {
        const attrs = parseTagAttributes(m[1]);
        nodes.push({
          type: 'termo',
          id: attrs.id || '',
          label: m[2].trim(),
          ...(attrs.definicao ? { definicao: attrs.definicao } : {}),
        });
      }
    } else if (token.startsWith('<NotaRef')) {
      const m = token.match(/^<NotaRef\b([^>]*)\/>$/);
      if (m) {
        const attrs = parseTagAttributes(m[1]);
        const n = Number(attrs.n || attrs.id || 1);
        nodes.push({ type: 'notaref', n: Number.isFinite(n) && n > 0 ? n : 1 });
      }
    } else if (token.startsWith('<em>') && token.endsWith('</em>')) {
      nodes.push({ type: 'em', children: parseInlineMarkdown(token.slice(4, -5)) });
    } else if (token.startsWith('<strong>') && token.endsWith('</strong>')) {
      nodes.push({ type: 'strong', children: parseInlineMarkdown(token.slice(8, -9)) });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push({ type: 'code', value: token.slice(1, -1) });
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push({ type: 'strong', children: parseInlineMarkdown(token.slice(2, -2)) });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push({ type: 'em', children: parseInlineMarkdown(token.slice(1, -1)) });
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        const label = linkMatch[1];
        const href = linkMatch[2].trim();
        if (ALLOWED_LINK_PROTOCOL.test(href)) {
          nodes.push({ type: 'link', label, href });
        } else {
          nodes.push({ type: 'text', value: label });
        }
      }
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return nodes.length > 0 ? nodes : [{ type: 'text', value: text }];
}

function parseFootnotesSection(rawSection: string): { n: number; children: InlineNode[] }[] {
  const items: { n: number; children: InlineNode[] }[] = [];
  const itemRe = /<NotaItem\b([^>]*)>([\s\S]*?)<\/NotaItem>/g;
  let match: RegExpExecArray | null;
  let fallbackOrder = 1;
  while ((match = itemRe.exec(rawSection)) !== null) {
    const attrs = parseTagAttributes(match[1]);
    const n = Number(attrs.n || attrs.id || fallbackOrder);
    const cleanedText = match[2].replace(/\s+/g, ' ').trim();
    items.push({
      n: Number.isFinite(n) && n > 0 ? n : fallbackOrder,
      children: parseInlineMarkdown(cleanedText),
    });
    fallbackOrder += 1;
  }
  return items;
}

function parsePlainBlocks(lines: string[]): PreviewBlock[] {
  const blocks: PreviewBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    if (/^import\s+.+\s+from\s+['"].+['"];?$/.test(trimmed)) {
      i += 1;
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    const imgMatch = trimmed.match(MARKDOWN_IMAGE_RE);
    if (imgMatch) {
      const alt = imgMatch[1].trim();
      const src = imgMatch[2].trim();
      if (ALLOWED_MEDIA_SRC.test(src)) {
        blocks.push({
          type: 'media',
          kind: /\.gif(\?|$)/i.test(src) ? 'gif' : 'image',
          src,
          title: alt,
        });
      }
      i += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3 | 4,
        children: parseInlineMarkdown(headingMatch[2]),
      });
      i += 1;
      continue;
    }

    const astroHeading = trimmed.match(/^<HeadingH([23])\b[^>]*>([\s\S]*?)<\/HeadingH\1>$/);
    if (astroHeading) {
      blocks.push({
        type: 'heading',
        level: Number(astroHeading[1]) as 2 | 3,
        children: parseInlineMarkdown(astroHeading[2].trim()),
      });
      i += 1;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({
        type: 'blockquote',
        children: parseInlineMarkdown(quoteLines.join(' ')),
      });
      continue;
    }

    if (/^[-*]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const ordered = /^\d+\.\s+/.test(trimmed);
      const items: InlineNode[][] = [];
      while (
        i < lines.length &&
        (ordered ? /^\d+\.\s+/.test(lines[i].trim()) : /^[-*]\s+/.test(lines[i].trim()))
      ) {
        const itemText = lines[i].trim().replace(ordered ? /^\d+\.\s+/ : /^[-*]\s+/, '');
        items.push(parseInlineMarkdown(itemText));
        i += 1;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }

    const paragraphLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4})\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('>') &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^---+$/.test(lines[i].trim()) &&
      !MARKDOWN_IMAGE_RE.test(lines[i].trim()) &&
      !PARALLEL_OPEN_RE.test(lines[i].trim()) &&
      !PARALLEL_CLOSE_RE.test(lines[i].trim()) &&
      !FOOTNOTES_OPEN_RE.test(lines[i].trim()) &&
      !MIDIA_TAG_RE.test(lines[i].trim()) &&
      !EMBED_TAG_RE.test(lines[i].trim())
    ) {
      paragraphLines.push(lines[i].trim());
      i += 1;
    }

    if (paragraphLines.length > 0) {
      blocks.push({
        type: 'paragraph',
        children: parseInlineMarkdown(paragraphLines.join(' ')),
      });
    } else {
      i += 1;
    }
  }

  return blocks;
}

/**
 * Interpreta o MDX de forma **segura** para o preview: descarta tags perigosas
 * (`<script>`, `<iframe>`, handlers `on*`…) — registrando diagnósticos — e devolve
 * os blocos, os avisos e se há passagens paralelas (`<TextoParalelo>`).
 *
 * @param source Corpo MDX (editável) a interpretar.
 * @returns `ParsedMdxPreview` com blocos, diagnósticos e a flag de paralelas.
 */
export function parseSafeMdxPreview(source: string): ParsedMdxPreview {
  const diagnostics: MdxPreviewDiagnostic[] = [];
  const normalized = source.replace(/\r\n/g, '\n');

  if (DANGEROUS_TAG_RE.test(normalized) || EVENT_HANDLER_RE.test(normalized)) {
    diagnostics.push({
      severity: 'error',
      message:
        'Tags HTML/script potencialmente inseguras ou atributos on* foram bloqueados automaticamente no preview.',
    });
  }

  const sanitized = normalized
    .replace(/<\s*(script|style)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(DANGEROUS_TAG_RE, '');

  const lines = sanitized.split('\n');
  const blocks: PreviewBlock[] = [];
  let plainBuffer: string[] = [];
  let hasParallelPassages = false;
  let i = 0;

  const flushPlain = () => {
    if (plainBuffer.length > 0) {
      blocks.push(...parsePlainBlocks(plainBuffer));
      plainBuffer = [];
    }
  };

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    // Componente <Midia ... /> (imagem, gif, áudio, vídeo ou documento para download)
    const midiaMatch = trimmed.match(MIDIA_TAG_RE);
    if (midiaMatch) {
      flushPlain();
      const attrs = parseTagAttributes(midiaMatch[1]);
      const src = attrs.src || '';
      if (ALLOWED_MEDIA_SRC.test(src)) {
        blocks.push({
          type: 'media',
          kind: normalizeMediaKind(attrs.tipo || attrs.kind || 'image', src),
          src,
          title: attrs.titulo || attrs.alt || attrs.title || '',
          size: attrs.tamanho || undefined,
          extension: attrs.extensao || undefined,
        });
      } else {
        diagnostics.push({
          severity: 'error',
          message: 'Bloco <Midia> com URL ausente ou protocolo não permitido.',
        });
      }
      i += 1;
      continue;
    }

    // Componente <EmbedMidia ... /> (YouTube, Vimeo, SoundCloud, Spotify, Deezer)
    const embedMatch = trimmed.match(EMBED_TAG_RE);
    if (embedMatch) {
      flushPlain();
      const attrs = parseTagAttributes(embedMatch[1]);
      const parsedEmbed = parseExternalEmbedUrl(attrs.url || '');
      if (parsedEmbed) {
        blocks.push({
          type: 'embed',
          provider: parsedEmbed.provider,
          url: parsedEmbed.originalUrl,
          embedUrl: parsedEmbed.embedUrl,
          aspect: parsedEmbed.aspect,
          title: attrs.titulo || attrs.title || undefined,
        });
      } else {
        diagnostics.push({
          severity: 'error',
          message:
            'Bloco <EmbedMidia> usa URL não suportada. Permitidos: YouTube, Vimeo, SoundCloud, Spotify e Deezer.',
        });
      }
      i += 1;
      continue;
    }

    // Seção de notas de rodapé (<section class="footnotes">...<NotaItem>...</section>)
    if (FOOTNOTES_OPEN_RE.test(trimmed)) {
      flushPlain();
      const sectionLines: string[] = [lines[i]];
      i += 1;
      while (i < lines.length) {
        sectionLines.push(lines[i]);
        if (FOOTNOTES_CLOSE_RE.test(lines[i].trim())) {
          i += 1;
          break;
        }
        i += 1;
      }
      const items = parseFootnotesSection(sectionLines.join('\n'));
      if (items.length > 0) {
        blocks.push({ type: 'footnotes', items });
      }
      continue;
    }

    // <NotaItem> solto fora de <section class="footnotes">
    if (/^<NotaItem\b/.test(trimmed)) {
      flushPlain();
      const notaLines: string[] = [lines[i]];
      i += 1;
      while (i < lines.length && !notaLines[notaLines.length - 1].includes('</NotaItem>')) {
        notaLines.push(lines[i]);
        i += 1;
      }
      const items = parseFootnotesSection(notaLines.join('\n'));
      if (items.length > 0) {
        const last = blocks[blocks.length - 1];
        if (last && last.type === 'footnotes') {
          last.items.push(...items);
        } else {
          blocks.push({ type: 'footnotes', items });
        }
      }
      continue;
    }

    const openMatch = trimmed.match(PARALLEL_OPEN_RE);
    if (openMatch) {
      flushPlain();
      const attrs = parseTagAttributes(openMatch[1]);
      const innerLines: string[] = [];
      let closed = false;
      i += 1;

      while (i < lines.length) {
        if (PARALLEL_CLOSE_RE.test(lines[i].trim())) {
          closed = true;
          i += 1;
          break;
        }
        innerLines.push(lines[i]);
        i += 1;
      }

      if (!closed) {
        diagnostics.push({
          severity: 'error',
          message: 'Bloco <TextoParalelo> aberto sem fechamento </TextoParalelo>.',
        });
      }

      if (!attrs.original) {
        diagnostics.push({
          severity: 'warning',
          message: 'Bloco <TextoParalelo> sem atributo original="..." preenchido.',
        });
      }

      hasParallelPassages = true;
      blocks.push({
        type: 'parallel',
        idiomaOriginal: attrs.idiomaOriginal || 'Original',
        langOriginal: attrs.langOriginal || 'de',
        original: attrs.original || '',
        referencia: attrs.referencia || undefined,
        children: parsePlainBlocks(innerLines),
      });
      continue;
    }

    if (PARALLEL_CLOSE_RE.test(trimmed)) {
      diagnostics.push({
        severity: 'error',
        message: 'Tag de fechamento </TextoParalelo> sem abertura correspondente.',
      });
      i += 1;
      continue;
    }

    // Detecta apenas tags JSX realmente desconhecidas
    const unknownJsx = trimmed.match(/^<([A-Z][A-Za-z0-9]*)\b/);
    if (unknownJsx && !KNOWN_JSX_COMPONENTS.has(unknownJsx[1])) {
      diagnostics.push({
        severity: 'warning',
        message: `Componente MDX <${unknownJsx[1]}> não possui renderer visual no preview (será validado no build do Astro).`,
      });
    }

    plainBuffer.push(lines[i]);
    i += 1;
  }

  flushPlain();

  return {
    blocks,
    diagnostics,
    hasParallelPassages,
  };
}
