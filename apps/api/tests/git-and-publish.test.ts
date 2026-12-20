import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { createGitHubAppClient, type GitHubPublisherClient } from '../src/git/github-app.js';
import { PUBLISH_ATTRIBUTION_LINE } from '../src/git/publish-attribution.js';
import { SiteRepoService } from '../src/git/site-repo.js';
import { TEST_EMAILS, makeUser, testEmail, resetFactories } from './factories/index.js';

const SEED_GIT_EMAIL = testEmail('seed');

function createBareSiteRepoFixture() {
  const root = mkdtempSync(join(tmpdir(), 'estudemarxismo-fixture-'));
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
    `---
titulo: Manifesto do Partido Comunista
resumo: Texto fundador publicado em 1848 por Marx e Engels.
autor: Karl Marx e Friedrich Engels
autor_slug: marx-engels
ano: 1848
categoria_principal: materialismo-historico
nivel_leitura: iniciante
tempo_leitura_min: 14
licenca: Dominio Publico
fonte_nome: Marxists Internet Archive
fonte_url: https://www.marxists.org/portugues/marx/1848/ManifestoDoPartidoComunista/
revisao_direitos_autorais: true
---

Um espectro ronda a Europa.
`,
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
    root,
    bareDir,
    cloneDir,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
}

describe('Fase 1.3 & 1.4 — Clone Git local, validação Zod, GitHub App e abertura de PR', () => {
  it('sincroniza clone local, lista acervo, valida Zod, commita branch em worktree e abre PR', async () => {
    const fixture = createBareSiteRepoFixture();
    resetFactories();
    const writer = makeUser({
      id: 'user-writer',
      role: 'escritor',
      email: TEST_EMAILS.escritor,
      name: 'Escritor Teste',
    });
    const { db, close } = createDatabase(':memory:', {
      initialWebmasterEmail: TEST_EMAILS.webmaster,
      initialWebmasterName: 'Pedro Webmaster',
    });

    const createPullRequest = vi.fn().mockResolvedValue({
      number: 77,
      url: 'https://github.com/estudemarxismo/site/pull/77',
      state: 'open',
    });
    const getPullRequest = vi.fn().mockResolvedValue({
      number: 77,
      url: 'https://github.com/estudemarxismo/site/pull/77',
      state: 'closed',
      merged: true,
    });

    const githubClient: GitHubPublisherClient = {
      getInstallationToken: vi.fn().mockResolvedValue('mock-token'),
      createPullRequest,
      getPullRequest,
    };

    const siteRepo = new SiteRepoService({
      repoPath: fixture.cloneDir,
      remoteUrl: fixture.bareDir,
      // Identidade do App no commit (ADR-0014 §8.5): o publish editorial também
      // não pode gravar nome/e-mail do ator humano no histórico do site.
      authEnv: { GITHUB_APP_ID: '369241951' },
    });

    const app = createApp({
      db,
      nodeEnv: 'production',
      verifier: async (token) => ({ email: token, sub: token }),
      siteRepo,
      githubClient,
      // Este teste exercita o fluxo Git/PR, não o toolchain Astro do site real.
      runAstroCheck: false,
    });

    const req = (path: string, email: string, method = 'GET', body?: unknown) =>
      app.request(path, {
        method,
        headers: {
          'Cf-Access-Jwt-Assertion': email,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

    try {
      // Cadastra escritor
      expect(
        (
          await req('/api/users', TEST_EMAILS.webmaster, 'POST', {
            email: writer.email,
            name: writer.name,
            role: writer.roleCode,
          })
        ).status,
      ).toBe(201);

      // 1. Sync do clone local
      const syncRes = await req('/api/site/sync', TEST_EMAILS.webmaster, 'POST');
      expect(syncRes.status).toBe(200);
      const syncJson = (await syncRes.json()) as { synced: boolean; headSha: string };
      expect(syncJson.synced).toBe(true);
      expect(syncJson.headSha).toHaveLength(40);

      // 2. Leitura do acervo publicado
      const listRes = await req('/api/site/content/textos', TEST_EMAILS.escritor);
      expect(listRes.status).toBe(200);
      const listJson = (await listRes.json()) as { items: { slug: string; title: string }[] };
      expect(listJson.items).toHaveLength(1);
      expect(listJson.items[0].slug).toBe('manifesto');
      expect(listJson.items[0].title).toBe('Manifesto do Partido Comunista');

      const entryRes = await req(
        '/api/site/content/textos/manifesto',
        TEST_EMAILS.escritor,
      );
      expect(entryRes.status).toBe(200);
      const entryJson = (await entryRes.json()) as { entry: { bodyMdx: string } };
      expect(entryJson.entry.bodyMdx).toContain('Um espectro ronda a Europa.');

      // 3. Validação Zod de payload inválido retorna 400 com erros por campo
      const invalidVal = await req(
        '/api/site/validate/glossario',
        TEST_EMAILS.escritor,
        'POST',
        { termo: 'A' },
      );
      expect(invalidVal.status).toBe(400);

      // 4. Escritor cria rascunho de glossário válido
      const createDraftRes = await req('/api/drafts', TEST_EMAILS.escritor, 'POST', {
        targetType: 'glossario',
        slug: 'mais-valia',
        title: 'Mais-valia',
        payload: {
          termo: 'Mais-valia',
          definicao_curta: 'Valor excedente produzido pela força de trabalho e apropriado pelo capital.',
          categoria_principal: 'economia-politica',
          status: 'publicado',
          licenca: 'CC BY-SA 4.0',
          fonte_nome: 'Redação Estude Marxismo',
          // D1 (ADR-0016 §8): o escritor não atesta direitos; o webmaster
          // carimba a revisão antes do publish (PATCH abaixo).
          revisao_direitos_autorais: false,
        },
        bodyMdx: 'A mais-valia expressa a diferença entre o valor produzido e o valor da força de trabalho.',
      });
      expect(createDraftRes.status).toBe(201);
      const { draft } = (await createDraftRes.json()) as { draft: Draft };

      // 4.1. Webmaster atesta a revisão de direitos autorais (D1 — ADR-0016 §8)
      const attestRes = await req(`/api/drafts/${draft.id}`, TEST_EMAILS.webmaster, 'PATCH', {
        payload: {
          termo: 'Mais-valia',
          definicao_curta: 'Valor excedente produzido pela força de trabalho e apropriado pelo capital.',
          categoria_principal: 'economia-politica',
          status: 'publicado',
          licenca: 'CC BY-SA 4.0',
          fonte_nome: 'Redação Estude Marxismo',
          revisao_direitos_autorais: true,
        },
      });
      expect(attestRes.status).toBe(200);

      // Escritor não pode publicar PR (403)
      expect(
        (await req(`/api/drafts/${draft.id}/publish`, TEST_EMAILS.escritor, 'POST', {
          expectedVersion: 1,
        })).status,
      ).toBe(403);

      // 5. Publicação via PR exige `in_review` (Issue #39): webmaster envia para revisão primeiro
      const submitForReview = await req(
        `/api/drafts/${draft.id}/status`,
        TEST_EMAILS.webmaster,
        'POST',
        { status: 'in_review' },
      );
      expect(submitForReview.status).toBe(200);

      // 6. Webmaster publica -> cria branch no bare repo + chama GitHub App PR
      const pubRes = await req(
        `/api/drafts/${draft.id}/publish`,
        TEST_EMAILS.webmaster,
        'POST',
        { expectedVersion: 2 },
      );
      expect(pubRes.status).toBe(200);
      const pubJson = (await pubRes.json()) as {
        branchName: string;
        relativePath: string;
        pr: { number: number; url: string };
      };
      expect(pubJson.branchName).toBe('editorial/glossario-mais-valia');
      expect(pubJson.relativePath).toBe('src/content/glossario/pt-br/mais-valia.mdx');
      expect(pubJson.pr.number).toBe(77);
      expect(createPullRequest).toHaveBeenCalledOnce();

      // Verifica diretamente no bare repo que a branch e o arquivo MDX existem
      const pushedFile = execFileSync(
        'git',
        [
          '--git-dir',
          fixture.bareDir,
          'show',
          'refs/heads/editorial/glossario-mais-valia:src/content/glossario/pt-br/mais-valia.mdx',
        ],
        { encoding: 'utf-8' },
      );
      expect(pushedFile).toContain('termo: Mais-valia');
      expect(pushedFile).toContain('A mais-valia expressa a diferença');

      // ADR-0014 §8.6/D2 — o fluxo editorial de publish não expõe o ator humano:
      // corpo do PR sem e-mail e commit assinado pelo App (não pelo webmaster).
      const prInput = createPullRequest.mock.calls[0][0] as { body: string };
      expect(prInput.body).not.toContain(TEST_EMAILS.webmaster);
      expect(prInput.body).not.toMatch(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/);
      expect(prInput.body).toContain(PUBLISH_ATTRIBUTION_LINE);
      const pushedAuthor = execFileSync(
        'git',
        [
          '--git-dir',
          fixture.bareDir,
          'log',
          '-1',
          '--format=%an|%ae',
          'refs/heads/editorial/glossario-mais-valia',
        ],
        { encoding: 'utf-8' },
      ).trim();
      expect(pushedAuthor).toBe(
        'estudemarxismo-cms[bot]|369241951+estudemarxismo-cms[bot]@users.noreply.github.com',
      );

      // 6. Sync de PR mergeado muda o rascunho automaticamente para published
      const syncPrRes = await req(
        `/api/drafts/${draft.id}/sync-pr`,
        TEST_EMAILS.webmaster,
        'POST',
      );
      expect(syncPrRes.status).toBe(200);
      const syncPrJson = (await syncPrRes.json()) as { status: string };
      expect(syncPrJson.status).toBe('published');
    } finally {
      close();
      fixture.cleanup();
    }
  });

  it('gera JWT RS256 do GitHub App, obtém token de instalação e cria PR via fetch', async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pem = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString();
    const base64Key = Buffer.from(pem, 'utf-8').toString('base64');

    const mockFetch = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.endsWith('/access_tokens')) {
        return new Response(
          JSON.stringify({
            token: 'ghs_ephemeral_token',
            expires_at: new Date(Date.now() + 3600_000).toISOString(),
          }),
          { status: 201 },
        );
      }
      return new Response(
        JSON.stringify({
          number: 99,
          html_url: 'https://github.com/estudemarxismo/site/pull/99',
          state: 'open',
        }),
        { status: 201 },
      );
    }) as unknown as typeof fetch;

    const client = createGitHubAppClient({
      appId: '12345',
      installationId: '67890',
      privateKeyBase64: base64Key,
      owner: 'estudemarxismo',
      repo: 'site',
      fetchImpl: mockFetch,
    });

    const pr = await client.createPullRequest({
      title: '[CMS] glossario: Teste',
      head: 'editorial/glossario-teste',
      base: 'main',
      body: 'Teste',
    });

    expect(pr.number).toBe(99);
    expect(pr.url).toBe('https://github.com/estudemarxismo/site/pull/99');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});
