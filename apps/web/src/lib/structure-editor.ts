/**
 * Modelo e utilitários dos **editores estruturais (JSON)** do CMS.
 *
 * Por que descritor + schema (e não introspecção do Zod): o `StructureEditor`
 * renderiza a partir de um *descritor de campos* (`StructureSpec`) — rótulos,
 * tipo de controle, ordem e agrupamento são decisão de UX — enquanto a
 * **validação continua sendo o schema Zod do `@estudemarxismo/shared`**
 * (`validateSiteContentPayload`), a mesma fonte de verdade do backend e do
 * site. Ler `_zod.def` para montar o formulário acoplaria a UI aos internals do
 * Zod 4 (frágil entre minors) e impediria rótulos/ordens intencionais.
 *
 * Regra de ouro: campos do payload que **não** estão no descritor são
 * preservados intactos (o editor só faz spread/mescla), nunca removidos.
 */

/** Tipos de controle suportados pelo descritor de campos. */
export type StructureFieldKind = 'text' | 'textarea' | 'number' | 'boolean' | 'enum' | 'tags' | 'list';

/** Opção de um campo `enum` (select acessível). */
export interface StructureFieldOption {
  /** Valor serializado no payload. */
  value: string;
  /** Rótulo humano exibido no select. */
  label: string;
}

/**
 * Descritor de um campo do objeto JSON editado.
 *
 * `kind: 'list'` representa a lista de itens tipados (ex.: `etapas` de uma
 * trilha), com controles de adicionar/remover/reordenar em `StructureEditor`.
 */
export interface StructureFieldSpec {
  /** Chave no objeto JSON. */
  key: string;
  /** Rótulo humano (nunca expor a chave crua do schema). */
  label: string;
  /** Tipo de controle a renderizar. */
  kind: StructureFieldKind;
  /** Marca o campo com `*` e mensagem amigável de obrigatório. */
  required?: boolean;
  /** Texto de ajuda abaixo do rótulo. */
  hint?: string;
  /** Placeholder do input (quando aplicável). */
  placeholder?: string;
  /** Opções do `enum`. */
  options?: StructureFieldOption[];
  /** Campos de cada item — obrigatório quando `kind: 'list'`. */
  itemFields?: StructureFieldSpec[];
  /** Chave usada no título/legenda de cada item da lista (padrão: só "Item N"). */
  itemTitleKey?: string;
  /** Singular do item (ex.: "etapa") usado nos rótulos acessíveis. */
  itemNoun?: string;
  /** Rótulo do botão de adicionar item. */
  addLabel?: string;
  /** Mensagem de lista vazia. */
  emptyMessage?: string;
  /** Chaves de item que recebem o número da posição (1-based) ao adicionar. */
  ordinalKeys?: string[];
  /** Limites do input `number`. */
  min?: number;
  /** Limite superior do input `number`. */
  max?: number;
}

/**
 * Descritor do **corpo MDX** do documento (issue #48).
 *
 * Nem todo conteúdo estruturado cabe no payload JSON: `glossario` é formato `mdx`
 * no site (`SITE_CONTENT_FORMAT`) e o *desenvolvimento* do verbete é o corpo do
 * arquivo, não um campo do frontmatter. O shell de rascunho edita esse corpo
 * separadamente (`draft.bodyMdx`) e o descritor diz como apresentá-lo.
 */
export interface StructureBodySpec {
  /** Rótulo humano do campo de corpo (ex.: "Desenvolvimento do verbete"). */
  label: string;
  /** Texto de ajuda abaixo do rótulo. */
  hint?: string;
  /** Placeholder do textarea (exemplos de sintaxe MDX são bem-vindos). */
  placeholder?: string;
  /** Torna o corpo obrigatório para salvar/enviar (regra de UX, não do schema). */
  required?: boolean;
  /** Mensagem de erro quando obrigatório e vazio. */
  requiredMessage?: string;
  /** Altura do textarea em linhas (padrão: 14). */
  rows?: number;
  /** Rótulo do botão que abre a pré-visualização renderizada. */
  previewLabel?: string;
  /**
   * Chaves do payload usadas para montar a pré-visualização (`MdxPreview`).
   * Ausente = o conteúdo não oferece pré-visualização.
   */
  preview?: {
    summaryKey?: string;
    authorKey?: string;
    categoryKey?: string;
    levelKey?: string;
    readingTimeKey?: string;
  };
}

/** Descritor completo de um formulário estruturado. */
export interface StructureSpec {
  /**
   * Nome humano da coleção (ex.: "Glossário", "Trilhas & Quizzes"), usado no
   * *breadcrumb* do shell — nunca a chave crua do `targetType`.
   */
  label: string;
  /**
   * Chave do payload que carrega o título exibido do documento (`titulo` para
   * trilhas, `termo` para o glossário). Alimenta o título do rascunho, o
   * *breadcrumb* e o autocompletar do slug.
   */
  titleKey: string;
  /** Nome acessível do grupo de campos (padrão: `Campos de <label>`). */
  ariaLabel?: string;
  /** Corpo MDX do documento, quando a coleção tiver corpo (glossário). */
  body?: StructureBodySpec;
  /** Campos, na ordem de renderização. */
  fields: StructureFieldSpec[];
}

/** Resultado de validação compatível com `validateSiteContentPayload` do shared. */
export type StructureValidation =
  | { success: true }
  | { success: false; fieldErrors: Record<string, string[]> };

/** Item de resumo de validação (mesmo formato consumido por `ValidationSummary`). */
export interface StructureValidationItem {
  /** Caminho do campo no payload (`etapas.0.titulo`). */
  fieldKey: string;
  /** `id` do controle no DOM, para o link "ir para o campo". */
  fieldId: string;
  /** Rótulo humano do campo. */
  label: string;
  /** Primeira mensagem amigável do campo. */
  message: string;
}

/** Normaliza um valor desconhecido em objeto plano (objetos/arrays não contam). */
export function asStructureRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Normaliza um valor desconhecido em lista de itens (objetos planos). */
export function asStructureItems(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map((item) => asStructureRecord(item)) : [];
}

/** Normaliza um valor desconhecido em lista de strings não vazias. */
export function asStructureStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((item) => String(item).trim()).filter((item) => item.length > 0)
    : [];
}

const REQUIRED_PATTERNS = [
  /expected \w+, received undefined/i,
  /expected \w+, received null/i,
  /expected \w+, received NaN/i,
  /too small/i,
  /at least/i,
  /obrigat[óo]ri/i,
  /\brequired\b/i,
];

/**
 * Traduz a mensagem crua do Zod para texto amigável em PT-BR.
 *
 * As strings do schema do shared são contrato (não devem ser editadas — ver
 * AGENTS.md § 4); o mapeamento é feito aqui, na camada de UI.
 */
export function friendlyStructureMessage(raw: string, kind: StructureFieldKind): string {
  const message = raw.trim();
  if (REQUIRED_PATTERNS.some((pattern) => pattern.test(message))) {
    return 'Preencha este campo.';
  }
  if (/invalid option/i.test(message)) return 'Selecione uma opção válida.';
  if (/invalid url|expected url/i.test(message)) return 'Informe uma URL válida (ex.: https://…).';
  if (/invalid email/i.test(message)) return 'Informe um e-mail válido.';
  if (/invalid input|invalid type/i.test(message)) {
    return kind === 'number' ? 'Informe um número válido.' : 'Valor inválido para este campo.';
  }
  return message.replace(/\s+/g, ' ');
}

function capitalize(word: string): string {
  return word.length > 0 ? `${word[0].toUpperCase()}${word.slice(1)}` : word;
}

function comparePaths(a: string, b: string): number {
  const [aIndex, aRest = ''] = a.split('.');
  const [bIndex, bRest = ''] = b.split('.');
  const aNum = Number(aIndex);
  const bNum = Number(bIndex);
  if (Number.isFinite(aNum) && Number.isFinite(bNum) && aNum !== bNum) return aNum - bNum;
  return aRest.localeCompare(bRest, 'pt-BR');
}

/**
 * Mensagens de erro de um campo escalar, incluindo os erros **por item** das
 * listas de valores (ex.: `relacionados.0` — um slug inválido numa tag).
 *
 * Sem isso o erro de um item de `tags` não aparecia nem no resumo de validação
 * nem ao lado do campo: o save era bloqueado sem nenhuma pista de onde estava o
 * problema (issue #48).
 */
export function fieldMessages(
  fieldErrors: Record<string, string[]>,
  fieldKey: string,
): string[] {
  const direct = fieldErrors[fieldKey];
  if (direct && direct.length > 0) return direct;

  const prefix = `${fieldKey}.`;
  return Object.keys(fieldErrors)
    .filter((path) => path.startsWith(prefix))
    .sort(comparePaths)
    .flatMap((path) => fieldErrors[path] ?? []);
}

/**
 * Converte os `fieldErrors` (caminho → mensagens) em itens de resumo
 * navegáveis, na ordem do descritor (e, nas listas, na ordem dos itens).
 *
 * @param spec descritor do formulário
 * @param fieldErrors erros por caminho, como devolvidos por `validateSiteContentPayload`
 * @param idPrefix prefixo de `id` usado pelos controles (`<idPrefix>-<key>`)
 */
export function structureValidationItems(
  spec: StructureSpec,
  fieldErrors: Record<string, string[]>,
  idPrefix: string,
): StructureValidationItem[] {
  const items: StructureValidationItem[] = [];

  for (const field of spec.fields) {
    if (field.kind !== 'list') {
      const fieldMessagesForField = fieldMessages(fieldErrors, field.key);
      if (fieldMessagesForField.length > 0) {
        items.push({
          fieldKey: field.key,
          fieldId: `${idPrefix}-${field.key}`,
          label: field.label,
          message: friendlyStructureMessage(fieldMessagesForField[0], field.kind),
        });
      }
      continue;
    }

    const listMessages = fieldErrors[field.key];
    if (listMessages && listMessages.length > 0) {
      items.push({
        fieldKey: field.key,
        fieldId: `${idPrefix}-${field.key}`,
        label: field.label,
        message: friendlyStructureMessage(listMessages[0], 'list'),
      });
    }

    const prefix = `${field.key}.`;
    const itemPaths = Object.keys(fieldErrors)
      .filter((path) => path.startsWith(prefix))
      .sort(comparePaths);

    for (const path of itemPaths) {
      const messages = fieldErrors[path];
      if (!messages || messages.length === 0) continue;
      const [indexRaw, subKey] = path.slice(prefix.length).split('.');
      const index = Number(indexRaw);
      const subField = field.itemFields?.find((candidate) => candidate.key === subKey);
      const noun = capitalize(field.itemNoun ?? 'item');
      items.push({
        fieldKey: path,
        fieldId: subField
          ? `${idPrefix}-${field.key}-${index}-${subField.key}`
          : `${idPrefix}-${field.key}-${index}`,
        label: subField ? `${noun} ${index + 1} — ${subField.label}` : `${noun} ${index + 1}`,
        message: friendlyStructureMessage(messages[0], subField?.kind ?? 'text'),
      });
    }
  }

  return items;
}
