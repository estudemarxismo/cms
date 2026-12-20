import { classifyHref, HREF_POLICY_MESSAGE, normalizeAndValidateInternal } from './site-routes.js';

/**
 * Serializador **seguro** entre o modelo do FAQ no CMS (`faq_groups`/`faq_items`)
 * e o módulo `src/data/faq.ts` do repositório `site` (issue #14 — editor de FAQ /
 * Fase 3.3).
 *
 * - `buildFaqStructure` agrupa os itens visíveis de cada grupo (ordem por
 *   `position`) e descarta grupos vazios;
 * - `validateFaqStructure` valida títulos/eyebrows, a consistência dos itens
 *   (pergunta/resposta não vazias e o par rótulo↔destino), o destino contra a
 *   allowlist de esquema do portal e os links internos (contra o registro de
 *   rotas do portal do `site`);
 * - `serializeFaqModule` gera o **texto do arquivo** de forma determinística,
 *   com um preâmbulo fixo (tipos) que reproduz o contrato consumido por
 *   `src/pages/estudantes/faq/index.astro`.
 *
 * O publish (`routes/webmaster-faq.ts`) executa `astro check` no worktree antes
 * de abrir o PR, então um módulo gerado que não compile é barrado.
 */

/** Linha de `faq_groups` relevante para a serialização (subconjunto). */
export interface FaqGroupRow {
  id: string;
  slug: string;
  eyebrow: string;
  title: string;
  position: number;
}

/** Linha de `faq_items` relevante para a serialização (subconjunto). */
export interface FaqItemRow {
  id: string;
  groupId: string;
  question: string;
  answer: string;
  linkLabel: string | null;
  linkHref: string | null;
  position: number;
}

/** Pergunta + resposta do FAQ. */
export interface FaqItemNode {
  question: string;
  answer: string;
  linkLabel?: string;
  linkHref?: string;
}

/** Grupo de FAQ (eyebrow + título + perguntas ordenadas). */
export interface FaqGroupNode {
  /** Slug estável usado como âncora da seção (`#faq-group-<id>`). */
  id: string;
  eyebrow: string;
  title: string;
  items: FaqItemNode[];
}

/** Problema de validação do FAQ (caminho + mensagem PT-BR). */
export interface FaqValidationError {
  path: string;
  message: string;
}

/** Guarda de UX: máximo de grupos do FAQ. */
export const MAX_FAQ_GROUPS = 12;

/** Guarda de UX: máximo de perguntas por grupo. */
export const MAX_FAQ_ITEMS_PER_GROUP = 30;

/** Caminho relativo, no repositório `site`, do módulo do FAQ. */
export const FAQ_MODULE_PATH = 'src/data/faq.ts';

/** Prefixo de branch editorial para publicações estruturais do FAQ. */
export const FAQ_BRANCH_PREFIX = 'editorial/faq-';

/**
 * Monta a estrutura do FAQ a partir das linhas de `faq_groups`/`faq_items`:
 * ordena os grupos por `position`, descarta grupos sem perguntas e ordena as
 * perguntas de cada grupo por `position`.
 *
 * @param groups Linhas de `faq_groups` (não deletadas).
 * @param items Linhas de `faq_items` (não deletadas).
 * @returns Grupos na ordem de exibição do site.
 */
export function buildFaqStructure(
  groups: readonly FaqGroupRow[],
  items: readonly FaqItemRow[],
): FaqGroupNode[] {
  const orderedGroups = [...groups].sort(
    (a, b) => a.position - b.position || a.slug.localeCompare(b.slug),
  );

  return orderedGroups
    .map((group) => {
      const groupItems = items
        .filter((item) => item.groupId === group.id)
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
        .map((item) => {
          const node: FaqItemNode = {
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
        });
      return {
        id: group.slug.trim(),
        eyebrow: group.eyebrow.trim(),
        title: group.title.trim(),
        items: groupItems,
      };
    })
    .filter((group) => group.items.length > 0);
}

/** Valida o href de um link de aprofundamento; devolve a mensagem ou `null`. */
function validateHref(href: string, question: string): string | null {
  const target = classifyHref(href);
  if (target === null) {
    return `O destino "${href}" da pergunta "${question}" não é permitido. ${HREF_POLICY_MESSAGE}`;
  }
  if (target !== 'internal') return null;
  if (normalizeAndValidateInternal(href) === null) {
    return `O link interno "${href}" da pergunta "${question}" não corresponde a nenhuma rota do portal.`;
  }
  return null;
}

/**
 * Valida a estrutura completa do FAQ. Regras:
 *
 * - pelo menos **um** grupo e no máximo {@link MAX_FAQ_GROUPS};
 * - `id` (slug) não vazio e único; eyebrow e título não vazios;
 * - cada grupo tem entre 1 e {@link MAX_FAQ_ITEMS_PER_GROUP} perguntas;
 * - pergunta e resposta não vazias;
 * - rótulo e destino de aprofundamento vêm sempre em par e o link interno
 *   resolve para uma rota do portal.
 *
 * @param groups Estrutura montada por `buildFaqStructure`.
 * @returns Lista de problemas (vazia quando válida).
 */
export function validateFaqStructure(groups: readonly FaqGroupNode[]): FaqValidationError[] {
  const errors: FaqValidationError[] = [];

  if (groups.length === 0) {
    errors.push({ path: 'groups', message: 'O FAQ precisa de pelo menos um grupo de perguntas.' });
  }
  if (groups.length > MAX_FAQ_GROUPS) {
    errors.push({ path: 'groups', message: `O FAQ aceita no máximo ${MAX_FAQ_GROUPS} grupos.` });
  }

  const seenIds = new Set<string>();
  groups.forEach((group, groupIndex) => {
    const path = `groups.${groupIndex}`;
    if (group.id === '') {
      errors.push({ path: `${path}.id`, message: 'Há um grupo de FAQ sem slug (id).' });
    } else if (seenIds.has(group.id)) {
      errors.push({
        path: `${path}.id`,
        message: `O grupo "${group.id}" está duplicado — use slugs únicos.`,
      });
    }
    seenIds.add(group.id);

    if (group.eyebrow === '') {
      errors.push({ path: `${path}.eyebrow`, message: 'Há um grupo de FAQ sem sobretítulo (eyebrow).' });
    }
    if (group.title === '') {
      errors.push({ path: `${path}.title`, message: 'Há um grupo de FAQ sem título.' });
    }
    if (group.items.length > MAX_FAQ_ITEMS_PER_GROUP) {
      errors.push({
        path: `${path}.items`,
        message: `O grupo "${group.title || group.id}" aceita no máximo ${MAX_FAQ_ITEMS_PER_GROUP} perguntas.`,
      });
    }

    group.items.forEach((item, itemIndex) => {
      const itemPath = `${path}.items.${itemIndex}`;
      if (item.question === '') {
        errors.push({ path: `${itemPath}.question`, message: 'Há uma pergunta sem enunciado.' });
      }
      if (item.answer === '') {
        errors.push({
          path: `${itemPath}.answer`,
          message: `A pergunta "${item.question || itemPath}" não tem resposta.`,
        });
      }
      const hasLabel = Boolean(item.linkLabel?.trim());
      const hasHref = Boolean(item.linkHref?.trim());
      if (hasLabel !== hasHref) {
        errors.push({
          path: `${itemPath}.link`,
          message: `A pergunta "${item.question || itemPath}" tem rótulo e destino de link incompletos (os dois são obrigatórios em par).`,
        });
      }
      if (hasHref && item.linkHref) {
        const hrefError = validateHref(item.linkHref, item.question || itemPath);
        if (hrefError) errors.push({ path: `${itemPath}.linkHref`, message: hrefError });
      }
    });
  });

  return errors;
}

/** Escapa um literal de string TypeScript (aspas simples). */
function quote(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/** Formata uma pergunta como objeto TS multi-linha. */
function formatItem(item: FaqItemNode, indent: string): string {
  const inner = `${indent}  `;
  const lines = [`${inner}question: ${quote(item.question)},`, `${inner}answer: ${quote(item.answer)},`];
  if (item.linkLabel !== undefined && item.linkHref !== undefined) {
    lines.push(`${inner}linkLabel: ${quote(item.linkLabel)},`);
    lines.push(`${inner}linkHref: ${quote(item.linkHref)},`);
  }
  return [`${indent}{`, ...lines, `${indent}},`].join('\n');
}

/** Formata um grupo de FAQ como objeto TS multi-linha. */
function formatGroup(group: FaqGroupNode): string {
  const items = group.items.map((item) => formatItem(item, '        ')).join('\n');
  return [
    '  {',
    `    id: ${quote(group.id)},`,
    `    eyebrow: ${quote(group.eyebrow)},`,
    `    title: ${quote(group.title)},`,
    '    items: [',
    items,
    '    ],',
    '  },',
  ].join('\n');
}

/** Preâmbulo fixo do módulo gerado (tipos consumidos pela página de FAQ). */
const MODULE_PREAMBLE = `/**
 * Estrutura do **FAQ** (\`/estudantes/faq/\`).
 *
 * ARQUIVO GERADO PELO CMS (issue #14 — editor de FAQ). Edite os grupos, as
 * perguntas/respostas e a ordem na Área do Webmaster do CMS; alterações manuais
 * aqui serão sobrepostas na próxima publicação estrutural.
 *
 * O \`id\` de cada grupo é o slug estável usado como âncora da seção
 * (\`#faq-group-<id>\`); a ordem de exibição é a ordem deste array.
 */

export interface FaqItem {
  question: string;
  answer: string;
  /** Rótulo do link de aprofundamento (opcional; exige \`linkHref\`). */
  linkLabel?: string;
  /** Destino do link de aprofundamento (opcional; exige \`linkLabel\`). */
  linkHref?: string;
}

export interface FaqGroup {
  id: string;
  eyebrow: string;
  title: string;
  items: readonly FaqItem[];
}
`;

/**
 * Serializa a estrutura do FAQ no **texto completo** de `src/data/faq.ts`,
 * determinístico (mesma estrutura → mesmo arquivo).
 *
 * @param groups Estrutura montada por `buildFaqStructure`.
 * @returns Conteúdo do arquivo (termina com uma quebra de linha).
 */
export function serializeFaqModule(groups: readonly FaqGroupNode[]): string {
  const body = groups.map(formatGroup).join('\n');
  return [MODULE_PREAMBLE, `export const FAQ_GROUPS: readonly FaqGroup[] = [\n${body}\n];\n`].join(
    '\n',
  );
}
