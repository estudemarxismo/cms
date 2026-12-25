import type { MigrationDefinition } from './types.js';

/**
 * Migração 0014 (Issue #198, achado A10 do parecer `redesign-shell-dashboard`) —
 * índice de ordenação do `recentActivity` do dashboard.
 *
 * Contexto: `GET /api/dashboard/summary` lê os 6 eventos mais recentes de
 * `revision_events` (`ORDER BY created_at DESC LIMIT 6`,
 * `apps/api/src/routes/dashboard.ts`). Os índices da 0001 são todos compostos
 * por alvo (`(content_item_id|page_id|content_revision_id|page_revision_id,
 * created_at DESC)`), então o escopo global (revisor/webmaster) caía em
 * `SCAN revision_events` + `USE TEMP B-TREE FOR ORDER BY`. O índice
 * `(created_at DESC)` deixa o SQLite percorrer a tabela já ordenada e parar
 * no `LIMIT`, sem ordenação em memória.
 *
 * Índice puramente **aditivo** (não muda colunas nem contratos), criado com
 * `IF NOT EXISTS` para ser idempotente em bases novas e existentes. Nome
 * explícito `idx_...`, seguindo a convenção da 0001/0008.
 */
const MIGRATION_0014_SQL = `
CREATE INDEX IF NOT EXISTS idx_revision_events_created_at
  ON revision_events(created_at DESC);
`;

/** Migração 0014: índice `revision_events(created_at DESC)` para o `recentActivity` (idempotente). */
export const migration0014RevisionEventsCreatedAtIndex: MigrationDefinition = {
  version: '0014',
  name: 'revision_events_created_at_index',
  source: MIGRATION_0014_SQL,
  legacySource: MIGRATION_0014_SQL,
  up(sqlite) {
    sqlite.exec(MIGRATION_0014_SQL);
  },
};
