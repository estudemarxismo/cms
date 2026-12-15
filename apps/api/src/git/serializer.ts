import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  SITE_CONTENT_FORMAT,
  validateSiteContentPayload,
  type SiteContentType,
} from '@estudemarxismo/shared';

export interface ParsedMdxDocument {
  data: Record<string, unknown>;
  body: string;
}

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

export class ContentValidationError extends Error {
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
