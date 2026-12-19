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

/**
 * Tipos de controle suportados pelo descritor de campos.
 *
 * - `quiz` (issue #49): objeto aninhado opcional de múltipla escolha
 *   (`pergunta`, `opcoes[2..4]`, `resposta_correta`, `explicacao`) — o único
 *   controle do formulário que representa um **objeto** do payload, não um
 *   escalar nem uma lista de itens.
 * - `isotype` (issue #50): objeto aninhado opcional do explorador ISOTYPE
 *   (`variant: workday | polarity | sequence`) — uma **união discriminada** do
 *   schema, com forma diferente por variante. O controle `IsotypeBuilderField`
 *   conhece as três formas e devolve sempre o objeto completo.
 */
export type StructureFieldKind =
  | 'text'
  | 'textarea'
  | 'number'
  | 'boolean'
  | 'enum'
  | 'tags'
  | 'list'
  | 'quiz'
  | 'isotype';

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
  /**
   * Limites de alternativas do campo `quiz` (guarda de **UX**; a regra do schema
   * continua sendo a do shared e é ela que bloqueia o save).
   */
  minOptions?: number;
  /** Máximo de alternativas do campo `quiz` (ex.: 4). */
  maxOptions?: number;
  /**
   * Limites da lista interna do campo `isotype` (variante `sequence` — 3 a 4
   * etapas no schema). Guarda de **UX**; a regra continua sendo a do shared.
   */
  minItems?: number;
  /** Máximo de itens da lista interna do campo `isotype`. */
  maxItems?: number;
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

/**
 * Pré-visualização do **payload** de uma coleção (issue #49).
 *
 * Diferente do corpo MDX (`StructureBodySpec.preview`, que renderiza texto), esta
 * pré-visualização mostra o documento na forma do **site**: para `trilhas`, é o
 * player como o aluno o vê. O descritor carrega só dados (rótulo/nota/`kind`) e o
 * componente é resolvido por `lib/structure-preview.ts` — que o carrega por
 * `lazy` (ADR-0006), evitando um renderizador paralelo no caminho crítico.
 */
export interface StructurePreviewSpec {
  /** Rótulo do botão que abre a pré-visualização (ex.: "Pré-visualizar trilha"). */
  label: string;
  /** Identificador do preview — chave no registro `STRUCTURE_PREVIEWS`. */
  kind: StructurePreviewKind;
  /** Aviso exibido acima da pré-visualização (somente leitura, nada é publicado). */
  note?: string;
}

/** Pré-visualizações de payload disponíveis no shell estruturado. */
export type StructurePreviewKind = 'trilha-player' | 'timeline-isotype';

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
  /** Pré-visualização do payload na forma do site (ex.: player da trilha). */
  preview?: StructurePreviewSpec;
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
 * Sub-rótulos e `id`s dos campos internos do controle `quiz` (issue #49).
 *
 * Os erros do schema chegam com o caminho completo (`etapas.0.quiz.opcoes.1`,
 * `etapas.0.quiz.explicacao`…). Sem isto o resumo mostraria três linhas idênticas
 * ("Etapa 1 — Verificação rápida") sem dizer **qual** parte do quiz falhou.
 */
const QUIZ_SUBFIELD_LABELS: Record<string, string> = {
  pergunta: 'Pergunta do quiz',
  opcoes: 'Alternativa',
  explicacao: 'Explicação do quiz',
  resposta_correta: 'Resposta correta',
};

const QUIZ_SUBFIELD_IDS: Record<string, string> = {
  pergunta: 'pergunta',
  opcoes: 'opcao',
  explicacao: 'explicacao',
  resposta_correta: 'resposta-correta',
};

/** `id`/rótulo de destino, dentro do quiz, de um caminho aninhado (`opcoes.0`…). */
function quizNestedTarget(
  nested: string[],
): { label: string; suffix: string } | null {
  const [nestedKey, nestedIndexRaw] = nested;
  const baseLabel = QUIZ_SUBFIELD_LABELS[nestedKey];
  const baseSuffix = QUIZ_SUBFIELD_IDS[nestedKey];
  if (!baseLabel || !baseSuffix) return null;

  if (nestedKey === 'opcoes' && nestedIndexRaw !== undefined) {
    const optionIndex = Number(nestedIndexRaw);
    if (!Number.isInteger(optionIndex) || optionIndex < 0) return null;
    return { label: `${baseLabel} ${optionIndex + 1}`, suffix: `${baseSuffix}-${optionIndex}` };
  }

  return { label: baseLabel, suffix: baseSuffix };
}

/**
 * Item de resumo correspondente a um caminho de erro **dentro de um item** da
 * lista (`etapas.0.titulo`, `etapas.0.quiz.opcoes.1`…).
 */
function listItemValidationItem(
  field: StructureFieldSpec,
  path: string,
  messages: string[],
  idPrefix: string,
): StructureValidationItem {
  const prefix = `${field.key}.`;
  const [indexRaw, subKey, ...nested] = path.slice(prefix.length).split('.');
  const index = Number(indexRaw);
  const subField = field.itemFields?.find((candidate) => candidate.key === subKey);
  const noun = capitalize(field.itemNoun ?? 'item');
  const label = `${noun} ${index + 1}`;

  // Objeto aninhado (quiz): o erro aponta a **parte** que falhou, não o quiz
  // inteiro — `etapas.0.quiz.opcoes.1` → "Alternativa 2".
  if (subField?.kind === 'quiz' && nested.length > 0) {
    const target = quizNestedTarget(nested);
    return {
      fieldKey: path,
      fieldId: target
        ? `${idPrefix}-${field.key}-${index}-quiz-${target.suffix}`
        : `${idPrefix}-${field.key}-${index}-quiz`,
      label: `${label} — ${target?.label ?? subField.label}`,
      message: friendlyStructureMessage(messages[0], 'text'),
    };
  }

  return {
    fieldKey: path,
    fieldId: subField
      ? `${idPrefix}-${field.key}-${index}-${subField.key}`
      : `${idPrefix}-${field.key}-${index}`,
    label: subField ? `${label} — ${subField.label}` : label,
    message: friendlyStructureMessage(messages[0], subField?.kind ?? 'text'),
  };
}

/**
 * Rótulos das partes internas do objeto ISOTYPE (`explorador_isotype`), por
 * chave do schema (issue #50). Erros do schema chegam com o caminho completo
 * (`explorador_isotype.polo_a.rotulo`, `explorador_isotype.etapas.0.nota`…);
 * sem isto o resumo mostraria só a linha do bloco inteiro, sem dizer **qual**
 * parte falhou.
 */
const ISOTYPE_SUBFIELD_LABELS: Record<string, string> = {
  titulo_explorador: 'Título do explorador',
  total_horas: 'Total de horas',
  horas_necessarias: 'Horas necessárias',
  rotulo_necessario: 'Rótulo do trabalho necessário',
  subrotulo_necessario: 'Sub-rótulo do trabalho necessário',
  rotulo_excedente: 'Rótulo do trabalho excedente',
  subrotulo_excedente: 'Sub-rótulo do trabalho excedente',
  legenda_pago: 'Legenda do trabalho pago',
  legenda_nao_pago: 'Legenda do trabalho não-pago',
  relacao: 'Relação entre os polos',
  polo_a: 'Polo A',
  polo_b: 'Polo B',
  rotulo: 'Rótulo',
  subrotulo: 'Sub-rótulo',
  quantidade: 'Quantidade',
  icone: 'Ícone',
  nota: 'Nota',
  etapas: 'Etapa',
  sintese: 'Síntese',
};

/**
 * Rótulo humano de um caminho aninhado dentro do ISOTYPE
 * (`['polo_a','rotulo']` → "Polo A — Rótulo"; `['etapas','0','nota']` →
 * "Etapa 1 — Nota").
 */
function isotypePathLabel(nested: string[]): string {
  const parts: string[] = [];
  for (let index = 0; index < nested.length; index += 1) {
    const key = nested[index];
    if (/^\d+$/.test(key)) continue;
    const label = ISOTYPE_SUBFIELD_LABELS[key] ?? key;
    if (key === 'etapas') {
      const itemIndex = Number(nested[index + 1]);
      parts.push(Number.isInteger(itemIndex) ? `Etapa ${itemIndex + 1}` : label);
      index += 1;
      continue;
    }
    parts.push(label);
  }
  return parts.join(' — ');
}

/** `id`/rótulo de destino, dentro do ISOTYPE, de um caminho aninhado. */
function isotypeNestedTarget(nested: string[]): { label: string; suffix: string } {
  return {
    label: isotypePathLabel(nested),
    suffix: nested.map((segment) => segment.replace(/_/g, '-')).join('-'),
  };
}

/**
 * Itens de resumo dos erros de um objeto ISOTYPE (não é lista): o erro do
 * **bloco** (união discriminada inválida) e cada erro **por parte**
 * (`explorador_isotype.polo_a.rotulo`…), apontando o controle certo.
 */
function isotypeValidationItems(
  field: StructureFieldSpec,
  fieldErrors: Record<string, string[]>,
  idPrefix: string,
): StructureValidationItem[] {
  const items: StructureValidationItem[] = [];
  const direct = fieldErrors[field.key];
  if (direct && direct.length > 0) {
    items.push({
      fieldKey: field.key,
      fieldId: `${idPrefix}-${field.key}`,
      label: field.label,
      message: friendlyStructureMessage(direct[0], 'text'),
    });
  }

  const prefix = `${field.key}.`;
  const subPaths = Object.keys(fieldErrors)
    .filter((path) => path.startsWith(prefix))
    .sort(comparePaths);

  for (const path of subPaths) {
    const messages = fieldErrors[path];
    if (!messages || messages.length === 0) continue;
    const nested = path.slice(prefix.length).split('.');
    const target = isotypeNestedTarget(nested);
    items.push({
      fieldKey: path,
      fieldId: `${idPrefix}-${field.key}-${target.suffix}`,
      label: target.label ? `${field.label} — ${target.label}` : field.label,
      message: friendlyStructureMessage(messages[0], 'text'),
    });
  }

  return items;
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
      if (field.kind === 'isotype') {
        items.push(...isotypeValidationItems(field, fieldErrors, idPrefix));
        continue;
      }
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
      items.push(listItemValidationItem(field, path, messages, idPrefix));
    }
  }

  return items;
}
