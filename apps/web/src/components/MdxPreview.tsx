import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Download, ExternalLink, Monitor, Smartphone, X } from 'lucide-react';
import {
  CATEGORY_META,
  EMBED_PROVIDER_LABELS,
  LEVEL_LABELS,
  type CategoryId,
  type NivelLeitura,
} from '@estudemarxismo/shared';
import type { SiteContentSummary } from '../lib/api.js';
import {
  parseSafeMdxPreview,
  type InlineNode,
  type PreviewBlock,
} from '../lib/mdx-preview.js';

export type PreviewTheme = 'papel' | 'escuro' | 'sepia';
export type PreviewViewport = 'desktop' | 'mobile';

const THEME_LABELS: Record<PreviewTheme, string> = {
  papel: 'Papel',
  escuro: 'Arquivo Escuro',
  sepia: 'Sépia',
};

interface ActiveTermInfo {
  id: string;
  label: string;
  title: string;
  definition: string;
  category?: string;
}

interface FloatingTermState {
  info: ActiveTermInfo;
  top: number;
  left: number;
  maxWidth: number;
  placement: 'below' | 'above';
}

interface RenderContext {
  showOriginal: boolean;
  glossaryBySlug: Map<string, SiteContentSummary>;
  activeTerm: ActiveTermInfo | null;
  onSelectTerm: (term: ActiveTermInfo, triggerEl: HTMLButtonElement) => void;
}

function resolveTermInfo(
  node: Extract<InlineNode, { type: 'termo' }>,
  glossaryBySlug: Map<string, SiteContentSummary>,
): ActiveTermInfo {
  const entry = node.id ? glossaryBySlug.get(node.id) : undefined;
  const catKey = entry?.data.categoria_principal as CategoryId | undefined;
  const category = catKey && CATEGORY_META[catKey] ? CATEGORY_META[catKey].label : undefined;
  const title = entry ? String(entry.data.termo ?? entry.title) : node.label || node.id;
  const definition =
    node.definicao ||
    (entry && typeof entry.data.definicao_curta === 'string' && entry.data.definicao_curta) ||
    (node.id
      ? `Verbete vinculado ao glossário (#${node.id}). No site publicado, exibe a ficha completa do Atlas Dialético.`
      : 'Termo destacado no texto.');

  return {
    id: node.id,
    label: node.label,
    title,
    definition,
    category,
  };
}

function renderInline(nodes: InlineNode[], ctx: RenderContext, keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case 'text':
        return <span key={key}>{node.value}</span>;
      case 'strong':
        return <strong key={key}>{renderInline(node.children, ctx, key)}</strong>;
      case 'em':
        return <em key={key}>{renderInline(node.children, ctx, key)}</em>;
      case 'code':
        return (
          <code
            key={key}
            className="rounded border border-[var(--pv-border)] bg-[var(--pv-surface)] px-1 py-0.5 font-mono text-[0.85em]"
          >
            {node.value}
          </code>
        );
      case 'link':
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
            style={{ color: 'var(--pv-accent)' }}
          >
            {node.label}
          </a>
        );
      case 'termo': {
        const info = resolveTermInfo(node, ctx.glossaryBySlug);
        const isSelected = ctx.activeTerm?.id === info.id && ctx.activeTerm?.label === info.label;
        return (
          <span
            key={key}
            data-testid="preview-termo"
            data-termo-id={node.id}
            className="inline-flex items-baseline gap-0.5"
          >
            <span
              className="border-b border-dotted pb-[1px]"
              style={{ borderColor: 'var(--pv-accent)' }}
            >
              {node.label}
            </span>
            <button
              type="button"
              aria-label={`Ver significado de ${info.title}`}
              aria-pressed={isSelected}
              title={info.definition}
              onClick={(e) => ctx.onSelectTerm(info, e.currentTarget)}
              className="ml-0.5 inline-flex h-4 w-4 -translate-y-0.5 items-center justify-center rounded-full border font-sans text-[10px] font-bold leading-none transition-colors"
              style={{
                borderColor: 'var(--pv-accent)',
                // Sobre o accent do tema, o fundo do tema faz o papel de `--color-accent-ink`
                // do site (≈ #100f0a no escuro): ≥ 4,5:1 nos 3 temas, sem branco puro.
                color: isSelected ? 'var(--pv-bg)' : 'var(--pv-accent)',
                backgroundColor: isSelected ? 'var(--pv-accent)' : 'transparent',
              }}
            >
              ?
            </button>
          </span>
        );
      }
      case 'notaref':
        return (
          <sup key={key} id={`preview-ref-${node.n}`} data-testid="preview-notaref">
            <a
              href={`#preview-nota-${node.n}`}
              role="doc-noteref"
              title={`Ir para nota de rodapé ${node.n}`}
              className="ml-0.5 font-sans text-[0.75em] font-semibold no-underline hover:underline"
              style={{ color: 'var(--pv-accent)' }}
            >
              [{node.n}]
            </a>
          </sup>
        );
    }
  });
}

function renderBlocks(blocks: PreviewBlock[], ctx: RenderContext, keyPrefix: string): ReactNode[] {
  return blocks.map((block, index) => {
    const key = `${keyPrefix}-b${index}`;
    switch (block.type) {
      case 'heading': {
        const sizes: Record<1 | 2 | 3 | 4, string> = {
          1: 'mt-6 mb-3 font-display text-2xl font-semibold',
          2: 'mt-6 mb-2.5 font-display text-xl font-semibold',
          3: 'mt-4 mb-2 font-display text-lg font-semibold',
          4: 'mt-3 mb-1 font-sans text-base font-semibold',
        };
        const Tag = `h${block.level}` as const;
        return (
          <Tag key={key} className={sizes[block.level]}>
            {renderInline(block.children, ctx, key)}
          </Tag>
        );
      }
      case 'paragraph':
        return (
          <p key={key} className="my-3.5 leading-relaxed">
            {renderInline(block.children, ctx, key)}
          </p>
        );
      case 'blockquote':
        return (
          <blockquote
            key={key}
            className="my-4 border-l-3 pl-4 italic"
            style={{ borderColor: 'var(--pv-accent)', color: 'var(--pv-muted)' }}
          >
            {renderInline(block.children, ctx, key)}
          </blockquote>
        );
      case 'list': {
        const ListTag = block.ordered ? 'ol' : 'ul';
        return (
          <ListTag
            key={key}
            className={`my-3.5 space-y-1.5 pl-6 ${block.ordered ? 'list-decimal' : 'list-disc'}`}
          >
            {block.items.map((item, idx) => (
              <li key={`${key}-li${idx}`}>{renderInline(item, ctx, `${key}-li${idx}`)}</li>
            ))}
          </ListTag>
        );
      }
      case 'hr':
        return <hr key={key} className="my-6 border-t" style={{ borderColor: 'var(--pv-border)' }} />;
      case 'parallel':
        return (
          <div
            key={key}
            data-testid="preview-parallel-passage"
            className={`my-5 grid gap-4 rounded-xl border p-4 ${
              ctx.showOriginal ? 'md:grid-cols-2' : 'grid-cols-1'
            }`}
            style={{
              borderColor: 'var(--pv-border)',
              backgroundColor: 'var(--pv-surface)',
            }}
          >
            <div>{renderBlocks(block.children, ctx, `${key}-pt`)}</div>
            {ctx.showOriginal && (
              <aside
                lang={block.langOriginal}
                aria-label={`Texto original em ${block.idiomaOriginal}`}
                className="border-t pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-4"
                style={{ borderColor: 'var(--pv-border)', color: 'var(--pv-muted)' }}
              >
                <p className="mb-2 font-mono text-[11px] uppercase tracking-wider" lang="pt-BR">
                  Original · {block.idiomaOriginal}
                  {block.referencia ? ` · ${block.referencia}` : ''}
                </p>
                <p className="text-sm italic leading-relaxed">{block.original}</p>
              </aside>
            )}
          </div>
        );
      case 'footnotes':
        return (
          <section
            key={key}
            data-testid="preview-footnotes"
            aria-label="Notas de rodapé"
            className="mt-8 border-t pt-4 font-sans text-sm"
            style={{ borderColor: 'var(--pv-border)', color: 'var(--pv-muted)' }}
          >
            <p className="mb-2.5 font-mono text-[11px] font-semibold uppercase tracking-wider">
              Notas de rodapé
            </p>
            <ol className="space-y-2 pl-5">
              {block.items.map((item, idx) => (
                <li
                  key={`${key}-fn-${item.n}-${idx}`}
                  id={`preview-nota-${item.n}`}
                  value={item.n}
                  role="doc-footnote"
                  className="list-decimal leading-relaxed"
                >
                  {renderInline(item.children, ctx, `${key}-fn-${idx}`)}{' '}
                  <a
                    href={`#preview-ref-${item.n}`}
                    aria-label={`Voltar ao ponto da nota ${item.n} no texto`}
                    className="ml-1 text-xs no-underline hover:underline"
                    style={{ color: 'var(--pv-accent)' }}
                  >
                    ↩
                  </a>
                </li>
              ))}
            </ol>
          </section>
        );
      case 'media': {
        if (block.kind === 'image' || block.kind === 'gif') {
          return (
            <figure key={key} data-testid="preview-media-image" className="my-5">
              <img
                src={block.src}
                alt={block.title}
                loading="lazy"
                className="max-h-96 w-auto rounded-xl border object-contain"
                style={{ borderColor: 'var(--pv-border)' }}
              />
              {block.title && (
                <figcaption
                  className="mt-2 font-sans text-xs italic"
                  style={{ color: 'var(--pv-muted)' }}
                >
                  {block.title}
                </figcaption>
              )}
            </figure>
          );
        }

        if (block.kind === 'audio') {
          return (
            <figure
              key={key}
              data-testid="preview-media-audio"
              className="my-5 rounded-xl border p-4 font-sans"
              style={{ borderColor: 'var(--pv-border)', backgroundColor: 'var(--pv-surface)' }}
            >
              {block.title && <figcaption className="mb-2 text-sm font-semibold">{block.title}</figcaption>}
              <audio controls src={block.src} className="w-full">
                Seu navegador não suporta áudio nativo.
              </audio>
            </figure>
          );
        }

        if (block.kind === 'video') {
          return (
            <figure
              key={key}
              data-testid="preview-media-video"
              className="my-5 overflow-hidden rounded-xl border font-sans"
              style={{ borderColor: 'var(--pv-border)', backgroundColor: 'var(--pv-surface)' }}
            >
              <video controls src={block.src} className="max-h-96 w-full bg-black">
                Seu navegador não suporta vídeo nativo.
              </video>
              {block.title && (
                <figcaption className="px-4 py-2 text-xs" style={{ color: 'var(--pv-muted)' }}>
                  {block.title}
                </figcaption>
              )}
            </figure>
          );
        }

        return (
          <div
            key={key}
            data-testid="preview-media-document"
            className="my-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 font-sans"
            style={{ borderColor: 'var(--pv-border)', backgroundColor: 'var(--pv-surface)' }}
          >
            <div className="flex items-center gap-3">
              <span
                className="rounded-lg px-2.5 py-1 font-mono text-xs font-bold uppercase"
                style={{ backgroundColor: 'var(--pv-accent-soft)', color: 'var(--pv-accent)' }}
              >
                {block.extension || 'ARQUIVO'}
              </span>
              <div>
                <p className="text-sm font-semibold">{block.title || 'Documento anexo'}</p>
                {block.size && (
                  <p className="font-mono text-xs" style={{ color: 'var(--pv-muted)' }}>
                    {block.size}
                  </p>
                )}
              </div>
            </div>
            <a
              href={`${block.src}?download=1`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold no-underline"
              style={{ borderColor: 'var(--pv-accent)', color: 'var(--pv-accent)' }}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Baixar arquivo
            </a>
          </div>
        );
      }
      case 'embed':
        return (
          <figure
            key={key}
            data-testid="preview-embed-media"
            data-embed-provider={block.provider}
            className="my-5 overflow-hidden rounded-xl border font-sans"
            style={{ borderColor: 'var(--pv-border)', backgroundColor: 'var(--pv-surface)' }}
          >
            <div
              className="flex items-center justify-between border-b px-3.5 py-2 text-xs"
              style={{ borderColor: 'var(--pv-border)', color: 'var(--pv-muted)' }}
            >
              <span className="font-semibold" style={{ color: 'var(--pv-accent)' }}>
                {EMBED_PROVIDER_LABELS[block.provider]}
                {block.title ? ` · ${block.title}` : ''}
              </span>
              <a
                href={block.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:underline"
                style={{ color: 'var(--pv-muted)' }}
              >
                Abrir fonte
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
            <iframe
              src={block.embedUrl}
              title={block.title || `Mídia incorporada de ${EMBED_PROVIDER_LABELS[block.provider]}`}
              loading="lazy"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
              className={block.aspect === 'video' ? 'aspect-video w-full border-0' : 'h-40 w-full border-0'}
            />
          </figure>
        );
    }
  });
}

export interface MdxPreviewProps {
  title: string;
  author?: string;
  year?: number;
  category?: CategoryId;
  level?: NivelLeitura;
  readingTimeMin?: number;
  summary?: string;
  bodyMdx: string;
  glossaryItems?: SiteContentSummary[];
}

export function MdxPreview({
  title,
  author,
  year,
  category,
  level,
  readingTimeMin,
  summary,
  bodyMdx,
  glossaryItems = [],
}: MdxPreviewProps) {
  const [theme, setTheme] = useState<PreviewTheme>('papel');
  const [viewport, setViewport] = useState<PreviewViewport>('desktop');
  const [showOriginal, setShowOriginal] = useState(false);
  const [activeTermPopover, setActiveTermPopover] = useState<FloatingTermState | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const parsed = useMemo(() => parseSafeMdxPreview(bodyMdx), [bodyMdx]);
  const categoryMeta = category ? CATEGORY_META[category] : undefined;

  const glossaryBySlug = useMemo(() => {
    const map = new Map<string, SiteContentSummary>();
    for (const item of glossaryItems) {
      map.set(item.slug, item);
    }
    return map;
  }, [glossaryItems]);

  // Fecha o popover flutuante ao pressionar Escape ou clicar fora do card/gatilho
  useEffect(() => {
    if (!activeTermPopover) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setActiveTermPopover(null);
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (target.closest('[data-testid="preview-termo"] button')) return;
      setActiveTermPopover(null);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [activeTermPopover]);

  function handleSelectTerm(term: ActiveTermInfo, triggerEl: HTMLButtonElement) {
    setActiveTermPopover((prev) => {
      if (prev && prev.info.id === term.id && prev.info.label === term.label) {
        return null;
      }

      const surface = surfaceRef.current;
      if (!surface) {
        return { info: term, top: 16, left: 16, maxWidth: 320, placement: 'below' };
      }

      const surfaceRect = surface.getBoundingClientRect();
      const triggerRect = triggerEl.getBoundingClientRect();
      const containerWidth = surface.clientWidth || surfaceRect.width || 480;
      const maxWidth = Math.min(340, Math.max(220, containerWidth - 24));

      const anchorTop = triggerRect.top - surfaceRect.top + surface.scrollTop;
      const anchorBottom = triggerRect.bottom - surfaceRect.top + surface.scrollTop;
      const anchorCenterX =
        triggerRect.left - surfaceRect.left + triggerRect.width / 2 + surface.scrollLeft;

      const clampedLeft = Math.max(
        12,
        Math.min(anchorCenterX - maxWidth / 2, Math.max(12, containerWidth - maxWidth - 12)),
      );

      const visibleSpaceBelow = surfaceRect.bottom - triggerRect.bottom;
      const visibleSpaceAbove = triggerRect.top - surfaceRect.top;
      const shouldFlipAbove = visibleSpaceBelow < 160 && visibleSpaceAbove > visibleSpaceBelow;

      return {
        info: term,
        top: shouldFlipAbove ? Math.max(12, anchorTop - 8) : anchorBottom + 8,
        left: clampedLeft,
        maxWidth,
        placement: shouldFlipAbove ? 'above' : 'below',
      };
    });
  }

  const ctx: RenderContext = {
    showOriginal,
    glossaryBySlug,
    activeTerm: activeTermPopover?.info ?? null,
    onSelectTerm: handleSelectTerm,
  };

  return (
    <section
      aria-label="Pré-visualização ao vivo do texto"
      className="cms-card flex h-full flex-col overflow-hidden"
    >
      {/* Barra de controles do Preview: 3 Temas + Desktop/Mobile + Switch Exibir Original */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-4 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center rounded-lg bg-[var(--surface-subtle)] p-0.5"
            role="group"
            aria-label="Tema do preview"
          >
            {(['papel', 'escuro', 'sepia'] as PreviewTheme[]).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={theme === t}
                onClick={() => setTheme(t)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  theme === t
                    ? 'bg-[var(--surface-pure)] text-[var(--ink)] shadow-xs'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {THEME_LABELS[t]}
              </button>
            ))}
          </div>

          <span className="hidden h-4 w-px bg-[var(--border-hairline)] sm:inline-block" aria-hidden="true" />

          <div
            className="inline-flex items-center rounded-lg bg-[var(--surface-subtle)] p-0.5"
            role="group"
            aria-label="Largura do preview"
          >
            <button
              type="button"
              data-testid="preview-viewport-desktop"
              aria-pressed={viewport === 'desktop'}
              onClick={() => {
                setViewport('desktop');
                setActiveTermPopover(null);
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                viewport === 'desktop'
                  ? 'bg-[var(--surface-pure)] text-[var(--ink)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Monitor className="h-3 w-3" aria-hidden="true" />
              Desktop
            </button>
            <button
              type="button"
              data-testid="preview-viewport-mobile"
              aria-pressed={viewport === 'mobile'}
              onClick={() => {
                setViewport('mobile');
                setActiveTermPopover(null);
              }}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                viewport === 'mobile'
                  ? 'bg-[var(--surface-pure)] text-[var(--ink)] shadow-xs'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Smartphone className="h-3 w-3" aria-hidden="true" />
              Mobile
            </button>
          </div>
        </div>

        {/* Sem `opacity-*` no rótulo: `--ink-muted` cheio = 5,52:1 sobre a barra
            (`--surface-card` #fafafa, WCAG 1.4.3 AA); com opacidade caía para 2,47:1.
            O estado desabilitado fica com o `disabled` do switch (cursor not-allowed).
            Achado A8 do parecer do #198, card t_055d0192. */}
        <label
          className={`inline-flex items-center gap-2 text-xs font-medium ${
            parsed.hasParallelPassages ? 'cursor-pointer text-[var(--ink-secondary)]' : 'text-[var(--ink-muted)]'
          }`}
          title={
            parsed.hasParallelPassages
              ? 'Alternar exibição do idioma original nos trechos paralelos'
              : 'Adicione um bloco + Paralelo para habilitar a comparação bilíngue'
          }
        >
          <button
            type="button"
            role="switch"
            data-testid="preview-parallel-toggle"
            aria-checked={showOriginal}
            aria-label={showOriginal ? 'Ocultar Original' : 'Exibir Original'}
            disabled={!parsed.hasParallelPassages}
            onClick={() => setShowOriginal((prev) => !prev)}
            className="cms-switch disabled:cursor-not-allowed"
          >
            <span className="cms-switch-thumb" />
          </button>
          <span>Exibir Original</span>
        </label>
      </div>

      {parsed.diagnostics.length > 0 && (
        <div
          role="alert"
          className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950"
        >
          <p className="font-semibold">Avisos do compilador MDX:</p>
          <ul className="mt-1 list-disc pl-5">
            {parsed.diagnostics.map((d, idx) => (
              <li key={idx} className={d.severity === 'error' ? 'font-medium text-red-800' : ''}>
                {d.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Área de pré-visualização com suporte Desktop / Mobile e popover flutuante ancorado ao termo */}
      <div
        ref={surfaceRef}
        data-testid="mdx-preview-surface"
        data-preview-theme={theme}
        data-preview-viewport={viewport}
        className={`preview-theme-${theme} relative flex-1 overflow-y-auto p-6 font-serif`}
      >
        {activeTermPopover && (
          <div
            ref={popoverRef}
            data-testid="preview-termo-card"
            role="dialog"
            aria-label={`Definição de ${activeTermPopover.info.title}`}
            style={{
              top: `${activeTermPopover.top}px`,
              left: `${activeTermPopover.left}px`,
              width: `${activeTermPopover.maxWidth}px`,
              transform: activeTermPopover.placement === 'above' ? 'translateY(-100%)' : undefined,
            }}
            className="absolute z-20 flex items-start justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-4 py-3 font-sans text-xs text-[var(--ink)] shadow-[var(--shadow-popover)]"
          >
            <div className="min-w-0">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                Termo · Glossário
                {activeTermPopover.info.category ? ` · ${activeTermPopover.info.category}` : ''}
              </p>
              <p className="mt-0.5 text-sm font-semibold text-[var(--ink)]">
                {activeTermPopover.info.title}
              </p>
              <p className="mt-1 leading-relaxed text-[var(--ink-muted)]">
                {activeTermPopover.info.definition}
              </p>
            </div>
            <button
              type="button"
              aria-label="Fechar ficha do termo"
              onClick={() => setActiveTermPopover(null)}
              className="shrink-0 rounded-md p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <article
          className={`mx-auto transition-[max-width] duration-200 ${
            viewport === 'mobile'
              ? 'max-w-[390px] rounded-2xl border p-5 shadow-sm'
              : 'max-w-2xl'
          }`}
          style={viewport === 'mobile' ? { borderColor: 'var(--pv-border)' } : undefined}
        >
          <header className="mb-6 border-b pb-5" style={{ borderColor: 'var(--pv-border)' }}>
            <span
              aria-hidden="true"
              className="mb-3 block h-0.5 w-10 rounded-full"
              style={{ backgroundColor: 'var(--pv-accent)' }}
            />
            <div className="mb-2 flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-wider">
              {categoryMeta && (
                <span style={{ color: 'var(--pv-accent)' }}>{categoryMeta.label}</span>
              )}
              {level && <span style={{ color: 'var(--pv-muted)' }}>· {LEVEL_LABELS[level]}</span>}
              {readingTimeMin && (
                <span style={{ color: 'var(--pv-muted)' }}>· {readingTimeMin} min de leitura</span>
              )}
            </div>
            <h1 className="font-display text-3xl font-semibold leading-tight tracking-tight">
              {title || 'Sem título'}
            </h1>
            {(author || year) && (
              <p className="mt-2 font-sans text-sm" style={{ color: 'var(--pv-muted)' }}>
                {author}
                {author && year ? ' · ' : ''}
                {year ?? ''}
              </p>
            )}
            {summary && (
              <p className="mt-3 text-base italic leading-relaxed" style={{ color: 'var(--pv-muted)' }}>
                {summary}
              </p>
            )}
          </header>

          {parsed.blocks.length === 0 ? (
            <p className="font-sans text-sm italic" style={{ color: 'var(--pv-muted)' }}>
              Comece a redigir no editor para ver a pré-visualização em tempo real.
            </p>
          ) : (
            <div>{renderBlocks(parsed.blocks, ctx, 'root')}</div>
          )}
        </article>
      </div>
    </section>
  );
}
