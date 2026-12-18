import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  SITE_CONTENT_FORMAT,
  SITE_CONTENT_SCHEMAS,
  validateSiteContentPayload,
  type SiteContentType,
} from '@estudemarxismo/shared';

/** Documento MDX já separado em frontmatter (`data`) e corpo (`body`). */
export interface ParsedMdxDocument {
  /** Frontmatter YAML parseado. */
  data: Record<string, unknown>;
  /** Corpo MDX (sem o bloco de frontmatter). */
  body: string;
}

/**
 * Separa um MDX em frontmatter YAML + corpo.
 *
 * @param raw Conteúdo MDX cru (`---\n…\n---\ncorpo`).
 * @returns `{ data, body }` com o frontmatter parseado.
 * @throws Error quando não há bloco de frontmatter válido ou ele não é um objeto.
 */
export function parseMdxDocument(raw: string): ParsedMdxDocument {
  const normalized = raw.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    throw new Error('Documento MDX sem bloco de frontmatter YAML válido (--- ... ---).');
  }

  const parsed = parseYaml(match[1]);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Frontmatter YAML deve ser um objeto chave-valor.');
  }

  return {
    data: parsed as Record<string, unknown>,
    body: match[2].replace(/^\n+/, ''),
  };
}

/** Erro de validação Zod do conteúdo, com erros por campo prontos para a UI. */
export class ContentValidationError extends Error {
  /** Erros por campo (nome cru do schema → lista de mensagens). */
  readonly fieldErrors: Record<string, string[]>;

  constructor(fieldErrors: Record<string, string[]>) {
    super('Falha na validação Zod do conteúdo.');
    this.name = 'ContentValidationError';
    this.fieldErrors = fieldErrors;
  }
}

function stripUndefined(obj: Record<string, unknown>): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

/**
 * Status de ciclo de vida do SITE gravado no frontmatter/JSON dos arquivos publicados.
 *
 * **Distinto do status EDITORIAL do CMS** (`content_revisions.workflow_status`:
 * `draft`/`in_review`/`pr_open`/`published`). Aquele descreve a etapa do fluxo
 * editorial interno; **este** diz ao build do Astro se a página gera rota — o
 * `content-store.ts` do site filtra `entry.data.status === 'publicado'` e ignora
 * o resto (`rascunho`/`arquivado`/`excluido`). Um rascunho aprovado é, por
 * definição, conteúdo publicado no site → no publish o frontmatter recebe SEMPRE
 * este valor (ver `applySiteLifecycleStatus`).
 */
export const SITE_PUBLISHED_STATUS = 'publicado' as const;

/**
 * Tipos de coleção cujo schema do site **declara** o campo de ciclo de vida `status`.
 *
 * Derivado do próprio `SITE_CONTENT_SCHEMAS` (não de uma lista mantida à mão) para
 * que uma coleção futura sem `status` jamais receba o campo por engano.
 */
const TIPOS_COM_STATUS: ReadonlySet<SiteContentType> = new Set(
  (Object.keys(SITE_CONTENT_SCHEMAS) as SiteContentType[]).filter((type) => {
    const schema = SITE_CONTENT_SCHEMAS[type] as { shape?: Record<string, unknown> };
    return schema.shape !== undefined && 'status' in schema.shape;
  }),
);

/**
 * Força o status de ciclo de vida do site (`publicado`) no payload a serializar.
 *
 * Deve ser chamado no **publish**, antes de `serializeContentEntry`. Sem isso o payload
 * do rascunho — que carrega um `status` cru (tipicamente `rascunho`, o valor do editor) —
 * é serializado verbatim e a página **some do portal**: o `content-store` do site só
 * gera rota para `status: 'publicado'`.
 *
 * Não muta o payload original (devolve cópia rasa quando altera) e **não adiciona** o
 * campo quando o schema do tipo não o declara (coleções só-dados futuras).
 *
 * @param type Tipo de conteúdo do site.
 * @param payload Payload bruto vindo do rascunho do CMS.
 * @returns Payload com `status: 'publicado'` quando aplicável; inalterado caso contrário.
 */
export function applySiteLifecycleStatus(
  type: SiteContentType,
  payload: Record<string, unknown>,
): Record<string, unknown> {
  if (!TIPOS_COM_STATUS.has(type)) return payload;
  if (payload.status === SITE_PUBLISHED_STATUS) return payload;
  return { ...payload, status: SITE_PUBLISHED_STATUS };
}

/**
 * Valida contra os schemas do `site` (`packages/shared`) e serializa o conteúdo
 * no formato da coleção: frontmatter YAML + corpo MDX, ou JSON puro.
 *
 * @param type Tipo de conteúdo do site (define o schema e o formato).
 * @param payload Payload bruto vindo do CMS.
 * @param bodyMdx Corpo MDX (para os tipos em formato `mdx`).
 * @returns `{ content, validated, format }` — texto pronto para o arquivo do site.
 * @throws ContentValidationError quando o payload não passa na validação Zod.
 */
export function serializeContentEntry(
  type: SiteContentType,
  payload: unknown,
  bodyMdx = '',
): { content: string; validated: Record<string, unknown>; format: 'mdx' | 'json' } {
  const validation = validateSiteContentPayload(type, payload);
  if (!validation.success) {
    throw new ContentValidationError(validation.fieldErrors);
  }

  const cleaned = stripUndefined(validation.data);
  const format = SITE_CONTENT_FORMAT[type];

  if (format === 'json') {
    return {
      format,
      validated: cleaned,
      content: `${JSON.stringify(cleaned, null, 2)}\n`,
    };
  }

  const frontmatter = stringifyYaml(cleaned, {
    lineWidth: 0,
    singleQuote: true,
  }).trimEnd();

  const normalizedBody = bodyMdx.replace(/\r\n/g, '\n').trim();
  const content = normalizedBody
    ? `---\n${frontmatter}\n---\n\n${normalizedBody}\n`
    : `---\n${frontmatter}\n---\n`;

  return {
    format,
    validated: cleaned,
    content,
  };
}
