import { describe, expect, it } from 'vitest';
import { SITE_CONTENT_SCHEMAS, type SiteContentType } from '@estudemarxismo/shared';
import { parseMdxDocument, serializeContentEntry } from '../src/git/serializer.js';

/**
 * Achado C2 do review `docs/reviews/copyright-mia-review.md` (`t_eec2c625`).
 *
 * A garantia de que o trio de auditoria de direitos autorais (id + nome + data do
 * revisor) não chega ao portal é **estrutural**: o schema do site não declara os
 * campos e o Zod os descarta (`validateSiteContentPayload`). Nenhum teste a travava,
 * e o caminho de publish serializa `record.draft.payload` — o payload do editor.
 * Daí este arquivo: um `passthrough`/campo novo no schema, ou o serializador passando
 * a devolver o payload cru, publicaria o nome do revisor sem ninguém notar.
 */
const COPYRIGHT_AUDIT_PAYLOAD = {
  copyrightReviewed: true,
  copyrightReviewedBy: '0193a5f0-0000-7000-8000-000000000052',
  copyrightReviewedByName: 'Revisora de Direitos Autorais',
  copyrightReviewedAt: '2026-12-20T03:00:00.000Z',
} as const;

/** Grafia de qualquer variação (presente ou futura) dos campos de auditoria. */
const COPYRIGHT_KEY = /copyrightReviewed/i;

/** Tipos de conteúdo em formato MDX (frontmatter YAML). */
const TIPOS_MDX = ['textos', 'analises'] as const;
type TipoMdx = (typeof TIPOS_MDX)[number];

/** Payload mínimo VÁLIDO de cada coleção: sem isso o teste passaria por erro de validação, não por descarte. */
const PAYLOADS: Record<TipoMdx, Record<string, unknown>> = {
  textos: {
    titulo: 'O Capital — Livro I',
    resumo: 'A mercadoria, o valor e o fetichismo na crítica da economia política.',
    autor: 'Karl Marx',
    autor_slug: 'karl-marx',
    ano: 1867,
    categoria_principal: 'economia-politica',
    nivel_leitura: 'avancado',
    tempo_leitura_min: 30,
    licenca: 'CC BY-SA 4.0',
    fonte_origem: 'autoral',
    fonte_nome: 'Estude Marxismo',
    revisao_direitos_autorais: true,
  },
  analises: {
    titulo: 'A Revolução Russa e a questão camponesa',
    tipo: 'ensaio',
    resumo: 'Análise das alianças de classe entre fevereiro e outubro de 1917.',
    autor: 'Estude Marxismo',
    autor_slug: 'estude-marxismo',
    ano: 2026,
    categoria_principal: 'historia-movimentos',
    nivel_leitura: 'intermediario',
    tempo_leitura_min: 12,
    licenca: 'CC BY-SA 4.0',
    fonte_origem: 'autoral',
    fonte_nome: 'Estude Marxismo',
    revisao_direitos_autorais: true,
  },
};

/** Chaves que o schema do site declara para o tipo (o allowlist do frontmatter). */
function declaredKeys(type: SiteContentType): string[] {
  const schema = SITE_CONTENT_SCHEMAS[type] as unknown as { shape: Record<string, unknown> };
  return Object.keys(schema.shape);
}

describe('serializeContentEntry — copyrightReviewed* nunca chega ao frontmatter do site', () => {
  it.each(TIPOS_MDX)('%s: descarta id, nome e data do revisor do payload', (type) => {
    const { content, validated } = serializeContentEntry(type, {
      ...PAYLOADS[type],
      ...COPYRIGHT_AUDIT_PAYLOAD,
    });

    const publicado = parseMdxDocument(content);
    for (const key of Object.keys(COPYRIGHT_AUDIT_PAYLOAD)) {
      expect(validated).not.toHaveProperty(key);
      expect(publicado.data).not.toHaveProperty(key);
    }

    // Defesa em profundidade: nenhuma grafia do campo — nem aninhada — no arquivo publicado,
    // e o nome do revisor não vaza em nenhum valor do frontmatter.
    expect(content).not.toMatch(COPYRIGHT_KEY);
    expect(content).not.toContain(COPYRIGHT_AUDIT_PAYLOAD.copyrightReviewedByName);

    // O campo de NEGÓCIO que a auditoria acompanha continua publicado.
    expect(publicado.data.revisao_direitos_autorais).toBe(true);
  });

  it.each(TIPOS_MDX)('%s: frontmatter publicado só tem chaves declaradas pelo schema do site', (type) => {
    const declaradas = new Set(declaredKeys(type));
    const { content } = serializeContentEntry(type, {
      ...PAYLOADS[type],
      ...COPYRIGHT_AUDIT_PAYLOAD,
      campoDesconhecido: 'não pode ser publicado',
      autorEmail: 'revisora@estudemarxismo.test',
    });

    const extras = Object.keys(parseMdxDocument(content).data).filter((key) => !declaradas.has(key));
    expect(extras).toEqual([]);
  });

  it('nenhum schema de conteúdo do site declara campo copyrightReviewed*', () => {
    const declaradas = (Object.keys(SITE_CONTENT_SCHEMAS) as SiteContentType[]).flatMap(declaredKeys);
    expect(declaradas.filter((key) => COPYRIGHT_KEY.test(key))).toEqual([]);
  });
});
