import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import { runMigrations, type MigrationRunResult } from './migrations/runner.js';
import * as schema from './schema.js';
import { generateUuidV7 } from './uuid.js';

export type CmsDatabase = SqliteRemoteDatabase<typeof schema>;

export interface DatabaseContext {
  db: CmsDatabase;
  sqlite: DatabaseSync;
  migrationResult: MigrationRunResult;
  close: () => void;
}

export function createDatabase(
  dbPath: string,
  options: { initialWebmasterEmail?: string; initialWebmasterName?: string } = {},
): DatabaseContext {
  if (dbPath !== ':memory:') {
    mkdirSync(dirname(dbPath), { recursive: true });
  }

  const sqlite = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    sqlite.exec('PRAGMA journal_mode = WAL;');
    sqlite.exec('PRAGMA synchronous = NORMAL;');
  }
  sqlite.exec('PRAGMA busy_timeout = 5000;');
  sqlite.exec('PRAGMA foreign_keys = ON;');

  const migrationResult = runMigrations(sqlite);

  const db = drizzle(
    async (sql, params, method) => {
      const stmt = sqlite.prepare(sql);
      const args = params as SQLInputValue[];

      if (method === 'run') {
        stmt.run(...args);
        return { rows: [] };
      }

      stmt.setReturnArrays(true);
      if (method === 'get') {
        const row = stmt.get(...args) as unknown as unknown[] | undefined;
        return { rows: row as unknown[] };
      }

      const rows = stmt.all(...args) as unknown as unknown[][];
      return { rows };
    },
    { schema },
  );

  const normalizedSeedEmail = options.initialWebmasterEmail?.trim().toLowerCase();
  if (normalizedSeedEmail) {
    const existing = sqlite
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(normalizedSeedEmail) as { id: string } | undefined;

    if (!existing) {
      const now = new Date().toISOString();
      const id = generateUuidV7();
      sqlite
        .prepare(
          'INSERT INTO users (id, email, name, role_code, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          id,
          normalizedSeedEmail,
          options.initialWebmasterName?.trim() || 'Webmaster Inicial',
          'webmaster',
          1,
          now,
          now,
        );

      sqlite
        .prepare(
          'INSERT INTO audit_logs (id, actor_id, actor_email_snapshot, action, entity_type, entity_id, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          generateUuidV7(),
          id,
          normalizedSeedEmail,
          'user.bootstrap_webmaster',
          'user',
          id,
          JSON.stringify({ role: 'webmaster' }),
          now,
        );
    }
  }

  return {
    db,
    sqlite,
    migrationResult,
    close: () => sqlite.close(),
  };
}

export async function recordAuditLog(
  db: CmsDatabase,
  entry: {
    actorId: string | null;
    actorEmail: string;
    action: string;
    entityType: string;
    entityId: string;
    metadata?: Record<string, unknown>;
  },
) {
  await db
    .insert(schema.auditLogs)
    .values({
      id: generateUuidV7(),
      actorId: entry.actorId,
      actorEmailSnapshot: entry.actorEmail,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      metadataJson: JSON.stringify(entry.metadata ?? {}),
      createdAt: new Date().toISOString(),
    })
    .run();
}
