/**
 * Modelo/auxiliares do editor de **FAQ** do Webmaster (issue #14 / Fase 3.3).
 *
 * Espelha, no cliente, o contrato do serializador do backend
 * (`apps/api/src/services/faq-serializer.ts`): monta os grupos a partir das
 * linhas de `faq_groups`/`faq_items` e valida tudo **antes** de publicar, para
 * feedback imediato na UI (o gate autoritativo continua sendo a API + o PR do
 * site). O registro de rotas internas é o mesmo espelho usado pelos editores de
 * cabeçalho/rodapé (`navigation-editor.ts`).
 */
import { HREF_POLICY_MESSAGE, classifyHref, isValidInternalRoute } from './navigation-editor.js';

/** Grupo de FAQ como devolvido pela API (`mapFaqGroup`). */
export interface FaqGroupDto {
  id: string;
  slug: string;
  eyebrow: string;
  title: string;
  position: number;
  workflowStatus: string;
}

/** Pergunta de FAQ como devolvida pela API (`mapFaqItem`). */
export interface FaqItemDto {
  id: string;
  groupId: string;
  question: string;
  answer: string;
  linkLabel: string | null;
  linkHref: string | null;
  position: number;
  workflowStatus: string;
}

/** Corpo aceito ao criar um grupo (`POST /api/webmaster/faq/groups`). */
export interface CreateFaqGroupInput {
  slug: string;
  eyebrow: string;
  title: string;
  position?: number;
}

/** Corpo aceito ao atualizar um grupo (`PATCH /api/webmaster/faq/groups/:id`). */
export type UpdateFaqGroupInput = Partial<CreateFaqGroupInput>;

/** Corpo aceito ao criar uma pergunta (`POST /api/webmaster/faq/items`). */
export interface CreateFaqItemInput {
  groupId: string;
  question: string;
  answer: string;
  linkLabel?: string | null;
  linkHref?: string | null;
  position?: number;
}

/** Corpo aceito ao atualizar uma pergunta (`PATCH /api/webmaster/faq/items/:id`). */
export type UpdateFaqItemInput = Partial<CreateFaqItemInput>;

/** Pergunta na pré-visualização do FAQ. */
export interface FaqPreviewItem {
  id: string;
  question: string;
  answer: string;
  linkLabel?: string;
  linkHref?: string;
}

/** Grupo na pré-visualização do FAQ. */
export interface FaqPreviewGroup {
  id: string;
  slug: string;
  eyebrow: string;
  title: string;
  items: FaqPreviewItem[];
}

/** Problema de validação (caminho + mensagem) para o `ValidationSummary`. */
export interface FaqIssue {
  path: string;
  message: string;
}

/** Guarda de UX: máximo de grupos (a regra de negócio é do serializador). */
export const MAX_FAQ_GROUPS = 12;

/** Guarda de UX: máximo de perguntas por grupo. */
export const MAX_FAQ_ITEMS_PER_GROUP = 30;

/**
 * Monta a pré-visualização do FAQ: grupos ordenados por `position`, com as
 * perguntas de cada grupo ordenadas por `position`; grupos vazios são omitidos.
 *
 * @param groups Linhas de `faq_groups`.
 * @param items Linhas de `faq_items`.
 * @returns Grupos na ordem de exibição do site.
 */
export function buildFaqPreview(
  groups: readonly FaqGroupDto[],
  items: readonly FaqItemDto[],
): FaqPreviewGroup[] {
  return [...groups]
    .sort((a, b) => a.position - b.position || a.slug.localeCompare(b.slug))
    .map((group) => ({
      id: group.id,
      slug: group.slug.trim(),
      eyebrow: group.eyebrow.trim(),
      title: group.title.trim(),
      items: items
        .filter((item) => item.groupId === group.id)
        .sort((a, b) => a.position - b.position)
        .map((item) => {
          const node: FaqPreviewItem = {
            id: item.id,
            question: item.question.trim(),
            answer: item.answer.trim(),
          };
          const label = (item.linkLabel ?? '').trim();
          const href = (item.linkHref ?? '').trim();
          if (label !== '' && href !== '') {
            node.linkLabel = label;
            node.linkHref = href;
          }
          return node;
        }),
    }))
    .filter((group) => group.items.length > 0);
}

/**
 * Valida a pré-visualização do FAQ (mesmas regras do serializador do backend).
 *
 * @param groups Grupos montados por `buildFaqPreview`.
 * @returns Lista de problemas (vazia quando válida).
 */
export function validateFaqPreview(groups: readonly FaqPreviewGroup[]): FaqIssue[] {
  const issues: FaqIssue[] = [];

  if (groups.length === 0) {
    issues.push({ path: 'groups', message: 'O FAQ precisa de pelo menos um grupo de perguntas.' });
  }
  if (groups.length > MAX_FAQ_GROUPS) {
    issues.push({ path: 'groups', message: `O FAQ aceita no máximo ${MAX_FAQ_GROUPS} grupos.` });
  }

  const seen = new Set<string>();
  groups.forEach((group, groupIndex) => {
    const path = `groups.${groupIndex}`;
    if (group.slug === '') {
      issues.push({ path: `${path}.slug`, message: 'Há um grupo de FAQ sem slug (id).' });
    } else if (seen.has(group.slug)) {
      issues.push({
        path: `${path}.slug`,
        message: `O grupo "${group.slug}" está duplicado — use slugs únicos.`,
      });
    }
    seen.add(group.slug);

    if (group.eyebrow === '') {
      issues.push({ path: `${path}.eyebrow`, message: 'Há um grupo de FAQ sem sobretítulo.' });
    }
    if (group.title === '') {
      issues.push({ path: `${path}.title`, message: 'Há um grupo de FAQ sem título.' });
    }
    if (group.items.length > MAX_FAQ_ITEMS_PER_GROUP) {
      issues.push({
        path: `${path}.items`,
        message: `O grupo "${group.title || group.slug}" aceita no máximo ${MAX_FAQ_ITEMS_PER_GROUP} perguntas.`,
      });
    }

    group.items.forEach((item, itemIndex) => {
      const itemPath = `${path}.items.${itemIndex}`;
      if (item.question === '') {
        issues.push({ path: `${itemPath}.question`, message: 'Há uma pergunta sem enunciado.' });
      }
      if (item.answer === '') {
        issues.push({
          path: `${itemPath}.answer`,
          message: `A pergunta "${item.question || itemPath}" não tem resposta.`,
        });
      }
      const hasLabel = Boolean(item.linkLabel);
      const hasHref = Boolean(item.linkHref);
      if (hasLabel !== hasHref) {
        issues.push({
          path: `${itemPath}.link`,
          message: `A pergunta "${item.question || itemPath}" tem rótulo e destino de link incompletos (os dois são obrigatórios em par).`,
        });
      }
      if (hasHref && item.linkHref) {
        const target = classifyHref(item.linkHref);
        if (target === null) {
          issues.push({
            path: `${itemPath}.linkHref`,
            message: `O destino "${item.linkHref}" da pergunta "${item.question}" não é permitido. ${HREF_POLICY_MESSAGE}`,
          });
        } else if (target === 'internal' && !isValidInternalRoute(item.linkHref)) {
          issues.push({
            path: `${itemPath}.linkHref`,
            message: `O link interno "${item.linkHref}" da pergunta "${item.question}" não corresponde a nenhuma rota do portal.`,
          });
        }
      }
    });
  });

  return issues;
}
