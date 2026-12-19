import type { MigrationDefinition } from './types.js';

/**
 * Migração 0011 (Issue #52 / Fase 3.6) — **copyright auditável** no
 * `content_revisions`, preenchendo as lacunas apontadas na auditoria Squad Tech
 * (achado C11, `revisao_direitos_autorais` era um booleano anônimo):
 *
 * - `fonte_origem TEXT` — origem canônica da proveniência (`mia` | `autoral` |
 *   `outro`), substituindo a classificação por regex sobre o `fonte_nome`
 *   (texto livre, contornável). `NULL` = conteúdo legado ainda não classificado
 *   (compatibilidade de leitura).
 * - `obra_terceiros INTEGER NOT NULL DEFAULT 0` — marca conteúdo que reproduz
 *   integralmente obra de terceiros (força `tipo: 'guia'` no schema de análise).
 * - `copyright_reviewed_by TEXT` + `copyright_reviewed_at TEXT` — **responsável**
 *   e **data** da revisão de direitos autorais (antes só existia o booleano).
 *
 * Puramente **aditivo** (novas colunas opcionais/nuláveis para o acervo
 * existente) e **idempotente** (guarda por `PRAGMA table_info`, seguro para
 * reexecução direta em testes de higiene de migração).
 */
const COLUMNS: readonly { name: string; ddl: string }[] = [
  {
    name: 'fonte_origem',
    ddl: "fonte_origem TEXT CHECK (fonte_origem IN ('mia', 'autoral', 'outro'))",
  },
  { name: 'obra_terceiros', ddl: 'obra_terceiros INTEGER NOT NULL DEFAULT 0' },
  {
    name: 'copyright_reviewed_by',
    ddl: 'copyright_reviewed_by TEXT REFERENCES users(id)',
  },
  { name: 'copyright_reviewed_at', ddl: 'copyright_reviewed_at TEXT' },
];

const MIGRATION_0011_INDEX_SQL = `
CREATE INDEX IF NOT EXISTS idx_content_revisions_fonte_origem
  ON content_revisions(fonte_origem);
`;

/** Migração 0011: proveniência auditável no `content_revisions` (idempotente). */
export const migration0011CopyrightAudit: MigrationDefinition = {
  version: '0011',
  name: 'copyright_audit',
  source: `ALTER TABLE content_revisions ADD COLUMN ${COLUMNS.map((c) => c.ddl).join('; ADD COLUMN ')}; ${MIGRATION_0011_INDEX_SQL}`,
  legacySource: 'copyright_audit_v1_2026_12_19',
  up(sqlite) {
    const hasColumn = (column: string): boolean => {
      const columns = sqlite.prepare('PRAGMA table_info(content_revisions)').all() as {
        name: string;
      }[];
      return columns.some((col) => col.name === column);
    };

    for (const { name, ddl } of COLUMNS) {
      if (!hasColumn(name)) {
        sqlite.exec(`ALTER TABLE content_revisions ADD COLUMN ${ddl};`);
      }
    }

    sqlite.exec(MIGRATION_0011_INDEX_SQL);
  },
};
