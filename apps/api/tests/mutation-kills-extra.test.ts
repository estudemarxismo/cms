import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase, type CmsDatabase } from '../src/db/client.js';
import { auditLogs, revisionContributors, revisionRelations } from '../src/db/schema.js';
import { loadGraphCatalog, validateDraftRecordGraphIntegrity } from '../src/services/graph-integrity.js';
import { AstroCheckError as AstroCheckErrorClass, type SiteRepoService } from '../src/git/site-repo.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import type { AlertSink } from '../src/observability/alert.js';

/**
 * Issue #72 (Fase 6) — 2ª rodada de testes para matar sobreviventes: efeitos
 * colaterais auditáveis/alertas do `publish`, catálogo do grafo via SQLite e
 * normalização/arestas do caminho transacional de `content-repository`.
 */

const WEBMASTER = 'webmaster@estudemarxismo.test';

function createHarness(opts: {
  siteRepo?: SiteRepoService;
  githubClient?: GitHubPublisherClient;
  alertSink?: AlertSink;
} = {}) {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });
  const app = createApp({
    db,
    nodeEnv: 'development',
    devAuthEmail: WEBMASTER,
    siteRepo: opts.siteRepo,
    githubClient: opts.githubClient,
    alertSink: opts.alertSink,
  });

  const req = (path: string, init: { method?: string; body?: unknown } = {}) =>
    app.request(path, {
      method: init.method ?? 'GET',
      headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });

  const createDraft = async (
    targetType: string,
    slug: string,
    payload: Record<string, unknown> = {},
  ): Promise<Draft> => {
    const res = await req('/api/drafts', {
      method: 'POST',
      body: { targetType, slug, title: `Título ${slug}`, payload, bodyMdx: 'Corpo.' },
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { draft: Draft }).draft;
  };

  return { db, close, req, createDraft };
}

const glossarioPayload = (overrides: Record<string, unknown> = {}) => ({
  termo: 'Mais-valia',
  definicao_curta: 'Valor excedente apropriado pelo capital.',
  categoria_principal: 'economia-politica',
  status: 'publicado',
  licenca: 'CC BY-SA 4.0',
  fonte_nome: 'Redação Estude Marxismo',
  revisao_direitos_autorais: true,
  ...overrides,
});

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

function fakeSiteRepo(overrides: Partial<Record<string, unknown>> = {}) {
  const commitAndPushBranch = vi.fn(async (o: { branchName: string }) => ({
    commitSha: 'f'.repeat(40),
    branchName: o.branchName,
  }));
  const deleteRemoteBranch = vi.fn(async () => true);
  return {
    service: { baseBranch: 'main', commitAndPushBranch, deleteRemoteBranch, ...overrides } as unknown as SiteRepoService,
    commitAndPushBranch,
    deleteRemoteBranch,
  };
}

function fakeGithub() {
  return {
    getInstallationToken: vi.fn(async () => 't'),
    createPullRequest: vi.fn(async () => ({
      number: 321,
      url: 'https://github.com/estudemarxismo/site/pull/321',
      state: 'open',
    })),
    getPullRequest: vi.fn(async () => ({
      number: 321,
      url: 'https://github.com/estudemarxismo/site/pull/321',
      state: 'open',
      merged: false,
    })),
  } as unknown as GitHubPublisherClient;
}

describe('#72 — publish: alertas e auditoria', () => {
  it('publisher ausente dispara alerta PUBLISHER_NOT_CONFIGURED (com código e evento)', async () => {
    const notify = vi.fn(async () => {});
    const alert = { enabled: true, notify } as unknown as AlertSink;
    const h = createHarness({ alertSink: alert });
    try {
      const draft = await h.createDraft('glossario', 'alerta-sem-motor', glossarioPayload());
      await h.req(`/api/drafts/${draft.id}/status`, { method: 'POST', body: { status: 'in_review' } });
      const res = await h.req(`/api/drafts/${draft.id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(503);
      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'publish.publisher_not_configured',
          code: 'PUBLISHER_NOT_CONFIGURED',
          level: 'error',
          entityId: draft.id,
        }),
      );
    } finally {
      h.close();
    }
  });

  it('falha do astro check grava auditoria com metadados e dispara alerta', async () => {
    const notify = vi.fn(async () => {});
    const alert = { enabled: true, notify } as unknown as AlertSink;
    const site = fakeSiteRepo({
      commitAndPushBranch: vi.fn(async () => {
        throw new AstroCheckErrorClass('erro no astro check', 120_000);
      }),
    });
    const h = createHarness({ siteRepo: site.service, githubClient: fakeGithub(), alertSink: alert });
    try {
      const draft = await h.createDraft('glossario', 'alerta-astro', glossarioPayload());
      await h.req(`/api/drafts/${draft.id}/status`, { method: 'POST', body: { status: 'in_review' } });
      const res = await h.req(`/api/drafts/${draft.id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(422);

      const audits = await h.db.select().from(auditLogs).all();
      const checkAudit = audits.find((a) => a.action === 'draft.astro_check_failed');
      expect(checkAudit?.entityType).toBe('draft');
      expect(checkAudit?.metadataJson).toContain('editorial/glossario-alerta-astro');
      expect(notify).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'ASTRO_CHECK_FAILED', entityId: draft.id }),
      );
    } finally {
      h.close();
    }
  });

  it('publicação bem-sucedida grava auditoria draft.pr_opened com metadados do PR', async () => {
    const site = fakeSiteRepo();
    const h = createHarness({ siteRepo: site.service, githubClient: fakeGithub() });
    try {
      const draft = await h.createDraft('glossario', 'audit-pr-opened', glossarioPayload());
      await h.req(`/api/drafts/${draft.id}/status`, { method: 'POST', body: { status: 'in_review' } });
      const res = await h.req(`/api/drafts/${draft.id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });
      expect(res.status).toBe(200);

      const audits = await h.db.select().from(auditLogs).all();
      const opened = audits.find((a) => a.action === 'draft.pr_opened');
      expect(opened?.entityType).toBe('draft');
      expect(opened?.entityId).toBe(draft.id);
      expect(opened?.metadataJson).toContain('"prNumber":321');
    } finally {
      h.close();
    }
  });
});

describe('#72 — sync-pr: auditoria do merge', () => {
  it('merge grava auditoria draft.pr_merged e evento published', async () => {
    const github = {
      getInstallationToken: vi.fn(async () => 't'),
      createPullRequest: vi.fn(async () => ({ number: 321, url: 'https://x/321', state: 'open' })),
      getPullRequest: vi.fn(async () => ({ number: 321, url: 'https://x/321', state: 'closed', merged: true })),
    } as unknown as GitHubPublisherClient;
    const site = fakeSiteRepo();
    const h = createHarness({ siteRepo: site.service, githubClient: github });
    try {
      const draft = await h.createDraft('glossario', 'audit-pr-merged', glossarioPayload());
      await h.req(`/api/drafts/${draft.id}/status`, { method: 'POST', body: { status: 'in_review' } });
      await h.req(`/api/drafts/${draft.id}/publish`, {
        method: 'POST',
        body: { expectedVersion: 1 },
      });

      const res = await h.req(`/api/drafts/${draft.id}/sync-pr`, { method: 'POST' });
      expect(res.status).toBe(200);

      const audits = await h.db.select().from(auditLogs).all();
      const merged = audits.find((a) => a.action === 'draft.pr_merged');
      expect(merged?.entityType).toBe('draft');
      expect(merged?.metadataJson).toContain('"prNumber":321');
    } finally {
      h.close();
    }
  });

  it('sync-pr em item não-editorial (página) → 404 PR_NOT_FOUND', async () => {
    const h = createHarness({ githubClient: fakeGithub() });
    try {
      const pageRes = await h.req('/api/pages', {
        method: 'POST',
        body: {
          slug: 'apoie-estado',
          routePath: '/apoie-estado/',
          pageTemplateCode: 'support-campaign',
          title: 'Apoie o Estude Marxismo',
          subtitle: 'Projeto livre.',
        },
      });
      expect(pageRes.status).toBe(201);
      const page = ((await pageRes.json()) as { page: { id: string } }).page;

      const res = await h.req(`/api/drafts/${page.id}/sync-pr`, { method: 'POST' });
      expect(res.status).toBe(404);
      expect(((await res.json()) as { error: string }).error).toBe('PR_NOT_FOUND');
    } finally {
      h.close();
    }
  });
});

describe('#72 — content-repository: limites e arestas', () => {
  it('ano nos limites da faixa [1700,2100] é preservado', async () => {
    const h = createHarness();
    try {
      const lo = await h.createDraft('textos', 'ano-1700', textoPayload({ ano: 1700 }));
      const hi = await h.createDraft('textos', 'ano-2100', textoPayload({ ano: 2100 }));
      const { revisionTextDetails } = await import('../src/db/schema.js');
      const rows = await h.db.select().from(revisionTextDetails).all();
      const byId = new Map(rows.map((r) => [r.revisionId, r.publicationYear]));
      expect(byId.get(lo.id)).toBe(1700);
      expect(byId.get(hi.id)).toBe(2100);
    } finally {
      h.close();
    }
  });

  it('nivel_leitura intermediario é preservado', async () => {
    const h = createHarness();
    try {
      const draft = await h.createDraft(
        'textos',
        'nivel-intermediario',
        textoPayload({ nivel_leitura: 'intermediario' }),
      );
      const { revisionTextDetails } = await import('../src/db/schema.js');
      const rows = await h.db
        .select()
        .from(revisionTextDetails)
        .where(eq(revisionTextDetails.revisionId, draft.id))
        .all();
      expect(rows[0].readingLevel).toBe('intermediario');
    } finally {
      h.close();
    }
  });

  it('relacionados e proximo_topico geram arestas com o tipo correto', async () => {
    const h = createHarness();
    try {
      const draft = await h.createDraft(
        'textos',
        'arestas-tipos',
        textoPayload({ relacionados: ['rel-a'], proximo_topico: 'prox-b' }),
      );
      const rows = await h.db
        .select()
        .from(revisionRelations)
        .where(eq(revisionRelations.sourceRevisionId, draft.id))
        .all();
      expect(rows.map((r) => r.relationType).sort()).toEqual(['next_topic', 'related']);
    } finally {
      h.close();
    }
  });

  it('tradutores repetidos geram UMA linha de contribuidor e posições 0..n-1', async () => {
    const h = createHarness();
    try {
      const draft = await h.createDraft(
        'textos',
        'contribuicoes-pos',
        textoPayload({ tradutores: ['Repetido', 'Repetido', 'Outro'], transcritores_mia: ['Trans'] }),
      );
      const rows = await h.db
        .select()
        .from(revisionContributors)
        .where(eq(revisionContributors.revisionId, draft.id))
        .all();
      const tradutores = rows.filter((r) => r.contributionRole === 'translator');
      expect(tradutores).toHaveLength(2);
      expect(tradutores.map((r) => r.position).sort()).toEqual([0, 1]);
      expect(rows.filter((r) => r.contributionRole === 'mia_transcriber')).toHaveLength(1);
    } finally {
      h.close();
    }
  });

  it('tradutores, transcritores MIA e narrador viram contribuidores com o papel certo', async () => {
    const h = createHarness();
    try {
      const draft = await h.createDraft(
        'textos',
        'contribuicoes',
        textoPayload({
          tradutores: ['Tradutor Um'],
          transcritores_mia: ['Transcritor Dois'],
          audio_narrador: 'Narrador Três',
        }),
      );
      const rows = await h.db
        .select()
        .from(revisionContributors)
        .where(eq(revisionContributors.revisionId, draft.id))
        .all();
      expect(rows.map((r) => r.contributionRole).sort()).toEqual([
        'mia_transcriber',
        'narrator',
        'translator',
      ]);
    } finally {
      h.close();
    }
  });
});

describe('#72 — graph-integrity: catálogo carregado do SQLite', () => {
  async function seed(db: CmsDatabase, req: ReturnType<typeof createHarness>['req']) {
    const alvo = await req('/api/drafts', {
      method: 'POST',
      body: {
        targetType: 'glossario',
        slug: 'mais-valia',
        title: 'Mais-valia',
        payload: glossarioPayload(),
        bodyMdx: 'Corpo.',
      },
    });
    expect(alvo.status).toBe(201);
    const fonte = await req('/api/drafts', {
      method: 'POST',
      body: {
        targetType: 'textos',
        slug: 'o-capital',
        title: 'O Capital',
        payload: textoPayload({ conceitos_chave: ['mais-valia'], proximo_topico: 'mais-valia' }),
        bodyMdx: 'Corpo.',
      },
    });
    expect(fonte.status).toBe(201);
    return { db };
  }

  it('reconstrói os nós com conceitos-chave e próximo tópico das relações', async () => {
    const h = createHarness();
    try {
      await seed(h.db, h.req);
      const catalog = await loadGraphCatalog(h.db, 'pt-br');
      const capital = catalog.find((n) => n.slug === 'o-capital');
      expect(capital?.refs.conceitosChave).toEqual(['mais-valia']);
      expect(capital?.refs.proximoTopico).toBe('mais-valia');
      expect(catalog.map((n) => n.slug).sort()).toEqual(['mais-valia', 'o-capital']);
    } finally {
      h.close();
    }
  });

  it('validateDraftRecordGraphIntegrity monta o nó do draft e reporta referência quebrada', async () => {
    const h = createHarness();
    try {
      await seed(h.db, h.req);
      const report = await validateDraftRecordGraphIntegrity(h.db, {
        slug: 'novo-texto',
        targetType: 'textos',
        payload: textoPayload({ pre_requisitos: ['nao-existe'] }),
      });
      expect(report.ok).toBe(false);
      expect(report.errors.some((e) => e.code === 'BROKEN_REFERENCE')).toBe(true);
    } finally {
      h.close();
    }
  });

  it('catálogo vazio devolve lista vazia', async () => {
    const { db, close } = createDatabase(':memory:');
    try {
      expect(await loadGraphCatalog(db, 'pt-br')).toEqual([]);
    } finally {
      close();
    }
  });
});
