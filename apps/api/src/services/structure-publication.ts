/**
 * Política de **seleção** das linhas estruturais que vão para o site nas três
 * publicações estruturais do Webmaster (navegação, rodapé e FAQ) — achado W4 do
 * review `docs/reviews/webmaster-endpoints-review.md`.
 *
 * `archived` é o estado terminal que **retira a linha do acervo** (ADR-0012 §2.1.1;
 * §2.1.5 para `site_settings`, onde substitui o soft-delete). Publicar um item
 * arquivado o levaria de volta ao portal e, pior, o publish sobrescreveria o
 * próprio `archived` por `pr_open` — o CMS passaria a dizer que o item está "no
 * PR" quando a intenção era tê-lo removido. Por isso:
 *
 * - {@link selectPublishableStructureRows} descarta `workflow_status = 'archived'`;
 * - {@link findArchivedParentViolations} recusa o caso em que o arquivamento
 *   deixaria um filho ativo sem pai no arquivo publicado: o construtor da árvore
 *   iça o órfão para o topo (`buildNavigationTree`) e o rodapé o descarta em
 *   silêncio (`buildFooterStructure`) — nenhum dos dois é o que o webmaster pediu.
 *
 * O módulo é puro (sem banco): recebe as linhas já lidas pela rota e devolve a
 * seleção/o erro, o que mantém a regra testável sem HTTP.
 */

/**
 * Subconjunto comum das linhas estruturais (navegação, grupos e perguntas do FAQ):
 * identidade, hierarquia, rótulo legível e estado editorial.
 */
export interface PublishableStructureRow {
  /** Chave da linha (`navigation_items.id`, `faq_groups.id`, `faq_items.id`). */
  id: string;
  /** Pai na hierarquia (item de navegação ou grupo do FAQ); `null` no topo. */
  parentId: string | null;
  /** Rótulo exibido ao operador na mensagem de erro (label/pergunta/título). */
  label: string;
  /** `workflow_status` da linha (enum canônico de `EDITORIAL_STATUSES`). */
  workflowStatus: string;
}

/** Substantivo que nomeia o **pai** na mensagem de hierarquia inválida. */
export interface StructurePublicationWording {
  /** Nome do pai entre itens de navegação (`item`) ou grupos do FAQ (`grupo`). */
  parent: string;
}

/** Problema que impede a publicação estrutural (mesmo formato dos serializadores). */
export interface StructurePublicationViolation {
  /** Caminho estável do problema no contrato de erro (`archivedParent`). */
  path: string;
  /** Mensagem em PT-BR pronta para o operador, nomeando as duas linhas. */
  message: string;
}

/** Estado editorial que retira a linha do site (ADR-0012 §2.1.1). */
export const ARCHIVED_WORKFLOW_STATUS = 'archived';

/**
 * Filtra as linhas que podem ir para o arquivo do site, descartando as arquivadas.
 *
 * @param rows Linhas não deletadas lidas da tabela estrutural.
 * @returns As mesmas linhas, sem as de `workflow_status = 'archived'` (ordem preservada).
 * @example
 * ```ts
 * selectPublishableStructureRows([{ id: 'a', workflowStatus: 'draft' }, { id: 'b', workflowStatus: 'archived' }]);
 * // → [{ id: 'a', workflowStatus: 'draft' }]
 * ```
 */
export function selectPublishableStructureRows<T extends { workflowStatus: string }>(
  rows: readonly T[],
): T[] {
  return rows.filter((row) => row.workflowStatus !== ARCHIVED_WORKFLOW_STATUS);
}

/**
 * Acusa linhas **ativas** cujo pai está arquivado — caso em que a seleção deixaria
 * um órfão no arquivo publicado (içado ao topo na navegação, descartado no rodapé
 * e no FAQ). Devolve vazio quando toda a hierarquia é coerente.
 *
 * @param rows Linhas não deletadas do escopo (pai e filho no mesmo array).
 * @param wording Substantivo do pai na mensagem (`item` para navegação/rodapé,
 *   `grupo` para o FAQ).
 * @returns Uma violação por filho ativo de pai arquivado (vazio quando válido).
 * @example
 * ```ts
 * findArchivedParentViolations(
 *   [
 *     { id: 'g', parentId: null, label: 'Conteúdos', workflowStatus: 'archived' },
 *     { id: 'f', parentId: 'g', label: 'Autores', workflowStatus: 'draft' },
 *   ],
 *   { parent: 'item' },
 * );
 * // → [{ path: 'archivedParent', message: '"Autores" está sob o item arquivado "Conteúdos": …' }]
 * ```
 */
export function findArchivedParentViolations(
  rows: readonly PublishableStructureRow[],
  wording: StructurePublicationWording,
): StructurePublicationViolation[] {
  const archived = new Map<string, PublishableStructureRow>();
  for (const row of rows) {
    if (row.workflowStatus === ARCHIVED_WORKFLOW_STATUS) archived.set(row.id, row);
  }
  if (archived.size === 0) return [];

  const violations: StructurePublicationViolation[] = [];
  for (const row of rows) {
    if (row.parentId === null || row.workflowStatus === ARCHIVED_WORKFLOW_STATUS) continue;
    const parent = archived.get(row.parentId);
    if (!parent) continue;
    violations.push({
      path: 'archivedParent',
      message:
        `"${row.label}" está sob o ${wording.parent} arquivado "${parent.label}": restaure ` +
        `"${parent.label}" ou arquive "${row.label}" antes de publicar.`,
    });
  }
  return violations;
}
