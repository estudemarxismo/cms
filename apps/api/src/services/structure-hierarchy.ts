/**
 * Validação **compartilhada** da integridade da hierarquia das estruturas
 * editoriais do site modeladas em `navigation_items` (menus de cabeçalho e as
 * colunas do rodapé) — review W1 (`t_a44748cc`) e seu follow-up no rodapé.
 *
 * O serializer de cada estrutura é tolerante por design (a navegação iça o
 * órfão para o topo; o rodapé descarta a linha), então uma linha corrompida —
 * legada, gravada antes da validação do `PATCH` ou escrita direto no banco —
 * publicaria um arquivo **diferente** do que o webmaster vê no CMS, em
 * silêncio. O publish de cada estrutura roda esta checagem **antes** de montar
 * a árvore e reprova com erro claro, sem tocar no Git.
 */

/** Linha mínima usada na validação de hierarquia (subconjunto de `navigation_items`). */
export interface StructureHierarchyRow {
  /** Id do item (`navigation_items.id`). */
  id: string;
  /** Pai declarado, ou `null` para item de topo. */
  parentId: string | null;
  /** Rótulo usado nas mensagens de erro (PT-BR). */
  label: string;
}

/** Problema de hierarquia: id do item culpado + mensagem PT-BR. */
export interface StructureHierarchyError {
  /** Id do item que declara o `parentId` inválido. */
  path: string;
  /** Explicação pronta para exibir ao webmaster. */
  message: string;
}

/** Opções de `validateStructureHierarchy`. */
export interface StructureHierarchyOptions {
  /**
   * Exige que todo item com pai aponte para um item de **topo** (`parentId ===
   * null`). Use em estruturas de dois níveis — o rodapé é `coluna → link`, então
   * filho de link não é serializado. Default `false`.
   */
  parentMustBeTopLevel?: boolean;
}

/**
 * Valida a integridade da hierarquia das linhas de um menu: todo `parentId`
 * precisa apontar para um item do próprio conjunto (o publish já filtra por
 * menu e soft-delete, então pai de outro menu/inexistente/excluído cai aqui),
 * a cadeia de pais não pode formar ciclo e, opcionalmente, o pai precisa ser
 * um item de topo.
 *
 * @param rows Linhas do menu, **incluindo itens invisíveis** e excluindo os
 *   soft-deletados (o publish já filtrou).
 * @param options Regras extras da estrutura (`parentMustBeTopLevel`).
 * @returns Problemas encontrados (`path` = id do item; vazio quando íntegra).
 * @example
 * ```ts
 * const errors = validateStructureHierarchy(rows, { parentMustBeTopLevel: true });
 * if (errors.length > 0) return c.json({ error: 'FOOTER_VALIDATION_ERROR', errors }, 400);
 * ```
 */
export function validateStructureHierarchy(
  rows: readonly StructureHierarchyRow[],
  options: StructureHierarchyOptions = {},
): StructureHierarchyError[] {
  const errors: StructureHierarchyError[] = [];
  const byId = new Map(rows.map((row) => [row.id, row]));

  for (const row of rows) {
    const seen = new Set<string>([row.id]);
    let cursor = row.parentId ?? null;
    let broken = false;

    while (cursor !== null) {
      const parent = byId.get(cursor);
      if (!parent) {
        errors.push({
          path: row.id,
          message: `O item "${row.label}" aponta para um pai que não pertence a este menu (ou foi excluído).`,
        });
        broken = true;
        break;
      }
      if (seen.has(cursor)) {
        errors.push({
          path: row.id,
          message: `O item "${row.label}" está em um ciclo de hierarquia (é subitem de si mesmo ou de um descendente).`,
        });
        broken = true;
        break;
      }
      seen.add(cursor);
      cursor = parent.parentId ?? null;
    }

    if (broken || !options.parentMustBeTopLevel || row.parentId === null) continue;

    const parent = byId.get(row.parentId);
    if (parent && parent.parentId !== null) {
      errors.push({
        path: row.id,
        message: `O item "${row.label}" precisa estar diretamente sob um item de topo ("${parent.label}" também é subitem).`,
      });
    }
  }

  return errors;
}
