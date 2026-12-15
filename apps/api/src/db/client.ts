import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import * as schema from './schema.js';

export type CmsDatabase = SqliteRemoteDatabase<typeof schema>;

export interface DatabaseContext {
  db: CmsDatabase;
  sqlite: DatabaseSync;
  close: () => void;
}

const MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS drafts (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  body_mdx TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft',
  author_id TEXT NOT NULL REFERENCES users(id),
  reviewer_id TEXT REFERENCES users(id),
  pr_number INTEGER,
  pr_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_drafts_status ON drafts(status);
CREATE INDEX IF NOT EXISTS idx_drafts_author ON drafts(author_id);
CREATE INDEX IF NOT EXISTS idx_drafts_target_slug ON drafts(target_type, slug);

CREATE TABLE IF NOT EXISTS review_comments (
  id TEXT PRIMARY KEY,
  draft_id TEXT NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_review_comments_draft ON review_comments(draft_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT REFERENCES users(id),
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
`;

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
  }
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec(MIGRATION_SQL);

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
      const id = randomUUID();
      sqlite
        .prepare(
          'INSERT INTO users (id, email, name, role, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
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
          'INSERT INTO audit_logs (id, actor_id, actor_email, action, entity_type, entity_id, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          randomUUID(),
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
      id: randomUUID(),
      actorId: entry.actorId,
      actorEmail: entry.actorEmail,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      metadataJson: JSON.stringify(entry.metadata ?? {}),
      createdAt: new Date().toISOString(),
    })
    .run();
}
