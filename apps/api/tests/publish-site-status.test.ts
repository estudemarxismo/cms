import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { parse as parseYaml } from 'yaml';
import { validateSiteContentPayload, type SiteContentType } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { users } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import { SiteRepoService } from '../src/git/site-repo.js';
import { syncSiteCatalogToDatabase } from '../src/services/catalog-sync.js';
import {
  applySiteLifecycleStatus,
  parseMdxDocument,
  serializeContentEntry,
  SITE_PUBLISHED_STATUS,
} from '../src/git/serializer.js';
import { TEST_EMAILS, resetFactories } from './factories/index.js';

const SEED_GIT_EMAIL = 'seed@estudemarxismo.test';

/**
 * P0 (17/12): o publish gravava o `status` CRU do payload do rascunho no frontmatter do
 * site (`status: rascunho`) e a página não gerava rota (404). Estes testes travam o
 * contrato: **status do site = `publicado` no publish**, distinto do status editorial.
 */

/** Bare repo + clone local com um texto publicado, no molde de `git-and-publish.test.ts`. */
function createBareSiteRepoFixture() {
  const root = mkdtempSync(join(tmpdir(), 'estudemarxismo-status-fixture-'));
  const bareDir = join(root, 'remote.git');
  const seedDir = join(root, 'seed');
  const cloneDir = join(root, 'workspace-site');

  mkdirSync(bareDir, { recursive: true });
  execFileSync('git', ['init', '--bare', '--initial-branch=main', bareDir]);

  mkdirSync(seedDir, { recursive: true });
  execFileSync('git', ['init', '--initial-branch=main'], { cwd: seedDir });

  const textoPath = join(seedDir, 'src', 'content', 'textos', 'pt-br', 'manifesto.mdx');
  mkdirSync(join(seedDir, 'src', 'content', 'textos', 'pt-br'), { recursive: true });
  writeFileSync(
    textoPath,
    `---\ntitulo: Manifesto do Partido Comunista\nstatus: publicado\nresumo: Texto fundador de 1848.\nautor: Karl Marx\nautor_slug: karl-marx\nano: 1848\ncategoria_principal: materialismo-historico\nnivel_leitura: iniciante\ntempo_leitura_min: 14\nlicenca: Dominio Publico\nfonte_nome: Marxists Internet Archive\nrevisao_direitos_autorais: true\n---\n\nUm espectro ronda a Europa.\n`,
    'utf-8',
  );

  execFileSync('git', ['add', '.'], { cwd: seedDir });
  execFileSync(
    'git',
    ['-c', 'user.name=Seed', '-c', `user.email=${SEED_GIT_EMAIL}`, 'commit', '-m', 'seed'],
    { cwd: seedDir },
  );
  execFileSync('git', ['remote', 'add', 'origin', bareDir], { cwd: seedDir });
  execFileSync('git', ['push', '-u', 'origin', 'main'], { cwd: seedDir });

  return {
    bareDir,
    cloneDir,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

describe('P0 — status do site no publish', () => {
  describe('applySiteLifecycleStatus (unidade)', () => {
    it('força `publicado` em todos os tipos de coleção do site', () => {
      for (const type of ['textos', 'analises', 'glossario', 'trilhas', 'timeline'] as const) {
        const out = applySiteLifecycleStatus(type, { status: 'rascunho', titulo: 'X' });
        expect(out.status).toBe(SITE_PUBLISHED_STATUS);
      }
    });

    it('não muta o payload original', () => {
      const payload: Record<string, unknown> = { status: 'rascunho', titulo: 'X' };
      const out = applySiteLifecycleStatus('textos', payload);
      expect(payload.status).toBe('rascunho');
      expect(out).not.toBe(payload);
    });

    it('não adiciona `status` para tipo cujo schema não o declara', () => {
      // `paginas` não é tipo de coleção do site: o schema não tem o campo → payload intacto.
      const payload: Record<string, unknown> = { ano: 1848 };
      const out = applySiteLifecycleStatus('paginas' as unknown as SiteContentType, payload);
      expect(out).toBe(payload);
      expect('status' in out).toBe(false);
    });
  });

  describe('serializeContentEntry (frontmatter)', () => {
    it('gera frontmatter com `status: publicado` a partir de payload `rascunho`', () => {
      const payload = {
        titulo: 'O Capital',
        resumo: 'Crítica da economia política e o método de Marx.',
        autor: 'Karl Marx',
        autor_slug: 'karl-marx',
        ano: 1867,
        categoria_principal: 'economia-politica',
        nivel_leitura: 'intermediario',
        tempo_leitura_min: 20,
        status: 'rascunho',
        licenca: 'Dominio Publico',
        fonte_nome: 'Marxists Internet Archive',
        fonte_url: 'https://www.marxists.org/portugues/marx/1867/capital/index.htm',
        revisao_direitos_autorais: true,
      };

      const { content, validated } = serializeContentEntry(
        'textos',
        applySiteLifecycleStatus('textos', payload),
        'Corpo do texto.',
      );

      expect(validated.status).toBe(SITE_PUBLISHED_STATUS);
      // Golden do arquivo gerado: frontmatter determinístico, com `status: publicado`.
      expect(content).toBe(
        [
          '---',
          'titulo: O Capital',
          'resumo: Crítica da economia política e o método de Marx.',
          'autor: Karl Marx',
          'autor_slug: karl-marx',
          'ano: 1867',
          'idioma: pt-br',
          'categoria_principal: economia-politica',
          'nivel_leitura: intermediario',
          'tempo_leitura_min: 20',
          'pre_requisitos: []',
          'conceitos_chave: []',
          'relacionados: []',
          'diagramas: []',
          'recursos_externos: []',
          'destacar_na_timeline: false',
          'status: publicado',
          'licenca: Dominio Publico',
          'fonte_nome: Marxists Internet Archive',
          'fonte_url: https://www.marxists.org/portugues/marx/1867/capital/index.htm',
          'tradutores: []',
          'transcritores_mia: []',
          'obra_terceiros: false',
          'revisao_direitos_autorais: true',
          '---',
          '',
          'Corpo do texto.',
          '',
        ].join('\n'),
      );
      expect(content).not.toContain('status: rascunho');

      // O arquivo gerado DEVE passar no schema do site (o gate que gera a rota).
      const frontmatter = content.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
      const data = parseYaml(frontmatter) as Record<string, unknown>;
      const validation = validateSiteContentPayload('textos', data);
      expect(validation.success).toBe(true);
    });

    // Issue #48 — o verbete do glossário é formato `mdx`: frontmatter validado pelo
    // schema + *desenvolvimento* no corpo. Round-trip: o que é gravado, lido de
    // volta e revalidado gera exatamente o mesmo arquivo.
    it('serializa o verbete do glossário (frontmatter + desenvolvimento) sem perder dados', () => {
      const payload = {
        termo: 'Alienação (Estranhamento)',
        definicao_curta:
          'Condição histórica sob o trabalho assalariado em que o produtor perde o controle sobre o produto e sobre a própria atividade.',
        idioma: 'pt-br',
        categoria_principal: 'filosofia-dialetica',
        nivel_leitura: 'iniciante',
        tempo_leitura_min: 4,
        pre_requisitos: [],
        conceitos_chave: ['praxis'],
        relacionados: ['fetichismo'],
        proximo_topico: 'luta-de-classes',
        status: 'rascunho',
        licenca: 'CC BY-SA 4.0',
        fonte_nome: 'Autoral — Estude Marxismo',
        tradutores: [],
        transcritores_mia: [],
        revisao_direitos_autorais: true,
      };
      const bodyMdx = '## Desenvolvimento\n\nEm *O Capital*, a crítica se aprofunda.';

      const { content, format, validated } = serializeContentEntry(
        'glossario',
        applySiteLifecycleStatus('glossario', payload),
        bodyMdx,
      );

      expect(format).toBe('mdx');
      expect(validated.status).toBe(SITE_PUBLISHED_STATUS);
      expect(validated.relacionados).toEqual(['fetichismo']);
      expect(content).toContain('termo: Alienação (Estranhamento)');
      expect(content).toContain('status: publicado');
      expect(content.endsWith(`${bodyMdx}\n`)).toBe(true);

      // Round-trip: frontmatter + corpo relidos validam e re-serializam idêntico.
      const parsed = parseMdxDocument(content);
      // `parseMdxDocument` preserva o `\n` final do arquivo; o serializador normaliza.
      expect(parsed.body.trimEnd()).toBe(bodyMdx);
      const validation = validateSiteContentPayload('glossario', parsed.data);
      expect(validation.success).toBe(true);
      expect(serializeContentEntry('glossario', parsed.data, parsed.body).content).toBe(content);
    });

    // Issue #49 — a trilha é formato **`json`** no site (`SITE_CONTENT_FORMAT`), com
    // o quiz aninhado na etapa. Round-trip: o JSON gravado, relido e revalidado
    // re-serializa idêntico (nenhum campo — `etapas`, `ritmo_sugerido`, `quiz` — se perde).
    it('serializa a trilha como JSON (etapas + quiz + ritmo) sem perder dados', () => {
      const payload = {
        titulo: 'Introdução ao Materialismo Histórico',
        resumo: 'Trilha introdutória com leituras comentadas sobre o método de Marx.',
        perfil: 'total-iniciante',
        ritmo_sugerido: '2 encontros de 40 minutos por semana',
        tempo_total_min: 120,
        idioma: 'pt-br',
        categoria_principal: 'materialismo-historico',
        pre_requisitos: [],
        etapas: [
          {
            ordem: 1,
            titulo: 'O que é materialismo histórico',
            ref: 'manifesto-comunista',
            tempo_min: 40,
            objetivo: 'Situar a leitura no método dialético.',
            pergunta_reflexao: 'O que muda quando partimos das condições materiais?',
            quiz: {
              pergunta: 'Qual é a base material da história?',
              opcoes: ['As condições materiais de produção', 'As ideias dominantes'],
              resposta_correta: 0,
              explicacao: 'A produção material antecede as formas de consciência.',
            },
          },
        ],
        status: 'rascunho',
        licenca: 'CC BY-SA 4.0',
        fonte_nome: 'Redação Estude Marxismo',
        tradutores: [],
        transcritores_mia: [],
        revisao_direitos_autorais: true,
      };

      const { content, format, validated } = serializeContentEntry(
        'trilhas',
        applySiteLifecycleStatus('trilhas', payload),
      );

      expect(format).toBe('json');
      expect(validated.status).toBe(SITE_PUBLISHED_STATUS);

      const written = JSON.parse(content) as Record<string, unknown>;
      expect(written.status).toBe(SITE_PUBLISHED_STATUS);
      expect(written.ritmo_sugerido).toBe('2 encontros de 40 minutos por semana');
      const etapas = written.etapas as Record<string, unknown>[];
      expect(etapas).toHaveLength(1);
      expect(etapas[0].quiz).toEqual((payload.etapas[0] as Record<string, unknown>).quiz);

      // Round-trip: o arquivo JSON relido valida e re-serializa idêntico.
      const validation = validateSiteContentPayload('trilhas', written);
      expect(validation.success).toBe(true);
      expect(serializeContentEntry('trilhas', written).content).toBe(content);
    });

    // Issue #50 — o marco da linha do tempo também é **`json`** no site
    // (`SITE_CONTENT_FORMAT.timeline`) e carrega o explorador **ISOTYPE** (união
    // discriminada). Round-trip: o JSON gravado, relido e revalidado re-serializa
    // idêntico — nenhum campo (marcos, trilha temporal, `explorador_isotype`) se perde.
    it('serializa o marco da linha do tempo como JSON (ISOTYPE) sem perder dados', () => {
      const payload = {
        ano: 1867,
        titulo: 'Publicação de O Capital, Livro I',
        titulo_curto: 'O Capital Vol. I',
        subtitulo: 'Karl Marx',
        local_publicacao: 'Hamburgo, 1867',
        conceito_destaque: 'Mais-Valia Absoluta & Relativa',
        impacto: 'Crítica da Economia Política',
        trilha_temporal: 'teorico',
        resumo:
          'A análise da produção da mais-valia demonstra como a jornada de trabalho se divide entre tempo necessário e tempo excedente.',
        idioma: 'pt-br',
        categoria_principal: 'economia-politica',
        conceitos_chave: [],
        relacionados: [],
        explorador_isotype: {
          variant: 'workday',
          titulo_explorador: '1867 · O Capital — Jornada de Trabalho e Mais-Valia',
          total_horas: 12,
          horas_necessarias: 6,
          rotulo_necessario: 'Trabalho Necessário',
          subrotulo_necessario: '6h · Reprodução da força de trabalho',
          rotulo_excedente: 'Trabalho Excedente / Mais-Valia',
          subrotulo_excedente: '6h · Valor apropriado',
          legenda_pago: '6h · Trabalho Pago',
          legenda_nao_pago: '6h · Trabalho Não-Pago (Total: 12h)',
        },
        status: 'rascunho',
        licenca: 'CC BY-SA 4.0',
        fonte_nome: 'Autoral — Estude Marxismo',
        tradutores: [],
        transcritores_mia: [],
        revisao_direitos_autorais: true,
      };

      const { content, format, validated } = serializeContentEntry(
        'timeline',
        applySiteLifecycleStatus('timeline', payload),
      );

      expect(format).toBe('json');
      expect(validated.status).toBe(SITE_PUBLISHED_STATUS);

      const written = JSON.parse(content) as Record<string, unknown>;
      expect(written.status).toBe(SITE_PUBLISHED_STATUS);
      expect(written.trilha_temporal).toBe('teorico');
      const isotype = written.explorador_isotype as Record<string, unknown>;
      expect(isotype.variant).toBe('workday');
      expect(isotype.total_horas).toBe(12);
      expect(isotype.horas_necessarias).toBe(6);

      // Round-trip: o arquivo JSON relido valida e re-serializa idêntico.
      const validation = validateSiteContentPayload('timeline', written);
      expect(validation.success).toBe(true);
      expect(serializeContentEntry('timeline', written).content).toBe(content);
    });
  });

  describe('POST /api/drafts/:id/publish (rota)', () => {
    it('grava `status: publicado` no arquivo do site mesmo com payload `rascunho`', async () => {
      const fixture = createBareSiteRepoFixture();
      resetFactories();
      const { db, close } = createDatabase(':memory:', {
        initialWebmasterEmail: TEST_EMAILS.webmaster,
        initialWebmasterName: 'Pedro Webmaster',
      });

      const githubClient: GitHubPublisherClient = {
        getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
        createPullRequest: vi.fn().mockResolvedValue({
          number: 88,
          url: 'https://github.com/estudemarxismo/site/pull/88',
          state: 'open',
        }),
        getPullRequest: vi.fn().mockResolvedValue({
          number: 88,
          url: 'https://github.com/estudemarxismo/site/pull/88',
          state: 'closed',
          merged: true,
        }),
        closePullRequest: vi.fn().mockResolvedValue({
          number: 88,
          url: 'https://github.com/estudemarxismo/site/pull/88',
          state: 'closed',
        }),
      };

      const app = createApp({
        db,
        nodeEnv: 'production',
        verifier: async (token) => ({ email: token, sub: token }),
        siteRepo: new SiteRepoService({ repoPath: fixture.cloneDir, remoteUrl: fixture.bareDir }),
        githubClient,
        runAstroCheck: false,
      });

      const req = (path: string, method = 'GET', body?: unknown) =>
        app.request(path, {
          method,
          headers: {
            'Cf-Access-Jwt-Assertion': TEST_EMAILS.webmaster,
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });

      try {
        const createRes = await req('/api/drafts', 'POST', {
          targetType: 'textos',
          slug: 'o-capital-intro',
          title: 'O Capital — Introdução',
          payload: {
            titulo: 'O Capital — Introdução',
            resumo: 'Crítica da economia política e o método de Marx.',
            autor: 'Karl Marx',
            autor_slug: 'karl-marx',
            ano: 1867,
            categoria_principal: 'economia-politica',
            nivel_leitura: 'intermediario',
            tempo_leitura_min: 20,
            // O editor deixa o status cru como `rascunho` — era o gatilho do 404.
            status: 'rascunho',
            licenca: 'Dominio Publico',
            fonte_nome: 'Marxists Internet Archive',
            fonte_url: 'https://www.marxists.org/portugues/marx/1867/capital/index.htm',
            revisao_direitos_autorais: true,
          },
          bodyMdx: 'A mercadoria é, antes de tudo, um objeto externo.',
        });
        expect(createRes.status).toBe(201);
        const { draft } = (await createRes.json()) as { draft: { id: string } };

        const reviewRes = await req(`/api/drafts/${draft.id}/status`, 'POST', {
          status: 'in_review',
        });
        expect(reviewRes.status).toBe(200);

        const pubRes = await req(`/api/drafts/${draft.id}/publish`, 'POST', { expectedVersion: 1 });
        expect(pubRes.status).toBe(200);
        const pubJson = (await pubRes.json()) as { relativePath: string };

        const pushedFile = execFileSync(
          'git',
          ['--git-dir', fixture.bareDir, 'show', `refs/heads/editorial/textos-o-capital-intro:${pubJson.relativePath}`],
          { encoding: 'utf-8' },
        );

        // Golden do frontmatter: o status de ciclo de vida do site é `publicado`.
        expect(pushedFile).toContain('status: publicado');
        expect(pushedFile).not.toContain('status: rascunho');

        // O arquivo gerado passa no schema do site (é isto que gera a rota).
        const frontmatter = pushedFile.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
        const data = parseYaml(frontmatter) as Record<string, unknown>;
        const validation = validateSiteContentPayload('textos', data);
        expect(validation.success).toBe(true);
        if (validation.success) {
          expect(validation.data.status).toBe(SITE_PUBLISHED_STATUS);
        }
      } finally {
        close();
        fixture.cleanup();
      }
    });

    // Issue #48 — ponta a ponta do tipo `glossario`: rascunho criado pelo editor
    // estruturado (payload do schema + `bodyMdx`) vira o arquivo `.md` da coleção
    // no site, com o *desenvolvimento* no corpo e frontmatter válido.
    it('publica o verbete do glossário em `src/content/glossario/...md` com o corpo MDX', async () => {
      const fixture = createBareSiteRepoFixture();
      resetFactories();
      const { db, close } = createDatabase(':memory:', {
        initialWebmasterEmail: TEST_EMAILS.webmaster,
        initialWebmasterName: 'Pedro Webmaster',
      });

      const githubClient: GitHubPublisherClient = {
        getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
        createPullRequest: vi.fn().mockResolvedValue({
          number: 89,
          url: 'https://github.com/estudemarxismo/site/pull/89',
          state: 'open',
        }),
        getPullRequest: vi.fn().mockResolvedValue({
          number: 89,
          url: 'https://github.com/estudemarxismo/site/pull/89',
          state: 'closed',
          merged: true,
        }),
        closePullRequest: vi.fn().mockResolvedValue({
          number: 89,
          url: 'https://github.com/estudemarxismo/site/pull/89',
          state: 'closed',
        }),
      };

      const app = createApp({
        db,
        nodeEnv: 'production',
        verifier: async (token) => ({ email: token, sub: token }),
        siteRepo: new SiteRepoService({ repoPath: fixture.cloneDir, remoteUrl: fixture.bareDir }),
        githubClient,
        runAstroCheck: false,
      });

      const req = (path: string, method = 'GET', body?: unknown) =>
        app.request(path, {
          method,
          headers: {
            'Cf-Access-Jwt-Assertion': TEST_EMAILS.webmaster,
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });

      const bodyMdx =
        '## Desenvolvimento\n\nA mais-valia é a diferença entre o valor criado e o salário pago.';

      try {
        const createRes = await req('/api/drafts', 'POST', {
          targetType: 'glossario',
          slug: 'mais-valia',
          title: 'Mais-valia',
          payload: {
            termo: 'Mais-valia',
            definicao_curta:
              'Valor excedente produzido pelo trabalho não pago e apropriado pelo capital.',
            idioma: 'pt-br',
            categoria_principal: 'economia-politica',
            nivel_leitura: 'intermediario',
            tempo_leitura_min: 5,
            pre_requisitos: [],
            // Sem referências ao grafo: o repositório do teste não tem catálogo
            // sincronizado, e qualquer slug seria acusado de referência quebrada.
            conceitos_chave: [],
            relacionados: [],
            status: 'rascunho',
            licenca: 'CC BY-SA 4.0',
            fonte_nome: 'Autoral — Estude Marxismo',
            tradutores: [],
            transcritores_mia: [],
            revisao_direitos_autorais: true,
          },
          bodyMdx,
        });
        expect(createRes.status).toBe(201);
        const { draft } = (await createRes.json()) as { draft: { id: string } };

        expect(
          (await req(`/api/drafts/${draft.id}/status`, 'POST', { status: 'in_review' })).status,
        ).toBe(200);

        const pubRes = await req(`/api/drafts/${draft.id}/publish`, 'POST', {
          expectedVersion: 1,
        });
        const pubText = await pubRes.text();
        expect(pubRes.status, pubText).toBe(200);
        const pubJson = JSON.parse(pubText) as { relativePath: string };

        // A extensão vem de `SITE_CONTENT_FORMAT.glossario` no shared (`mdx`) — o
        // loader do site aceita `**/*.{md,mdx}` para a coleção. Ver nota no
        // relatório da #48: verbetes legados são `.md`, então atualizar um verbete
        // existente pelo CMS escreve um `.mdx` irmão (mesmo id canônico) — decisão
        // de unificar a extensão é do pacote shared, fora do escopo desta issue.
        expect(pubJson.relativePath).toBe('src/content/glossario/pt-br/mais-valia.mdx');

        const pushedFile = execFileSync(
          'git',
          [
            '--git-dir',
            fixture.bareDir,
            'show',
            `refs/heads/editorial/glossario-mais-valia:${pubJson.relativePath}`,
          ],
          { encoding: 'utf-8' },
        );

        // Corpo = desenvolvimento do verbete; frontmatter = metadados do schema.
        expect(pushedFile.endsWith(`${bodyMdx}\n`)).toBe(true);
        expect(pushedFile).toContain('termo: Mais-valia');
        expect(pushedFile).toContain('status: publicado');

        const parsed = parseMdxDocument(pushedFile);
        expect(parsed.data.relacionados).toEqual([]);
        const validation = validateSiteContentPayload('glossario', parsed.data);
        expect(validation.success).toBe(true);
      } finally {
        close();
        fixture.cleanup();
      }
    });

    // Issue #49 — ponta a ponta do tipo `trilhas`: o rascunho criado pelo editor
    // estruturado (etapas + quiz + ritmo, validados pelo schema) vira o arquivo
    // **`.json`** da coleção no site, com `status: publicado`.
    it('publica a trilha em `src/content/trilhas/...json` com etapas, quiz e ritmo', async () => {
      const fixture = createBareSiteRepoFixture();
      resetFactories();
      const { db, close } = createDatabase(':memory:', {
        initialWebmasterEmail: TEST_EMAILS.webmaster,
        initialWebmasterName: 'Pedro Webmaster',
      });

      const githubClient: GitHubPublisherClient = {
        getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
        createPullRequest: vi.fn().mockResolvedValue({
          number: 90,
          url: 'https://github.com/estudemarxismo/site/pull/90',
          state: 'open',
        }),
        getPullRequest: vi.fn().mockResolvedValue({
          number: 90,
          url: 'https://github.com/estudemarxismo/site/pull/90',
          state: 'closed',
          merged: true,
        }),
        closePullRequest: vi.fn().mockResolvedValue({
          number: 90,
          url: 'https://github.com/estudemarxismo/site/pull/90',
          state: 'closed',
        }),
      };

      const app = createApp({
        db,
        nodeEnv: 'production',
        verifier: async (token) => ({ email: token, sub: token }),
        siteRepo: new SiteRepoService({ repoPath: fixture.cloneDir, remoteUrl: fixture.bareDir }),
        githubClient,
        runAstroCheck: false,
      });

      const req = (path: string, method = 'GET', body?: unknown) =>
        app.request(path, {
          method,
          headers: {
            'Cf-Access-Jwt-Assertion': TEST_EMAILS.webmaster,
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });

      try {
        // O `ref` da etapa precisa existir no Grafo de Conhecimento do site
        // (gate `GRAPH_INTEGRITY` do publish). Clona o acervo de fixture e
        // sincroniza o catálogo antes de publicar — assim o testo `manifesto`
        // vira um nó do grafo.
        const siteRepo = new SiteRepoService({
          repoPath: fixture.cloneDir,
          remoteUrl: fixture.bareDir,
        });
        await siteRepo.sync();
        const webmaster = (
          await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.email, TEST_EMAILS.webmaster))
            .get()
        )!;
        await syncSiteCatalogToDatabase(db, siteRepo, webmaster.id);

        const createRes = await req('/api/drafts', 'POST', {
          targetType: 'trilhas',
          slug: 'trilha-materialismo-historico',
          title: 'Introdução ao Materialismo Histórico',
          payload: {
            titulo: 'Introdução ao Materialismo Histórico',
            resumo: 'Trilha introdutória com leituras comentadas sobre o método de Marx.',
            perfil: 'total-iniciante',
            ritmo_sugerido: '2 encontros de 40 minutos por semana',
            tempo_total_min: 120,
            idioma: 'pt-br',
            categoria_principal: 'materialismo-historico',
            // Sem referências ao grafo: o repositório do teste não tem catálogo
            // sincronizado e qualquer slug seria acusado de referência quebrada.
            pre_requisitos: [],
            etapas: [
              {
                ordem: 1,
                titulo: 'O que é materialismo histórico',
                // O repositório do teste tem um texto publicado: `manifesto`
                // (`src/content/textos/pt-br/manifesto.mdx`) — a referência da etapa
                // precisa existir no Grafo de Conhecimento para o publish passar.
                ref: 'manifesto',
                tempo_min: 40,
                objetivo: 'Situar a leitura no método dialético.',
                pergunta_reflexao: 'O que muda quando partimos das condições materiais?',
                quiz: {
                  pergunta: 'Qual é a base material da história?',
                  opcoes: ['As condições materiais de produção', 'As ideias dominantes'],
                  resposta_correta: 0,
                  explicacao: 'A produção material antecede as formas de consciência.',
                },
              },
            ],
            // O editor deixa o status cru como `rascunho`.
            status: 'rascunho',
            licenca: 'CC BY-SA 4.0',
            fonte_nome: 'Redação Estude Marxismo',
            tradutores: [],
            transcritores_mia: [],
            revisao_direitos_autorais: true,
          },
        });
        expect(createRes.status).toBe(201);
        const { draft } = (await createRes.json()) as { draft: { id: string } };

        expect(
          (await req(`/api/drafts/${draft.id}/status`, 'POST', { status: 'in_review' })).status,
        ).toBe(200);

        const pubRes = await req(`/api/drafts/${draft.id}/publish`, 'POST', {
          expectedVersion: 1,
        });
        const pubText = await pubRes.text();
        expect(pubRes.status, pubText).toBe(200);
        const pubJson = JSON.parse(pubText) as { relativePath: string };

        // A extensão vem de `SITE_CONTENT_FORMAT.trilhas` no shared (`json`).
        expect(pubJson.relativePath).toBe('src/content/trilhas/pt-br/trilha-materialismo-historico.json');

        const pushedFile = execFileSync(
          'git',
          [
            '--git-dir',
            fixture.bareDir,
            'show',
            `refs/heads/editorial/trilhas-trilha-materialismo-historico:${pubJson.relativePath}`,
          ],
          { encoding: 'utf-8' },
        );

        const written = JSON.parse(pushedFile) as Record<string, unknown>;
        expect(written.status).toBe(SITE_PUBLISHED_STATUS);
        expect(written.ritmo_sugerido).toBe('2 encontros de 40 minutos por semana');
        const etapas = written.etapas as Record<string, unknown>[];
        expect(etapas).toHaveLength(1);
        expect((etapas[0].quiz as Record<string, unknown>).resposta_correta).toBe(0);
        expect(etapas[0].pergunta_reflexao).toBe(
          'O que muda quando partimos das condições materiais?',
        );

        // O arquivo gerado passa no schema do site (é isto que gera a rota).
        const validation = validateSiteContentPayload('trilhas', written);
        expect(validation.success).toBe(true);
      } finally {
        close();
        fixture.cleanup();
      }
    });

    // Issue #50 — ponta a ponta do tipo `timeline`: o rascunho criado pelo editor
    // estruturado (marco + explorador ISOTYPE validados pelo schema) vira o
    // arquivo **`.json`** da coleção no site, com `status: publicado`.
    it('publica o marco em `src/content/timeline/...json` com o explorador ISOTYPE', async () => {
      const fixture = createBareSiteRepoFixture();
      resetFactories();
      const { db, close } = createDatabase(':memory:', {
        initialWebmasterEmail: TEST_EMAILS.webmaster,
        initialWebmasterName: 'Pedro Webmaster',
      });

      const githubClient: GitHubPublisherClient = {
        getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
        createPullRequest: vi.fn().mockResolvedValue({
          number: 91,
          url: 'https://github.com/estudemarxismo/site/pull/91',
          state: 'open',
        }),
        getPullRequest: vi.fn().mockResolvedValue({
          number: 91,
          url: 'https://github.com/estudemarxismo/site/pull/91',
          state: 'closed',
          merged: true,
        }),
        closePullRequest: vi.fn().mockResolvedValue({
          number: 91,
          url: 'https://github.com/estudemarxismo/site/pull/91',
          state: 'closed',
        }),
      };

      const app = createApp({
        db,
        nodeEnv: 'production',
        verifier: async (token) => ({ email: token, sub: token }),
        siteRepo: new SiteRepoService({ repoPath: fixture.cloneDir, remoteUrl: fixture.bareDir }),
        githubClient,
        runAstroCheck: false,
      });

      const req = (path: string, method = 'GET', body?: unknown) =>
        app.request(path, {
          method,
          headers: {
            'Cf-Access-Jwt-Assertion': TEST_EMAILS.webmaster,
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });

      try {
        const createRes = await req('/api/drafts', 'POST', {
          targetType: 'timeline',
          slug: '1867-o-capital-livro-1',
          title: 'Publicação de O Capital, Livro I',
          payload: {
            ano: 1867,
            titulo: 'Publicação de O Capital, Livro I',
            titulo_curto: 'O Capital Vol. I',
            subtitulo: 'Karl Marx',
            local_publicacao: 'Hamburgo, 1867',
            conceito_destaque: 'Mais-Valia Absoluta & Relativa',
            impacto: 'Crítica da Economia Política',
            trilha_temporal: 'teorico',
            resumo:
              'A análise da produção da mais-valia demonstra como a jornada de trabalho se divide entre tempo necessário e tempo excedente.',
            idioma: 'pt-br',
            categoria_principal: 'economia-politica',
            // Sem referências ao grafo: o repositório do teste não tem catálogo
            // sincronizado e qualquer slug seria acusado de referência quebrada.
            conceitos_chave: [],
            relacionados: [],
            explorador_isotype: {
              variant: 'sequence',
              titulo_explorador: '1867 · O Capital — Caminho da mais-valia',
              etapas: [
                { rotulo: 'Mercadoria', subrotulo: 'Ponto de partida', icone: 'book', nota: 'A mercadoria é a célula do modo de produção.' },
                { rotulo: 'Trabalho', subrotulo: 'Força de trabalho', icone: 'worker', nota: 'O trabalhador vende sua força de trabalho.' },
                { rotulo: 'Mais-valia', subrotulo: 'Trabalho excedente', icone: 'factory', nota: 'O excedente não pago é apropriado pelo capital.' },
              ],
            },
            // O editor deixa o status cru como `rascunho`.
            status: 'rascunho',
            licenca: 'CC BY-SA 4.0',
            fonte_nome: 'Autoral — Estude Marxismo',
            tradutores: [],
            transcritores_mia: [],
            revisao_direitos_autorais: true,
          },
        });
        expect(createRes.status).toBe(201);
        const { draft } = (await createRes.json()) as { draft: { id: string } };

        expect(
          (await req(`/api/drafts/${draft.id}/status`, 'POST', { status: 'in_review' })).status,
        ).toBe(200);

        const pubRes = await req(`/api/drafts/${draft.id}/publish`, 'POST', {
          expectedVersion: 1,
        });
        const pubText = await pubRes.text();
        expect(pubRes.status, pubText).toBe(200);
        const pubJson = JSON.parse(pubText) as { relativePath: string };

        // A extensão vem de `SITE_CONTENT_FORMAT.timeline` no shared (`json`).
        expect(pubJson.relativePath).toBe('src/content/timeline/pt-br/1867-o-capital-livro-1.json');

        const pushedFile = execFileSync(
          'git',
          [
            '--git-dir',
            fixture.bareDir,
            'show',
            `refs/heads/editorial/timeline-1867-o-capital-livro-1:${pubJson.relativePath}`,
          ],
          { encoding: 'utf-8' },
        );

        const written = JSON.parse(pushedFile) as Record<string, unknown>;
        expect(written.status).toBe(SITE_PUBLISHED_STATUS);
        expect(written.trilha_temporal).toBe('teorico');
        const isotype = written.explorador_isotype as Record<string, unknown>;
        expect(isotype.variant).toBe('sequence');
        expect((isotype.etapas as Record<string, unknown>[])[2].rotulo).toBe('Mais-valia');

        // O arquivo gerado passa no schema do site (é isto que gera a rota).
        const validation = validateSiteContentPayload('timeline', written);
        expect(validation.success).toBe(true);
      } finally {
        close();
        fixture.cleanup();
      }
    });
  });
});