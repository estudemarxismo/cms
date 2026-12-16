import type { MigrationDefinition } from './types.js';

/**
 * Migração 0008 (Issue #70 / Fase 6) — índices de performance para as LISTAS.
 *
 * Contexto: `EXPLAIN QUERY PLAN` (script `scripts/perf-profile-queries.ts`,
 * documentado em `docs/performance-queries.md`) mostrou `SCAN TABLE` sem índice
 * em quatro listas quentes:
 *  - rascunhos de conteúdo (`GET /api/drafts` → `listDraftsFiltered`): ordena por
 *    `content_revisions.updated_at DESC`;
 *  - rascunhos estruturais do webmaster (mesma rota, via `page_revisions`
 *    filtradas por `page_template_id`): ordena por `updated_at DESC`;
 *  - páginas (`GET /api/pages`): ordena por `pages.route_path ASC`;
 *  - catálogos (`categories`, `authors`, `content_templates`).
 *
 * Índices puramente **aditivos** (não mudam colunas nem contratos); criados com
 * `IF NOT EXISTS` para serem idempotentes em bases novas e existentes. Nomes
 * explícitos `idx_...`, seguindo a convenção da 0001.
 *
 * Não substitui os índices parciais já existentes na 0001
 * (`idx_content_revisions_workflow`, `idx_content_items_type_status`, etc.):
 * apenas cobre os `ORDER BY` que ficavam em `USE TEMP B-TREE FOR ORDER BY`.
 */
const MIGRATION_0008_SQL = `
CREATE INDEX IF NOT EXISTS idx_content_revisions_updated_at
  ON content_revisions(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_page_revisions_template_updated_at
  ON page_revisions(page_template_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_pages_route_path
  ON pages(route_path);
CREATE INDEX IF NOT EXISTS idx_pages_updated_at
  ON pages(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_categories_position
  ON categories(position, code);
CREATE INDEX IF NOT EXISTS idx_authors_name
  ON authors(name);
CREATE INDEX IF NOT EXISTS idx_content_templates_type_name
  ON content_templates(content_type, name);
`;

/** Migração 0008: índices de cobertura de ordenação/filtro das listas (idempotente). */
export const migration0008PerfIndexes: MigrationDefinition = {
  version: '0008',
  name: 'perf_indexes_for_lists',
  source: MIGRATION_0008_SQL,
  legacySource: MIGRATION_0008_SQL,
  up(sqlite) {
    sqlite.exec(MIGRATION_0008_SQL);
  },
};
