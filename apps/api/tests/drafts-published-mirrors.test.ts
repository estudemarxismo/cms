// @vitest-environment node
/**
 * Fixture de estado **pós-sync** (espelhos `published`).
 *
 * Lacuna exposta pelo bug "Rascunhos listando o acervo publicado": nenhum teste
 * simulava o estado pós-`syncSiteCatalogToDatabase` (espelhos `published` do
 * acervo do site no SQLite). Sem esse estado, o default "Todos os ativos"
 * (`GET /api/drafts` sem `status`) listando TUDO passava verde.
 *
 * Este teste roda o `syncSiteCatalogToDatabase` **real** (sem rede, sem git)
 * contra um diretório de fixture que imita um clone do `estudemarxismo/site`
 * (`src/content/<tipo>/pt-br/*`) e prova:
 *   1. `GET /api/drafts` sem status → só ATIVOS (nunca published);
 *   2. `?status=published` explícito → lista os espelhos;
 *   3. `?status=all` → mesmo default ATIVOS;
 *   4. o sync cria exatamente N itens `published` e é **idempotente** (2× → mesmas contagens).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { contentItems, contentRevisions, users } from '../src/db/schema.js';
import { SiteRepoService } from '../src/git/site-repo.js';
import { syncSiteCatalogToDatabase } from '../src/services/catalog-sync.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

/** Escreve um `.mdx` da coleção (frontmatter MDX + corpo), criando os diretórios. */
function writeMdx(repoPath: string, type: string, slug: string, frontmatter: string): void {
  const dir = join(repoPath, 'src', 'content', type, 'pt-br');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${slug}.mdx`), `---\n${frontmatter}\n---\n\nCorpo do verbete.\n`, 'utf-8');
}

/** Escreve um `.json` da coleção (trilhas/timeline), criando os diretórios. */
function writeJson(repoPath: string, type: string, slug: string, data: Record<string, unknown>): void {
  const dir = join(repoPath, 'src', 'content', type, 'pt-br');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${slug}.json`), `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
}

/**
 * Cria um diretório de fixture que imita um clone do site, com 4 itens de acervo
 * `publicado` distribuídos por coleções (`textos` ×2, `analises` ×1, `glossario` ×1)
 * e um `.git` vazio para `hasClone()` reconhecer o clone. Nenhuma rede/git é usada.
 */
function createSiteFixture(): string {
  const repoPath = mkdtempSync(join(tmpdir(), 'cms-postsync-fixture-'));
  tempDirs.push(repoPath);
  mkdirSync(join(repoPath, '.git'), { recursive: true });

  writeMdx(
    repoPath,
    'textos',
    'o-capital',
    [
      'titulo: O Capital',
      'status: publicado',
      'licenca: CC BY-SA 4.0',
      'fonte_nome: Editorial Próprio',
      'revisao_direitos_autorais: true',
      'categoria_principal: economia-politica',
      'autor: Karl Marx',
      'autor_slug: karl-marx',
    ].join('\n'),
  );
  writeMdx(
    repoPath,
    'textos',
    'manifesto-comunista',
    [
      'titulo: Manifesto Comunista',
      'status: publicado',
      'licenca: Dominio Publico',
      'fonte_nome: Editorial Próprio',
      'revisao_direitos_autorais: true',
      'categoria_principal: materialismo-historico',
      'autor: Karl Marx',
      'autor_slug: karl-marx',
    ].join('\n'),
  );
  writeMdx(
    repoPath,
    'analises',
    'crise-do-capital',
    [
      'titulo: A Crise do Capital',
      'status: publicado',
      'licenca: CC BY-SA 4.0',
      'fonte_nome: Editorial Próprio',
      'revisao_direitos_autorais: true',
      'categoria_principal: economia-politica',
      'autor: Autoria Coletiva',
      'autor_slug: autoria-coletiva',
    ].join('\n'),
  );
  writeMdx(
    repoPath,
    'glossario',
    'mais-valia',
    [
      'titulo: Mais-Valia',
      'status: publicado',
      'licenca: CC BY-SA 4.0',
      'fonte_nome: Editorial Próprio',
      'revisao_direitos_autorais: true',
      'categoria_principal: economia-politica',
      'definicao_curta: Extração do trabalho excedente.',
    ].join('\n'),
  );

  writeJson(repoPath, 'trilhas', 'primeiros-passos', {
    titulo: 'Primeiros Passos',
    status: 'publicado',
    licenca: 'CC BY-SA 4.0',
    fonte_nome: 'Editorial Próprio',
    revisao_direitos_autorais: true,
    categoria_principal: 'materialismo-historico',
  });

  return repoPath;
}

/** Monta o app com um `SiteRepoService` real apontando para a fixture (sem rede). */
function setup() {
  const repoPath = createSiteFixture();
  const siteRepo = new SiteRepoService({
    repoPath,
    remoteUrl: 'https://example.invalid/site.git',
  });

  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: 'webmaster@estudemarxismo.test',
    initialWebmasterName: 'Pedro Webmaster',
  });

  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token, sub: token }),
    siteRepo,
  });

  const req = async (
    path: string,
    email: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<Response> =>
    app.request(path, {
      method: init.method ?? 'GET',
      headers: {
        'Cf-Access-Jwt-Assertion': email,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });

  return { db, close, req, siteRepo, repoPath };
}

async function countPublishedMirrors(db: ReturnType<typeof setup>['db']): Promise<number> {
  const rows = await db
    .select({ id: contentRevisions.id })
    .from(contentRevisions)
    .where(eq(contentRevisions.workflowStatus, 'published'))
    .all();
  return rows.length;
}

async function countContentItems(db: ReturnType<typeof setup>['db']): Promise<number> {
  const rows = await db.select({ id: contentItems.id }).from(contentItems).all();
  return rows.length;
}

describe('Fixture pós-sync (espelhos published) — default ATIVOS e idempotência do sync', () => {
  it('sync real cria N itens published, é idempotente (2×) e o default de /api/drafts nunca lista os espelhos', async () => {
    const { db, close, req, siteRepo } = setup();
    try {
      const webmaster = (
        await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, 'webmaster@estudemarxismo.test'))
          .get()
      )!;
      expect(webmaster).toBeDefined();

      // ---- 2. Cobertura do sync + idempotência ---------------------------------
      const first = await syncSiteCatalogToDatabase(db, siteRepo, webmaster.id);
      // N = 5 itens de acervo na fixture (textos×2 + analises×1 + glossario×1 + trilhas×1).
      const N = 5;
      expect(first.syncedItems).toBe(N);
      expect(first.byType).toEqual({
        textos: 2,
        analises: 1,
        glossario: 1,
        trilhas: 1,
        timeline: 0,
      });

      const publishedAfterFirst = await countPublishedMirrors(db);
      expect(publishedAfterFirst).toBe(N);
      expect(await countContentItems(db)).toBe(N);

      // Captura as revisões espelhadas para comparar após o re-sync.
      const revsAfterFirst = (
        await db
          .select({ id: contentRevisions.id })
          .from(contentRevisions)
          .where(eq(contentRevisions.workflowStatus, 'published'))
          .all()
      )
        .map((r) => r.id)
        .sort();

      // Re-sync: mesma operação deve atualizar in-place — sem duplicatas.
      const second = await syncSiteCatalogToDatabase(db, siteRepo, webmaster.id);
      expect(second.syncedItems).toBe(N);
      expect(second.byType).toEqual(first.byType);

      const publishedAfterSecond = await countPublishedMirrors(db);
      expect(publishedAfterSecond).toBe(N);
      expect(await countContentItems(db)).toBe(N);

      const revsAfterSecond = (
        await db
          .select({ id: contentRevisions.id })
          .from(contentRevisions)
          .where(eq(contentRevisions.workflowStatus, 'published'))
          .all()
      )
        .map((r) => r.id)
        .sort();
      // Idempotência: nenhuma revisão nova foi criada (mesmos IDs).
      expect(revsAfterSecond).toEqual(revsAfterFirst);

      // Cada content_item tem exatamente 1 revisão published e o published_revision_id aponta para ela.
      const items = await db
        .select({ id: contentItems.id, publishedRevisionId: contentItems.publishedRevisionId })
        .from(contentItems)
        .all();
      for (const item of items) {
        expect(item.publishedRevisionId).toBeTruthy();
        const revs = await db
          .select({ id: contentRevisions.id })
          .from(contentRevisions)
          .where(
            and(
              eq(contentRevisions.contentItemId, item.id),
              eq(contentRevisions.workflowStatus, 'published'),
            ),
          )
          .all();
        expect(revs).toHaveLength(1);
        expect(revs[0].id).toBe(item.publishedRevisionId);
      }

      // ---- 1. Fixture ativa: 1 rascunho "de verdade" --------------------------
      const createDraft = await req('/api/drafts', 'webmaster@estudemarxismo.test', {
        method: 'POST',
        body: {
          targetType: 'textos',
          slug: 'rascunho-ativo-pos-sync',
          title: 'Rascunho ativo pós-sync',
          payload: { categoria_principal: 'materialismo-historico', resumo: 'Em edição.' },
          bodyMdx: '## Em edição\nRascunho.',
        },
      });
      expect(createDraft.status).toBe(201);
      const created = (await createDraft.json()) as { draft: Draft };
      expect(created.draft.status).toBe('draft');

      // ---- 1a. Sem status → SÓ ativos (nunca os espelhos published) -----------
      const noStatus = (await (
        await req('/api/drafts', 'webmaster@estudemarxismo.test')
      ).json()) as { drafts: Draft[] };
      expect(noStatus.drafts).toHaveLength(1);
      expect(noStatus.drafts.map((d) => d.id)).toEqual([created.draft.id]);
      expect(noStatus.drafts.every((d) => d.status !== 'published')).toBe(true);
      expect(noStatus.drafts[0].status).toBe('draft');

      // ---- 1b. ?status=published explícito → lista os espelhos ---------------
      const published = (await (
        await req('/api/drafts?status=published', 'webmaster@estudemarxismo.test')
      ).json()) as { drafts: Draft[] };
      expect(published.drafts).toHaveLength(N);
      expect(published.drafts.every((d) => d.status === 'published')).toBe(true);
      // Prova que continuam acessíveis e NÃO incluem o rascunho ativo.
      expect(published.drafts.map((d) => d.id)).not.toContain(created.draft.id);

      // ---- 1c. ?status=all → mesmo comportamento do sem-status ---------------
      const all = (await (
        await req('/api/drafts?status=all', 'webmaster@estudemarxismo.test')
      ).json()) as { drafts: Draft[] };
      expect(all.drafts.map((d) => d.id)).toEqual(noStatus.drafts.map((d) => d.id));
      expect(all.drafts).toHaveLength(1);
      expect(all.drafts.every((d) => d.status !== 'published')).toBe(true);
    } finally {
      close();
    }
  });
});
