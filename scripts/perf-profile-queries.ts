/**
 * Script descartável de PERFILAGEM DE QUERIES (Issue #70 / Fase 6).
 *
 * Cria um SQLite temporário, aplica as migrações e semeia um volume ~realista
 * (≈500 drafts, ≈2.000 audit_logs, ≈300 páginas, catálogos) para rodar
 * `EXPLAIN QUERY PLAN` + medição de tempo nas queries das LISTAS.
 *
 * Uso: `npx tsx scripts/perf-profile-queries.ts`
 * NÃO faz parte do runtime; é ferramenta de diagnóstico (pode ser removido
 * depois, mas está versionado para reprodutibilidade). Nunca toca o DB de dev.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { createDatabase } from '../apps/api/src/db/client.js';

const DRAFTS = 500;
const AUDIT_LOGS = 2000;
const PAGES = 300;

const dir = mkdtempSync(join(tmpdir(), 'cms-perf-'));
const dbPath = join(dir, 'perf.db');
const ctx = createDatabase(dbPath, {
  initialWebmasterEmail: 'webmaster@estudemarxismo.test',
  initialWebmasterName: 'Webmaster Perf',
});
const sqlite = ctx.sqlite;

const now = '2026-01-01T00:00:00.000Z';
const webmaster = sqlite
  .prepare('SELECT id FROM users WHERE email = ?')
  .get('webmaster@estudemarxismo.test') as { id: string };
const loginId = webmaster.id;

const catId = (sqlite.prepare('SELECT id FROM categories WHERE slug = ?').get('materialismo-historico') as {
  id: string;
}).id;
const sourceId = (sqlite.prepare('SELECT id FROM sources WHERE slug = ?').get('editorial-proprio') as {
  id: string;
}).id;
const wmTplId = (
  sqlite.prepare("SELECT id FROM page_templates WHERE code = 'webmaster-config'").get() as {
    id: string;
  }
).id;
const instTplId = (
  sqlite.prepare("SELECT id FROM page_templates WHERE code = 'institutional-prose'").get() as {
    id: string;
  }
).id;

function seed() {
  sqlite.exec('BEGIN;');

  const insItem = sqlite.prepare(
    'INSERT INTO content_items (id, content_type, language_code, slug, lifecycle_status, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const insRev = sqlite.prepare(
    'INSERT INTO content_revisions (id, content_item_id, revision_number, workflow_status, version, title, summary, body_mdx, category_id, license_code, source_id, created_by, last_edited_by, last_edited_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const insText = sqlite.prepare(
    'INSERT INTO revision_text_details (revision_id, analysis_kind, short_title, publication_year, reading_level, reading_time_min, highlight_in_timeline) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  const insAuthor = sqlite.prepare(
    'INSERT INTO authors (id, slug, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
  );
  const insRevAuthor = sqlite.prepare(
    'INSERT INTO revision_authors (revision_id, author_id, position) VALUES (?, ?, ?)',
  );

  const STATUSES = ['draft', 'in_review', 'changes_requested', 'pr_open', 'published', 'archived'];
  const TYPES = ['textos', 'analises', 'glossario', 'trilhas'];

  for (let i = 0; i < DRAFTS; i++) {
    const itemId = `item-${i}`;
    const revId = `rev-${i}`;
    const status = STATUSES[i % STATUSES.length];
    const contentType = TYPES[i % TYPES.length];
    const ts = `2026-01-${String((i % 28) + 1).padStart(2, '0')}T00:00:00.000Z`;
    insItem.run(itemId, contentType, 'pt-br', `slug-${i}`, 'rascunho', loginId, ts, ts);
    insRev.run(
      revId,
      itemId,
      1,
      status,
      1,
      `Título ${i}`,
      `Resumo ${i}`,
      `# Corpo MDX ${i}\n`.repeat(20),
      catId,
      'CC BY-SA 4.0',
      sourceId,
      loginId,
      loginId,
      ts,
      ts,
      ts,
    );
    insText.run(revId, null, `Curto ${i}`, 1848, 'iniciante', 10, 0);
    const authorId = `author-${i % 50}`;
    if (i < 50) insAuthor.run(authorId, `autor-${i}`, `Autor ${i}`, now, now);
    insRevAuthor.run(revId, authorId, 0);
  }

  // Páginas do portal (template institucional) + revisões
  const insPage = sqlite.prepare(
    'INSERT INTO pages (id, language_code, slug, route_path, is_system_page, lifecycle_status, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const insPageRev = sqlite.prepare(
    'INSERT INTO page_revisions (id, page_id, revision_number, page_template_id, workflow_status, version, title, body_mdx, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  for (let i = 0; i < PAGES; i++) {
    const pageId = `page-${i}`;
    const ts = `2026-02-${String((i % 28) + 1).padStart(2, '0')}T00:00:00.000Z`;
    insPage.run(pageId, 'pt-br', `sobre-${i}`, `/sobre-${i}/`, 0, 'rascunho', loginId, ts, ts);
    insPageRev.run(
      `prev-${i}`,
      pageId,
      1,
      instTplId,
      'draft',
      1,
      `Página ${i}`,
      '# Corpo'.repeat(10),
      loginId,
      ts,
      ts,
    );
  }

  // Páginas internas do webmaster (rascunhos estruturais) — lista de drafts webmaster
  const insPageRev2 = insPageRev;
  for (let i = 0; i < 60; i++) {
    const pageId = `wmpage-${i}`;
    insPage.run(
      pageId,
      'pt-br',
      `cfg-${i}`,
      `/_webmaster/header/cfg-${i}`,
      1,
      'rascunho',
      loginId,
      now,
      now,
    );
    insPageRev2.run(
      `wmrev-${i}`,
      pageId,
      1,
      wmTplId,
      'draft',
      1,
      `Config ${i}`,
      JSON.stringify({ webmasterArea: 'header', payload: {} }),
      loginId,
      now,
      now,
    );
  }

  // audit_logs
  const insAudit = sqlite.prepare(
    'INSERT INTO audit_logs (id, actor_id, actor_email_snapshot, action, entity_type, entity_id, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const ENTITY_TYPES = ['draft', 'page', 'category', 'user', 'media'];
  for (let i = 0; i < AUDIT_LOGS; i++) {
    const entityType = ENTITY_TYPES[i % ENTITY_TYPES.length];
    const entityId = entityType === 'draft' ? `rev-${i % DRAFTS}` : `${entityType}-${i % 50}`;
    insAudit.run(
      `audit-${i}`,
      loginId,
      'webmaster@estudemarxismo.test',
      `${entityType}.updated`,
      entityType,
      entityId,
      JSON.stringify({ i }),
      `2026-03-${String((i % 28) + 1).padStart(2, '0')}T00:00:00.000Z`,
    );
  }

  sqlite.exec('COMMIT;');
  sqlite.exec('ANALYZE;');
}

seed();

// Modo "before": derruba os índices adicionados pela migração 0008 para
// reproduzir o plano ANTES da otimização. `PERF_MODE=before`.
if (process.env.PERF_MODE === 'before') {
  for (const name of [
    'idx_content_revisions_updated_at',
    'idx_page_revisions_template_updated_at',
    'idx_page_revisions_updated_at',
    'idx_pages_route_path',
    'idx_pages_updated_at',
    'idx_categories_position',
    'idx_authors_name',
    'idx_content_templates_type_name',
  ]) {
    sqlite.exec(`DROP INDEX IF EXISTS ${name};`);
  }
  sqlite.exec('ANALYZE;');
}

interface QueryCase {
  id: string;
  label: string;
  sql: string;
}

const cases: QueryCase[] = [
  {
    id: 'drafts_list_all',
    label: 'Lista de drafts (conteúdo) — sem filtros',
    sql: `SELECT content_revisions.id FROM content_revisions INNER JOIN content_items ON content_revisions.content_item_id = content_items.id WHERE content_revisions.deleted_at IS NULL ORDER BY content_revisions.updated_at DESC`,
  },
  {
    id: 'drafts_list_author_status',
    label: 'Lista de drafts — autor + status (visão do escritor)',
    sql: `SELECT content_revisions.id FROM content_revisions INNER JOIN content_items ON content_revisions.content_item_id = content_items.id WHERE content_revisions.deleted_at IS NULL AND content_revisions.created_by = '${loginId}' AND content_revisions.workflow_status = 'draft' ORDER BY content_revisions.updated_at DESC`,
  },
  {
    id: 'drafts_list_type',
    label: 'Lista de drafts — filtro por tipo de conteúdo',
    sql: `SELECT content_revisions.id FROM content_revisions INNER JOIN content_items ON content_revisions.content_item_id = content_items.id WHERE content_revisions.deleted_at IS NULL AND content_items.content_type = 'textos' ORDER BY content_revisions.updated_at DESC`,
  },
  {
    id: 'drafts_list_deleted',
    label: 'Lista de drafts — lixeira (onlyDeleted)',
    sql: `SELECT content_revisions.id FROM content_revisions INNER JOIN content_items ON content_revisions.content_item_id = content_items.id WHERE content_revisions.deleted_at IS NOT NULL ORDER BY content_revisions.updated_at DESC`,
  },
  {
    id: 'wm_drafts_list',
    label: 'Lista de drafts (webmaster pages)',
    sql: `SELECT page_revisions.id FROM page_revisions WHERE page_revisions.page_template_id = '${wmTplId}' AND page_revisions.deleted_at IS NULL ORDER BY page_revisions.updated_at DESC`,
  },
  {
    id: 'audit_all',
    label: 'Auditoria — sem filtros (mais recentes)',
    sql: `SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 50`,
  },
  {
    id: 'audit_entity',
    label: 'Auditoria — por entidade (entityType+entityId)',
    sql: `SELECT * FROM audit_logs WHERE entity_type = 'draft' AND entity_id = 'rev-5' ORDER BY created_at DESC LIMIT 50`,
  },
  {
    id: 'pages_list',
    label: 'Lista de páginas (ativas)',
    sql: `SELECT * FROM pages WHERE deleted_at IS NULL ORDER BY route_path ASC`,
  },
  {
    id: 'pages_trash',
    label: 'Lista de páginas (lixeira)',
    sql: `SELECT * FROM pages WHERE deleted_at IS NOT NULL ORDER BY updated_at DESC`,
  },
  {
    id: 'page_revisions_by_page',
    label: 'Revisões de uma página (hydrate 1:N)',
    sql: `SELECT page_revisions.* FROM page_revisions INNER JOIN page_templates ON page_revisions.page_template_id = page_templates.id WHERE page_revisions.page_id = 'page-42' ORDER BY page_revisions.revision_number DESC`,
  },
  {
    id: 'catalog_categories',
    label: 'Catálogo — categorias',
    sql: `SELECT * FROM categories WHERE deleted_at IS NULL ORDER BY position ASC, code ASC`,
  },
  {
    id: 'catalog_authors',
    label: 'Catálogo — autores',
    sql: `SELECT * FROM authors WHERE deleted_at IS NULL ORDER BY name ASC`,
  },
  {
    id: 'catalog_contributors',
    label: 'Catálogo — contribuidores',
    sql: `SELECT * FROM contributors WHERE deleted_at IS NULL ORDER BY name ASC`,
  },
  {
    id: 'catalog_templates',
    label: 'Catálogo — templates ativos',
    sql: `SELECT * FROM content_templates WHERE is_active = 1 AND deleted_at IS NULL ORDER BY content_type ASC, name ASC`,
  },
];

function explain(sqlite: DatabaseSync, sql: string): string[] {
  const rows = sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[];
  return rows.map((r) => r.detail);
}

function hasFullScan(details: string[]): boolean {
  return details.some((d) => /SCAN (TABLE )?(?!sqlite_schema)/.test(d) && !/USING (COVERING )?INDEX/.test(d));
}

const results: Record<string, unknown>[] = [];
const out: string[] = [];

out.push(`# Perfil de queries — ${new Date().toISOString()}`);
out.push(`Fixtures: ${DRAFTS} drafts (content_revisions), ${AUDIT_LOGS} audit_logs, ${PAGES} páginas + 60 webmaster`);
out.push('');

for (const c of cases) {
  const plan = explain(sqlite, c.sql);
  const t0 = process.hrtime.bigint();
  const stmt = sqlite.prepare(c.sql);
  // executa 5x para amortizar ruído
  for (let k = 0; k < 5; k++) stmt.all();
  const t1 = process.hrtime.bigint();
  const ms = Number(t1 - t0) / 1e6 / 5;
  const scan = hasFullScan(plan);
  results.push({ id: c.id, label: c.label, ms: Number(ms.toFixed(3)), fullScan: scan, plan });
  out.push(`## ${c.id} — ${c.label}`);
  out.push(`Tempo médio: ${ms.toFixed(3)} ms | scan sem índice: ${scan ? 'SIM ⚠️' : 'não'}`);
  for (const d of plan) out.push(`  - ${d}`);
  out.push('');
}

const report = out.join('\n');
console.log(report);

const outPath = process.env.PERF_OUT ?? join(process.cwd(), 'perf-explain-before.txt');
import('node:fs').then(({ writeFileSync }) => {
  writeFileSync(outPath, `${report}\n`);
  console.log(`\nSalvo em ${outPath}`);
});

ctx.close();
rmSync(dir, { recursive: true, force: true });
