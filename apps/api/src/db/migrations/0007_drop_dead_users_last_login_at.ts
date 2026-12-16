import type { MigrationDefinition } from './types.js';

/**
 * Migração 0007 (Issue #68) — remove a coluna morta `users.last_login_at`.
 *
 * Contexto: `last_login_at` foi criada na 0001 (e documentada no DER), mas nunca
 * foi lida nem escrita em runtime — não há UPDATE, e `mapUserRow` não a expõe.
 * A coluna e a definição Drizzle correspondente foram removidas. As migrações
 * 0001/0002/0003 permanecem intactas (imutáveis); esta migração faz o DROP em
 * bases já existentes ou novas, de forma idempotente.
 *
 * Nota: `ALTER TABLE ... DROP COLUMN` exige SQLite ≥ 3.35 (presente no
 * `node:sqlite` do Node 24/26 usado pelo projeto).
 */
const MIGRATION_0007_SQL = 'ALTER TABLE users DROP COLUMN last_login_at;';

/** Migração 0007: remove a coluna morta `users.last_login_at` (idempotente). */
export const migration0007DropDeadUsersLastLoginAt: MigrationDefinition = {
  version: '0007',
  name: 'drop_dead_users_last_login_at_column',
  source: MIGRATION_0007_SQL,
  legacySource: MIGRATION_0007_SQL,
  up(sqlite) {
    const columns = sqlite.prepare('PRAGMA table_info(users)').all() as { name: string }[];
    const hasColumn = columns.some((column) => column.name === 'last_login_at');
    if (hasColumn) {
      sqlite.exec(MIGRATION_0007_SQL);
    }
  },
};
