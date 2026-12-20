/**
 * Regras **de apresentação** da tela de Revisão Editorial (issue #15, Fase 3.4).
 *
 * Módulo puro (sem React) que concentra o que a UI deriva do contrato do
 * backend — thread de comentários, checklist editorial e o *gate* de aprovação —
 * para ser testado sem DOM e para não espalhar regra pelos componentes.
 *
 * Fronteira: **nenhuma regra editorial é reimplementada aqui**. A validação de
 * conteúdo continua sendo `validateSiteContentPayload` do
 * `@estudemarxismo/shared` e a integridade do grafo é do `POST /validate-graph`;
 * este módulo só traduz o resultado deles em itens de checklist e microcopy.
 *
 * O resumo de PR/CI mora em `editorial-status.ts` (usado também pela listagem,
 * que é parte do chunk inicial); é reexportado aqui para o consumidor da tela ter
 * um único ponto de importação.
 */
import {
  CONTENT_TYPES,
  type ContentType,
  type Draft,
  type DraftTargetType,
  type ReviewComment,
  type User,
} from '@estudemarxismo/shared';
import {
  describePrStatus,
  type PrStatusSummary,
  type ReviewStatusTone,
} from './editorial-status.js';
import {
  friendlyStructureMessage,
  structureValidationItems,
  type StructureValidationItem,
} from './structure-editor.js';
import { getStructureSpec } from './structure-specs.js';

export { describePrStatus };
export type { PrStatusSummary, ReviewStatusTone };

/**
 * Comentários ainda abertos (sem `resolvedAt`), na ordem recebida.
 *
 * @param comments Thread do rascunho (`GET /api/drafts/:id` → `comments`).
 * @returns Somente os comentários não resolvidos.
 * @example
 * ```ts
 * openComments(comments).length; // 2
 * ```
 */
export function openComments(comments: readonly ReviewComment[]): ReviewComment[] {
  return comments.filter((comment) => !comment.resolvedAt);
}

/** Comentário-raiz com as respostas diretas já ordenadas. */
export interface ReviewThreadNode {
  comment: ReviewComment;
  replies: ReviewComment[];
}

/** Thread pronta para renderização: raízes abertas + histórico resolvido. */
export interface ReviewThreadTree {
  roots: ReviewThreadNode[];
  resolved: ReviewComment[];
}

function byCreatedAt(a: ReviewComment, b: ReviewComment): number {
  return a.createdAt.localeCompare(b.createdAt);
}

/**
 * Monta a árvore da thread (raízes + respostas) separando o que já foi resolvido.
 *
 * Regras: comentário resolvido vai para `resolved` (histórico em `<details>`);
 * resposta cujo pai está resolvido (ou ausente) sobe para raiz em vez de sumir —
 * a thread nunca perde conteúdo.
 *
 * @param comments Comentários do rascunho, em qualquer ordem.
 * @returns Raízes abertas (com respostas) e a lista de resolvidos, ordenados por criação.
 * @example
 * ```ts
 * const { roots, resolved } = buildCommentTree(comments);
 * roots[0].replies.map((c) => c.body);
 * ```
 */
export function buildCommentTree(comments: readonly ReviewComment[]): ReviewThreadTree {
  const sorted = [...comments].sort(byCreatedAt);
  const resolved = sorted.filter((comment) => Boolean(comment.resolvedAt));
  const resolvedIds = new Set(resolved.map((comment) => comment.id));

  const open = sorted.filter((comment) => !comment.resolvedAt);
  const openIds = new Set(open.map((comment) => comment.id));
  const roots: ReviewThreadNode[] = [];
  const nodeById = new Map<string, ReviewThreadNode>();

  for (const comment of open) {
    const parentId = comment.parentCommentId;
    if (!parentId || !openIds.has(parentId) || resolvedIds.has(parentId)) {
      const node: ReviewThreadNode = { comment, replies: [] };
      roots.push(node);
      nodeById.set(comment.id, node);
    }
  }

  for (const comment of open) {
    const parent = comment.parentCommentId ? nodeById.get(comment.parentCommentId) : undefined;
    if (parent) parent.replies.push(comment);
  }

  return { roots, resolved };
}

/** Rótulos humanos das âncoras de campo aceitas pelo `fieldPath` do comentário. */
const FIELD_PATH_LABELS: Record<string, string> = {
  title: 'Título',
  bodyMdx: 'Corpo',
  payload: 'Metadados',
};

/**
 * Traduz a âncora `fieldPath` de um comentário para o rótulo exibido na thread.
 *
 * @param fieldPath Caminho gravado no comentário (`title`, `bodyMdx`, `payload.*`…) ou nulo.
 * @returns Rótulo humano, o próprio caminho quando desconhecido, ou `null` sem âncora.
 * @example
 * ```ts
 * fieldPathLabel('payload.autor'); // 'Metadados'
 * ```
 */
export function fieldPathLabel(fieldPath: string | null | undefined): string | null {
  if (!fieldPath) return null;
  if (fieldPath.startsWith('payload')) return FIELD_PATH_LABELS.payload;
  return FIELD_PATH_LABELS[fieldPath] ?? fieldPath;
}

/**
 * Formata o timestamp de um comentário em pt-BR (data curta + hora).
 *
 * @param iso Data ISO 8601 do comentário (ou nula).
 * @returns Texto `dd/mm/aaaa, hh:mm`; string vazia quando ausente/inválida.
 * @example
 * ```ts
 * formatCommentTimestamp('2026-12-20T12:00:00Z'); // '20/12/2026, 09:00' (UTC-3)
 * ```
 */
export function formatCommentTimestamp(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/**
 * Espelha a permissão de resolução do backend (`POST /comments/:id/resolve`):
 * `revisor`/`webmaster` resolvem qualquer comentário; o autor resolve os do
 * próprio rascunho. A UI só esconde o botão — o servidor continua sendo o gate.
 *
 * @param user Usuário da sessão.
 * @param draft Rascunho da revisão (só o autor importa).
 * @returns `true` quando o botão "Resolver" deve aparecer.
 * @example
 * ```ts
 * canResolveComments({ role: 'escritor', id: 'u-1' }, { authorId: 'u-1' }); // true
 * ```
 */
export function canResolveComments(
  user: Pick<User, 'id' | 'role'>,
  draft: Pick<Draft, 'authorId'>,
): boolean {
  return user.role === 'revisor' || user.role === 'webmaster' || draft.authorId === user.id;
}

/** `true` quando o `targetType` é uma das coleções editoriais (payload com schema). */
export function isContentDraftTarget(targetType: DraftTargetType): targetType is ContentType {
  return (CONTENT_TYPES as readonly string[]).includes(targetType);
}

/**
 * Rótulos humanos dos campos de `textos`/`analises` (mesmos labels do editor
 * `TextAnalysisEditor`, que não é importado aqui para não arrastar o tiptap para
 * o chunk da revisão). Campos estruturados usam o descritor de `structure-specs`.
 */
const MDX_FIELD_LABELS: Record<string, string> = {
  titulo: 'Título completo',
  slug: 'Slug (URL)',
  titulo_curto: 'Título curto',
  tipo: 'Formato da Análise',
  autor: 'Autores da obra',
  autores: 'Autores da obra',
  autor_slug: 'Autores da obra',
  ano: 'Ano original',
  tempo_leitura_min: 'Tempo de leitura',
  categoria_principal: 'Categoria Principal',
  nivel_leitura: 'Nível de leitura',
  idioma: 'Idioma',
  resumo: 'Resumo Editorial',
  licenca: 'Licença',
  fonte_origem: 'Origem da Fonte',
  fonte_nome: 'Nome da Fonte',
  fonte_url: 'URL da Fonte',
  tradutores: 'Tradutores',
  transcritores_mia: 'Transcritores MIA',
  obra_terceiros: 'Obra de terceiros',
  revisao_direitos_autorais: 'Revisão de direitos autorais',
};

/** Converte um caminho do schema em rótulo humano (`fonte_url` → `Fonte url`). */
function humanizeFieldKey(key: string): string {
  const leaf = key.split('.').pop() ?? key;
  const words = leaf.replace(/[_-]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : leaf;
}

/** Resultado de `validateSiteContentPayload` (só o que o checklist consome). */
export type SiteContentCheck =
  | { success: true }
  | { success: false; fieldErrors: Record<string, string[]> };

/** Relatório mínimo do `POST /api/drafts/:id/validate-graph`. */
export interface GraphIntegrityLike {
  ok: boolean;
  errors: readonly { code?: string; message: string; slug?: string }[];
}

/** Resumo do `GET /api/drafts/:id/diff` usado no checklist. */
export interface DiffSummaryLike {
  hasBase: boolean;
  summary: { fieldsChanged: number; linesAdded: number; linesRemoved: number };
}

/** Estado de uma checagem do checklist editorial. */
export type ReviewChecklistStatus = 'ok' | 'warning' | 'blocked' | 'checking';

/** Pendência apontada por uma checagem (rótulo humano + mensagem do schema). */
export interface ReviewChecklistIssue {
  label: string;
  message: string;
}

/** Item do checklist editorial que compõe o *gate* do botão de aprovação. */
export interface ReviewChecklistItem {
  key: 'content' | 'graph' | 'comments' | 'diff';
  title: string;
  status: ReviewChecklistStatus;
  detail: string;
  issues?: ReviewChecklistIssue[];
}

/** Entradas do checklist: resultado das checagens já executadas (nulo = pendente). */
export interface ReviewChecklistInput {
  draft: Pick<Draft, 'targetType'>;
  /** `validateSiteContentPayload` do conteúdo; `null` para alvos sem schema editorial. */
  contentCheck: SiteContentCheck | null;
  /** Relatório do grafo; `null` quando ainda não chegou (ou não se aplica). */
  graph: GraphIntegrityLike | null;
  openCommentsCount: number;
  /** Resumo do diff; `null` enquanto a aba Comparação não carregou. */
  diff: DiffSummaryLike | null;
}

/** Motivo exibido ao lado do botão desabilitado quando há bloqueio. */
export const REVIEW_BLOCKED_REASON = 'Resolva os itens do checklist para aprovar.';

/** Motivo exibido enquanto uma checagem obrigatória ainda está em execução. */
export const REVIEW_CHECKING_REASON = 'Aguardando a verificação do checklist…';

/** Converte itens do descritor estruturado em pendências do checklist. */
function fromStructureItems(items: readonly StructureValidationItem[]): ReviewChecklistIssue[] {
  return items.map((item) => ({ label: item.label, message: item.message }));
}

/**
 * Traduz a falha de `validateSiteContentPayload` em pendências com rótulos
 * humanos — descritor estruturado quando o tipo tem um; mapa de campos para
 * `textos`/`analises`; humanização do caminho como último recurso.
 */
function contentIssues(
  targetType: DraftTargetType,
  fieldErrors: Record<string, string[]>,
): ReviewChecklistIssue[] {
  const spec = getStructureSpec(targetType);
  if (spec) {
    const items = fromStructureItems(structureValidationItems(spec, fieldErrors, 'review-field'));
    if (items.length > 0) return items.slice(0, 8);
  }

  return Object.entries(fieldErrors)
    .map(([field, messages]) => ({
      label: MDX_FIELD_LABELS[field] ?? humanizeFieldKey(field),
      message: friendlyStructureMessage(messages[0] ?? 'Valor inválido.', 'text'),
    }))
    .slice(0, 8);
}

/** Conta pendências de validação (cada campo pode ter mais de uma mensagem). */
function countIssues(fieldErrors: Record<string, string[]>): number {
  return Object.values(fieldErrors).reduce((total, messages) => total + messages.length, 0);
}

/**
 * Resumo textual das diferenças (`3 campos alterados · +12 linhas · −4 linhas`)
 * com plural correto em pt-BR.
 *
 * @param summary Contadores do `DraftDiff.summary`.
 * @returns Frase única exibida na aba Comparação e no checklist.
 * @example
 * ```ts
 * describeDiffSummary({ fieldsChanged: 1, linesAdded: 2, linesRemoved: 0 });
 * // '1 campo alterado · +2 linhas · −0 linhas'
 * ```
 */
export function describeDiffSummary(summary: {
  fieldsChanged: number;
  linesAdded: number;
  linesRemoved: number;
}): string {
  const plural = (value: number, singular: string, pluralForm: string) =>
    `${value} ${value === 1 ? singular : pluralForm}`;
  return [
    plural(summary.fieldsChanged, 'campo alterado', 'campos alterados'),
    `+${plural(summary.linesAdded, 'linha', 'linhas')}`,
    `−${plural(summary.linesRemoved, 'linha', 'linhas')}`,
  ].join(' · ');
}

/**
 * Monta os quatro itens do checklist editorial e o *gate* de aprovação (UX §3.1).
 *
 * C1 (campos obrigatórios + direitos autorais) e C2 (grafo) bloqueiam; C3
 * (comentários abertos) e C4 (diferenças) são informativos — a decisão U1 mantém
 * a aprovação possível com observações abertas, como no GitHub.
 *
 * @param input Resultado das checagens (nulo quando ainda não executada).
 * @returns Itens na ordem de exibição (conteúdo, grafo, comentários, diff).
 * @example
 * ```ts
 * const items = buildReviewChecklist({ draft, contentCheck, graph, openCommentsCount: 0, diff });
 * reviewApprovalBlocker(items); // null quando tudo verde
 * ```
 */
export function buildReviewChecklist(input: ReviewChecklistInput): ReviewChecklistItem[] {
  const isContent = isContentDraftTarget(input.draft.targetType);

  const content: ReviewChecklistItem = !isContent
    ? {
        key: 'content',
        title: 'Campos obrigatórios e direitos autorais',
        status: 'ok',
        detail: 'Este alvo não usa o checklist editorial de conteúdo.',
      }
    : input.contentCheck === null
      ? {
          key: 'content',
          title: 'Campos obrigatórios e direitos autorais',
          status: 'checking',
          detail: 'Verificando os campos obrigatórios…',
        }
      : input.contentCheck.success
        ? {
            key: 'content',
            title: 'Campos obrigatórios e direitos autorais',
            status: 'ok',
            detail: 'Todos os campos obrigatórios estão preenchidos.',
          }
        : {
            key: 'content',
            title: 'Campos obrigatórios e direitos autorais',
            status: 'blocked',
            detail: `${countIssues(input.contentCheck.fieldErrors)} pendência(s) a corrigir.`,
            issues: contentIssues(input.draft.targetType, input.contentCheck.fieldErrors),
          };

  const graph: ReviewChecklistItem = !isContent
    ? {
        key: 'graph',
        title: 'Grafo de conhecimento',
        status: 'ok',
        detail: 'Não se aplica a este alvo.',
      }
    : input.graph === null
      ? {
          key: 'graph',
          title: 'Grafo de conhecimento',
          status: 'checking',
          detail: 'Verificando as referências do grafo…',
        }
      : input.graph.ok
        ? {
            key: 'graph',
            title: 'Grafo de conhecimento',
            status: 'ok',
            detail: 'Referências do grafo válidas.',
          }
        : {
            key: 'graph',
            title: 'Grafo de conhecimento',
            status: 'blocked',
            detail: `${input.graph.errors.length} problema(s) de referência no grafo.`,
            issues: input.graph.errors.map((error) => ({ label: 'Grafo', message: error.message })),
          };

  const open = input.openCommentsCount;
  const comments: ReviewChecklistItem = {
    key: 'comments',
    title: 'Comentários abertos',
    status: open > 0 ? 'warning' : 'ok',
    detail:
      open === 0
        ? 'Nenhum comentário aberto.'
        : `${open} ${open === 1 ? 'comentário aberto' : 'comentários abertos'}.`,
  };

  const diff: ReviewChecklistItem =
    input.diff === null
      ? {
          key: 'diff',
          title: 'Alterações desde o publicado',
          status: 'checking',
          detail: 'Calculando a comparação com a versão publicada…',
        }
      : input.diff.hasBase
        ? {
            key: 'diff',
            title: 'Alterações desde o publicado',
            status: 'ok',
            detail:
              input.diff.summary.fieldsChanged === 0 &&
              input.diff.summary.linesAdded === 0 &&
              input.diff.summary.linesRemoved === 0
                ? 'Sem diferenças em relação à versão publicada.'
                : describeDiffSummary(input.diff.summary),
          }
        : {
            key: 'diff',
            title: 'Alterações desde o publicado',
            status: 'ok',
            detail: `Este conteúdo ainda não tem versão publicada — tudo aqui é novo (+${input.diff.summary.linesAdded} linhas).`,
          };

  return [content, graph, comments, diff];
}

/**
 * Motivo pelo qual "Aprovar e abrir PR" deve ficar desabilitado, ou `null`.
 *
 * @param items Itens do checklist já montados.
 * @returns Texto visível do bloqueio (nunca só `title`), ou `null` quando pode aprovar.
 * @example
 * ```tsx
 * <button disabled={blocked !== null} aria-describedby="approve-reason">…</button>
 * ```
 */
export function reviewApprovalBlocker(items: readonly ReviewChecklistItem[]): string | null {
  if (items.some((item) => item.status === 'blocked')) return REVIEW_BLOCKED_REASON;
  if (items.some((item) => item.status === 'checking')) return REVIEW_CHECKING_REASON;
  return null;
}
