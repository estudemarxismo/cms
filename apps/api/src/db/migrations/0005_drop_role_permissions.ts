import type { MigrationDefinition } from './types.js';

/**
 * Migração 0005 (Issue #58) — remove a tabela morta `role_permissions`.
 *
 * Contexto: `role_permissions` era criada na 0001 e semeada na 0002, mas nunca
 * foi lida pelo código — as permissões são resolvidas em runtime a partir da
 * constante `ROLE_PERMISSIONS` (pacote `@estudemarxismo/shared`) em `app.ts`.
 * A tabela e a definição Drizzle correspondente foram removidas; as migrações
 * 0001/0002 permanecem intactas (imutáveis) e esta migração faz o DROP em bases
 * já existentes ou novas.
 */
const MIGRATION_0005_SQL = 'DROP TABLE IF EXISTS role_permissions;';

/** Migração 0005: remove a tabela morta `role_permissions` (permissões vêm de `ROLE_PERMISSIONS`). */
export const migration0005DropRolePermissions: MigrationDefinition = {
  version: '0005',
  name: 'drop_dead_role_permissions_table',
  source: MIGRATION_0005_SQL,
  legacySource: MIGRATION_0005_SQL,
  up(sqlite) {
    sqlite.exec(MIGRATION_0005_SQL);
  },
};
