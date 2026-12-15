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
  last_edited_by TEXT REFERENCES users(id),
  last_edited_at TEXT,
  reviewer_id TEXT REFERENCES users(id),
  last_reviewed_at TEXT,
  pr_number INTEGER,
  pr_url TEXT,
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_drafts_status ON drafts(status);
CREATE INDEX IF NOT EXISTS idx_drafts_author ON drafts(author_id);
CREATE INDEX IF NOT EXISTS idx_drafts_target_slug ON drafts(target_type, slug);

CREATE TABLE IF NOT EXISTS review_comments (
  id TEXT PRIMARY KEY,
  draft_id TEXT NOT NULL REFERENCES drafts(id),
  author_id TEXT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  deleted_at TEXT,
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

CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL UNIQUE,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  extension TEXT NOT NULL,
  kind TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  alt_text TEXT NOT NULL DEFAULT '',
  storage_path TEXT NOT NULL,
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_media_assets_kind ON media_assets(kind);
CREATE INDEX IF NOT EXISTS idx_media_assets_created ON media_assets(created_at);
`;

function ensureColumnExists(
  sqlite: DatabaseSync,
  table: 'drafts' | 'review_comments' | 'media_assets',
  column: string,
  definition: string,
) {
  const columns = sqlite.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!columns.some((col) => col.name === column)) {
    sqlite.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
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
  }
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec(MIGRATION_SQL);

  // Migração segura para bancos SQLite já existentes (Soft Delete e rastreabilidade editorial)
  ensureColumnExists(sqlite, 'drafts', 'deleted_at', 'TEXT');
  ensureColumnExists(sqlite, 'drafts', 'deleted_by', 'TEXT REFERENCES users(id)');
  ensureColumnExists(sqlite, 'drafts', 'last_edited_by', 'TEXT REFERENCES users(id)');
  ensureColumnExists(sqlite, 'drafts', 'last_edited_at', 'TEXT');
  ensureColumnExists(sqlite, 'drafts', 'last_reviewed_at', 'TEXT');
  ensureColumnExists(sqlite, 'review_comments', 'deleted_at', 'TEXT');
  ensureColumnExists(sqlite, 'media_assets', 'deleted_at', 'TEXT');
  ensureColumnExists(sqlite, 'media_assets', 'deleted_by', 'TEXT REFERENCES users(id)');
  sqlite.exec('CREATE INDEX IF NOT EXISTS idx_drafts_deleted_at ON drafts(deleted_at);');
  sqlite.exec('CREATE INDEX IF NOT EXISTS idx_media_assets_deleted_at ON media_assets(deleted_at);');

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
