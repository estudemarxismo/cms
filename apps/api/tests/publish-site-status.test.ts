import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { validateSiteContentPayload, type SiteContentType } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import { SiteRepoService } from '../src/git/site-repo.js';
import {
  applySiteLifecycleStatus,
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
          'status: publicado',
          'licenca: Dominio Publico',
          'fonte_nome: Marxists Internet Archive',
          'fonte_url: https://www.marxists.org/portugues/marx/1867/capital/index.htm',
          'tradutores: []',
          'transcritores_mia: []',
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
  });
});
