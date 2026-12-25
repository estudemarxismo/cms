import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { SiteContentSummary } from '../lib/api.js';

export interface ConnectionsGraphProps {
  centerTitle: string;
  centerSlug: string;
  concepts: string[];
  relatedWorks: string[];
  glossaryItems: SiteContentSummary[];
  worksItems: SiteContentSummary[];
  disabled?: boolean;
  onRemoveConcept?: (slug: string) => void;
  onRemoveWork?: (slug: string) => void;
}

interface PositionedNode {
  id: string;
  slug: string;
  label: string;
  kind: 'center' | 'concept' | 'work';
  x: number;
  y: number;
}

function truncateLabel(text: string, maxLen = 22): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

function describeKind(kind: PositionedNode['kind']): string {
  if (kind === 'center') return 'Documento central';
  return kind === 'concept' ? 'Conceito do glossário' : 'Obra relacionada';
}

/**
 * Nome acessível de cada nó do grafo (Issue #54 — Fase 4.4). O rótulo visual é
 * truncado; aqui usamos o texto completo mais o tipo e o slug, para o teclado e
 * os leitores de tela navegarem sem ambiguidade.
 */
function nodeAriaLabel(node: PositionedNode): string {
  const base = `${describeKind(node.kind)}: ${node.label}`;
  return node.kind === 'center' ? base : `${base} (${node.slug})`;
}

export function ConnectionsGraph({
  centerTitle,
  centerSlug,
  concepts,
  relatedWorks,
  glossaryItems,
  worksItems,
  disabled = false,
  onRemoveConcept,
  onRemoveWork,
}: ConnectionsGraphProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const glossaryMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const g of glossaryItems) map.set(g.slug, g.title);
    return map;
  }, [glossaryItems]);

  const worksMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of worksItems) map.set(w.slug, w.title);
    return map;
  }, [worksItems]);

  const width = 760;
  const height = 340;
  const cx = width / 2;
  const cy = height / 2;

  const nodes = useMemo<PositionedNode[]>(() => {
    const list: PositionedNode[] = [
      {
        id: 'center',
        slug: centerSlug,
        label: centerTitle || centerSlug || 'Documento atual',
        kind: 'center',
        x: cx,
        y: cy,
      },
    ];

    // Conceitos distribuídos em arco à esquerda (125° a 235°)
    concepts.forEach((slug, idx) => {
      const count = concepts.length;
      const spread = Math.min(130, Math.max(40, (count - 1) * 32));
      const angleDeg = count === 1 ? 180 : 180 - spread / 2 + (idx / (count - 1)) * spread;
      const rad = (angleDeg * Math.PI) / 180;
      const radiusX = count > 4 && idx % 2 === 1 ? 265 : 225;
      const radiusY = count > 4 && idx % 2 === 1 ? 132 : 118;
      list.push({
        id: `concept:${slug}`,
        slug,
        label: glossaryMap.get(slug) ?? slug,
        kind: 'concept',
        x: cx + Math.cos(rad) * radiusX,
        y: cy + Math.sin(rad) * radiusY,
      });
    });

    // Obras relacionadas distribuídas em arco à direita (-55° a +55°)
    relatedWorks.forEach((slug, idx) => {
      const count = relatedWorks.length;
      const spread = Math.min(130, Math.max(40, (count - 1) * 32));
      const angleDeg = count === 1 ? 0 : -spread / 2 + (idx / (count - 1)) * spread;
      const rad = (angleDeg * Math.PI) / 180;
      const radiusX = count > 4 && idx % 2 === 1 ? 265 : 225;
      const radiusY = count > 4 && idx % 2 === 1 ? 132 : 118;
      list.push({
        id: `work:${slug}`,
        slug,
        label: worksMap.get(slug) ?? slug,
        kind: 'work',
        x: cx + Math.cos(rad) * radiusX,
        y: cy + Math.sin(rad) * radiusY,
      });
    });

    return list;
  }, [centerTitle, centerSlug, concepts, relatedWorks, glossaryMap, worksMap, cx, cy]);

  const selectedNode = nodes.find((n) => n.id === selectedId) ?? null;
  const activeFocusId = hoveredId ?? focusedId ?? selectedId;

  // Issue #54 (Fase 4.4): a seleção é o estado acessível do nó — além do clique,
  // Enter/Espaço alternam a seleção e um live region anuncia o resultado.
  function toggleNode(node: PositionedNode) {
    const next = selectedId === node.id ? null : node.id;
    setSelectedId(next);
    setAnnouncement(
      next ? `${describeKind(node.kind)} ${node.label} selecionado.` : 'Seleção removida.',
    );
  }

  return (
    <section
      data-testid="connections-graph-visual"
      aria-label="Visualização interativa do Grafo de Conexões"
      className="cms-card overflow-hidden"
    >
      <p
        role="status"
        aria-live="polite"
        data-testid="connections-graph-announcement"
        className="sr-only"
      >
        {announcement}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--surface-card)] px-5 py-3">
        <div>
          <h3 className="font-display text-base font-semibold text-[var(--ink)]">
            Grafo Dialético do Documento
          </h3>
          <p className="text-xs text-[var(--ink-muted)]">
            Prévia interativa das ligações deste texto com o Glossário e o Acervo publicado.
            Navegue pelos nós com <kbd>Tab</kbd> e selecione com <kbd>Enter</kbd> ou <kbd>Espaço</kbd>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ink-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
            Texto atual
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#0C6B58]" aria-hidden="true" />
            Conceitos ({concepts.length})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#1E40AF]" aria-hidden="true" />
            Obras ({relatedWorks.length})
          </span>
        </div>
      </div>

      <div
        className="relative bg-[var(--bg-paper)] p-3"
        style={{
          backgroundImage: 'radial-gradient(#D8CFC2 1px, transparent 1px)',
          backgroundSize: '18px 18px',
        }}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="group"
          aria-label={`Grafo conectando ${centerTitle || centerSlug} a ${concepts.length} conceitos e ${relatedWorks.length} obras relacionadas`}
          className="h-[300px] w-full select-none sm:h-[340px]"
        >
          {/* Arestas curvas conectando o documento central aos nós relacionados */}
          {nodes
            .filter((n) => n.kind !== 'center')
            .map((node) => {
              const midX = (cx + node.x) / 2;
              const curveOffset = node.y < cy ? -18 : 18;
              const isHighlighted = !activeFocusId || activeFocusId === node.id || activeFocusId === 'center';
              const strokeColor = node.kind === 'concept' ? '#0C6B58' : '#1E40AF';
              return (
                <path
                  key={`edge-${node.id}`}
                  d={`M ${cx} ${cy} Q ${midX} ${(cy + node.y) / 2 + curveOffset} ${node.x} ${node.y}`}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={activeFocusId === node.id ? 2.4 : 1.5}
                  strokeDasharray={node.kind === 'work' ? '5 3' : undefined}
                  opacity={isHighlighted ? 0.65 : 0.16}
                />
              );
            })}

          {/* Nós interativos */}
          {nodes.map((node) => {
            const isCenter = node.kind === 'center';
            const fill = isCenter
              ? 'var(--accent)'
              : node.kind === 'concept'
                ? '#0C6B58'
                : '#1E40AF';
            const radius = isCenter ? 18 : 11;
            const isDimmed = Boolean(activeFocusId && activeFocusId !== node.id && !isCenter);
            const isSelected = selectedId === node.id;

            return (
              <g
                key={node.id}
                role="button"
                tabIndex={0}
                aria-label={nodeAriaLabel(node)}
                aria-pressed={isSelected}
                transform={`translate(${node.x}, ${node.y})`}
                opacity={isDimmed ? 0.35 : 1}
                className="cursor-pointer outline-none"
                onMouseEnter={() => setHoveredId(node.id)}
                onMouseLeave={() => setHoveredId(null)}
                onFocus={() => setFocusedId(node.id)}
                onBlur={() => setFocusedId(null)}
                onClick={() => toggleNode(node)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
                    e.preventDefault();
                    toggleNode(node);
                  }
                }}
              >
                {focusedId === node.id && (
                  <circle
                    r={radius + 8}
                    fill="none"
                    stroke="#1A1918"
                    strokeWidth={2}
                    strokeDasharray="3 2"
                  />
                )}
                {isSelected && (
                  <circle r={radius + 6} fill="none" stroke={fill} strokeWidth={2} opacity={0.45} />
                )}
                <circle r={radius} fill={fill} stroke="var(--bg-paper)" strokeWidth={2.5} />
                <text
                  y={isCenter ? radius + 17 : radius + 14}
                  textAnchor="middle"
                  className="fill-[#1A1918] font-sans text-[11px] font-semibold"
                >
                  {truncateLabel(node.label, isCenter ? 32 : 22)}
                </text>
              </g>
            );
          })}
        </svg>

        {concepts.length === 0 && relatedWorks.length === 0 && (
          <p className="pointer-events-none absolute inset-x-0 bottom-4 text-center text-xs text-[var(--ink-muted)]">
            Adicione conceitos-chave ou obras relacionadas abaixo para ver as conexões surgirem aqui.
          </p>
        )}

        {selectedNode && selectedNode.kind !== 'center' && (
          <div
            data-testid="graph-selected-node-card"
            className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-pure)] px-4 py-2.5 text-xs shadow-xs"
          >
            <div>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                {selectedNode.kind === 'concept' ? 'Conceito do Glossário' : 'Obra Relacionada'}
              </span>
              <p className="font-semibold text-[var(--ink)]">{selectedNode.label}</p>
              <p className="font-mono text-[11px] text-[var(--ink-muted)]">{selectedNode.slug}</p>
            </div>
            {!disabled && (
              <button
                type="button"
                onClick={() => {
                  if (selectedNode.kind === 'concept') onRemoveConcept?.(selectedNode.slug);
                  else onRemoveWork?.(selectedNode.slug);
                  setSelectedId(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Desconectar
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
