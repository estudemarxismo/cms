import type { DatabaseSync } from 'node:sqlite';
import { migration0001NormalizedSchema } from './0001_normalized_schema.js';
import { migration0002SeedCatalogsAndTemplates } from './0002_seed_catalogs_and_templates.js';
import { migration0003LegacyBackfill } from './0003_legacy_backfill.js';
import { migration0004RevisionTrackStepsUniqueOrder } from './0004_revision_track_steps_unique_order.js';
import { migration0005DropRolePermissions } from './0005_drop_role_permissions.js';
import { migration0006ImmutableAuditTables } from './0006_immutable_audit_tables.js';
import { migration0007DropDeadUsersLastLoginAt } from './0007_drop_dead_users_last_login_at.js';
import { migration0008PerfIndexes } from './0008_perf_indexes.js';
import { migration0009PublishRequestsCommitShaObjectFormat } from './0009_publish_requests_commit_sha_object_format.js';
import { migration0010StructureWorkflowStatus } from './0010_structure_workflow_status.js';
import { migration0011CopyrightAudit } from './0011_copyright_audit.js';
import { migration0012FooterStructureSeed } from './0012_footer_structure_seed.js';
import { migration0013FaqStructureSeed } from './0013_faq_structure_seed.js';
import { migration0014RevisionEventsCreatedAtIndex } from './0014_revision_events_created_at_index.js';
import {
  computeLegacyMigrationChecksum,
  computeMigrationChecksum,
  type MigrationDefinition,
} from './types.js';

/** Todas as migrações conhecidas, em ordem de aplicação. */
export const ALL_MIGRATIONS: readonly MigrationDefinition[] = [
  migration0001NormalizedSchema,
  migration0002SeedCatalogsAndTemplates,
  migration0003LegacyBackfill,
  migration0004RevisionTrackStepsUniqueOrder,
  migration0005DropRolePermissions,
  migration0006ImmutableAuditTables,
  migration0007DropDeadUsersLastLoginAt,
  migration0008PerfIndexes,
  migration0009PublishRequestsCommitShaObjectFormat,
  migration0010StructureWorkflowStatus,
  migration0011CopyrightAudit,
  migration0012FooterStructureSeed,
  migration0013FaqStructureSeed,
  migration0014RevisionEventsCreatedAtIndex,
];

function hasTable(sqlite: DatabaseSync, tableName: string): boolean {
  const row = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(tableName) as { name: string } | undefined;
  return Boolean(row);
}

function tableHasColumn(sqlite: DatabaseSync, tableName: string, columnName: string): boolean {
  if (!hasTable(sqlite, tableName)) return false;
  const cols = sqlite.prepare(`PRAGMA table_info(${tableName})`).all() as { name: string }[];
  return cols.some((col) => col.name === columnName);
}

function detectAndStageLegacySchema(sqlite: DatabaseSync): boolean {
  // Se schema_migrations já existe, o banco já está sob controle versionado
  if (hasTable(sqlite, 'schema_migrations')) {
    return false;
  }

  const isLegacy =
    hasTable(sqlite, 'drafts') ||
    (hasTable(sqlite, 'users') && !tableHasColumn(sqlite, 'users', 'role_code'));

  if (!isLegacy) {
    return false;
  }

  // Remove índices antigos que poderiam colidir de nome e renomeia tabelas legadas para staging
  const oldIndexes = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%'")
    .all() as { name: string }[];
  for (const idx of oldIndexes) {
    sqlite.exec(`DROP INDEX IF EXISTS "${idx.name}";`);
  }

  const legacyTables = ['review_comments', 'audit_logs', 'media_assets', 'drafts', 'users'];
  for (const table of legacyTables) {
    if (hasTable(sqlite, table)) {
      sqlite.exec(`ALTER TABLE "${table}" RENAME TO "_legacy_${table}";`);
    }
  }

  return true;
}

/** Resultado de uma execução do runner de migrações. */
export interface MigrationRunResult {
  /** Versões efetivamente aplicadas nesta execução. */
  appliedVersions: string[];
  /** `true` quando um esquema legado (pré-versionado) foi detectado e migrado. */
  migratedFromLegacy: boolean;
}

/**
 * Aplica as migrações pendentes numa transação, com checksum por conteúdo e
 * auto-cura de bases legadas (#58), validando as FKs ao final.
 *
 * @param sqlite Conexão `node:sqlite` (`DatabaseSync`).
 * @returns Versões aplicadas e se houve migração de esquema legado.
 * @throws Error em `checksum mismatch` (migração já aplicada foi alterada) ou violação de FK.
 */
export function runMigrations(sqlite: DatabaseSync): MigrationRunResult {
  const appliedVersions: string[] = [];

  sqlite.exec('PRAGMA foreign_keys = OFF;');
  let migratedFromLegacy = false;

  try {
    sqlite.exec('BEGIN IMMEDIATE;');

    migratedFromLegacy = detectAndStageLegacySchema(sqlite);

    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        checksum TEXT NOT NULL CHECK (length(checksum) = 64),
        applied_at TEXT NOT NULL
      ) STRICT;
    `);

    const appliedRows = sqlite
      .prepare('SELECT version, checksum FROM schema_migrations ORDER BY version ASC')
      .all() as { version: string; checksum: string }[];
    const appliedMap = new Map(appliedRows.map((row) => [row.version, row.checksum]));

    for (const migration of ALL_MIGRATIONS) {
      const checksum = computeMigrationChecksum(migration);
      const existingChecksum = appliedMap.get(migration.version);

      if (existingChecksum) {
        if (existingChecksum === checksum) {
          continue;
        }

        // Auto-heal (#58): bancos criados pelo algoritmo de checksum antigo
        // (sha256 apenas do `source`) são reconhecidos e atualizados para o
        // novo checksum de conteúdo, sem falhar num DB legado válido.
        if (existingChecksum === computeLegacyMigrationChecksum(migration.legacySource)) {
          sqlite
            .prepare('UPDATE schema_migrations SET checksum = ? WHERE version = ?')
            .run(checksum, migration.version);
          appliedMap.set(migration.version, checksum);
          continue;
        }

        throw new Error(
          `Checksum mismatch na migração ${migration.version} (${migration.name}). O conteúdo de uma migração já aplicada mudou. Não altere migrações aplicadas; crie uma nova versão.`,
        );
      }

      migration.up(sqlite);
      sqlite
        .prepare(
          'INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)',
        )
        .run(migration.version, migration.name, checksum, new Date().toISOString());
      appliedVersions.push(migration.version);
    }

    sqlite.exec('COMMIT;');
  } catch (err) {
    try {
      sqlite.exec('ROLLBACK;');
    } catch {
      // ignora se não houver transação ativa
    }
    throw err;
  } finally {
    sqlite.exec('PRAGMA foreign_keys = ON;');
  }

  // Valida integridade referencial de todas as FKs após migração
  const fkViolations = sqlite.prepare('PRAGMA foreign_key_check;').all();
  if (fkViolations.length > 0) {
    throw new Error(
      `Violação de integridade referencial após migrações: ${JSON.stringify(fkViolations.slice(0, 5))}`,
    );
  }

  return { appliedVersions, migratedFromLegacy };
}
