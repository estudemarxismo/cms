import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../src/db/client.js';
import { migration0001NormalizedSchema } from '../src/db/migrations/0001_normalized_schema.js';
import { migration0009PublishRequestsCommitShaObjectFormat } from '../src/db/migrations/0009_publish_requests_commit_sha_object_format.js';

/**
 * P0 de produção (17/12): o repositório `estudemarxismo/site` está em formato de
 * objeto **sha256** (SHAs de 64 chars) e o `CHECK` de `publish_requests.commit_sha`
 * só permitia 40 → o `INSERT` do publish falhava com `CHECK constraint failed`
 * (HTTP 500). A migração 0009 faz o *rebuild* da tabela para aceitar 40 **ou** 64.
 *
 * Estes casos fecham o buraco: nenhuma fixture usava um SHA-256 real.
 */

const SHA1 = 'a'.repeat(40);
const SHA256 = 'b'.repeat(64);

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

function newTempDbPath(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return join(dir, 'cms.db');
}

/** Insere um `publish_requests` cru (sem depender do drizzle) com o SHA informado. */
function insertPublishRequest(
  db: DatabaseSync,
  id: string,
  commitSha: string | null,
  requestedBy = 'user-actor',
): void {
  db.prepare(
    `INSERT INTO publish_requests
       (id, scope, content_revision_id, page_revision_id, requested_by, branch_name,
        commit_sha, pr_number, pr_url, pr_status, ci_status, error_message, merged_at,
        created_at, updated_at)
     VALUES (?, 'content', NULL, NULL, ?, 'editorial/teste', ?, 7,
             'https://github.com/estudemarxismo/site/pull/7', 'open', 'queued', NULL, NULL,
             '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
  ).run(id, requestedBy, commitSha);
}

/**
 * Abre um SQLite cru **sem** FK constraints: estes casos isolam o `CHECK` de
 * `commit_sha` (a integridade referencial é coberta por outros testes). Sem isso,
 * o `requested_by` apontaria para um `users` inexistente. (`node:sqlite` liga as
 * FKs por padrão.)
 */
function openRawDb(): DatabaseSync {
  return new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
}


function tableIndexes(db: DatabaseSync, table: string): string[] {
  return (
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all(table) as { name: string }[]
  ).map((row) => row.name);
}

describe('P0 — publish_requests.commit_sha aceita SHA-1 (40) e SHA-256 (64)', () => {
  it('reproduz o bug e o corrige numa base EXISTENTE (dado de 40 preservado)', () => {
    const db = openRawDb();
    try {
      // Base pré-0009: só a 0001 aplicada → CHECK antigo (length = 40).
      migration0001NormalizedSchema.up(db);
      insertPublishRequest(db, 'pr-legado', SHA1);

      // Reprodução do P0: o SHA-256 do site era rejeitado pelo CHECK antigo.
      const before = db
        .prepare('SELECT sql FROM sqlite_master WHERE type = ? AND name = ?')
        .get('table', 'publish_requests') as { sql: string };
      expect(before.sql).toContain('length(commit_sha) = 40');
      expect(() => insertPublishRequest(db, 'pr-sha256-antes', SHA256)).toThrow(
        /CHECK constraint failed/,
      );

      // Aplica o rebuild.
      migration0009PublishRequestsCommitShaObjectFormat.up(db);

      // (i) A linha de 40 chars sobrevive intacta.
      const preserved = db
        .prepare('SELECT id, commit_sha FROM publish_requests WHERE id = ?')
        .get('pr-legado') as { id: string; commit_sha: string };
      expect(preserved).toEqual({ id: 'pr-legado', commit_sha: SHA1 });

      // (ii) Agora o SHA-256 de 64 entra.
      expect(() => insertPublishRequest(db, 'pr-sha256-depois', SHA256)).not.toThrow();
      const stored = db
        .prepare('SELECT commit_sha FROM publish_requests WHERE id = ?')
        .get('pr-sha256-depois') as { commit_sha: string };
      expect(stored.commit_sha).toBe(SHA256);

      // Os três índices da tabela foram recriados pelo rebuild.
      const indexes = tableIndexes(db, 'publish_requests');
      expect(indexes).toEqual([
        'idx_publish_requests_content_rev',
        'idx_publish_requests_page_rev',
        'idx_publish_requests_status',
      ]);

      // A tabela temporária do rebuild não vaza.
      const leftover = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
        .get('publish_requests_rebuild');
      expect(leftover).toBeUndefined();
    } finally {
      db.close();
    }
  });

  it('a 0009 é idempotente (re-executar reconstrói a partir do estado atual)', () => {
    const db = openRawDb();
    try {
      migration0001NormalizedSchema.up(db);
      insertPublishRequest(db, 'pr-1', SHA1);
      migration0009PublishRequestsCommitShaObjectFormat.up(db);
      expect(() => migration0009PublishRequestsCommitShaObjectFormat.up(db)).not.toThrow();

      const row = db
        .prepare('SELECT commit_sha FROM publish_requests WHERE id = ?')
        .get('pr-1') as { commit_sha: string };
      expect(row.commit_sha).toBe(SHA1);
    } finally {
      db.close();
    }
  });

  it('o CHECK pós-0009 ainda REJEITA comprimentos ≠ 40/64', () => {
    const db = openRawDb();
    try {
      migration0001NormalizedSchema.up(db);
      migration0009PublishRequestsCommitShaObjectFormat.up(db);

      expect(() => insertPublishRequest(db, 'pr-41', 'c'.repeat(41))).toThrow(
        /CHECK constraint failed/,
      );
      expect(() => insertPublishRequest(db, 'pr-63', 'c'.repeat(63))).toThrow(
        /CHECK constraint failed/,
      );
      expect(() => insertPublishRequest(db, 'pr-39', 'c'.repeat(39))).toThrow(
        /CHECK constraint failed/,
      );
      // NULL continua permitido (placeholdres sem commit ainda).
      expect(() => insertPublishRequest(db, 'pr-null', null)).not.toThrow();
    } finally {
      db.close();
    }
  });

  it('aplica numa base NOVA (a 0009 é registrada e o CHECK já aceita 64)', () => {
    const dbPath = newTempDbPath('cms-sha-obj-format-');
    const webmasterEmail = 'webmaster@estudemarxismo.test';
    const ctx = createDatabase(dbPath, { initialWebmasterEmail: webmasterEmail });
    try {
      const versions = (
        ctx.sqlite.prepare('SELECT version FROM schema_migrations ORDER BY version').all() as {
          version: string;
        }[]
      ).map((row) => row.version);
      expect(versions).toContain('0009');

      // A FK `requested_by` exige um usuário real: usa o webmaster semeado.
      const webmaster = ctx.sqlite
        .prepare('SELECT id FROM users WHERE email = ?')
        .get(webmasterEmail) as { id: string };

      // Em base nova, um SHA-256 já entra sem qualquer passo manual.
      expect(() =>
        insertPublishRequest(ctx.sqlite, 'pr-novo-256', SHA256, webmaster.id),
      ).not.toThrow();
      expect(() =>
        insertPublishRequest(ctx.sqlite, 'pr-novo-40', SHA1, webmaster.id),
      ).not.toThrow();

      const indexes = tableIndexes(ctx.sqlite, 'publish_requests');
      expect(indexes).toEqual([
        'idx_publish_requests_content_rev',
        'idx_publish_requests_page_rev',
        'idx_publish_requests_status',
      ]);
    } finally {
      ctx.close();
    }
  });
});
