import { and, eq, inArray, isNull } from 'drizzle-orm';
import { CONTENT_TYPES, type ContentType } from '@estudemarxismo/shared';
import type { CmsDatabase } from '../db/client.js';
import { contentItems, contentRevisions, revisionRelations, revisionTrackSteps } from '../db/schema.js';

/**
 * Etapa 0.8 (Issue #43) — Validação referencial do Grafo de Conhecimento no CMS.
 *
 * O site valida a integridade do grafo apenas no build (`assertValidKnowledgeGraph`
 * em `site/src/lib/content-graph.ts`): referências (`conceitos_chave`, `relacionados`,
 * `pre_requisitos`, `proximo_topico` e etapas de trilha) apontam para slugs e a
 * existência só é checada quando o Astro compila. Um rascunho "válido" no CMS
 * (regex OK) pode, portanto, quebrar o build do site.
 *
 * Este módulo porta a MESMA lógica do site para os dados do catálogo relacional
 * do SQLite, com duas partes:
 *
 *   1. `loadGraphCatalog` — reconstrói os nós do grafo (slug + tipo + arestas de
 *      saída) a partir das tabelas `content_items` / `content_revisions` /
 *      `revision_relations` / `revision_track_steps`.
 *   2. `validateGraphIntegrity` — função PURA (sem I/O) que aplica as 4 regras:
 *        - `brokenReferences`: slug inexistente em qualquer coleção;
 *        - `conceitos_chave` deve apontar para a coleção `glossario` (`requireGlossary`);
 *        - `duplicateSlugs`: namespace único entre as 5 coleções;
 *        - `prerequisiteCycles`: DFS de 3 cores nas arestas `pre_requisito`
 *          (detecta ciclos e auto-referência A→A).
 *
 * A saída é o relatório `{ ok, errors: [{ code, message, field, slug }] }` com
 * mensagens PT-BR prontas para exibição na UI do editor.
 */

/** Tipo de nó do grafo (mesma taxonomia das coleções de conteúdo). */
export type GraphNodeType = ContentType;

/** Campo editorial que carrega referências do grafo (ou o próprio `slug`). */
export type GraphReferenceField =
  | 'pre_requisitos'
  | 'proximo_topico'
  | 'conceitos_chave'
  | 'relacionados'
  | 'etapas'
  | 'slug';

/** Tipo da aresta direcionada entre dois nós do grafo. */
export type GraphEdgeType =
  | 'pre_requisito'
  | 'proximo_topico'
  | 'conceito_chave'
  | 'relacionado'
  | 'etapa_trilha';

/** Código estável de um problema de integridade do grafo. */
export type GraphIssueCode =
  | 'BROKEN_REFERENCE'
  | 'NON_GLOSSARY_KEY_CONCEPT'
  | 'DUPLICATE_SLUG'
  | 'PREREQUISITE_CYCLE';

/** Problema de integridade do grafo, com mensagem PT-BR pronta para a UI. */
export interface GraphIssue {
  code: GraphIssueCode;
  message: string;
  field: GraphReferenceField;
  /** Slug que originou o problema (para o autocomplete/realce na UI). */
  slug: string;
  /** Slug da entrada que contém a referência (quando aplicável). */
  sourceSlug?: string;
}

/** Detalhe de uma referência quebrada (slug-alvo inexistente ou tipo errado). */
export interface BrokenReference {
  sourceSlug: string;
  sourceType: GraphNodeType;
  field: Exclude<GraphReferenceField, 'slug'>;
  targetSlug: string;
  reason: string;
}

/** Relatório completo de integridade do grafo (`ok` + sub-listas por categoria). */
export interface GraphIntegrityReport {
  ok: boolean;
  errors: GraphIssue[];
  /** Sub-listas por paridade com o relatório do site (útil em debug/testes). */
  duplicateSlugs: string[];
  brokenReferences: BrokenReference[];
  prerequisiteCycles: string[][];
}

/** Referências de saída de um nó do grafo (extraídas do payload ou do banco). */
export interface GraphNodeRefs {
  preRequisitos: string[];
  proximoTopico: string | null;
  conceitosChave: string[];
  relacionados: string[];
  /** Refs das etapas de trilha (`etapas[].ref`). */
  etapas: string[];
}

/** Nó do grafo do catálogo (slug + tipo + arestas). */
export interface GraphNodeInput {
  slug: string;
  type: GraphNodeType;
  refs: GraphNodeRefs;
}

/** Nó em edição (revisão no editor), que substitui o de mesmo slug/tipo no catálogo. */
export interface GraphDraftInput {
  slug: string;
  type: GraphNodeType;
  refs: GraphNodeRefs;
}

/** Rótulos PT-BR dos campos de referência (para mensagens da UI). */
export const GRAPH_FIELD_LABELS: Record<Exclude<GraphReferenceField, 'slug'>, string> = {
  pre_requisitos: 'Pré-requisitos',
  proximo_topico: 'Próximo tópico',
  conceitos_chave: 'Conceitos-chave',
  relacionados: 'Relacionados',
  etapas: 'Etapas da trilha',
};

/** Rótulos PT-BR dos tipos de nó do grafo. */
export const GRAPH_TYPE_LABELS: Record<GraphNodeType, string> = {
  textos: 'Texto clássico',
  analises: 'Análise & Dossiê',
  glossario: 'Glossário',
  trilhas: 'Trilha',
  timeline: 'Linha do tempo',
};

const EMPTY_REFS: GraphNodeRefs = {
  preRequisitos: [],
  proximoTopico: null,
  conceitosChave: [],
  relacionados: [],
  etapas: [],
};

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim());
}

/**
 * Extrai as referências do grafo de um payload editorial (mesmos campos que o
 * serializer/site consomem). Aceita payloads parciais com tolerância a tipos.
 */
export function graphRefsFromPayload(payload: Record<string, unknown>): GraphNodeRefs {
  const proximoTopico =
    typeof payload.proximo_topico === 'string' && payload.proximo_topico.trim()
      ? payload.proximo_topico.trim()
      : null;

  const etapas = Array.isArray(payload.etapas)
    ? payload.etapas
        .filter((step): step is Record<string, unknown> => Boolean(step) && typeof step === 'object')
        .map((step) => step.ref)
        .filter((ref): ref is string => typeof ref === 'string' && ref.trim().length > 0)
        .map((ref) => ref.trim())
    : [];

  return {
    preRequisitos: normalizeStringArray(payload.pre_requisitos),
    proximoTopico,
    conceitosChave: normalizeStringArray(payload.conceitos_chave),
    relacionados: normalizeStringArray(payload.relacionados),
    etapas,
  };
}

/** Idioma do draft (mesma normalização usada em drafts.ts/catalog-sync.ts). */
export function resolveGraphLanguage(payload: Record<string, unknown>): string {
  return payload.idioma === 'es' || payload.idioma === 'en' ? (payload.idioma as string) : 'pt-br';
}

/**
 * Detecta ciclos direcionados exclusivamente nas arestas `pre_requisito`
 * usando DFS de três cores (0 = não visitado, 1 = na pilha, 2 = concluído).
 * Porta fiel de `detectPrerequisiteCycles` do site.
 */
export function detectPrerequisiteCycles(
  edges: readonly { source: string; target: string; type: GraphEdgeType }[],
): string[][] {
  const adjacency = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.type !== 'pre_requisito') continue;
    const list = adjacency.get(edge.source) ?? [];
    list.push(edge.target);
    adjacency.set(edge.source, list);
  }

  const state = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const cycles: string[][] = [];
  const seenSignatures = new Set<string>();

  const sortedSources = [...adjacency.keys()].sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const dfs = (node: string) => {
    state.set(node, 1);
    stack.push(node);

    const neighbors = [...(adjacency.get(node) ?? [])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    for (const next of neighbors) {
      const nextState = state.get(next) ?? 0;
      if (nextState === 1) {
        const cycleStart = stack.indexOf(next);
        const cyclePath = [...stack.slice(cycleStart), next];
        const sig = cyclePath.join(' -> ');
        if (!seenSignatures.has(sig)) {
          seenSignatures.add(sig);
          cycles.push(cyclePath);
        }
      } else if (nextState === 0) {
        dfs(next);
      }
    }

    stack.pop();
    state.set(node, 2);
  };

  for (const node of sortedSources) {
    if ((state.get(node) ?? 0) === 0) {
      dfs(node);
    }
  }

  return cycles;
}

/**
 * Função PURA de validação. Recebe o catálogo (nós do banco) e, opcionalmente,
 * a revisão em edição (que substitui a entrada de mesmo slug+tipo no catálogo).
 */
export function validateGraphIntegrity(
  catalog: readonly GraphNodeInput[],
  draft?: GraphDraftInput | null,
): GraphIntegrityReport {
  // 1. Monta as entradas: catálogo sem a versão "antiga" do draft + o draft.
  const entries: { slug: string; type: GraphNodeType; refs: GraphNodeRefs }[] = [];
  for (const node of catalog) {
    if (draft && node.slug === draft.slug && node.type === draft.type) continue;
    entries.push({ slug: node.slug, type: node.type, refs: node.refs ?? EMPTY_REFS });
  }
  if (draft) {
    entries.push({ slug: draft.slug, type: draft.type, refs: draft.refs ?? EMPTY_REFS });
  }

  // 2. Namespace único: mesmo slug em mais de uma coleção → duplicado.
  const typesBySlug = new Map<string, Set<GraphNodeType>>();
  for (const entry of entries) {
    const set = typesBySlug.get(entry.slug) ?? new Set<GraphNodeType>();
    set.add(entry.type);
    typesBySlug.set(entry.slug, set);
  }
  const duplicateSlugs = [...typesBySlug.entries()]
    .filter(([, types]) => types.size > 1)
    .map(([slug]) => slug)
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const nodeSlugs = new Set(entries.map((entry) => entry.slug));
  const glossarySlugs = new Set(
    entries.filter((entry) => entry.type === 'glossario').map((entry) => entry.slug),
  );
  const typeOfSlug = new Map(entries.map((entry) => [entry.slug, entry.type]));

  const errors: GraphIssue[] = [];
  const brokenReferences: BrokenReference[] = [];
  const edges: { source: string; target: string; type: GraphEdgeType }[] = [];
  const seenEdgeKeys = new Set<string>();

  const addReference = (
    source: { slug: string; type: GraphNodeType },
    field: Exclude<GraphReferenceField, 'slug'>,
    edgeType: GraphEdgeType,
    targetSlug: string,
    requireGlossary = false,
  ) => {
    if (!nodeSlugs.has(targetSlug)) {
      const reason = `Slug "${targetSlug}" não encontrado em nenhuma coleção.`;
      brokenReferences.push({
        sourceSlug: source.slug,
        sourceType: source.type,
        field,
        targetSlug,
        reason,
      });
      errors.push({
        code: 'BROKEN_REFERENCE',
        message: `Referência quebrada em "${GRAPH_FIELD_LABELS[field]}": o slug "${targetSlug}" não existe em nenhuma coleção.`,
        field,
        slug: targetSlug,
        sourceSlug: source.slug,
      });
      return;
    }

    if (requireGlossary && !glossarySlugs.has(targetSlug)) {
      const actualType = typeOfSlug.get(targetSlug) ?? source.type;
      const reason = `Conceito "${targetSlug}" existe como "${actualType}", mas deveria estar na coleção "glossario".`;
      brokenReferences.push({
        sourceSlug: source.slug,
        sourceType: source.type,
        field,
        targetSlug,
        reason,
      });
      errors.push({
        code: 'NON_GLOSSARY_KEY_CONCEPT',
        message: `O conceito-chave "${targetSlug}" existe como ${GRAPH_TYPE_LABELS[actualType]}, mas deveria ser um verbete da coleção Glossário.`,
        field,
        slug: targetSlug,
        sourceSlug: source.slug,
      });
      return;
    }

    const edgeKey = `${source.slug}::${edgeType}::${targetSlug}`;
    if (!seenEdgeKeys.has(edgeKey)) {
      seenEdgeKeys.add(edgeKey);
      edges.push({ source: source.slug, target: targetSlug, type: edgeType });
    }
  };

  for (const entry of entries) {
    const source = { slug: entry.slug, type: entry.type };
    for (const req of entry.refs.preRequisitos) {
      addReference(source, 'pre_requisitos', 'pre_requisito', req);
    }
    if (entry.refs.proximoTopico) {
      addReference(source, 'proximo_topico', 'proximo_topico', entry.refs.proximoTopico);
    }
    for (const concept of entry.refs.conceitosChave) {
      addReference(source, 'conceitos_chave', 'conceito_chave', concept, true);
    }
    for (const rel of entry.refs.relacionados) {
      addReference(source, 'relacionados', 'relacionado', rel);
    }
    for (const ref of entry.refs.etapas) {
      addReference(source, 'etapas', 'etapa_trilha', ref);
    }
  }

  for (const slug of duplicateSlugs) {
    const types = [...(typesBySlug.get(slug) ?? [])];
    const labels = types.map((type) => GRAPH_TYPE_LABELS[type]).join(', ');
    errors.push({
      code: 'DUPLICATE_SLUG',
      message: `Slug duplicado: "${slug}" aparece em mais de uma coleção (${labels}). Cada slug deve ser único entre as 5 coleções.`,
      field: 'slug',
      slug,
    });
  }

  const prerequisiteCycles = detectPrerequisiteCycles(edges);
  for (const cycle of prerequisiteCycles) {
    errors.push({
      code: 'PREREQUISITE_CYCLE',
      message: `Ciclo de pré-requisitos detectado: ${cycle.join(' → ')}.`,
      field: 'pre_requisitos',
      slug: cycle[0] ?? '',
      sourceSlug: cycle[0],
    });
  }

  return {
    ok: errors.length === 0,
    errors,
    duplicateSlugs,
    brokenReferences,
    prerequisiteCycles,
  };
}

/**
 * Carrega o catálogo do grafo a partir do SQLite.
 *
 * Um item só entra no grafo se estiver **materializado** — isto é, tiver ao menos
 * uma revisão ativa (`content_revisions`). Isso exclui os *stubs* criados
 * automaticamente por `resolveOrCreateTargetContentItem` ao referenciar um slug
 * inexistente (stub = `content_items` sem nenhuma revisão). É exatamente o que
 * torna uma referência "quebrada" detectável: o stub existe na tabela, mas não
 * representa conteúdo real.
 *
 * Para cada item materializado, a revisão representativa é a de maior
 * `revision_number` (o estado "atual" que seria levado ao site). As arestas de
 * saída vêm de `revision_relations` e das etapas de `revision_track_steps`.
 */
export async function loadGraphCatalog(
  db: CmsDatabase,
  languageCode: string,
): Promise<GraphNodeInput[]> {
  const items = await db
    .select({
      id: contentItems.id,
      slug: contentItems.slug,
      type: contentItems.contentType,
    })
    .from(contentItems)
    .where(and(eq(contentItems.languageCode, languageCode), isNull(contentItems.deletedAt)))
    .all();

  const contentItemsOnly = items.filter((item): item is typeof item & { type: ContentType } =>
    (CONTENT_TYPES as readonly string[]).includes(item.type),
  );
  if (contentItemsOnly.length === 0) return [];

  const itemIds = contentItemsOnly.map((item) => item.id);

  const revRows = await db
    .select({
      id: contentRevisions.id,
      contentItemId: contentRevisions.contentItemId,
      revisionNumber: contentRevisions.revisionNumber,
    })
    .from(contentRevisions)
    .where(and(inArray(contentRevisions.contentItemId, itemIds), isNull(contentRevisions.deletedAt)))
    .all();

  const repRevByItem = new Map<string, { id: string; revisionNumber: number }>();
  for (const rev of revRows) {
    const current = repRevByItem.get(rev.contentItemId);
    if (!current || rev.revisionNumber > current.revisionNumber) {
      repRevByItem.set(rev.contentItemId, { id: rev.id, revisionNumber: rev.revisionNumber });
    }
  }

  // Itens sem nenhuma revisão = stubs → fora do grafo.
  const materialized = contentItemsOnly.filter((item) => repRevByItem.has(item.id));
  if (materialized.length === 0) return [];

  const revIds = materialized.map((item) => repRevByItem.get(item.id)!.id);

  const relationRows = await db
    .select({
      sourceRevisionId: revisionRelations.sourceRevisionId,
      relationType: revisionRelations.relationType,
      targetSlug: contentItems.slug,
    })
    .from(revisionRelations)
    .innerJoin(contentItems, eq(revisionRelations.targetContentItemId, contentItems.id))
    .where(inArray(revisionRelations.sourceRevisionId, revIds))
    .all();

  const stepRows = await db
    .select({
      revisionId: revisionTrackSteps.revisionId,
      targetSlug: contentItems.slug,
    })
    .from(revisionTrackSteps)
    .innerJoin(contentItems, eq(revisionTrackSteps.targetContentItemId, contentItems.id))
    .where(inArray(revisionTrackSteps.revisionId, revIds))
    .all();

  const refsByRev = new Map<string, GraphNodeRefs>();
  const ensureRefs = (revisionId: string): GraphNodeRefs => {
    const existing = refsByRev.get(revisionId);
    if (existing) return existing;
    const fresh: GraphNodeRefs = {
      preRequisitos: [],
      proximoTopico: null,
      conceitosChave: [],
      relacionados: [],
      etapas: [],
    };
    refsByRev.set(revisionId, fresh);
    return fresh;
  };

  for (const rel of relationRows) {
    const refs = ensureRefs(rel.sourceRevisionId);
    switch (rel.relationType) {
      case 'prerequisite':
        refs.preRequisitos.push(rel.targetSlug);
        break;
      case 'next_topic':
        refs.proximoTopico = rel.targetSlug;
        break;
      case 'key_concept':
        refs.conceitosChave.push(rel.targetSlug);
        break;
      case 'related':
        refs.relacionados.push(rel.targetSlug);
        break;
      default:
        break;
    }
  }

  for (const step of stepRows) {
    ensureRefs(step.revisionId).etapas.push(step.targetSlug);
  }

  return materialized.map((item) => ({
    slug: item.slug,
    type: item.type,
    refs: refsByRev.get(repRevByItem.get(item.id)!.id) ?? EMPTY_REFS,
  }));
}

/**
 * Conveniência para routers: carrega o catálogo do idioma do draft, monta o nó
 * em edição a partir do payload e roda o validador.
 */
export async function validateDraftRecordGraphIntegrity(
  db: CmsDatabase,
  draft: { slug: string; targetType: ContentType; payload: Record<string, unknown> },
): Promise<GraphIntegrityReport> {
  const languageCode = resolveGraphLanguage(draft.payload);
  const catalog = await loadGraphCatalog(db, languageCode);
  const draftNode: GraphDraftInput = {
    slug: draft.slug,
    type: draft.targetType,
    refs: graphRefsFromPayload(draft.payload),
  };
  return validateGraphIntegrity(catalog, draftNode);
}
