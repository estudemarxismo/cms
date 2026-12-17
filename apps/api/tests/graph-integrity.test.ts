import { describe, expect, it, vi } from 'vitest';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import type { SiteRepoService } from '../src/git/site-repo.js';
import {
  detectPrerequisiteCycles,
  graphRefsFromPayload,
  validateGraphIntegrity,
  type GraphNodeInput,
} from '../src/services/graph-integrity.js';

/**
 * Etapa 0.8 (Issue #43) — Validação referencial do Grafo de Conhecimento.
 *
 * Cobre o validador puro e o gate de publicação:
 *  (a) referência inexistente → publish 409 GRAPH_INTEGRITY + erro listado;
 *  (b) ciclo de pré-requisito (A↔B) → 409;
 *  (c) `conceitos_chave` apontando para não-glossário → 409;
 *  (d) conteúdo válido → publish segue o fluxo normal (200);
 *  (e) auto-referência A→A → ciclo detectado;
 *  + endpoint `POST /api/drafts/:id/validate-graph` devolve o mesmo payload.
 */

const WEBMASTER = 'webmaster@estudemarxismo.test';

function createHarness() {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });

  const commitAndPushBranch = vi.fn().mockResolvedValue({ commitSha: 'b'.repeat(40) });
  const siteRepo = {
    baseBranch: 'main',
    commitAndPushBranch,
  } as unknown as SiteRepoService;

  const createPullRequest = vi.fn().mockResolvedValue({
    number: 900,
    url: 'https://github.com/estudemarxismo/site/pull/900',
    state: 'open',
  });
  const githubClient = {
    getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
    createPullRequest,
    getPullRequest: vi.fn(),
  } as unknown as GitHubPublisherClient;

  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token.toLowerCase()}` }),
    siteRepo,
    githubClient,
  });

  const req = async (
    path: string,
    email: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<Response> =>
    await app.request(path, {
      method: init.method ?? 'GET',
      headers: {
        'Cf-Access-Jwt-Assertion': email,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });

  const createDraft = async (
    targetType: string,
    slug: string,
    title: string,
    payload: Record<string, unknown> = {},
    bodyMdx = 'Corpo.',
  ): Promise<Draft> => {
    const res = await req('/api/drafts', WEBMASTER, {
      method: 'POST',
      body: { targetType, slug, title, payload, bodyMdx },
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { draft: Draft }).draft;
  };

  const submitForReview = async (draftId: string) => {
    const res = await req(`/api/drafts/${draftId}/status`, WEBMASTER, {
      method: 'POST',
      body: { status: 'in_review' },
    });
    expect(res.status).toBe(200);
  };

  const baseTextPayload = (extra: Record<string, unknown> = {}) => ({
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
    ...extra,
  });

  return { close, req, createDraft, submitForReview, baseTextPayload, commitAndPushBranch };
}

describe('Issue #43 — validador puro do Grafo de Conhecimento', () => {
  it('detecta ciclo e auto-referência com DFS de 3 cores', () => {
    expect(
      detectPrerequisiteCycles([
        { source: 'a', target: 'b', type: 'pre_requisito' },
        { source: 'b', target: 'a', type: 'pre_requisito' },
      ]),
    ).toEqual([['a', 'b', 'a']]);

    // Auto-referência A→A
    expect(detectPrerequisiteCycles([{ source: 'a', target: 'a', type: 'pre_requisito' }])).toEqual(
      [['a', 'a']],
    );

    // Sem ciclo → vazio
    expect(
      detectPrerequisiteCycles([
        { source: 'a', target: 'b', type: 'pre_requisito' },
        { source: 'b', target: 'c', type: 'pre_requisito' },
      ]),
    ).toEqual([]);
  });

  it('extrai referências do payload (inclui etapas[].ref)', () => {
    const refs = graphRefsFromPayload({
      pre_requisitos: ['a', ' b ', ''],
      proximo_topico: 'c',
      conceitos_chave: ['d'],
      relacionados: ['e'],
      etapas: [{ ref: 'f' }, { ref: '  ' }, { ordem: 1 }],
    });
    expect(refs).toEqual({
      preRequisitos: ['a', 'b'],
      proximoTopico: 'c',
      conceitosChave: ['d'],
      relacionados: ['e'],
      etapas: ['f'],
    });
  });

  it('reporta referência quebrada, conceito não-glossário, duplicado e ciclo', () => {
    const catalog: GraphNodeInput[] = [
      { slug: 'glossario-bom', type: 'glossario', refs: emptyRefs() },
      { slug: 'texto-bom', type: 'textos', refs: emptyRefs() },
      { slug: 'dup', type: 'textos', refs: emptyRefs() },
      { slug: 'dup', type: 'glossario', refs: emptyRefs() },
    ];
    const report = validateGraphIntegrity(catalog, {
      slug: 'em-edicao',
      type: 'textos',
      refs: {
        preRequisitos: ['nao-existe', 'em-edicao'],
        proximoTopico: null,
        conceitosChave: ['texto-bom'],
        relacionados: [],
        etapas: [],
      },
    });

    expect(report.ok).toBe(false);
    expect(report.errors.map((e) => e.code)).toContain('BROKEN_REFERENCE');
    expect(report.errors.map((e) => e.code)).toContain('NON_GLOSSARY_KEY_CONCEPT');
    expect(report.errors.map((e) => e.code)).toContain('DUPLICATE_SLUG');
    expect(report.errors.map((e) => e.code)).toContain('PREREQUISITE_CYCLE');
    expect(report.duplicateSlugs).toEqual(['dup']);
  });

  it('aceita grafo válido (conceito-chave aponta para glossário)', () => {
    const report = validateGraphIntegrity(
      [{ slug: 'mais-valia', type: 'glossario', refs: emptyRefs() }],
      { slug: 'o-capital', type: 'textos', refs: { ...emptyRefs(), conceitosChave: ['mais-valia'] } },
    );
    expect(report.ok).toBe(true);
    expect(report.errors).toEqual([]);
  });
});

function emptyRefs() {
  return {
    preRequisitos: [],
    proximoTopico: null,
    conceitosChave: [],
    relacionados: [],
    etapas: [],
  };
}

describe('Issue #43 — gate do Grafo de Conhecimento no publish', () => {
  it('(a) referência inexistente → publish 409 GRAPH_INTEGRITY com o erro listado', async () => {
    const h = createHarness();
    try {
      const draft = await h.createDraft(
        'textos',
        'texto-com-broken',
        'Texto com broken',
        h.baseTextPayload({ pre_requisitos: ['nao-existe-mesmo'] }),
      );
      await h.submitForReview(draft.id);

      const res = await h.req(`/api/drafts/${draft.id}/publish`, WEBMASTER, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(409);
      const body = (await res.json()) as {
        error: string;
        errors: { code: string; field: string; slug: string }[];
      };
      expect(body.error).toBe('GRAPH_INTEGRITY');
      expect(body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: 'BROKEN_REFERENCE',
            field: 'pre_requisitos',
            slug: 'nao-existe-mesmo',
          }),
        ]),
      );
      // Nada foi empurrado ao Git.
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });

  it('(b) ciclo de pré-requisito entre rascunhos → publish 409', async () => {
    const h = createHarness();
    try {
      const a = await h.createDraft(
        'textos',
        'texto-a',
        'Texto A',
        h.baseTextPayload({ pre_requisitos: ['texto-b'] }),
      );
      await h.createDraft(
        'textos',
        'texto-b',
        'Texto B',
        h.baseTextPayload({ pre_requisitos: ['texto-a'] }),
      );
      await h.submitForReview(a.id);

      const res = await h.req(`/api/drafts/${a.id}/publish`, WEBMASTER, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(409);
      const body = (await res.json()) as {
        error: string;
        errors: { code: string; field: string }[];
      };
      expect(body.error).toBe('GRAPH_INTEGRITY');
      expect(body.errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: 'PREREQUISITE_CYCLE' })]),
      );
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });

  it('(c) conceitos_chave apontando para não-glossário → publish 409', async () => {
    const h = createHarness();
    try {
      await h.createDraft('textos', 'texto-alvo', 'Texto alvo', h.baseTextPayload());
      const comConceito = await h.createDraft(
        'textos',
        'texto-com-conceito',
        'Texto com conceito',
        h.baseTextPayload({ conceitos_chave: ['texto-alvo'] }),
      );
      await h.submitForReview(comConceito.id);

      const res = await h.req(`/api/drafts/${comConceito.id}/publish`, WEBMASTER, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(409);
      const body = (await res.json()) as {
        error: string;
        errors: { code: string; field: string; slug: string }[];
      };
      expect(body.error).toBe('GRAPH_INTEGRITY');
      expect(body.errors).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            code: 'NON_GLOSSARY_KEY_CONCEPT',
            field: 'conceitos_chave',
            slug: 'texto-alvo',
          }),
        ]),
      );
    } finally {
      h.close();
    }
  });

  it('(e) auto-referência A→A → publish 409 com ciclo detectado', async () => {
    const h = createHarness();
    try {
      const self = await h.createDraft(
        'textos',
        'texto-self',
        'Texto self',
        h.baseTextPayload({ pre_requisitos: ['texto-self'] }),
      );
      await h.submitForReview(self.id);

      const res = await h.req(`/api/drafts/${self.id}/publish`, WEBMASTER, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(409);
      const body = (await res.json()) as { error: string; errors: { code: string }[] };
      expect(body.error).toBe('GRAPH_INTEGRITY');
      expect(body.errors).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: 'PREREQUISITE_CYCLE' })]),
      );

      // O endpoint de validação do editor devolve o mesmo relatório sem publicar.
      const validateRes = await h.req(`/api/drafts/${self.id}/validate-graph`, WEBMASTER, {
        method: 'POST',
      });
      expect(validateRes.status).toBe(200);
      const report = (await validateRes.json()) as {
        ok: boolean;
        prerequisiteCycles: string[][];
      };
      expect(report.ok).toBe(false);
      expect(report.prerequisiteCycles).toEqual([['texto-self', 'texto-self']]);
    } finally {
      h.close();
    }
  });

  it('(d) conteúdo válido segue o fluxo normal de publicação (200)', async () => {
    const h = createHarness();
    try {
      // Glossário referenciado como conceito-chave por um texto válido + pré-requisito existente.
      await h.createDraft('glossario', 'mais-valia', 'Mais-valia', {
        termo: 'Mais-valia',
        definicao_curta: 'Valor excedente apropriado pelo capital.',
        categoria_principal: 'economia-politica',
        status: 'publicado',
        licenca: 'CC BY-SA 4.0',
        fonte_nome: 'Redação Estude Marxismo',
        revisao_direitos_autorais: true,
      });
      const valido = await h.createDraft(
        'textos',
        'texto-valido',
        'Texto válido',
        h.baseTextPayload({
          conceitos_chave: ['mais-valia'],
          pre_requisitos: ['mais-valia'],
        }),
      );
      await h.submitForReview(valido.id);

      const res = await h.req(`/api/drafts/${valido.id}/publish`, WEBMASTER, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { published: boolean; branchName: string };
      expect(body.published).toBe(true);
      expect(body.branchName).toBe('editorial/textos-texto-valido');
      expect(h.commitAndPushBranch).toHaveBeenCalledOnce();
    } finally {
      h.close();
    }
  });

  it('valida sem publicar e reporta grafo OK para conteúdo sem referências', async () => {
    const h = createHarness();
    try {
      const draft = await h.createDraft('glossario', 'termo-simples', 'Termo simples', {
        termo: 'Termo simples',
        definicao_curta: 'Definição.',
        categoria_principal: 'economia-politica',
        status: 'publicado',
        licenca: 'CC BY-SA 4.0',
        fonte_nome: 'Redação Estude Marxismo',
        revisao_direitos_autorais: true,
      });

      const res = await h.req(`/api/drafts/${draft.id}/validate-graph`, WEBMASTER, {
        method: 'POST',
      });
      expect(res.status).toBe(200);
      const report = (await res.json()) as { ok: boolean; errors: unknown[] };
      expect(report.ok).toBe(true);
      expect(report.errors).toEqual([]);
    } finally {
      h.close();
    }
  });
});
