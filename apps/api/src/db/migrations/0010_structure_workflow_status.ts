import type { MigrationDefinition } from './types.js';

/**
 * Migração 0010 (Issue #51 / Fase 3.0) — `workflow_status` por linha nas tabelas
 * de estrutura do site que hoje são órfãs, conforme **ADR-0012**.
 *
 * Decisão (ADR-0012 §2.1): as tabelas normalizadas do Webmaster ganham um estado
 * editorial **por linha**, com o **enum canônico** de `EDITORIAL_STATUSES`
 * (`@estudemarxismo/shared`): `draft`, `in_review`, `changes_requested`, `pr_open`,
 * `published`, `archived`. O publish/PR (serializar para os arquivos do site) fica
 * para as issues #12–#14 — aqui só o estado editorial + auditoria.
 *
 * Além do `ADD COLUMN`, o ADR-0012 §2.1.6 torna `faq_items.is_published` **legado**
 * (fonte duplicada de verdade): `workflow_status` passa a ser a fonte única do ciclo
 * de vida, então a coluna booleana é **removida** por um *rebuild* da tabela (SQLite
 * não remove coluna com `CHECK`/`STRICT` de forma confiável — mesmo padrão da 0009).
 *
 * Idempotente: guarda por `PRAGMA table_info` (seguro para reexecução direta em
 * testes de higiene de migração). Puramente **aditivo** do ponto de vista de
 * contrato — nenhuma outra coluna/rota existente é tocada.
 */
const WORKFLOW_CHECK =
  "CHECK (workflow_status IN ('draft', 'in_review', 'changes_requested', 'pr_open', 'published', 'archived'))";

/** Tabelas que recebem `workflow_status` via `ADD COLUMN` (ADR-0012 §2.1). */
const ADD_COLUMN_TABLES = ['navigation_items', 'faq_groups', 'site_settings'] as const;

/** DDL da `faq_items` reconstruída: sem `is_published`, com `workflow_status`. */
const FAQ_ITEMS_REBUILD_SQL = `
CREATE TABLE faq_items_rebuild (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES faq_groups(id) ON DELETE RESTRICT,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  link_label TEXT,
  link_href TEXT,
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  workflow_status TEXT NOT NULL DEFAULT 'draft' ${WORKFLOW_CHECK},
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
INSERT INTO faq_items_rebuild (
  id, group_id, question, answer, link_label, link_href, position,
  workflow_status, deleted_at, deleted_by, created_at, updated_at
)
SELECT
  id, group_id, question, answer, link_label, link_href, position,
  'draft', deleted_at, deleted_by, created_at, updated_at
FROM faq_items;
DROP TABLE faq_items;
ALTER TABLE faq_items_rebuild RENAME TO faq_items;
`;

const MIGRATION_0010_INDEX_SQL = `
CREATE INDEX IF NOT EXISTS idx_faq_items_group ON faq_items(group_id, position);
CREATE INDEX IF NOT EXISTS idx_navigation_items_workflow
  ON navigation_items(workflow_status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_faq_groups_workflow
  ON faq_groups(workflow_status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_faq_items_workflow
  ON faq_items(workflow_status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_site_settings_workflow
  ON site_settings(workflow_status, updated_at DESC);
`;

/** Migração 0010: `workflow_status` nas 4 tabelas + remoção de `faq_items.is_published` (idempotente). */
export const migration0010StructureWorkflowStatus: MigrationDefinition = {
  version: '0010',
  name: 'structure_workflow_status',
  source: `ADD COLUMN workflow_status TEXT NOT NULL DEFAULT 'draft' ${WORKFLOW_CHECK} TO ${ADD_COLUMN_TABLES.join(', ')}, faq_items (rebuild, drop is_published); ${MIGRATION_0010_INDEX_SQL}`,
  legacySource: 'structure_workflow_status_v1_2026_12_19',
  up(sqlite) {
    const hasColumn = (table: string, column: string): boolean => {
      const columns = sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
      return columns.some((col) => col.name === column);
    };

    // 1. faq_items: rebuild para remover `is_published` (fonte duplicada) e já trazer `workflow_status`.
    if (hasColumn('faq_items', 'is_published')) {
      sqlite.exec(FAQ_ITEMS_REBUILD_SQL);
    }

    // 2. `workflow_status` nas demais tabelas (e em faq_items se o rebuild não rodou).
    for (const table of ADD_COLUMN_TABLES) {
      if (!hasColumn(table, 'workflow_status')) {
        sqlite.exec(
          `ALTER TABLE ${table} ADD COLUMN workflow_status TEXT NOT NULL DEFAULT 'draft' ${WORKFLOW_CHECK};`,
        );
      }
    }
    if (!hasColumn('faq_items', 'workflow_status')) {
      sqlite.exec(
        `ALTER TABLE faq_items ADD COLUMN workflow_status TEXT NOT NULL DEFAULT 'draft' ${WORKFLOW_CHECK};`,
      );
    }

    sqlite.exec(MIGRATION_0010_INDEX_SQL);
  },
};
