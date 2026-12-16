/**
 * Fase 4.6 (#56) — migração 0006: `audit_logs` e `revision_events` são append-only.
 *
 * A trilha de auditoria e o histórico editorial só têm valor se forem imutáveis.
 * A migração instala 4 triggers (`BEFORE UPDATE`/`BEFORE DELETE` com `RAISE(ABORT)`)
 * e aqui se prova o bloqueio de fato — não a mera existência do DDL.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../src/db/client.js';
import {
  IMMUTABILITY_TRIGGERS,
  migration0006ImmutableAuditTables,
} from '../src/db/migrations/0006_immutable_audit_tables.js';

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

describe('Fase 4.6 (#56) — triggers de imutabilidade (migração 0006)', () => {
  it('cria as 4 triggers no banco migrado', () => {
    const ctx = createDatabase(newTempDbPath('cms-immutable-'));
    try {
      const triggers = ctx.sqlite
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'trg_%_immutable_%' ORDER BY name",
        )
        .all() as { name: string }[];

      expect(triggers.map((t) => t.name)).toEqual([...IMMUTABILITY_TRIGGERS].sort());

      const version = ctx.sqlite
        .prepare("SELECT version FROM schema_migrations WHERE version = '0006'")
        .get();
      expect(version).toEqual({ version: '0006' });
    } finally {
      ctx.close();
    }
  });

  it('rejeita UPDATE e DELETE em `audit_logs` (ABORT)', () => {
    const ctx = createDatabase(newTempDbPath('cms-immutable-audit-'), {
      initialWebmasterEmail: 'webmaster@estudemarxismo.com.br',
    });
    try {
      // O bootstrap do webmaster já deixou uma linha em audit_logs.
      const before = ctx.sqlite.prepare('SELECT COUNT(*) AS n FROM audit_logs').get() as {
        n: number;
      };
      expect(before.n).toBeGreaterThan(0);

      expect(() =>
        ctx.sqlite.prepare("UPDATE audit_logs SET action = 'adulterado'").run(),
      ).toThrow(/audit_logs é imutável: UPDATE não é permitido/);

      expect(() => ctx.sqlite.prepare('DELETE FROM audit_logs').run()).toThrow(
        /audit_logs é imutável: DELETE não é permitido/,
      );

      const after = ctx.sqlite.prepare('SELECT COUNT(*) AS n FROM audit_logs').get() as {
        n: number;
      };
      expect(after.n).toBe(before.n);
      const intact = ctx.sqlite
        .prepare('SELECT COUNT(*) AS n FROM audit_logs WHERE action = ?')
        .get('adulterado') as { n: number };
      expect(intact.n).toBe(0);
    } finally {
      ctx.close();
    }
  });

  it('rejeita UPDATE e DELETE em `revision_events` (ABORT)', () => {
    const ctx = createDatabase(newTempDbPath('cms-immutable-events-'), {
      initialWebmasterEmail: 'webmaster@estudemarxismo.com.br',
    });
    try {
      const actor = ctx.sqlite.prepare('SELECT id FROM users LIMIT 1').get() as { id: string };
      const now = new Date().toISOString();
      // `revision_events` exige exatamente um dos alvos (CHECK): criamos um item real.
      ctx.sqlite
        .prepare(
          `INSERT INTO content_items
             (id, content_type, slug, lifecycle_status, created_by, created_at, updated_at)
           VALUES (?, 'textos', 'item-trigger', 'rascunho', ?, ?, ?)`,
        )
        .run('ci-0006', actor.id, now, now);

      const insert = ctx.sqlite.prepare(
        `INSERT INTO revision_events
           (id, content_item_id, page_id, content_revision_id, page_revision_id, actor_id,
            event_type, from_status, to_status, note, created_at)
         VALUES (?, 'ci-0006', NULL, NULL, NULL, ?, 'created', NULL, NULL, NULL, ?)`,
      );
      insert.run('ev-0006', actor.id, now);

      expect(() =>
        ctx.sqlite.prepare("UPDATE revision_events SET event_type = 'adulterado'").run(),
      ).toThrow(/revision_events é imutável: UPDATE não é permitido/);

      expect(() => ctx.sqlite.prepare('DELETE FROM revision_events').run()).toThrow(
        /revision_events é imutável: DELETE não é permitido/,
      );

      const rows = ctx.sqlite
        .prepare('SELECT id, event_type FROM revision_events')
        .all() as { id: string; event_type: string }[];
      expect(rows).toEqual([{ id: 'ev-0006', event_type: 'created' }]);
    } finally {
      ctx.close();
    }
  });

  it('mantém INSERT liberado (append-only, não read-only)', () => {
    const ctx = createDatabase(newTempDbPath('cms-immutable-insert-'), {
      initialWebmasterEmail: 'webmaster@estudemarxismo.com.br',
    });
    try {
      const insertAudit = ctx.sqlite.prepare(
        `INSERT INTO audit_logs
           (id, actor_id, actor_email_snapshot, action, entity_type, entity_id, metadata_json, created_at)
         VALUES (?, NULL, 'system', 'teste.append', 'request', 'req-1', '{}', ?)`,
      );
      expect(() => insertAudit.run('audit-0006', new Date().toISOString())).not.toThrow();

      const count = ctx.sqlite
        .prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'teste.append'")
        .get() as { n: number };
      expect(count.n).toBe(1);
    } finally {
      ctx.close();
    }
  });

  it('é idempotente: rodar a 0006 de novo não quebra nem duplica triggers', () => {
    const db = new DatabaseSync(':memory:');
    try {
      db.exec(`
        CREATE TABLE audit_logs (id TEXT PRIMARY KEY, action TEXT NOT NULL);
        CREATE TABLE revision_events (id TEXT PRIMARY KEY, event_type TEXT NOT NULL);
      `);

      expect(() => migration0006ImmutableAuditTables.up(db)).not.toThrow();
      expect(() => migration0006ImmutableAuditTables.up(db)).not.toThrow();

      const triggers = db
        .prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'trigger'")
        .get() as { n: number };
      expect(triggers.n).toBe(IMMUTABILITY_TRIGGERS.length);
    } finally {
      db.close();
    }
  });

  it('aplica a 0006 num banco pré-existente que ainda não a tinha', () => {
    // O banco legado é montado pelo caminho real de migração (`normalized-schema-and-pages.test.ts`
    // cobre o backfill completo); aqui basta provar que a 0006 entra na mesma passada e
    // que as triggers valem no banco resultante.
    const dbPath = newTempDbPath('cms-immutable-legacy-');
    const created = createDatabase(dbPath, { initialWebmasterEmail: 'wm@estudemarxismo.com.br' });
    created.close();

    // Reabre simulando um banco pré-0006: remove a migração e as triggers.
    const pre0006 = new DatabaseSync(dbPath);
    pre0006.exec(`
      DROP TRIGGER IF EXISTS trg_audit_logs_immutable_update;
      DROP TRIGGER IF EXISTS trg_audit_logs_immutable_delete;
      DROP TRIGGER IF EXISTS trg_revision_events_immutable_update;
      DROP TRIGGER IF EXISTS trg_revision_events_immutable_delete;
      DELETE FROM schema_migrations WHERE version = '0006';
    `);
    pre0006.close();

    const migrated = createDatabase(dbPath);
    try {
      expect(migrated.migrationResult.appliedVersions).toEqual(['0006']);
      expect(() =>
        migrated.sqlite.prepare("UPDATE audit_logs SET action = 'adulterado'").run(),
      ).toThrow(/audit_logs é imutável/);
      // O dado pré-existente continua íntegro e consultável.
      const rows = migrated.sqlite
        .prepare('SELECT action FROM audit_logs')
        .all() as { action: string }[];
      expect(rows.map((r) => r.action)).toContain('user.bootstrap_webmaster');
    } finally {
      migrated.close();
    }
  });
});
