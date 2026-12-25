import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  EditorContent,
  Node,
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  mergeAttributes,
  useEditor,
  type ReactNodeViewProps,
} from '@tiptap/react';
import Placeholder from '@tiptap/extension-placeholder';
import StarterKit from '@tiptap/starter-kit';
import {
  AlertCircle,
  Bold,
  Download,
  ExternalLink,
  FileAudio,
  FileText,
  FileVideo,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Paperclip,
  Pencil,
  Play,
  Quote,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  ACCEPTED_UPLOAD_EXTENSIONS,
  EMBED_PROVIDER_LABELS,
  formatFileSize,
  parseExternalEmbedUrl,
  type EmbedProvider,
  type MediaAsset,
  type MediaKind,
} from '@estudemarxismo/shared';
import { ApiError, cmsApi, type SiteContentSummary } from '../lib/api.js';
import {
  editorJsonToMdx,
  getNextFootnoteNumber,
  mdxToEditorHtml,
} from '../lib/mdx-rich-bridge.js';
import { isPrimaryActionShortcut } from '../lib/shortcuts.js';
import { useToast } from './ToastProvider.js';

function slugifyTerm(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function countWords(mdx: string): number {
  const plain = mdx
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_`[\]()>-]/g, ' ')
    .trim();
  if (!plain) return 0;
  return plain.split(/\s+/).filter(Boolean).length;
}

/* -------------------------------------------------------------------------- */
/* Nós customizados TipTap para componentes MDX do Atlas Dialético            */
/* -------------------------------------------------------------------------- */

interface TermoEditRequest {
  pos: number;
  id: string;
  label: string;
}

function TermoNodeView({ node, getPos, editor, extension }: ReactNodeViewProps) {
  const id = String(node.attrs.id ?? '');
  const label = String(node.attrs.label ?? '');
  const onEdit = (extension.options as { onEdit?: (req: TermoEditRequest) => void }).onEdit;

  function triggerEdit() {
    if (!editor.isEditable || !onEdit) return;
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof pos === 'number') {
      onEdit({ pos, id, label });
    }
  }

  return (
    <NodeViewWrapper
      as="span"
      contentEditable={false}
      role="button"
      tabIndex={editor.isEditable ? 0 : -1}
      data-testid="editor-termo-chip"
      data-mdx-termo=""
      data-termo-id={id}
      data-termo-label={label}
      title={
        editor.isEditable
          ? `Clique para editar termo do glossário (${id || 'sem slug'})`
          : `Termo do glossário: ${id || 'sem slug'}`
      }
      onClick={(e: ReactMouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        triggerEdit();
      }}
      onKeyDown={(e: ReactKeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerEdit();
        }
      }}
      className="mdx-chip-termo"
    >
      {label || id}
    </NodeViewWrapper>
  );
}

const TermoNode = Node.create<{ onEdit?: (req: TermoEditRequest) => void }>({
  name: 'termo',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return {
      onEdit: undefined,
    };
  },

  addAttributes() {
    return {
      id: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-termo-id') ?? '',
      },
      label: {
        default: '',
        parseHTML: (element) =>
          element.getAttribute('data-termo-label') ?? element.textContent ?? '',
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-mdx-termo]' }];
  },

  renderHTML({ HTMLAttributes }) {
    const id = String(HTMLAttributes.id ?? '');
    const label = String(HTMLAttributes.label ?? '');
    return [
      'span',
      mergeAttributes({
        'data-mdx-termo': '',
        'data-termo-id': id,
        'data-termo-label': label,
        class: 'mdx-chip-termo',
        title: `Termo do glossário: ${id || 'sem slug'}`,
      }),
      label || id,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(TermoNodeView, { as: 'span', className: 'inline' });
  },
});

const NotaRefNode = Node.create({
  name: 'notaRef',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      n: {
        default: 1,
        parseHTML: (element) => {
          const parsed = Number(element.getAttribute('data-nota-n'));
          return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 1;
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'sup[data-mdx-notaref]' }];
  },

  renderHTML({ HTMLAttributes }) {
    const n = Number(HTMLAttributes.n ?? 1);
    return [
      'sup',
      mergeAttributes({
        'data-mdx-notaref': '',
        'data-nota-n': String(n),
        class: 'mdx-chip-notaref',
        title: `Referência à nota de rodapé ${n}`,
      }),
      `[${n}]`,
    ];
  },
});

function TextoParaleloNodeView({
  node,
  updateAttributes,
  deleteNode,
  editor,
}: ReactNodeViewProps) {
  const uid = useId();
  const [editingMeta, setEditingMeta] = useState(false);
  const idiomaOriginal = String(node.attrs.idiomaOriginal ?? 'Alemão');
  const langOriginal = String(node.attrs.langOriginal ?? 'de');
  const original = String(node.attrs.original ?? '');
  const referencia = String(node.attrs.referencia ?? '');
  const isEditable = editor.isEditable;

  return (
    <NodeViewWrapper
      data-testid="editor-parallel-block"
      className="mdx-block-parallel my-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4"
    >
      <div
        contentEditable={false}
        className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5"
      >
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-sans font-semibold text-[var(--accent)]">
            Trecho Original
          </span>
          <span className="font-mono text-[11px] text-[var(--ink-muted)]">
            {idiomaOriginal} ({langOriginal})
            {referencia ? ` · ${referencia}` : ''}
          </span>
        </div>

        {isEditable && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEditingMeta((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2 py-1 font-sans text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
              {editingMeta ? 'Fechar original' : 'Editar original'}
            </button>
            <button
              type="button"
              aria-label="Remover bloco Original"
              onClick={deleteNode}
              className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2 py-1 font-sans text-[11px] font-medium text-red-700 hover:bg-red-50"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              Remover
            </button>
          </div>
        )}
      </div>

      {editingMeta && isEditable ? (
        <div
          contentEditable={false}
          className="mb-3 space-y-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] p-3 font-sans text-xs"
        >
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div>
              <label
                htmlFor={`${uid}-idioma`}
                className="mb-1 block font-medium text-[var(--ink-secondary)]"
              >
                Idioma original
              </label>
              <input
                id={`${uid}-idioma`}
                type="text"
                value={idiomaOriginal}
                onChange={(e) => updateAttributes({ idiomaOriginal: e.target.value })}
                placeholder="Ex.: Alemão"
                className="cms-input"
              />
            </div>
            <div>
              <label
                htmlFor={`${uid}-iso`}
                className="mb-1 block font-medium text-[var(--ink-secondary)]"
              >
                Código ISO
              </label>
              <input
                id={`${uid}-iso`}
                type="text"
                value={langOriginal}
                onChange={(e) => updateAttributes({ langOriginal: e.target.value })}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="de, fr, en"
                className="cms-input font-mono"
              />
            </div>
            <div>
              <label
                htmlFor={`${uid}-ref`}
                className="mb-1 block font-medium text-[var(--ink-secondary)]"
              >
                Referência da edição
              </label>
              <input
                id={`${uid}-ref`}
                type="text"
                value={referencia}
                onChange={(e) => updateAttributes({ referencia: e.target.value })}
                placeholder="MEW 4, S. 462"
                className="cms-input"
              />
            </div>
          </div>
          <div>
            <label
              htmlFor={`${uid}-original`}
              className="mb-1 block font-medium text-[var(--ink-secondary)]"
            >
              Texto no idioma original
            </label>
            <textarea
              id={`${uid}-original`}
              rows={2}
              value={original}
              onChange={(e) => updateAttributes({ original: e.target.value })}
              placeholder="Trecho no idioma original..."
              className="cms-input"
            />
          </div>
        </div>
      ) : (
        <div
          contentEditable={false}
          lang={langOriginal}
          className="mb-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3.5 py-2.5 text-sm italic leading-relaxed text-[var(--ink-muted)]"
        >
          {original || 'Trecho no idioma original não preenchido.'}
        </div>
      )}

      <p
        contentEditable={false}
        className="mb-1.5 font-sans text-[11px] font-medium text-[var(--ink-muted)]"
      >
        Tradução em português
      </p>
      <NodeViewContent className="mdx-block-parallel-content rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3.5 py-2" />
    </NodeViewWrapper>
  );
}

const TextoParaleloNode = Node.create({
  name: 'textoParalelo',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      idiomaOriginal: {
        default: 'Alemão',
        parseHTML: (element) => element.getAttribute('data-idioma-original') ?? 'Alemão',
      },
      langOriginal: {
        default: 'de',
        parseHTML: (element) => element.getAttribute('data-lang-original') ?? 'de',
      },
      original: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-original') ?? '',
      },
      referencia: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-referencia') ?? '',
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-mdx-parallel]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({
        'data-mdx-parallel': '',
        'data-idioma-original': String(HTMLAttributes.idiomaOriginal ?? 'Alemão'),
        'data-lang-original': String(HTMLAttributes.langOriginal ?? 'de'),
        'data-original': String(HTMLAttributes.original ?? ''),
        'data-referencia': String(HTMLAttributes.referencia ?? ''),
        class: 'mdx-block-parallel',
      }),
      0,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(TextoParaleloNodeView);
  },
});

function NotaItemNodeView({ node, deleteNode, editor }: ReactNodeViewProps) {
  const n = Number(node.attrs.n ?? 1);
  return (
    <NodeViewWrapper
      data-testid="editor-notaitem-block"
      className="mdx-block-notaitem my-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-4 py-3 font-sans text-sm"
    >
      <div contentEditable={false} className="mb-1 flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-semibold text-[var(--accent)]">Nota [{n}]</span>
        {editor.isEditable && (
          <button
            type="button"
            aria-label={`Remover nota de rodapé ${n}`}
            onClick={deleteNode}
            className="rounded-md p-1 text-[var(--ink-muted)] transition-colors hover:bg-red-50 hover:text-red-700"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
      <NodeViewContent as="div" className="min-w-0 leading-relaxed text-[var(--ink-secondary)]" />
    </NodeViewWrapper>
  );
}

const NotaItemNode = Node.create({
  name: 'notaItem',
  group: 'block',
  content: 'inline*',
  defining: true,

  addAttributes() {
    return {
      n: {
        default: 1,
        parseHTML: (element) => {
          const parsed = Number(element.getAttribute('data-nota-n'));
          return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 1;
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-mdx-notaitem]' }];
  },

  renderHTML({ HTMLAttributes }) {
    const n = Number(HTMLAttributes.n ?? 1);
    return [
      'div',
      mergeAttributes({
        'data-mdx-notaitem': '',
        'data-nota-n': String(n),
        class: 'mdx-block-notaitem',
      }),
      0,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(NotaItemNodeView);
  },
});

function MidiaNodeView({ node, updateAttributes, deleteNode, editor }: ReactNodeViewProps) {
  const kind = String(node.attrs.kind ?? 'image') as MediaKind;
  const src = String(node.attrs.src ?? '');
  const title = String(node.attrs.title ?? '');
  const size = String(node.attrs.size ?? '');
  const extension = String(node.attrs.extension ?? '');
  const isEditable = editor.isEditable;

  return (
    <NodeViewWrapper
      data-testid="editor-midia-block"
      contentEditable={false}
      className="my-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3.5 font-sans"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
          {kind === 'image' || kind === 'gif' ? (
            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
          ) : kind === 'audio' ? (
            <FileAudio className="h-3.5 w-3.5" aria-hidden="true" />
          ) : kind === 'video' ? (
            <FileVideo className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {kind === 'gif'
            ? 'GIF Animado'
            : kind === 'image'
              ? 'Imagem'
              : kind === 'audio'
                ? 'Áudio Nativo'
                : kind === 'video'
                  ? 'Vídeo Nativo'
                  : `Documento ${extension ? extension.toUpperCase() : ''}`}
        </span>
        {isEditable && (
          <button
            type="button"
            aria-label="Remover mídia"
            onClick={deleteNode}
            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            Remover
          </button>
        )}
      </div>

      {(kind === 'image' || kind === 'gif') && (
        <img
          src={src}
          alt={title}
          className="max-h-72 w-auto rounded-lg border border-[var(--border-hairline)] bg-white object-contain"
        />
      )}

      {kind === 'audio' && (
        <audio controls src={src} className="w-full">
          Seu navegador não suporta reprodução de áudio.
        </audio>
      )}

      {kind === 'video' && (
        <video
          controls
          src={src}
          className="max-h-80 w-full rounded-lg border border-[var(--border-hairline)] bg-black"
        >
          Seu navegador não suporta reprodução de vídeo.
        </video>
      )}

      {kind === 'document' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <span className="rounded-md bg-[var(--accent-soft)] px-2 py-1 font-mono text-xs font-bold uppercase text-[var(--accent)]">
              {extension || 'DOC'}
            </span>
            <div>
              <p className="text-sm font-medium text-[var(--ink)]">{title || src}</p>
              {size && <p className="font-mono text-[11px] text-[var(--ink-muted)]">{size}</p>}
            </div>
          </div>
          <a
            href={`${src}?download=1`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-hairline)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Baixar
          </a>
        </div>
      )}

      {isEditable && (
        <div className="mt-2.5">
          <input
            type="text"
            aria-label="Legenda ou título da mídia"
            value={title}
            onChange={(e) => updateAttributes({ title: e.target.value })}
            placeholder="Legenda ou título exibido ao leitor..."
            className="cms-input text-xs"
          />
        </div>
      )}
    </NodeViewWrapper>
  );
}

const MidiaNode = Node.create({
  name: 'midia',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      kind: {
        default: 'image',
        parseHTML: (element) => element.getAttribute('data-midia-kind') ?? 'image',
      },
      src: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-midia-src') ?? '',
      },
      title: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-midia-title') ?? '',
      },
      size: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-midia-size') ?? '',
      },
      extension: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-midia-ext') ?? '',
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-mdx-midia]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({
        'data-mdx-midia': '',
        'data-midia-kind': String(HTMLAttributes.kind ?? 'image'),
        'data-midia-src': String(HTMLAttributes.src ?? ''),
        'data-midia-title': String(HTMLAttributes.title ?? ''),
        'data-midia-size': String(HTMLAttributes.size ?? ''),
        'data-midia-ext': String(HTMLAttributes.extension ?? ''),
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MidiaNodeView);
  },
});

function EmbedMidiaNodeView({ node, updateAttributes, deleteNode, editor }: ReactNodeViewProps) {
  const provider = String(node.attrs.provider ?? 'youtube') as EmbedProvider;
  const url = String(node.attrs.url ?? '');
  const title = String(node.attrs.title ?? '');
  const isEditable = editor.isEditable;
  const parsed = useMemo(() => parseExternalEmbedUrl(url), [url]);

  return (
    <NodeViewWrapper
      data-testid="editor-embed-block"
      contentEditable={false}
      className="my-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3.5 font-sans"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 font-semibold text-[var(--accent)]">
            <Play className="h-3 w-3" aria-hidden="true" />
            {EMBED_PROVIDER_LABELS[provider] ?? provider}
          </span>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex max-w-[260px] items-center gap-1 truncate font-mono text-[11px] text-[var(--ink-muted)] hover:underline"
          >
            {url}
            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          </a>
        </div>
        {isEditable && (
          <button
            type="button"
            aria-label="Remover mídia incorporada"
            onClick={deleteNode}
            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2 py-0.5 text-[11px] font-medium text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            Remover
          </button>
        )}
      </div>

      {parsed ? (
        <p className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3 py-2 text-xs text-[var(--ink-muted)]">
          Player incorporado de <strong>{EMBED_PROVIDER_LABELS[parsed.provider]}</strong> (visualizado
          ao vivo no painel de Preview ao lado).
        </p>
      ) : (
        <p className="text-xs text-red-700">URL externa inválida ou provedor não suportado.</p>
      )}

      {isEditable && (
        <div className="mt-2">
          <input
            type="text"
            aria-label="Título opcional da mídia incorporada"
            value={title}
            onChange={(e) => updateAttributes({ title: e.target.value })}
            placeholder="Título ou legenda opcional..."
            className="cms-input text-xs"
          />
        </div>
      )}
    </NodeViewWrapper>
  );
}

const EmbedMidiaNode = Node.create({
  name: 'embedMidia',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      provider: {
        default: 'youtube',
        parseHTML: (element) => element.getAttribute('data-embed-provider') ?? 'youtube',
      },
      url: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-embed-url') ?? '',
      },
      title: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-embed-title') ?? '',
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-mdx-embed]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({
        'data-mdx-embed': '',
        'data-embed-provider': String(HTMLAttributes.provider ?? 'youtube'),
        'data-embed-url': String(HTMLAttributes.url ?? ''),
        'data-embed-title': String(HTMLAttributes.title ?? ''),
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EmbedMidiaNodeView);
  },
});

/* -------------------------------------------------------------------------- */
/* Componente principal do Editor Rico — Conceito 3 (Estúdio Modular)         */
/* -------------------------------------------------------------------------- */

export interface RichMdxEditorProps {
  title: string;
  onTitleChange: (nextTitle: string) => void;
  onTitleBlur?: () => void;
  titleError?: string;
  value: string;
  onChange: (nextMdx: string) => void;
  disabled?: boolean;
  glossaryItems: SiteContentSummary[];
  preservedImportCount?: number;
  saveMessage?: string;
  saveError?: boolean;
  onPrimaryShortcut?: () => void;
}

type ActiveHelper = 'none' | 'link' | 'termo' | 'nota' | 'parallel' | 'media' | 'embed';

export function RichMdxEditor({
  title,
  onTitleChange,
  onTitleBlur,
  titleError,
  value,
  onChange,
  disabled = false,
  glossaryItems,
  preservedImportCount = 0,
  saveMessage = 'Todas as alterações salvas',
  saveError = false,
  onPrimaryShortcut,
}: RichMdxEditorProps) {
  const { notify } = useToast();
  const [activeHelper, setActiveHelper] = useState<ActiveHelper>('none');

  // Assistente de Link
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  // Assistente de <Termo> (criação ou edição de termo já inserido)
  const [editingTermPos, setEditingTermPos] = useState<number | null>(null);
  const [termQuery, setTermQuery] = useState('');
  const [termSlug, setTermSlug] = useState('');
  const [termLabel, setTermLabel] = useState('');
  const [termError, setTermError] = useState<string | null>(null);

  // Assistente de Nota de Rodapé (<NotaRef> + <NotaItem>)
  const [footnoteNumberInput, setFootnoteNumberInput] = useState('1');
  const [footnoteText, setFootnoteText] = useState('');

  // Assistente de <TextoParalelo> (+ Original)
  const [parallelLangName, setParallelLangName] = useState('Alemão');
  const [parallelLangCode, setParallelLangCode] = useState('de');
  const [parallelRef, setParallelRef] = useState('');
  const [parallelOriginal, setParallelOriginal] = useState('');
  const [parallelTranslation, setParallelTranslation] = useState('');
  const [parallelErrors, setParallelErrors] = useState<{
    original?: string;
    translation?: string;
  }>({});

  // Assistente de Upload / Biblioteca de Arquivos (+ Arquivo)
  const [mediaTab, setMediaTab] = useState<'upload' | 'library'>('upload');
  const [mediaCaption, setMediaCaption] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [libraryItems, setLibraryItems] = useState<MediaAsset[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);

  // Assistente de Embed Externo (+ Embutir)
  const [embedUrl, setEmbedUrl] = useState('');
  const [embedTitle, setEmbedTitle] = useState('');
  const [embedTouched, setEmbedTouched] = useState(false);
  const [embedError, setEmbedError] = useState<string | null>(null);

  const parsedFootnoteNumber = /^\d+$/.test(footnoteNumberInput.trim())
    ? Math.max(1, Number(footnoteNumberInput.trim()))
    : 1;

  const lastEmittedRef = useRef<string>(value);
  const titleTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const onPrimaryShortcutRef = useRef(onPrimaryShortcut);
  onPrimaryShortcutRef.current = onPrimaryShortcut;
  const openEditTermRef = useRef<(req: TermoEditRequest) => void>(() => {});
  openEditTermRef.current = (req: TermoEditRequest) => {
    clearHelperFields();
    setEditingTermPos(req.pos);
    setTermSlug(req.id);
    setTermLabel(req.label);
    setTermQuery(req.label);
    setActiveHelper('termo');
  };
  const initialHtml = useMemo(() => mdxToEditorHtml(value), []);
  const wordCount = useMemo(() => countWords(value), [value]);
  const parsedEmbedPreview = useMemo(() => parseExternalEmbedUrl(embedUrl), [embedUrl]);

  // Ajusta automaticamente a altura do título multilinha para nunca cortar/esconder no overflow
  useEffect(() => {
    const el = titleTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [title]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: {
          openOnClick: false,
          HTMLAttributes: {
            rel: 'noopener noreferrer',
          },
        },
      }),
      Placeholder.configure({
        placeholder:
          'Escreva o conteúdo diretamente aqui — use os atalhos acima para formatar e inserir termos, notas, trechos originais, arquivos ou mídias incorporadas...',
      }),
      TermoNode.configure({
        onEdit: (req) => openEditTermRef.current(req),
      }),
      NotaRefNode,
      TextoParaleloNode,
      NotaItemNode,
      MidiaNode,
      EmbedMidiaNode,
    ],
    content: initialHtml,
    editable: !disabled,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': 'Editor rico do conteúdo',
        class: 'cms-richtext-content',
      },
      handleKeyDown: (_view, event) => {
        if (isPrimaryActionShortcut(event) && onPrimaryShortcutRef.current) {
          event.preventDefault();
          onPrimaryShortcutRef.current();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: instance }) => {
      const nextMdx = editorJsonToMdx(instance.getJSON());
      lastEmittedRef.current = nextMdx;
      onChange(nextMdx);
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!disabled);
  }, [editor, disabled]);

  useEffect(() => {
    if (!editor) return;
    if (value !== lastEmittedRef.current) {
      lastEmittedRef.current = value;
      editor.commands.setContent(mdxToEditorHtml(value), { emitUpdate: false });
    }
  }, [editor, value]);

  async function loadLibrary() {
    setLoadingLibrary(true);
    try {
      const res = await cmsApi.listMedia();
      setLibraryItems(res.assets);
    } catch {
      setLibraryItems([]);
    } finally {
      setLoadingLibrary(false);
    }
  }

  function clearHelperFields() {
    setLinkUrl('');
    setLinkError(null);

    setEditingTermPos(null);
    setTermQuery('');
    setTermSlug('');
    setTermLabel('');
    setTermError(null);

    setFootnoteNumberInput('1');
    setFootnoteText('');

    setParallelLangName('Alemão');
    setParallelLangCode('de');
    setParallelRef('');
    setParallelOriginal('');
    setParallelTranslation('');
    setParallelErrors({});

    setMediaTab('upload');
    setMediaCaption('');
    setMediaError(null);

    setEmbedUrl('');
    setEmbedTitle('');
    setEmbedTouched(false);
    setEmbedError(null);
  }

  function closeHelper() {
    clearHelperFields();
    setActiveHelper('none');
  }

  useEffect(() => {
    if (activeHelper === 'none') return;
    const handleGlobalEscape = (e: KeyboardEvent) => {
      if (e.isComposing || e.key !== 'Escape') return;
      e.preventDefault();
      closeHelper();
    };
    document.addEventListener('keydown', handleGlobalEscape);
    return () => document.removeEventListener('keydown', handleGlobalEscape);
  }, [activeHelper]);

  function toggleHelper(target: ActiveHelper) {
    if (activeHelper === target && !(target === 'termo' && editingTermPos !== null)) {
      closeHelper();
      return;
    }

    clearHelperFields();

    if (target === 'termo') {
      if (editor) {
        const { from, to } = editor.state.selection;
        const selected = editor.state.doc.textBetween(from, to, ' ').trim();
        setTermLabel(selected);
        setTermQuery(selected);
        setTermSlug(selected ? slugifyTerm(selected) : '');
      }
    }

    if (target === 'nota') {
      const nextN = editor ? getNextFootnoteNumber(editor.getJSON()) : 1;
      setFootnoteNumberInput(String(nextN));
    }

    if (target === 'link' && editor) {
      const currentHref = String(editor.getAttributes('link').href ?? '');
      setLinkUrl(currentHref);
    }

    if (target === 'media') {
      void loadLibrary();
    }

    setActiveHelper(target);
  }

  function insertTopLevelBlock(content: Record<string, unknown>) {
    if (!editor) return;
    const { $from } = editor.state.selection;
    const insideSpecialBlock =
      editor.isActive('textoParalelo') || editor.isActive('notaItem');

    if (insideSpecialBlock && $from.depth >= 1) {
      const insertPos = $from.after(1);
      editor
        .chain()
        .focus()
        .insertContentAt(insertPos, [content, { type: 'paragraph' }])
        .run();
      return;
    }

    editor
      .chain()
      .focus()
      .insertContent([content, { type: 'paragraph' }])
      .run();
  }

  function insertMediaAssetIntoEditor(asset: MediaAsset, customTitle?: string) {
    if (!editor) return;
    const label = customTitle?.trim() || asset.altText || asset.originalName;
    insertTopLevelBlock({
      type: 'midia',
      attrs: {
        kind: asset.kind,
        src: asset.url,
        title: label,
        size: formatFileSize(asset.sizeBytes),
        extension: asset.extension.toUpperCase(),
      },
    });
    closeHelper();
  }

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    setUploadingMedia(true);
    setMediaError(null);
    try {
      const { asset } = await cmsApi.uploadMedia(file, mediaCaption);
      setLibraryItems((prev) => [asset, ...prev]);
      insertMediaAssetIntoEditor(asset, mediaCaption);
      notify({
        message: `Arquivo "${asset.originalName}" enviado e inserido no texto.`,
        tone: 'success',
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Não foi possível enviar o arquivo.';
      setMediaError(msg);
      notify({ message: msg, tone: 'error' });
    } finally {
      setUploadingMedia(false);
    }
  }

  function handleInsertEmbed() {
    if (!editor) return;
    setEmbedTouched(true);
    if (!embedUrl.trim()) {
      setEmbedError('Informe o link da mídia externa antes de inserir.');
      document.getElementById('helper-embed-url')?.focus();
      return;
    }
    if (!parsedEmbedPreview) {
      setEmbedError(
        'Informe uma URL válida do YouTube, Vimeo, SoundCloud, Spotify ou Deezer.',
      );
      document.getElementById('helper-embed-url')?.focus();
      return;
    }
    insertTopLevelBlock({
      type: 'embedMidia',
      attrs: {
        provider: parsedEmbedPreview.provider,
        url: parsedEmbedPreview.originalUrl,
        title: embedTitle.trim(),
      },
    });
    closeHelper();
  }

  function handleApplyLink() {
    const cleaned = linkUrl.trim();
    if (!editor) return;
    if (!cleaned) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      closeHelper();
      return;
    }
    if (!/^(https?:\/\/|\/|#)/i.test(cleaned)) {
      setLinkError(
        'URL inválida. Use um endereço começando com https://, http://, / ou # (ou deixe vazio para remover o link).',
      );
      document.getElementById('ed-helper-link')?.focus();
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: cleaned }).run();
    closeHelper();
  }

  function resetTermHelper() {
    closeHelper();
  }

  function handleSaveTermo() {
    const finalLabel = termLabel.trim();
    const finalSlug = termSlug.trim() || slugifyTerm(finalLabel);
    if (!editor) return;
    if (!finalLabel) {
      setTermError('Informe o texto exibido no parágrafo para vincular o termo do glossário.');
      document.getElementById('helper-term-label')?.focus();
      return;
    }
    if (!finalSlug) {
      setTermError('Informe o slug do verbete (ex.: comuna-de-paris).');
      document.getElementById('helper-term-slug')?.focus();
      return;
    }
    setTermError(null);

    if (editingTermPos !== null) {
      const pos = editingTermPos;
      editor
        .chain()
        .focus()
        .command(({ tr, state }) => {
          const target = state.doc.nodeAt(pos);
          if (!target || target.type.name !== 'termo') return false;
          tr.setNodeMarkup(pos, undefined, { id: finalSlug, label: finalLabel });
          return true;
        })
        .run();
      resetTermHelper();
      return;
    }

    editor
      .chain()
      .focus()
      .insertContent({
        type: 'termo',
        attrs: { id: finalSlug, label: finalLabel },
      })
      .run();

    resetTermHelper();
  }

  function handleUnlinkTermo() {
    if (editingTermPos === null || !editor) return;
    const pos = editingTermPos;
    const fallbackLabel = termLabel.trim();
    editor
      .chain()
      .focus()
      .command(({ tr, state }) => {
        const target = state.doc.nodeAt(pos);
        if (!target || target.type.name !== 'termo') return false;
        const plainText = fallbackLabel || String(target.attrs.label ?? '');
        if (plainText) {
          tr.replaceWith(pos, pos + target.nodeSize, state.schema.text(plainText));
        } else {
          tr.delete(pos, pos + target.nodeSize);
        }
        return true;
      })
      .run();
    resetTermHelper();
  }

  function handleDeleteTermo() {
    if (editingTermPos === null || !editor) return;
    const pos = editingTermPos;
    editor
      .chain()
      .focus()
      .command(({ tr, state }) => {
        const target = state.doc.nodeAt(pos);
        if (!target || target.type.name !== 'termo') return false;
        tr.delete(pos, pos + target.nodeSize);
        return true;
      })
      .run();
    resetTermHelper();
  }

  function handleInsertFootnote() {
    if (!editor) return;
    const n = parsedFootnoteNumber;
    const noteBody = footnoteText.trim() || 'Escreva o texto explicativo desta nota de rodapé.';

    editor
      .chain()
      .focus()
      .insertContent({
        type: 'notaRef',
        attrs: { n },
      })
      .run();

    const endPos = editor.state.doc.content.size;
    editor
      .chain()
      .insertContentAt(endPos, {
        type: 'notaItem',
        attrs: { n },
        content: [{ type: 'text', text: noteBody }],
      })
      .run();

    closeHelper();
  }

  function handleInsertParallelBlock() {
    if (!editor) return;
    const nextErrors: { original?: string; translation?: string } = {};
    if (!parallelOriginal.trim()) {
      nextErrors.original = 'Informe o trecho no idioma original.';
    }
    if (!parallelTranslation.trim()) {
      nextErrors.translation = 'Informe a tradução em português.';
    }
    if (nextErrors.original || nextErrors.translation) {
      setParallelErrors(nextErrors);
      if (nextErrors.original) {
        document.getElementById('helper-parallel-original')?.focus();
      } else {
        document.getElementById('helper-parallel-translation')?.focus();
      }
      return;
    }
    setParallelErrors({});
    const idiomaOriginal = parallelLangName.trim() || 'Alemão';
    const langOriginal = parallelLangCode.trim() || 'de';
    const original = parallelOriginal.trim();
    const referencia = parallelRef.trim();
    const translationParagraphs = parallelTranslation
      .trim()
      .split(/\n{2,}/)
      .map((part) => part.trim())
      .filter(Boolean);

    insertTopLevelBlock({
      type: 'textoParalelo',
      attrs: {
        idiomaOriginal,
        langOriginal,
        original,
        referencia,
      },
      content: translationParagraphs.map((paragraph) => ({
        type: 'paragraph',
        content: [{ type: 'text', text: paragraph }],
      })),
    });

    closeHelper();
  }

  const filteredGlossary = glossaryItems
    .filter((item) => {
      if (!termQuery.trim()) return true;
      const q = termQuery.trim().toLowerCase();
      return item.title.toLowerCase().includes(q) || item.slug.toLowerCase().includes(q);
    })
    .slice(0, 6);

  const iconBtnClass = (active: boolean) =>
    `inline-flex h-7 w-7 items-center justify-center rounded-md text-xs transition-colors disabled:opacity-40 ${
      active
        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
        : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]'
    }`;

  const pillBtnClass = (active: boolean) =>
    `inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-45 ${
      active
        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]'
        : 'border-[var(--border-hairline)] bg-[var(--surface-pure)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]'
    }`;

  return (
    <div className="cms-card flex h-full flex-col overflow-hidden">
      {/* Barra minimalista de formatação + pills editoriais e multimídia */}
      <div
        role="toolbar"
        aria-label="Ferramentas de formatação do texto"
        className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-4 py-2.5"
      >
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={disabled || !editor}
            aria-label="Negrito"
            aria-pressed={Boolean(editor?.isActive('bold'))}
            title="Negrito (Ctrl+B)"
            onClick={() => editor?.chain().focus().toggleBold().run()}
            className={iconBtnClass(Boolean(editor?.isActive('bold')))}
          >
            <Bold className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={disabled || !editor}
            aria-label="Itálico"
            aria-pressed={Boolean(editor?.isActive('italic'))}
            title="Itálico (Ctrl+I)"
            onClick={() => editor?.chain().focus().toggleItalic().run()}
            className={iconBtnClass(Boolean(editor?.isActive('italic')))}
          >
            <Italic className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={disabled || !editor}
            aria-label="Subtítulo H2"
            aria-pressed={Boolean(editor?.isActive('heading', { level: 2 }))}
            title="Subtítulo principal (H2)"
            onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
            className={iconBtnClass(Boolean(editor?.isActive('heading', { level: 2 })))}
          >
            <Heading2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={disabled || !editor}
            aria-label="Subtítulo H3"
            aria-pressed={Boolean(editor?.isActive('heading', { level: 3 }))}
            title="Subtítulo secundário (H3)"
            onClick={() => editor?.chain().focus().toggleHeading({ level: 3 }).run()}
            className={iconBtnClass(Boolean(editor?.isActive('heading', { level: 3 })))}
          >
            <Heading3 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={disabled || !editor}
            aria-label="Citação"
            aria-pressed={Boolean(editor?.isActive('blockquote'))}
            title="Citação em destaque"
            onClick={() => editor?.chain().focus().toggleBlockquote().run()}
            className={iconBtnClass(Boolean(editor?.isActive('blockquote')))}
          >
            <Quote className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={disabled || !editor}
            aria-label="Lista com marcadores"
            aria-pressed={Boolean(editor?.isActive('bulletList'))}
            title="Lista com marcadores"
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
            className={iconBtnClass(Boolean(editor?.isActive('bulletList')))}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={disabled || !editor}
            aria-label="Lista numerada"
            aria-pressed={Boolean(editor?.isActive('orderedList'))}
            title="Lista numerada"
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            className={iconBtnClass(Boolean(editor?.isActive('orderedList')))}
          >
            <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={disabled || !editor}
            aria-label="Link"
            aria-pressed={activeHelper === 'link' || Boolean(editor?.isActive('link'))}
            title="Inserir ou editar link"
            onClick={() => toggleHelper('link')}
            className={iconBtnClass(activeHelper === 'link' || Boolean(editor?.isActive('link')))}
          >
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <span className="mx-1 h-4 w-px bg-[var(--border-hairline)]" aria-hidden="true" />

        {/* Pills para componentes do Atlas Dialético e multimídia */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={() => toggleHelper('termo')}
            className={pillBtnClass(activeHelper === 'termo')}
          >
            + Termo
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => toggleHelper('nota')}
            className={pillBtnClass(activeHelper === 'nota')}
          >
            + Nota
          </button>

          <button
            type="button"
            disabled={disabled}
            title="Inserir trecho no idioma original (TextoParalelo)"
            onClick={() => toggleHelper('parallel')}
            className={pillBtnClass(activeHelper === 'parallel')}
          >
            + Original
          </button>

          <button
            type="button"
            disabled={disabled}
            title="Enviar ou escolher imagem, GIF, áudio, vídeo ou documento para download"
            onClick={() => toggleHelper('media')}
            className={pillBtnClass(activeHelper === 'media')}
          >
            <Paperclip className="h-3 w-3" aria-hidden="true" />
            + Arquivo
          </button>

          <button
            type="button"
            disabled={disabled}
            title="Incorporar link de YouTube, Vimeo, SoundCloud, Spotify ou Deezer"
            onClick={() => toggleHelper('embed')}
            className={pillBtnClass(activeHelper === 'embed')}
          >
            <Play className="h-3 w-3" aria-hidden="true" />
            + Embutir
          </button>
        </div>
      </div>

      {/* Assistente de Link */}
      {activeHelper === 'link' && (
        <div
          data-testid="editor-link-helper"
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              closeHelper();
              return;
            }
            if (isPrimaryActionShortcut(e)) {
              e.preventDefault();
              e.stopPropagation();
              handleApplyLink();
            }
          }}
          className="space-y-2 border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-5 py-3 text-xs"
        >
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[240px] flex-1 max-w-md">
              <label htmlFor="ed-helper-link" className="mb-0.5 block font-medium text-[var(--ink-secondary)]">
                URL do link
              </label>
              <p id="ed-helper-link-hint" className="mb-1 text-[11px] text-[var(--ink-muted)]">
                Aceita endereços https://, http://, / ou #. Deixe em branco e aplique para remover o link.
              </p>
              <input
                id="ed-helper-link"
                type="url"
                value={linkUrl}
                onChange={(e) => {
                  setLinkUrl(e.target.value);
                  if (linkError) setLinkError(null);
                }}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                autoComplete="url"
                aria-invalid={linkError ? 'true' : 'false'}
                aria-describedby={
                  linkError ? 'ed-helper-link-hint ed-helper-link-error' : 'ed-helper-link-hint'
                }
                placeholder="https://... ou /textos/..."
                className="cms-input"
              />
            </div>
            <button
              type="button"
              title="Aplicar link (Ctrl+Enter)"
              onClick={handleApplyLink}
              className="rounded-lg bg-[var(--accent)] px-3 py-2 font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
            >
              Aplicar
            </button>
            <button
              type="button"
              onClick={closeHelper}
              className="rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-3 py-2"
            >
              Cancelar
            </button>
          </div>
          {linkError && (
            <p
              id="ed-helper-link-error"
              role="alert"
              className="inline-flex items-start gap-1 text-xs font-medium text-red-700"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{linkError}</span>
            </p>
          )}
        </div>
      )}

      {/* Assistente guiado de <Termo> (inserção ou edição) */}
      {activeHelper === 'termo' && (
        <div
          data-testid="editor-termo-helper"
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              resetTermHelper();
              return;
            }
            if (isPrimaryActionShortcut(e)) {
              e.preventDefault();
              e.stopPropagation();
              handleSaveTermo();
            }
          }}
          className="space-y-3 border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-5 py-3.5 text-xs"
        >
          <p className="font-semibold text-[var(--ink)]">
            {editingTermPos !== null
              ? 'Editar Termo do Glossário'
              : 'Vincular Termo do Glossário'}
          </p>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div>
              <label htmlFor="helper-term-search" className="mb-1 block font-medium text-[var(--ink-secondary)]">
                Buscar no glossário
              </label>
              <input
                id="helper-term-search"
                type="search"
                value={termQuery}
                onChange={(e) => setTermQuery(e.target.value)}
                placeholder="Ex.: Comuna de Paris..."
                className="cms-input"
              />
            </div>
            <div>
              <label htmlFor="helper-term-slug" className="mb-1 block font-medium text-[var(--ink-secondary)]">
                Slug do verbete
              </label>
              <input
                id="helper-term-slug"
                type="text"
                value={termSlug}
                onChange={(e) => {
                  setTermSlug(e.target.value);
                  if (termError) setTermError(null);
                }}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={termError && !termSlug.trim() ? 'true' : 'false'}
                placeholder="comuna-de-paris"
                className="cms-input font-mono"
              />
            </div>
            <div>
              <div className="mb-1 inline-flex items-baseline gap-0.5">
                <label htmlFor="helper-term-label" className="block font-medium text-[var(--ink-secondary)]">
                  Texto exibido no parágrafo
                </label>
                <span aria-hidden="true" className="font-semibold text-[var(--accent)]">*</span>
              </div>
              <input
                id="helper-term-label"
                type="text"
                value={termLabel}
                onChange={(e) => {
                  setTermLabel(e.target.value);
                  if (termError) setTermError(null);
                }}
                aria-required="true"
                aria-invalid={termError && !termLabel.trim() ? 'true' : 'false'}
                aria-describedby={termError ? 'helper-term-error' : undefined}
                placeholder="Comuna de Paris"
                className="cms-input"
              />
            </div>
          </div>

          {termError && (
            <p
              id="helper-term-error"
              role="alert"
              className="inline-flex items-start gap-1 text-xs font-medium text-red-700"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{termError}</span>
            </p>
          )}

          {filteredGlossary.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {filteredGlossary.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => {
                    setTermSlug(item.slug);
                    if (!termLabel.trim()) setTermLabel(item.title);
                  }}
                  className="rounded-full border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-2.5 py-1 text-[11px] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  <span className="font-medium">{item.title}</span>{' '}
                  <span className="font-mono text-[var(--ink-muted)]">({item.slug})</span>
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              title="Salvar termo (Ctrl+Enter)"
              onClick={handleSaveTermo}
              className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
            >
              {editingTermPos !== null ? 'Atualizar termo' : 'Inserir termo'}
            </button>

            {editingTermPos !== null && (
              <>
                <button
                  type="button"
                  onClick={handleUnlinkTermo}
                  className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3 py-1.5 font-medium text-[var(--ink-secondary)] hover:border-[var(--ink-secondary)]"
                >
                  Desvincular (manter texto)
                </button>
                <button
                  type="button"
                  onClick={handleDeleteTermo}
                  className="rounded-lg border border-red-200 bg-white px-3 py-1.5 font-medium text-red-700 hover:bg-red-50"
                >
                  Excluir termo
                </button>
              </>
            )}

            <button
              type="button"
              onClick={resetTermHelper}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3 py-1.5"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Assistente guiado de Nota de Rodapé */}
      {activeHelper === 'nota' && (
        <div
          data-testid="editor-nota-helper"
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              closeHelper();
              return;
            }
            if (isPrimaryActionShortcut(e)) {
              e.preventDefault();
              e.stopPropagation();
              handleInsertFootnote();
            }
          }}
          className="space-y-2.5 border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-5 py-3.5 text-xs"
        >
          <p className="font-semibold text-[var(--ink)]">
            Inserir Nota de Rodapé [{parsedFootnoteNumber}]
          </p>
          <div className="grid gap-2.5 sm:grid-cols-[100px_1fr]">
            <div>
              <label htmlFor="helper-nota-num" className="mb-1 block font-medium text-[var(--ink-secondary)]">
                Número
              </label>
              <input
                id="helper-nota-num"
                type="text"
                inputMode="numeric"
                value={footnoteNumberInput}
                onChange={(e) => setFootnoteNumberInput(e.target.value.replace(/[^\d]/g, ''))}
                className="cms-input font-mono"
              />
            </div>
            <div>
              <label htmlFor="helper-nota-text" className="mb-1 block font-medium text-[var(--ink-secondary)]">
                Texto da nota de rodapé
              </label>
              <input
                id="helper-nota-text"
                type="text"
                value={footnoteText}
                onChange={(e) => setFootnoteText(e.target.value)}
                placeholder="Ex.: Mensagem do Conselho Geral da AIT, maio de 1871."
                className="cms-input"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              title="Inserir nota (Ctrl+Enter)"
              onClick={handleInsertFootnote}
              className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
            >
              Inserir nota
            </button>
            <button
              type="button"
              onClick={closeHelper}
              className="rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-3 py-1.5"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Assistente guiado de <TextoParalelo> (+ Original) */}
      {activeHelper === 'parallel' && (
        <div
          data-testid="editor-parallel-helper"
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              closeHelper();
              return;
            }
            if (isPrimaryActionShortcut(e)) {
              e.preventDefault();
              e.stopPropagation();
              handleInsertParallelBlock();
            }
          }}
          className="space-y-2.5 border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-5 py-3.5 text-xs"
        >
          <p className="font-semibold text-[var(--ink)]">
            Inserir trecho no idioma original (comparação bilíngue)
          </p>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div>
              <label
                htmlFor="helper-parallel-lang"
                className="mb-1 block font-medium text-[var(--ink-secondary)]"
              >
                Idioma original
              </label>
              <input
                id="helper-parallel-lang"
                type="text"
                value={parallelLangName}
                onChange={(e) => setParallelLangName(e.target.value)}
                placeholder="Ex.: Alemão"
                className="cms-input"
              />
            </div>
            <div>
              <label
                htmlFor="helper-parallel-iso"
                className="mb-1 block font-medium text-[var(--ink-secondary)]"
              >
                Código do idioma
              </label>
              <input
                id="helper-parallel-iso"
                type="text"
                value={parallelLangCode}
                onChange={(e) => setParallelLangCode(e.target.value)}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="de, fr, en"
                className="cms-input font-mono"
              />
            </div>
            <div>
              <label
                htmlFor="helper-parallel-ref"
                className="mb-1 block font-medium text-[var(--ink-secondary)]"
              >
                Referência da edição original
              </label>
              <input
                id="helper-parallel-ref"
                type="text"
                value={parallelRef}
                onChange={(e) => setParallelRef(e.target.value)}
                placeholder="MEW 4, S. 462"
                className="cms-input"
              />
            </div>
          </div>

          <div>
            <div className="mb-1 inline-flex items-baseline gap-0.5">
              <label
                htmlFor="helper-parallel-original"
                className="block font-medium text-[var(--ink-secondary)]"
              >
                Trecho no idioma original
              </label>
              <span aria-hidden="true" className="font-semibold text-[var(--accent)]">*</span>
            </div>
            <textarea
              id="helper-parallel-original"
              rows={2}
              value={parallelOriginal}
              onChange={(e) => {
                setParallelOriginal(e.target.value);
                if (parallelErrors.original && e.target.value.trim()) {
                  setParallelErrors((prev) => ({ ...prev, original: undefined }));
                }
              }}
              aria-required="true"
              aria-invalid={parallelErrors.original ? 'true' : 'false'}
              aria-describedby={parallelErrors.original ? 'helper-parallel-original-err' : undefined}
              placeholder="Cole ou digite o trecho no idioma original..."
              className="cms-input"
            />
            {parallelErrors.original && (
              <p
                id="helper-parallel-original-err"
                role="alert"
                className="mt-1 inline-flex items-start gap-1 text-xs font-medium text-red-700"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{parallelErrors.original}</span>
              </p>
            )}
          </div>

          <div>
            <div className="mb-1 inline-flex items-baseline gap-0.5">
              <label
                htmlFor="helper-parallel-translation"
                className="block font-medium text-[var(--ink-secondary)]"
              >
                Tradução em português
              </label>
              <span aria-hidden="true" className="font-semibold text-[var(--accent)]">*</span>
            </div>
            <textarea
              id="helper-parallel-translation"
              rows={2}
              value={parallelTranslation}
              onChange={(e) => {
                setParallelTranslation(e.target.value);
                if (parallelErrors.translation && e.target.value.trim()) {
                  setParallelErrors((prev) => ({ ...prev, translation: undefined }));
                }
              }}
              aria-required="true"
              aria-invalid={parallelErrors.translation ? 'true' : 'false'}
              aria-describedby={
                parallelErrors.translation ? 'helper-parallel-translation-err' : undefined
              }
              placeholder="Digite a tradução correspondente em português..."
              className="cms-input"
            />
            {parallelErrors.translation && (
              <p
                id="helper-parallel-translation-err"
                role="alert"
                className="mt-1 inline-flex items-start gap-1 text-xs font-medium text-red-700"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{parallelErrors.translation}</span>
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              title="Inserir no texto (Ctrl+Enter)"
              onClick={handleInsertParallelBlock}
              className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
            >
              Inserir no texto
            </button>
            <button
              type="button"
              onClick={closeHelper}
              className="rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-3 py-1.5"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Assistente de Upload & Biblioteca de Arquivos (+ Arquivo) */}
      {activeHelper === 'media' && (
        <div
          data-testid="editor-media-helper"
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              closeHelper();
            }
          }}
          className="space-y-3 border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-5 py-3.5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-[var(--ink)]">
              Inserir imagem, GIF, áudio, vídeo ou documento para download
            </p>
            <div className="inline-flex rounded-lg bg-[var(--surface-subtle)] p-0.5">
              <button
                type="button"
                onClick={() => setMediaTab('upload')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                  mediaTab === 'upload'
                    ? 'bg-[var(--surface-pure)] text-[var(--ink)] shadow-xs'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                Enviar novo
              </button>
              <button
                type="button"
                onClick={() => {
                  setMediaTab('library');
                  void loadLibrary();
                }}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${
                  mediaTab === 'library'
                    ? 'bg-[var(--surface-pure)] text-[var(--ink)] shadow-xs'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                Biblioteca ({libraryItems.length})
              </button>
            </div>
          </div>

          {mediaTab === 'upload' ? (
            <div className="space-y-2.5">
              <div>
                <label htmlFor="helper-media-caption" className="mb-1 block font-medium text-[var(--ink-muted)]">
                  Legenda / texto alternativo (opcional)
                </label>
                <input
                  id="helper-media-caption"
                  type="text"
                  value={mediaCaption}
                  onChange={(e) => setMediaCaption(e.target.value)}
                  placeholder="Ex.: Barricada da Comuna de Paris (1871) ou Caderno em PDF"
                  className="cms-input"
                />
              </div>

              <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-pure)] px-4 py-4 text-center transition-colors hover:border-[var(--accent)]">
                <Upload className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                <span className="font-medium text-[var(--ink)]">
                  {uploadingMedia ? 'Enviando arquivo...' : 'Clique para selecionar um arquivo'}
                </span>
                <span className="text-[11px] text-[var(--ink-muted)]">
                  JPG, PNG, WebP, AVIF, GIF, MP3, OGG, WAV, MP4, WebM, PDF, PPT/PPTX, DOC/DOCX, XLS/XLSX, ODT, EPUB, ZIP
                </span>
                <input
                  type="file"
                  aria-label="Selecionar arquivo para upload"
                  accept={ACCEPTED_UPLOAD_EXTENSIONS}
                  disabled={uploadingMedia}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    void handleFileSelected(file);
                    e.target.value = '';
                  }}
                  className="visually-hidden"
                />
              </label>

              {mediaError && (
                <p role="alert" className="text-xs text-red-700">
                  {mediaError}
                </p>
              )}
            </div>
          ) : loadingLibrary ? (
            <p className="text-[var(--ink-muted)]">Carregando biblioteca de arquivos...</p>
          ) : libraryItems.length === 0 ? (
            <p className="text-[var(--ink-muted)]">
              Nenhum arquivo enviado ainda. Use a aba &ldquo;Enviar novo&rdquo; acima.
            </p>
          ) : (
            <div className="grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">
              {libraryItems.map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => insertMediaAssetIntoEditor(asset)}
                  className="flex items-center gap-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] p-2 text-left transition-colors hover:border-[var(--accent)]"
                >
                  {asset.kind === 'image' || asset.kind === 'gif' ? (
                    <img
                      src={asset.url}
                      alt=""
                      className="h-10 w-10 shrink-0 rounded object-cover"
                    />
                  ) : (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-[var(--accent-soft)] font-mono text-[10px] font-bold uppercase text-[var(--accent)]">
                      {asset.extension}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-[var(--ink)]">
                      {asset.originalName}
                    </span>
                    {asset.altText && (
                      <span className="block truncate text-[11px] text-[var(--ink-secondary)]">
                        {asset.altText}
                      </span>
                    )}
                    <span className="block font-mono text-[10px] text-[var(--ink-muted)]">
                      {asset.kind} · {formatFileSize(asset.sizeBytes)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}

          <div>
            <button
              type="button"
              onClick={closeHelper}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-3 py-1.5"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* Assistente de Embed Externo (+ Embutir) */}
      {activeHelper === 'embed' && (
        <div
          data-testid="editor-embed-helper"
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              closeHelper();
              return;
            }
            if (isPrimaryActionShortcut(e)) {
              e.preventDefault();
              e.stopPropagation();
              handleInsertEmbed();
            }
          }}
          className="space-y-2.5 border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-5 py-3.5 text-xs"
        >
          <p className="font-semibold text-[var(--ink)]">
            Incorporar mídia externa (YouTube, Vimeo, SoundCloud, Spotify, Deezer)
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <div className="mb-1 inline-flex items-baseline gap-0.5">
                <label htmlFor="helper-embed-url" className="block font-medium text-[var(--ink-secondary)]">
                  Link da mídia
                </label>
                <span aria-hidden="true" className="font-semibold text-[var(--accent)]">*</span>
              </div>
              <input
                id="helper-embed-url"
                type="url"
                value={embedUrl}
                onChange={(e) => {
                  const next = e.target.value;
                  setEmbedUrl(next);
                  if (embedError && (!next.trim() || parseExternalEmbedUrl(next))) {
                    setEmbedError(null);
                  }
                }}
                onBlur={() => {
                  setEmbedTouched(true);
                  if (embedUrl.trim() && !parsedEmbedPreview) {
                    setEmbedError(
                      'Informe uma URL válida do YouTube, Vimeo, SoundCloud, Spotify ou Deezer.',
                    );
                  } else {
                    setEmbedError(null);
                  }
                }}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                autoComplete="url"
                aria-required="true"
                aria-invalid={embedError || (embedTouched && embedUrl.trim() && !parsedEmbedPreview) ? 'true' : 'false'}
                aria-describedby={embedError ? 'helper-embed-error' : undefined}
                placeholder="https://www.youtube.com/watch?v=... ou open.spotify.com/..."
                className="cms-input"
              />
            </div>
            <div>
              <label htmlFor="helper-embed-title" className="mb-1 block font-medium text-[var(--ink-secondary)]">
                Título / legenda (opcional)
              </label>
              <input
                id="helper-embed-title"
                type="text"
                value={embedTitle}
                onChange={(e) => setEmbedTitle(e.target.value)}
                placeholder="Ex.: Palestra sobre a Comuna de Paris"
                className="cms-input"
              />
            </div>
          </div>

          {parsedEmbedPreview && (
            <p className="font-medium text-emerald-800">
              ✓ Provedor reconhecido: {EMBED_PROVIDER_LABELS[parsedEmbedPreview.provider]} (embed seguro pronto)
            </p>
          )}
          {!parsedEmbedPreview && embedError && (
            <p
              id="helper-embed-error"
              role="alert"
              className="inline-flex items-start gap-1 text-xs font-medium text-red-700"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{embedError}</span>
            </p>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              title="Inserir mídia incorporada (Ctrl+Enter)"
              onClick={handleInsertEmbed}
              className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 font-semibold text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
            >
              Inserir mídia incorporada
            </button>
            <button
              type="button"
              onClick={closeHelper}
              className="rounded-lg border border-[var(--border-control)] bg-[var(--surface-pure)] px-3 py-1.5"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Folha editorial integrada: Título limpo + Editor Rico TipTap */}
      <div className="flex-1 overflow-y-auto px-6 py-6 sm:px-8">
        <div className="mb-5">
          <label htmlFor="ed-titulo" className="visually-hidden">
            Título
          </label>
          <textarea
            id="ed-titulo"
            ref={titleTextareaRef}
            rows={1}
            disabled={disabled}
            value={title}
            onChange={(e) => onTitleChange(e.target.value.replace(/[\r\n]+/g, ' '))}
            onBlur={onTitleBlur}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                editor?.commands.focus('start');
              }
            }}
            placeholder="Título da obra ou análise..."
            aria-required="true"
            aria-invalid={titleError ? 'true' : 'false'}
            aria-describedby={titleError ? 'ed-titulo-err' : undefined}
            className="block w-full resize-none overflow-hidden border-0 bg-transparent font-display text-2xl leading-tight font-semibold tracking-tight break-words text-[var(--ink)] placeholder:text-[var(--ink-muted)]/45 focus:outline-none sm:text-3xl disabled:opacity-60"
            style={{ fieldSizing: 'content' } as CSSProperties}
          />
          {titleError && (
            <p id="ed-titulo-err" className="mt-1.5 inline-flex items-start gap-1 text-xs font-medium text-red-700">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{titleError}</span>
            </p>
          )}
        </div>

        <EditorContent editor={editor} />
      </div>

      {/* Rodapé editorial discreto */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] bg-[var(--surface-card)] px-5 py-2.5 text-xs text-[var(--ink-muted)]">
        <div className="flex flex-wrap items-center gap-2">
          <span>Editor Visual</span>
          <span aria-hidden="true">·</span>
          <span>
            {wordCount} {wordCount === 1 ? 'palavra' : 'palavras'}
          </span>
          <span aria-hidden="true">·</span>
          <span
            aria-live="polite"
            data-testid="autosave-status"
            className={saveError ? 'font-medium text-red-700' : ''}
          >
            {saveMessage}
          </span>
        </div>
        <span className="font-mono text-[11px]">
          Imports MDX protegidos
          {preservedImportCount > 0 ? ` (${preservedImportCount})` : ''}
        </span>
      </div>
    </div>
  );
}
