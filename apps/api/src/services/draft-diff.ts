import { and, desc, eq, isNull, ne } from 'drizzle-orm';
import type { Draft } from '@estudemarxismo/shared';
import type { CmsDatabase } from '../db/client.js';
import { contentRevisions, pageRevisions } from '../db/schema.js';
import {
  findDraftRecordById,
  hydrateContentRevisionsAsDrafts,
  hydrateWebmasterPageRevisionsAsDrafts,
} from './content-repository.js';

/** Um campo comparado no diff rascunho × versão publicada (Issue #15). */
export interface DraftDiffField {
  /** Caminho do campo (ex.: `title`, `payload.ano`). */
  field: string;
  /** Rótulo legível (pt-BR). */
  label: string;
  /** Valor na versão publicada (`null` quando não há base). */
  before: unknown;
  /** Valor no rascunho. */
  after: unknown;
  /** `true` quando o valor mudou entre a base publicada e o rascunho. */
  changed: boolean;
}

/** Uma linha do diff de texto (corpo MDX) do rascunho × versão publicada (Issue #15). */
export interface DraftDiffLine {
  /** `added` (só no rascunho), `removed` (só na base) ou `unchanged`. */
  type: 'added' | 'removed' | 'unchanged';
  /** Número da linha na versão publicada (`null` para linhas adicionadas). */
  beforeLine: number | null;
  /** Número da linha no rascunho (`null` para linhas removidas). */
  afterLine: number | null;
  /** Conteúdo da linha. */
  text: string;
}

/** Resultado completo do diff rascunho × versão publicada (`main`) — Issue #15. */
export interface DraftDiffResult {
  /** Id da revisão (rascunho) comparada. */
  draftId: string;
  /** Id da revisão publicada usada como base (`null` quando não há base). */
  baseRevisionId: string | null;
  /** `true` quando há uma versão publicada para comparar. */
  hasBase: boolean;
  /** Diff campo-a-campo. */
  fields: DraftDiffField[];
  /** Diff de texto (por linha do corpo MDX). */
  lines: DraftDiffLine[];
  /** Resumo quantitativo. */
  summary: { fieldsChanged: number; linesAdded: number; linesRemoved: number };
}

/**
 * Rótulos pt-BR dos campos de payload conhecidos (usados na aba "Comparação").
 * Chaves ausentes caem no próprio caminho do campo.
 */
const FIELD_LABELS: Record<string, string> = {
  title: 'Título',
  summary: 'Resumo',
  bodyMdx: 'Corpo (MDX)',
  'payload.titulo': 'Título',
  'payload.titulo_curto': 'Título curto',
  'payload.termo': 'Termo',
  'payload.resumo': 'Resumo',
  'payload.definicao_curta': 'Definição curta',
  'payload.subtitulo': 'Subtítulo',
  'payload.status': 'Situação no site',
  'payload.licenca': 'Licença',
  'payload.fonte_nome': 'Fonte',
  'payload.fonte_origem': 'Origem da fonte',
  'payload.fonte_url': 'URL da fonte',
  'payload.categoria_principal': 'Categoria principal',
  'payload.idioma': 'Idioma',
  'payload.nivel_leitura': 'Nível de leitura',
  'payload.tempo_leitura_min': 'Tempo de leitura (min)',
  'payload.ano': 'Ano',
  'payload.ano_fim': 'Ano final',
  'payload.tipo': 'Tipo',
  'payload.tradutores': 'Tradutores',
  'payload.transcritores_mia': 'Transcritores MIA',
  'payload.obra_terceiros': 'Obra de terceiros',
  'payload.revisao_direitos_autorais': 'Revisão de direitos autorais',
  'payload.template': 'Template',
};

/** Ordem canônica dos campos conhecidos no diff (os demais entram no fim, alfabéticos). */
const FIELD_ORDER = [
  'title',
  'summary',
  'payload.titulo',
  'payload.termo',
  'payload.definicao_curta',
  'payload.resumo',
  'payload.subtitulo',
  'payload.categoria_principal',
  'payload.status',
  'payload.licenca',
  'payload.fonte_nome',
  'payload.fonte_origem',
  'payload.fonte_url',
  'payload.idioma',
  'payload.template',
  'bodyMdx',
];

/** Rótulo pt-BR de um campo; fallback no próprio caminho. */
function labelFor(field: string): string {
  return FIELD_LABELS[field] ?? field;
}

/** Serializa um valor para comparação estrutural (objeto/array por conteúdo). */
function stable(value: unknown): string {
  if (value === undefined) return 'undefined';
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

/** `true` quando dois valores são estruturalmente iguais (comparação por serialização). */
function sameValue(a: unknown, b: unknown): boolean {
  return stable(a) === stable(b);
}

/**
 * Diff de texto por linha (LCS) entre a base publicada e o rascunho (Issue #15).
 *
 * Implementação clássica de subseqüência comum mais longa sobre as linhas: produz
 * linhas `unchanged` (contexto), `removed` (só na base) e `added` (só no rascunho),
 * cada uma com o número da linha em cada lado (ou `null` quando não existe naquele
 * lado). Ordem estável e determinística.
 *
 * @param before Corpo na versão publicada.
 * @param after Corpo no rascunho.
 * @returns Lista de linhas do diff.
 */
export function computeLineDiff(before: string, after: string): DraftDiffLine[] {
  const a = before.length > 0 ? before.split('\n') : [];
  const b = after.length > 0 ? after.split('\n') : [];
  const n = a.length;
  const m = b.length;

  // Tabela LCS (n+1) x (m+1).
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const lines: DraftDiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      lines.push({ type: 'unchanged', beforeLine: i + 1, afterLine: j + 1, text: a[i] });
      i += 1;
      j += 1;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      lines.push({ type: 'removed', beforeLine: i + 1, afterLine: null, text: a[i] });
      i += 1;
    } else {
      lines.push({ type: 'added', beforeLine: null, afterLine: j + 1, text: b[j] });
      j += 1;
    }
  }
  while (i < n) {
    lines.push({ type: 'removed', beforeLine: i + 1, afterLine: null, text: a[i] });
    i += 1;
  }
  while (j < m) {
    lines.push({ type: 'added', beforeLine: null, afterLine: j + 1, text: b[j] });
    j += 1;
  }
  return lines;
}

/** Monta a lista de campos (título, resumo, chaves de payload e corpo) comparados. */
function buildFields(base: Draft | null, draft: Draft): DraftDiffField[] {
  const candidates: Array<{ field: string; before: unknown; after: unknown }> = [
    { field: 'title', before: base?.title ?? null, after: draft.title },
    { field: 'summary', before: base?.payload.resumo ?? null, after: draft.payload.resumo },
  ];

  const payloadKeys = new Set<string>([
    ...Object.keys(base?.payload ?? {}),
    ...Object.keys(draft.payload ?? {}),
  ]);
  for (const key of payloadKeys) {
    candidates.push({
      field: `payload.${key}`,
      before: base?.payload?.[key] ?? null,
      after: draft.payload?.[key] ?? null,
    });
  }

  const changedFields = candidates.filter((c) => !sameValue(c.before, c.after)).map((c) => c.field);
  const keep = new Set([...changedFields, 'title', 'summary']);

  const ordered = [...candidates]
    .filter((c) => keep.has(c.field))
    .sort((x, y) => {
      const ix = FIELD_ORDER.indexOf(x.field);
      const iy = FIELD_ORDER.indexOf(y.field);
      if (ix === -1 && iy === -1) return x.field.localeCompare(y.field);
      if (ix === -1) return 1;
      if (iy === -1) return -1;
      return ix - iy;
    });

  const fields: DraftDiffField[] = ordered.map((c) => ({
    field: c.field,
    label: labelFor(c.field),
    before: base ? c.before : null,
    after: c.after,
    changed: !sameValue(base ? c.before : null, c.after),
  }));

  // Corpo MDX entra como campo (texto completo) + o diff por linha abaixo.
  fields.push({
    field: 'bodyMdx',
    label: labelFor('bodyMdx'),
    before: base ? base.bodyMdx : null,
    after: draft.bodyMdx,
    changed: !sameValue(base ? base.bodyMdx : null, draft.bodyMdx),
  });

  return fields;
}

/**
 * Resolve a **revisão publicada** usada como base do diff ("main") de um rascunho
 * (Issue #15): o ponteiro `published_revision_id` do item/página — ou, quando
 * ausente, a última revisão com `workflow_status = 'published'` do mesmo alvo,
 * sempre **diferente** do próprio rascunho.
 *
 * @param db Banco do CMS.
 * @param kind Tipo do rascunho (`content` ou `page`).
 * @param targetId Id do conteúdo/página dono do rascunho.
 * @param draftId Id da revisão (rascunho) — nunca devolvido como base.
 * @param publishedRevisionId Ponteiro publicado do item/página (`published_revision_id`).
 * @returns Id da revisão base ou `null` quando não há versão publicada.
 */
async function resolveBaseRevisionId(
  db: CmsDatabase,
  kind: 'content' | 'page',
  targetId: string,
  draftId: string,
  publishedRevisionId: string | null,
): Promise<string | null> {
  if (publishedRevisionId && publishedRevisionId !== draftId) {
    return publishedRevisionId;
  }
  const row =
    kind === 'content'
      ? await db
          .select({ id: contentRevisions.id })
          .from(contentRevisions)
          .where(
            and(
              eq(contentRevisions.contentItemId, targetId),
              ne(contentRevisions.id, draftId),
              eq(contentRevisions.workflowStatus, 'published'),
              isNull(contentRevisions.deletedAt),
            ),
          )
          .orderBy(desc(contentRevisions.revisionNumber))
          .get()
      : await db
          .select({ id: pageRevisions.id })
          .from(pageRevisions)
          .where(
            and(
              eq(pageRevisions.pageId, targetId),
              ne(pageRevisions.id, draftId),
              eq(pageRevisions.workflowStatus, 'published'),
              isNull(pageRevisions.deletedAt),
            ),
          )
          .orderBy(desc(pageRevisions.revisionNumber))
          .get();
  return row?.id ?? null;
}

/** Hidrata a revisão base (publicada) no `Draft` correspondente ao `kind`. */
async function hydrateBaseDraft(
  db: CmsDatabase,
  kind: 'content' | 'page',
  baseRevisionId: string,
): Promise<Draft | null> {
  const map =
    kind === 'content'
      ? await hydrateContentRevisionsAsDrafts(db, [baseRevisionId])
      : await hydrateWebmasterPageRevisionsAsDrafts(db, [baseRevisionId]);
  return map.get(baseRevisionId) ?? null;
}

/**
 * Monta o diff **campo-a-campo + texto** de um rascunho contra a versão publicada
 * (`main`) do mesmo conteúdo/página (Issue #15).
 *
 * A "versão publicada" é o espelho local do CMS (a revisão para a qual o
 * `published_revision_id` aponta), mantido por `syncSiteCatalogToDatabase` — não
 * há leitura do clone do site aqui. Sem versão publicada (`hasBase=false`), o diff
 * é só de adições (tudo novo).
 *
 * @param db Banco do CMS.
 * @param draftId Id da revisão (rascunho).
 * @returns O diff, ou `null` quando o rascunho não existe / está excluído.
 */
export async function buildDraftDiff(
  db: CmsDatabase,
  draftId: string,
): Promise<DraftDiffResult | null> {
  const record = await findDraftRecordById(db, draftId);
  if (!record || record.draft.deletedAt) return null;

  const publishedRevisionId =
    record.kind === 'content' ? record.item.publishedRevisionId : record.page.publishedRevisionId;
  const targetId = record.kind === 'content' ? record.item.id : record.page.id;

  const baseRevisionId = await resolveBaseRevisionId(
    db,
    record.kind,
    targetId,
    draftId,
    publishedRevisionId ?? null,
  );

  const base = baseRevisionId ? await hydrateBaseDraft(db, record.kind, baseRevisionId) : null;
  const draft = record.draft;

  const fields = buildFields(base, draft);
  const lines = computeLineDiff(base?.bodyMdx ?? '', draft.bodyMdx);

  return {
    draftId,
    baseRevisionId: base ? baseRevisionId : null,
    hasBase: Boolean(base),
    fields,
    lines,
    summary: {
      fieldsChanged: fields.filter((f) => f.changed).length,
      linesAdded: lines.filter((l) => l.type === 'added').length,
      linesRemoved: lines.filter((l) => l.type === 'removed').length,
    },
  };
}
