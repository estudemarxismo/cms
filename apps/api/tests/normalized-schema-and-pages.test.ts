import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import type { Draft } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('Fase 2.5.2 (#29) — Modelagem Relacional BCNF/4FN (47 tabelas), Templates, Pages e Backfill Legado', () => {
  it('cria exatamente as 47 tabelas STRICT, aplica migrações versionadas e garante constraints físicas BCNF/4FN', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cms-schema-test-'));
    tempDirs.push(dir);
    const dbPath = join(dir, 'cms.db');

    const ctx1 = createDatabase(dbPath, {
      initialWebmasterEmail: 'wm@estudemarxismo.test',
      initialWebmasterName: 'Pedro Webmaster',
    });

    try {
      expect(ctx1.migrationResult.appliedVersions).toEqual([
        '0001',
        '0002',
        '0003',
        '0004',
        '0005',
        '0006',
        '0007',
        '0008',
        '0009',
        '0010',
        '0011',
        '0012',
        '0013',
        '0014',
      ]);
      expect(ctx1.migrationResult.migratedFromLegacy).toBe(false);

      // Verifica contagem exata das 47 tabelas do DER v2 (48 - role_permissions, removida na 0005)
      const tables = ctx1.sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .all() as { name: string }[];
      expect(tables).toHaveLength(47);

      // Verifica schema_migrations gravada com checksum SHA-256
      const migrations = ctx1.sqlite
        .prepare('SELECT version, name, checksum FROM schema_migrations ORDER BY version')
        .all() as { version: string; name: string; checksum: string }[];
      expect(migrations.map((m) => m.version)).toEqual([
        '0001',
        '0002',
        '0003',
        '0004',
        '0005',
        '0006',
        '0007',
        '0008',
        '0009',
        '0010',
        '0011',
        '0012',
        '0013',
        '0014',
      ]);
      for (const m of migrations) {
        expect(m.checksum).toHaveLength(64);
      }

      // Verifica STRICT mode rejeitando tipo inválido em coluna INTEGER
      expect(() => {
        ctx1.sqlite
          .prepare("INSERT INTO languages (code, name, is_default, is_active) VALUES ('fr', 'Français', 'nao-inteiro', 1)")
          .run();
      }).toThrow();

      // Verifica trigger de compatibilidade de template (template de trilha em texto clássico deve falhar)
      const wm = ctx1.sqlite.prepare("SELECT id FROM users WHERE email = 'wm@estudemarxismo.test'").get() as {
        id: string;
      };
      const cat = ctx1.sqlite.prepare("SELECT id FROM categories WHERE slug = 'economia-politica'").get() as {
        id: string;
      };
      const src = ctx1.sqlite.prepare("SELECT id FROM sources WHERE slug = 'editorial-proprio'").get() as {
        id: string;
      };
      const trackTpl = ctx1.sqlite.prepare("SELECT id FROM content_templates WHERE code = 'track-guided'").get() as {
        id: string;
      };

      const now = new Date().toISOString();
      ctx1.sqlite
        .prepare(
          "INSERT INTO content_items (id, content_type, language_code, slug, lifecycle_status, created_by, created_at, updated_at) VALUES ('item-1', 'textos', 'pt-br', 'o-capital', 'rascunho', ?, ?, ?)",
        )
        .run(wm.id, now, now);

      expect(() => {
        ctx1.sqlite
          .prepare(
            "INSERT INTO content_revisions (id, content_item_id, revision_number, content_template_id, workflow_status, version, title, summary, body_mdx, category_id, license_code, source_id, copyright_reviewed, created_by, created_at, updated_at) VALUES ('rev-bad', 'item-1', 1, ?, 'draft', 1, 'O Capital', '', '', ?, 'CC BY-SA 4.0', ?, 0, ?, ?, ?)",
          )
          .run(trackTpl.id, cat.id, src.id, wm.id, now, now);
      }).toThrow(/CONTENT_TEMPLATE_TYPE_MISMATCH/);

      // Verifica BCNF em Quizzes: uq_quiz_one_correct_option impede 2 alternativas corretas
      ctx1.sqlite
        .prepare(
          "INSERT INTO content_items (id, content_type, language_code, slug, lifecycle_status, created_by, created_at, updated_at) VALUES ('track-1', 'trilhas', 'pt-br', 'primeiros-passos', 'rascunho', ?, ?, ?)",
        )
        .run(wm.id, now, now);
      ctx1.sqlite
        .prepare(
          "INSERT INTO content_revisions (id, content_item_id, revision_number, workflow_status, version, title, summary, body_mdx, category_id, license_code, source_id, copyright_reviewed, created_by, created_at, updated_at) VALUES ('rev-track-1', 'track-1', 1, 'draft', 1, 'Primeiros Passos', '', '', ?, 'CC BY-SA 4.0', ?, 0, ?, ?, ?)",
        )
        .run(cat.id, src.id, wm.id, now, now);
      ctx1.sqlite
        .prepare(
          "INSERT INTO revision_track_details (revision_id, profile_code, suggested_pace, total_time_min) VALUES ('rev-track-1', 'total-iniciante', '15 min/dia', 45)",
        )
        .run();
      ctx1.sqlite
        .prepare(
          "INSERT INTO revision_track_steps (id, revision_id, step_order, title, target_content_item_id, estimated_time_min, objective) VALUES ('step-1', 'rev-track-1', 1, 'Etapa 1', 'item-1', 15, 'Ler capítulo 1')",
        )
        .run();
      ctx1.sqlite
        .prepare(
          "INSERT INTO track_step_quizzes (id, track_step_id, position, question, explanation) VALUES ('quiz-1', 'step-1', 1, 'O que é mercadoria?', 'Explicação completa.')",
        )
        .run();
      ctx1.sqlite
        .prepare(
          "INSERT INTO track_quiz_options (id, quiz_id, option_order, option_text, is_correct) VALUES ('opt-0', 'quiz-1', 0, 'Opção A', 1)",
        )
        .run();
      expect(() => {
        ctx1.sqlite
          .prepare(
            "INSERT INTO track_quiz_options (id, quiz_id, option_order, option_text, is_correct) VALUES ('opt-1', 'quiz-1', 1, 'Opção B', 1)",
          )
          .run();
      }).toThrow();
    } finally {
      ctx1.close();
    }

    // Reabrir o mesmo banco deve ser 100% idempotente
    const ctx2 = createDatabase(dbPath);
    try {
      expect(ctx2.migrationResult.appliedVersions).toEqual([]);
      expect(ctx2.migrationResult.migratedFromLegacy).toBe(false);
    } finally {
      ctx2.close();
    }
  });

  it('garante 1 revisão aberta por obra, optimistic locking, proteção de categoria em uso, usageCount de mídia e CRUD completo de Pages + Templates', async () => {
    const mediaDir = mkdtempSync(join(tmpdir(), 'cms-pages-media-'));
    tempDirs.push(mediaDir);

    const { db, close } = createDatabase(':memory:', {
      initialWebmasterEmail: 'wm@estudemarxismo.test',
      initialWebmasterName: 'Pedro Webmaster',
    });

    const app = createApp({
      db,
      nodeEnv: 'development',
      devAuthEmail: 'wm@estudemarxismo.test',
      mediaDir,
    });

    try {
      // 1. Upload de mídia e uso automático dentro de um rascunho
      const form = new FormData();
      form.append('file', new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'diagrama.png', { type: 'image/png' }));
      const upRes = await app.request('/api/media', { method: 'POST', body: form });
      expect(upRes.status).toBe(201);
      const { asset } = (await upRes.json()) as {
        asset: { id: string; filename: string; sha256: string; url: string; usageCount: number };
      };
      expect(asset.sha256).toHaveLength(64);
      expect(asset.usageCount).toBe(0);

      // 2. Cria rascunho de texto com múltiplos autores, template classic-parallel e referência à mídia
      const createRes = await app.request('/api/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'textos',
          slug: 'manifesto-comunista',
          title: 'Manifesto do Partido Comunista',
          templateCode: 'classic-parallel',
          payload: {
            resumo: 'Obra fundadora de 1848.',
            autores: [
              { nome: 'Karl Marx', slug: 'karl-marx' },
              { nome: 'Friedrich Engels', slug: 'friedrich-engels' },
            ],
            ano: 1848,
            categoria_principal: 'materialismo-historico',
            nivel_leitura: 'iniciante',
            tempo_leitura_min: 15,
            conceitos_chave: ['luta-de-classes'],
            licenca: 'Dominio Publico',
            fonte_nome: 'Marxists Internet Archive',
            fonte_url: 'https://www.marxists.org/portugues/marx/1848/ManifestoDoPartidoComunista/',
            revisao_direitos_autorais: true,
          },
          bodyMdx: `Texto introdutório.\n\n<Midia src="${asset.url}" alt="Diagrama" />`,
        }),
      });
      expect(createRes.status).toBe(201);
      const { draft } = (await createRes.json()) as { draft: Draft };
      expect(draft.version).toBe(1);
      expect(draft.contentTemplateCode).toBe('classic-parallel');
      expect((draft.payload.autores as { slug: string }[]).map((a) => a.slug)).toEqual([
        'karl-marx',
        'friedrich-engels',
      ]);

      // Decisão #1: tentar abrir segundo rascunho ativo para o mesmo conteúdo retorna 409 REVISION_ALREADY_OPEN
      const dupRes = await app.request('/api/drafts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'textos',
          slug: 'manifesto-comunista',
          title: 'Duplicado',
        }),
      });
      expect(dupRes.status).toBe(409);

      // Optimistic locking: PATCH com expectedVersion antigo retorna 409; com versão atual incrementa para 2
      const stalePatch = await app.request(`/api/drafts/${draft.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Conflito', expectedVersion: 99 }),
      });
      expect(stalePatch.status).toBe(409);

      const okPatch = await app.request(`/api/drafts/${draft.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Manifesto do Partido Comunista (1848)', expectedVersion: 1 }),
      });
      expect(okPatch.status).toBe(200);
      expect(((await okPatch.json()) as { draft: Draft }).draft.version).toBe(2);

      // usageCount da mídia agora reflete vínculo automático em revision_media
      const mediaListRes = await app.request('/api/media');
      const mediaList = (await mediaListRes.json()) as { assets: { id: string; usageCount: number }[] };
      expect(mediaList.assets.find((a) => a.id === asset.id)?.usageCount).toBe(1);

      // Autores foram persistidos como entidades canônicas em /api/catalog/authors
      const authorsRes = await app.request('/api/catalog/authors');
      const authorsJson = (await authorsRes.json()) as { authors: { slug: string; name: string }[] };
      expect(authorsJson.authors.map((a) => a.slug)).toContain('karl-marx');
      expect(authorsJson.authors.map((a) => a.slug)).toContain('friedrich-engels');

      // Categoria em uso não pode sofrer Soft Delete (409 CATEGORY_IN_USE — Issue #14)
      const catsRes = await app.request('/api/catalog/categories');
      const catsJson = (await catsRes.json()) as { categories: { id: string; slug: string }[] };
      const matCat = catsJson.categories.find((c) => c.slug === 'materialismo-historico')!;
      const delCatRes = await app.request(`/api/catalog/categories/${matCat.id}`, { method: 'DELETE' });
      expect(delCatRes.status).toBe(409);

      // 3. Templates (contentTemplates + pageTemplates com slots)
      const tplRes = await app.request('/api/catalog/templates');
      expect(tplRes.status).toBe(200);
      const tplJson = (await tplRes.json()) as {
        contentTemplates: { code: string; contentType: string }[];
        pageTemplates: { code: string; slots: { slotKey: string }[] }[];
      };
      expect(tplJson.contentTemplates.some((t) => t.code === 'classic-parallel')).toBe(true);
      expect(tplJson.pageTemplates.some((t) => t.code === 'support-campaign')).toBe(true);
      const supportTpl = tplJson.pageTemplates.find((t) => t.code === 'support-campaign')!;
      expect(supportTpl.slots.map((s) => s.slotKey)).toContain('support_cards');

      // 4. Pages + Page Templates + Troca de Template preservando blocos órfãos + Proteção de System Page
      const createPageRes = await app.request('/api/pages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: 'apoie',
          routePath: '/apoie/',
          pageTemplateCode: 'support-campaign',
          title: 'Apoie o Estude Marxismo',
          subtitle: 'Projeto livre e sem fins lucrativos.',
          metaTitle: 'Apoie — Estude Marxismo',
          blocks: [
            { slotKey: 'hero', blockKind: 'rich_text', title: 'Por que apoiar', bodyMdx: 'Texto hero', position: 0 },
            { slotKey: 'support_cards', blockKind: 'card_grid', title: 'Formas de apoio', bodyMdx: 'PIX e catarse', position: 1 },
          ],
        }),
      });
      expect(createPageRes.status).toBe(201);
      const { page } = (await createPageRes.json()) as {
        page: {
          id: string;
          routePath: string;
          template: { code: string };
          blocks: { slotKey: string | null; title: string }[];
        };
      };
      expect(page.template.code).toBe('support-campaign');
      expect(page.blocks).toHaveLength(2);

      // Troca template para landing-modular: slot 'hero' remapeia, 'support_cards' vira órfão preservado (slotKey: null)
      const switchTplRes = await app.request(`/api/pages/${page.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pageTemplateCode: 'landing-modular' }),
      });
      expect(switchTplRes.status).toBe(200);
      const switched = ((await switchTplRes.json()) as {
        page: { template: { code: string }; blocks: { slotKey: string | null; title: string }[] };
      }).page;
      expect(switched.template.code).toBe('landing-modular');
      expect(switched.blocks.find((b) => b.title === 'Por que apoiar')?.slotKey).toBe('hero');
      expect(switched.blocks.find((b) => b.title === 'Formas de apoio')?.slotKey).toBeNull();

      // Soft Delete e Restore da página
      expect((await app.request(`/api/pages/${page.id}`, { method: 'DELETE' })).status).toBe(200);
      expect((await app.request(`/api/pages/${page.id}`)).status).toBe(404);
      expect((await app.request(`/api/pages/${page.id}/restore`, { method: 'POST' })).status).toBe(200);
      expect((await app.request(`/api/pages/${page.id}`)).status).toBe(200);
    } finally {
      close();
    }
  });

  it('migra automaticamente banco SQLite legado (5 tabelas) para as 47 tabelas sem perda de dados (zero data loss)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cms-legacy-migration-'));
    tempDirs.push(dir);
    const dbPath = join(dir, 'legacy.db');
    const sampleFile = join(dir, 'capa.png');
    writeFileSync(sampleFile, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]));

    // 1. Constrói um banco exatamente no esquema legado antigo (5 tabelas)
    const legacy = new DatabaseSync(dbPath);
    legacy.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        role TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE drafts (
        id TEXT PRIMARY KEY,
        target_type TEXT NOT NULL,
        slug TEXT NOT NULL,
        title TEXT NOT NULL,
        payload_json TEXT NOT NULL DEFAULT '{}',
        body_mdx TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'draft',
        author_id TEXT NOT NULL REFERENCES users(id),
        last_edited_by TEXT REFERENCES users(id),
        last_edited_at TEXT,
        reviewer_id TEXT REFERENCES users(id),
        last_reviewed_at TEXT,
        pr_number INTEGER,
        pr_url TEXT,
        deleted_at TEXT,
        deleted_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE review_comments (
        id TEXT PRIMARY KEY,
        draft_id TEXT NOT NULL REFERENCES drafts(id),
        author_id TEXT NOT NULL REFERENCES users(id),
        body TEXT NOT NULL,
        deleted_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT REFERENCES users(id),
        actor_email TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );
      CREATE TABLE media_assets (
        id TEXT PRIMARY KEY,
        filename TEXT NOT NULL UNIQUE,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        extension TEXT NOT NULL,
        kind TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        alt_text TEXT NOT NULL DEFAULT '',
        storage_path TEXT NOT NULL,
        uploaded_by TEXT NOT NULL REFERENCES users(id),
        deleted_at TEXT,
        deleted_by TEXT REFERENCES users(id),
        created_at TEXT NOT NULL
      );
    `);

    const t1 = '2026-12-10T10:00:00.000Z';
    const t2 = '2026-12-10T11:00:00.000Z';
    legacy
      .prepare('INSERT INTO users VALUES (?, ?, ?, ?, 1, ?, ?)')
      .run('user-wm-legacy', 'wm@estudemarxismo.test', 'Pedro Legacy', 'webmaster', t1, t1);
    legacy
      .prepare('INSERT INTO users VALUES (?, ?, ?, ?, 1, ?, ?)')
      .run('user-wr-legacy', 'clara@estudemarxismo.test', 'Clara Legacy', 'escritor', t1, t1);

    legacy
      .prepare(
        'INSERT INTO drafts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?)',
      )
      .run(
        'draft-legacy-1',
        'textos',
        'ideologia-alema',
        'A Ideologia Alemã',
        JSON.stringify({
          resumo: 'Crítica da filosofia alemã.',
          autores: [
            { nome: 'Karl Marx', slug: 'karl-marx' },
            { nome: 'Friedrich Engels', slug: 'friedrich-engels' },
          ],
          ano: 1846,
          categoria_principal: 'filosofia-dialetica',
          nivel_leitura: 'intermediario',
          tempo_leitura_min: 20,
          licenca: 'Dominio Publico',
          fonte_nome: 'Marxists Internet Archive',
          fonte_url: 'https://www.marxists.org/portugues/marx/1845/ideologia-alema-oe/',
          revisao_direitos_autorais: true,
        }),
        'Os filósofos apenas interpretaram o mundo.',
        'changes_requested',
        'user-wr-legacy',
        'user-wr-legacy',
        t2,
        'user-wm-legacy',
        t2,
        15,
        'https://github.com/estudemarxismo/site/pull/15',
        t1,
        t2,
      );

    legacy
      .prepare(
        'INSERT INTO drafts VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, NULL, ?, ?, ?, ?)',
      )
      .run(
        'draft-legacy-deleted',
        'analises',
        'rascunho-lixeira',
        'Rascunho na Lixeira',
        '{}',
        '',
        'draft',
        'user-wr-legacy',
        t2,
        'user-wr-legacy',
        t1,
        t2,
      );

    legacy
      .prepare('INSERT INTO review_comments VALUES (?, ?, ?, ?, NULL, ?)')
      .run('comment-legacy-1', 'draft-legacy-1', 'user-wm-legacy', 'Revisar citação da página 4.', t2);

    legacy
      .prepare('INSERT INTO audit_logs VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run('audit-legacy-1', 'user-wr-legacy', 'clara@estudemarxismo.test', 'draft.created', 'draft', 'draft-legacy-1', '{}', t1);

    legacy
      .prepare('INSERT INTO media_assets VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?)')
      .run('media-legacy-1', '2026-12-10-capa-aaaa1111.png', 'capa.png', 'image/png', 'png', 'image', 6, 'Capa', sampleFile, 'user-wr-legacy', t1);

    legacy.close();

    // 2. Abre com o novo createDatabase -> dispara migração automática 0001 + 0002 + 0003
    const migrated = createDatabase(dbPath);
    try {
      expect(migrated.migrationResult.migratedFromLegacy).toBe(true);
      expect(migrated.migrationResult.appliedVersions).toEqual([
        '0001',
        '0002',
        '0003',
        '0004',
        '0005',
        '0006',
        '0007',
        '0008',
        '0009',
        '0010',
        '0011',
        '0012',
        '0013',
        '0014',
      ]);

      // Nenhum vestígio das tabelas _legacy_* deve restar
      const leftover = migrated.sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '_legacy_%'")
        .all();
      expect(leftover).toHaveLength(0);

      // Acessa via API normal e verifica preservação integral de IDs, autores, comentários, mídia e lixeira
      const app = createApp({
        db: migrated.db,
        nodeEnv: 'development',
        devAuthEmail: 'wm@estudemarxismo.test',
        mediaDir: dir,
      });

      const detailRes = await app.request('/api/drafts/draft-legacy-1');
      expect(detailRes.status).toBe(200);
      const detail = (await detailRes.json()) as {
        draft: Draft;
        comments: { id: string; body: string }[];
      };
      expect(detail.draft.id).toBe('draft-legacy-1');
      expect(detail.draft.status).toBe('changes_requested');
      expect(detail.draft.prNumber).toBe(15);
      expect((detail.draft.payload.autores as { slug: string }[]).map((a) => a.slug)).toEqual([
        'karl-marx',
        'friedrich-engels',
      ]);
      expect(detail.comments).toHaveLength(1);
      expect(detail.comments[0].id).toBe('comment-legacy-1');

      const trashRes = await app.request('/api/drafts?onlyDeleted=true');
      const trash = (await trashRes.json()) as { drafts: Draft[] };
      expect(trash.drafts.map((d) => d.id)).toContain('draft-legacy-deleted');

      const historyRes = await app.request('/api/drafts/draft-legacy-1/history');
      const history = (await historyRes.json()) as { events: { kind: string }[] };
      expect(history.events.map((e) => e.kind)).toContain('created');

      const mediaRes = await app.request('/api/media');
      const media = (await mediaRes.json()) as {
        assets: { id: string; sha256: string; kind: string }[];
      };
      expect(media.assets).toHaveLength(1);
      expect(media.assets[0].id).toBe('media-legacy-1');
      expect(media.assets[0].sha256).toHaveLength(64);
      expect(media.assets[0].kind).toBe('image');
    } finally {
      migrated.close();
    }
  });
});
