import { CATEGORY_META, type CategoryId } from '@estudemarxismo/shared';
import type { StructurePreviewProps } from '../lib/structure-preview.js';

/**
 * Pré-visualização **somente leitura** de um marco da linha do tempo, na forma
 * da página `/linha-do-tempo` do site (`estudemarxismo-site`) — issue #50,
 * Fase 2.4.3.
 *
 * Reusa o **mecanismo de pré-visualização do CMS** (`lazy` + `DeferredBoundary`,
 * ADR-0006) e o próprio payload — a mesma fonte que o publish serializa. O
 * explorador ISOTYPE interativo (com `motion/react`, foco e seleção) vive no
 * **repositório do site** e não é um pacote consumível pelo CMS: aqui a síntese
 * visual é **estática**, sem estado nem controles de resposta. Aderência visual
 * exata dependeria de um pacote de UI compartilhado entre os dois repositórios
 * (dívida registrada no relatório da entrega).
 */

type IsotypeVariant = 'workday' | 'polarity' | 'sequence';
type IsotypeIconKind =
  | 'worker'
  | 'factory'
  | 'book'
  | 'assembly'
  | 'scale'
  | 'globe'
  | 'barricade'
  | 'gear';

const ICON_KINDS: readonly IsotypeIconKind[] = [
  'worker',
  'factory',
  'book',
  'assembly',
  'scale',
  'globe',
  'barricade',
  'gear',
];

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function readText(source: Record<string, unknown>, key: string): string {
  const raw = source[key];
  return typeof raw === 'string' ? raw.trim() : '';
}

function readNumber(source: Record<string, unknown>, key: string, fallback: number): number {
  const raw = source[key];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function readIcon(source: Record<string, unknown>): IsotypeIconKind {
  const raw = source.icone;
  return typeof raw === 'string' && (ICON_KINDS as readonly string[]).includes(raw)
    ? (raw as IsotypeIconKind)
    : 'worker';
}

/** Glifos ISOTYPE (mesmos caminhos do site), em SVG puro e estático. */
function IsotypeGlyph({
  kind,
  x,
  y,
  fill,
}: {
  kind: IsotypeIconKind;
  x: number;
  y: number;
  fill: string;
}) {
  switch (kind) {
    case 'worker':
      return (
        <g transform={`translate(${x}, ${y})`} fill={fill}>
          <circle cx="11" cy="5.5" r="3.6" />
          <path d="M5.5 11.2 C5.5 9.8 6.8 9.2 11 9.2 C15.2 9.2 16.5 9.8 16.5 11.2 L16.5 19 L14 19 L14 27 L11.7 27 L11.7 20 L10.3 20 L10.3 27 L8 27 L8 19 L5.5 19 Z" />
        </g>
      );
    case 'factory':
      return (
        <g transform={`translate(${x}, ${y})`} fill={fill}>
          <rect x="2" y="13" width="22" height="14" rx="1" />
          <polygon points="2,13 9,7 9,13" />
          <polygon points="9,13 16,7 16,13" />
          <rect x="18" y="3" width="4.5" height="10" />
        </g>
      );
    case 'book':
      return (
        <g transform={`translate(${x}, ${y})`} fill={fill}>
          <rect x="3" y="4" width="16" height="21" rx="1.5" />
          <rect x="6" y="4" width="2" height="21" fill="var(--surface-pure, #fff)" />
        </g>
      );
    case 'assembly':
      return (
        <g transform={`translate(${x}, ${y})`} fill={fill}>
          <circle cx="11" cy="6" r="3" />
          <circle cx="4.5" cy="9" r="2.4" />
          <circle cx="17.5" cy="9" r="2.4" />
          <path d="M7.5 11 h7 v14 h-7 z" />
          <path d="M1.5 13 h5 v12 h-5 z" />
          <path d="M15.5 13 h5 v12 h-5 z" />
        </g>
      );
    case 'scale':
      return (
        <g transform={`translate(${x}, ${y})`} fill={fill}>
          <rect x="10" y="4" width="2.4" height="20" />
          <rect x="3" y="7" width="16.4" height="2.2" />
          <polygon points="3,10 6.5,16 0,16" />
          <polygon points="19,10 22.5,16 15.5,16" />
          <rect x="5.5" y="23.5" width="11.4" height="2.5" />
        </g>
      );
    case 'globe':
      return (
        <g transform={`translate(${x}, ${y})`}>
          <circle cx="11" cy="14" r="9.5" fill="none" stroke={fill} strokeWidth="2.2" />
          <ellipse cx="11" cy="14" rx="4.6" ry="9.5" fill="none" stroke={fill} strokeWidth="1.6" />
          <line x1="1.8" y1="14" x2="20.2" y2="14" stroke={fill} strokeWidth="1.6" />
        </g>
      );
    case 'barricade':
      return (
        <g transform={`translate(${x}, ${y})`} fill={fill}>
          <rect x="1" y="18" width="20" height="7" rx="1" />
          <rect x="3" y="11" width="16" height="5.5" rx="1" />
          <rect x="6" y="5" width="10" height="4.5" rx="1" />
        </g>
      );
    case 'gear':
      return (
        <g transform={`translate(${x}, ${y})`} fill={fill}>
          <circle cx="11" cy="14" r="7.5" />
          <rect x="9.5" y="3" width="3" height="22" rx="1" />
          <rect x="0" y="12.5" width="22" height="3" rx="1" />
          <circle cx="11" cy="14" r="3.4" fill="var(--surface-pure, #fff)" />
        </g>
      );
  }
}

function WorkdayDiagram({
  config,
  accent,
  secondary,
}: {
  config: Record<string, unknown>;
  accent: string;
  secondary: string;
}) {
  const total = Math.max(1, readNumber(config, 'total_horas', 12));
  const necessary = Math.min(total - 1, Math.max(1, readNumber(config, 'horas_necessarias', 6)));
  const surplus = total - necessary;
  const cellWidth = 40;
  const gap = 4;
  const necessaryWidth = necessary * (cellWidth + gap) - gap;
  const surplusWidth = surplus * (cellWidth + gap) - gap;
  const surplusX = necessaryWidth + 24;
  const width = surplusX + surplusWidth + 8;

  return (
    <div className="space-y-3">
      <svg
        viewBox={`0 0 ${width} 120`}
        className="h-auto w-full select-none"
        role="group"
        aria-label={`Síntese visual: ${readText(config, 'titulo_explorador')}. Jornada de ${total} horas, ${necessary} necessárias e ${surplus} excedentes.`}
      >
        <title>{readText(config, 'titulo_explorador')}</title>
        <text x="0" y="12" fill={accent} fontSize="11" fontWeight="700">
          {readText(config, 'rotulo_necessario') || 'Trabalho necessário'}
        </text>
        {Array.from({ length: necessary }).map((_, index) => (
          <g key={`nec-${index}`}>
            <rect
              x={index * (cellWidth + gap)}
              y="22"
              width={cellWidth}
              height="34"
              rx="2"
              fill={accent}
            />
            <IsotypeGlyph kind="worker" x={index * (cellWidth + gap) + cellWidth / 2 - 11} y={66} fill={accent} />
          </g>
        ))}
        <text x={surplusX} y="12" fill={secondary} fontSize="11" fontWeight="700">
          {readText(config, 'rotulo_excedente') || 'Trabalho excedente'}
        </text>
        {Array.from({ length: surplus }).map((_, index) => (
          <g key={`sur-${index}`}>
            <rect
              x={surplusX + index * (cellWidth + gap)}
              y="22"
              width={cellWidth}
              height="34"
              rx="2"
              fill={secondary}
            />
            <IsotypeGlyph
              kind="factory"
              x={surplusX + index * (cellWidth + gap) + cellWidth / 2 - 11}
              y={66}
              fill={secondary}
            />
          </g>
        ))}
        <line
          x1={necessaryWidth + 10}
          y1="14"
          x2={necessaryWidth + 10}
          y2="104"
          stroke="var(--ink, #222)"
          strokeWidth="1.5"
        />
      </svg>
      <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-[var(--ink-muted)]">
        {readText(config, 'legenda_pago') && <span>{readText(config, 'legenda_pago')}</span>}
        {readText(config, 'legenda_nao_pago') && <span>{readText(config, 'legenda_nao_pago')}</span>}
      </div>
    </div>
  );
}

function PoleBox({
  label,
  pole,
  color,
  x,
  width,
}: {
  label: string;
  pole: Record<string, unknown>;
  color: string;
  x: number;
  width: number;
}) {
  const quantidade = Math.min(8, Math.max(1, readNumber(pole, 'quantidade', 4)));
  const icon = readIcon(pole);
  return (
    <g>
      <rect x={x} y="8" width={width} height="120" rx="3" fill="var(--surface-subtle, #f4f4f5)" stroke={color} strokeWidth="1.5" />
      <text x={x + 12} y="30" fill={color} fontSize="12.5" fontWeight="700">
        {readText(pole, 'rotulo') || label}
      </text>
      <text x={x + 12} y="46" fill="var(--ink-muted, #666)" fontSize="10.5">
        {readText(pole, 'subrotulo')}
      </text>
      {Array.from({ length: quantidade }).map((_, index) => {
        const col = index % 4;
        const row = Math.floor(index / 4);
        return (
          <IsotypeGlyph
            key={`${label}-${index}`}
            kind={icon}
            x={x + 14 + col * 42}
            y={62 + row * 36}
            fill={color}
          />
        );
      })}
    </g>
  );
}

function PolarityDiagram({ config, accent, secondary }: { config: Record<string, unknown>; accent: string; secondary: string }) {
  const poloA = asRecord(config.polo_a);
  const poloB = asRecord(config.polo_b);
  return (
    <div className="space-y-3">
      <svg
        viewBox="0 0 620 140"
        className="h-auto w-full select-none"
        role="group"
        aria-label={`Síntese visual comparativa: ${readText(poloA, 'rotulo')} versus ${readText(poloB, 'rotulo')}. ${readText(config, 'relacao')}.`}
      >
        <title>{readText(config, 'titulo_explorador')}</title>
        <PoleBox label="Polo A" pole={poloA} color={accent} x={8} width={280} />
        <text x="310" y="72" textAnchor="middle" fill="var(--ink, #222)" fontSize="16" fontWeight="700">
          ↔
        </text>
        <PoleBox label="Polo B" pole={poloB} color={secondary} x={332} width={280} />
      </svg>
      {readText(config, 'sintese') && (
        <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
          <strong className="font-semibold">Síntese:</strong> {readText(config, 'sintese')}
        </p>
      )}
    </div>
  );
}

function SequenceDiagram({ config, accent }: { config: Record<string, unknown>; accent: string }) {
  const rawEtapas = Array.isArray(config.etapas) ? config.etapas : [];
  const etapas = rawEtapas.map((item) => asRecord(item));
  return (
    <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {etapas.map((etapa, index) => (
        <li
          key={index}
          data-testid={`timeline-preview-step-${index}`}
          className="space-y-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--surface-pure)] p-4"
        >
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold" style={{ color: accent }}>
              0{index + 1}
            </span>
            <svg viewBox="0 0 22 30" className="h-6 w-5" aria-hidden="true">
              <IsotypeGlyph kind={readIcon(etapa)} x={0} y={0} fill={accent} />
            </svg>
          </div>
          <p className="text-sm font-semibold text-[var(--ink)]">
            {readText(etapa, 'rotulo') || `Etapa ${index + 1}`}
          </p>
          <p className="text-xs text-[var(--ink-muted)]">{readText(etapa, 'subrotulo')}</p>
          {readText(etapa, 'nota') && (
            <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
              {readText(etapa, 'nota')}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

function IsotypePreview({
  config,
  accent,
  secondary,
}: {
  config: Record<string, unknown>;
  accent: string;
  secondary: string;
}) {
  const variantRaw = config.variant;
  const variant: IsotypeVariant | null =
    variantRaw === 'workday' || variantRaw === 'polarity' || variantRaw === 'sequence'
      ? variantRaw
      : null;
  if (!variant) return null;

  return (
    <div className="space-y-3">
      {readText(config, 'titulo_explorador') && (
        <h4 className="font-display text-base font-semibold text-[var(--ink)]">
          {readText(config, 'titulo_explorador')}
        </h4>
      )}
      {variant === 'workday' && <WorkdayDiagram config={config} accent={accent} secondary={secondary} />}
      {variant === 'polarity' && <PolarityDiagram config={config} accent={accent} secondary={secondary} />}
      {variant === 'sequence' && <SequenceDiagram config={config} accent={accent} />}
    </div>
  );
}

/** Pré-visualização somente leitura do marco da linha do tempo + ISOTYPE. */
export function TimelineIsotypePreview({ payload }: StructurePreviewProps) {
  const titulo = readText(payload, 'titulo') || 'Marco sem título';
  const tituloCurto = readText(payload, 'titulo_curto');
  const subtitulo = readText(payload, 'subtitulo');
  const resumo = readText(payload, 'resumo');
  const ano = readNumber(payload, 'ano', 0);
  const anoFim = typeof payload.ano_fim === 'number' ? payload.ano_fim : undefined;
  const trilha = readText(payload, 'trilha_temporal');
  const trilhaLabel = trilha === 'historico' ? 'Marco Histórico' : trilha === 'teorico' ? 'Marco Teórico' : '';
  const conceito = readText(payload, 'conceito_destaque');
  const impacto = readText(payload, 'impacto');
  const local = readText(payload, 'local_publicacao');
  const categoriaRaw = readText(payload, 'categoria_principal');
  const categoriaMeta =
    categoriaRaw in CATEGORY_META ? CATEGORY_META[categoriaRaw as CategoryId] : undefined;
  const accent = categoriaMeta?.color ?? '#8E1B2B';
  const secondary = '#1B4D8E';

  const anoLabel = ano > 0 ? (anoFim && anoFim !== ano ? `${ano}–${anoFim}` : String(ano)) : '';
  const isotype = asRecord(payload.explorador_isotype);
  const hasIsotype = Object.keys(isotype).length > 0;

  return (
    <section
      aria-label="Pré-visualização do marco como aparece no portal"
      data-testid="timeline-isotype-preview"
      className="space-y-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-subtle)] p-5"
    >
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wide">
          {categoriaMeta && <span style={{ color: accent }}>{categoriaMeta.label}</span>}
          {trilhaLabel && (
            <>
              <span aria-hidden="true" className="text-[var(--border-strong)]">
                /
              </span>
              <span className="text-[var(--ink-muted)]">{trilhaLabel}</span>
            </>
          )}
        </div>

        <h3 className="font-display text-xl font-semibold text-[var(--ink)]">
          {anoLabel && <span className="mr-2 font-mono text-base" style={{ color: accent }}>{anoLabel}</span>}
          {titulo}
        </h3>
        {tituloCurto && <p className="text-sm text-[var(--ink-muted)]">{tituloCurto}</p>}
        {resumo && <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{resumo}</p>}

        <dl className="flex flex-wrap gap-x-6 gap-y-2 pt-1 text-xs">
          {subtitulo && (
            <div>
              <dt className="text-[10px] uppercase text-[var(--ink-muted)]">Sujeito / Autor</dt>
              <dd className="mt-0.5 font-semibold text-[var(--ink)]">{subtitulo}</dd>
            </div>
          )}
          {conceito && (
            <div>
              <dt className="text-[10px] uppercase text-[var(--ink-muted)]">Conceito</dt>
              <dd className="mt-0.5 font-semibold text-[var(--ink)]">{conceito}</dd>
            </div>
          )}
          {local && (
            <div>
              <dt className="text-[10px] uppercase text-[var(--ink-muted)]">Publicação / Contexto</dt>
              <dd className="mt-0.5 font-medium text-[var(--ink-secondary)]">{local}</dd>
            </div>
          )}
          {impacto && (
            <div>
              <dt className="text-[10px] uppercase text-[var(--ink-muted)]">Impacto</dt>
              <dd className="mt-0.5 font-medium text-[var(--ink-secondary)]">{impacto}</dd>
            </div>
          )}
        </dl>
      </header>

      <div className="border-t border-[var(--border-hairline)] pt-4">
        <p className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
          Síntese visual (ISOTYPE)
        </p>
        {hasIsotype ? (
          <IsotypePreview config={isotype} accent={accent} secondary={secondary} />
        ) : (
          <p className="rounded-lg border border-dashed border-[var(--border-hairline)] px-4 py-5 text-sm text-[var(--ink-muted)]">
            Este marco ainda não tem síntese visual. Adicione um diagrama ISOTYPE para vê-lo aqui.
          </p>
        )}
      </div>
    </section>
  );
}
