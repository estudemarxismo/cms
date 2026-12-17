import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase, type CmsDatabase } from '../src/db/client.js';
import {
  revisionAuthors,
  revisionGlossaryDetails,
  revisionRelations,
  revisionTextDetails,
} from '../src/db/schema.js';

/**
 * Issue #72 (Fase 6) — testes adicionais para matar mutantes sobreviventes do
 * caminho transacional de `content-repository.ts` (`writeContentRevisionChildren`):
 * deduplicação, normalização de ano/nível/tempo de leitura e especialização 1:1.
 */

const WEBMASTER = 'webmaster@estudemarxismo.test';

function createHarness() {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });
  const app = createApp({ db, nodeEnv: 'development', devAuthEmail: WEBMASTER });

  const createDraft = async (
    targetType: string,
    slug: string,
    payload: Record<string, unknown>,
  ): Promise<Draft> => {
    const res = await app.request('/api/drafts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetType, slug, title: `Título ${slug}`, payload, bodyMdx: 'Corpo.' }),
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { draft: Draft }).draft;
  };

  return { db, close, createDraft };
}

function textoPayload(overrides: Record<string, unknown> = {}) {
  return {
    titulo: 'Texto de teste',
    resumo: 'Resumo suficientemente longo para o schema.',
    autores: [{ nome: 'Karl Marx', slug: 'karl-marx' }],
    categoria_principal: 'materialismo-historico',
    nivel_leitura: 'iniciante',
    tempo_leitura_min: 10,
    ano: 1848,
    status: 'publicado',
    licenca: 'Dominio Publico',
    fonte_nome: 'Marxists Internet Archive',
    fonte_url: 'https://www.marxists.org/portugues/marx/1848/',
    revisao_direitos_autorais: true,
    ...overrides,
  };
}

async function textDetails(db: CmsDatabase, revisionId: string) {
  return (await db.select().from(revisionTextDetails).where(eq(revisionTextDetails.revisionId, revisionId)).all())[0];
}

async function glossaryDetails(db: CmsDatabase, revisionId: string) {
  return (
    await db
      .select()
      .from(revisionGlossaryDetails)
      .where(eq(revisionGlossaryDetails.revisionId, revisionId))
      .all()
  )[0];
}

describe('#72 — content-repository: deduplicação de filhos', () => {
  it('autores duplicados (mesmo slug) geram UMA linha em revision_authors', async () => {
    const h = createHarness();
    try {
      const draft = await h.createDraft(
        'textos',
        'texto-autor-dup',
        textoPayload({
          autores: [
            { nome: 'Karl Marx', slug: 'karl-marx' },
            { nome: 'Karl Marx', slug: 'karl-marx' },
          ],
        }),
      );
      const rows = await h.db
        .select()
        .from(revisionAuthors)
        .where(eq(revisionAuthors.revisionId, draft.id))
        .all();
      expect(rows).toHaveLength(1);
    } finally {
      h.close();
    }
  });

  it('pré-requisitos duplicados geram UMA aresta em revision_relations', async () => {
    const h = createHarness();
    try {
      const draft = await h.createDraft(
        'textos',
        'texto-rel-dup',
        textoPayload({ pre_requisitos: ['alvo', 'alvo'] }),
      );
      const rows = await h.db
        .select()
        .from(revisionRelations)
        .where(eq(revisionRelations.sourceRevisionId, draft.id))
        .all();
      expect(rows.filter((r) => r.relationType === 'prerequisite')).toHaveLength(1);
    } finally {
      h.close();
    }
  });
});

describe('#72 — content-repository: normalização dos detalhes 1:1', () => {
  it('ano fora da faixa [1700,2100] cai para 1848; dentro da faixa é preservado', async () => {
    const h = createHarness();
    try {
      const fora = await h.createDraft('textos', 'texto-ano-fora', textoPayload({ ano: 1500 }));
      expect((await textDetails(h.db, fora.id))?.publicationYear).toBe(1848);

      const dentro = await h.createDraft('textos', 'texto-ano-dentro', textoPayload({ ano: 1905 }));
      expect((await textDetails(h.db, dentro.id))?.publicationYear).toBe(1905);
    } finally {
      h.close();
    }
  });

  it('nivel_leitura inválido cai para iniciante; válido é preservado', async () => {
    const h = createHarness();
    try {
      const invalido = await h.createDraft(
        'textos',
        'texto-nivel-invalido',
        textoPayload({ nivel_leitura: 'expert' }),
      );
      expect((await textDetails(h.db, invalido.id))?.readingLevel).toBe('iniciante');

      const valido = await h.createDraft(
        'textos',
        'texto-nivel-valido',
        textoPayload({ nivel_leitura: 'avancado' }),
      );
      expect((await textDetails(h.db, valido.id))?.readingLevel).toBe('avancado');
    } finally {
      h.close();
    }
  });

  it('tempo_leitura_min não-positivo cai para 10; positivo é preservado', async () => {
    const h = createHarness();
    try {
      const zero = await h.createDraft('textos', 'texto-tempo-zero', textoPayload({ tempo_leitura_min: 0 }));
      expect((await textDetails(h.db, zero.id))?.readingTimeMin).toBe(10);

      const ok = await h.createDraft('textos', 'texto-tempo-ok', textoPayload({ tempo_leitura_min: 25 }));
      expect((await textDetails(h.db, ok.id))?.readingTimeMin).toBe(25);
    } finally {
      h.close();
    }
  });

  it('destacar_na_timeline só é true quando estritamente true', async () => {
    const h = createHarness();
    try {
      const sim = await h.createDraft(
        'textos',
        'texto-destaque-sim',
        textoPayload({ destacar_na_timeline: true }),
      );
      expect((await textDetails(h.db, sim.id))?.highlightInTimeline).toBe(true);

      const nao = await h.createDraft(
        'textos',
        'texto-destaque-nao',
        textoPayload({ destacar_na_timeline: 'sim' }),
      );
      expect((await textDetails(h.db, nao.id))?.highlightInTimeline).toBe(false);
    } finally {
      h.close();
    }
  });

  it('glossário: tempo de leitura default 3, nível inválido → iniciante, definição curta a partir de resumo', async () => {
    const h = createHarness();
    try {
      const draft = await h.createDraft('glossario', 'verbete-simples', {
        termo: 'Verbete',
        resumo: 'Definição vinda do resumo do verbete.',
        categoria_principal: 'economia-politica',
        status: 'publicado',
        licenca: 'CC BY-SA 4.0',
        fonte_nome: 'Redação Estude Marxismo',
        revisao_direitos_autorais: true,
      });
      const details = await glossaryDetails(h.db, draft.id);
      expect(details?.readingTimeMin).toBe(3);
      expect(details?.readingLevel).toBe('iniciante');
      expect(details?.shortDefinition).toBe('Definição vinda do resumo do verbete.');
    } finally {
      h.close();
    }
  });

  it('glossário: nível intermediário/avançado é preservado', async () => {
    const h = createHarness();
    try {
      const base = {
        termo: 'Verbete',
        definicao_curta: 'Definição.',
        categoria_principal: 'economia-politica',
        status: 'publicado',
        licenca: 'CC BY-SA 4.0',
        fonte_nome: 'Redação Estude Marxismo',
        revisao_direitos_autorais: true,
      };
      const inter = await h.createDraft('glossario', 'verbete-inter', {
        ...base,
        nivel_leitura: 'intermediario',
      });
      expect((await glossaryDetails(h.db, inter.id))?.readingLevel).toBe('intermediario');

      const avanc = await h.createDraft('glossario', 'verbete-avanc', {
        ...base,
        nivel_leitura: 'avancado',
      });
      expect((await glossaryDetails(h.db, avanc.id))?.readingLevel).toBe('avancado');
    } finally {
      h.close();
    }
  });
});
