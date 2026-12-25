import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { createDatabase } from '../src/db/client.js';
import { migration0004RevisionTrackStepsUniqueOrder } from '../src/db/migrations/0004_revision_track_steps_unique_order.js';
import { migration0005DropRolePermissions } from '../src/db/migrations/0005_drop_role_permissions.js';
import { migration0007DropDeadUsersLastLoginAt } from '../src/db/migrations/0007_drop_dead_users_last_login_at.js';
import { migration0008PerfIndexes } from '../src/db/migrations/0008_perf_indexes.js';
import { migration0014RevisionEventsCreatedAtIndex } from '../src/db/migrations/0014_revision_events_created_at_index.js';
import { ALL_MIGRATIONS, runMigrations } from '../src/db/migrations/runner.js';
import {
  computeLegacyMigrationChecksum,
  computeMigrationChecksum,
  type MigrationDefinition,
} from '../src/db/migrations/types.js';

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

function rawChecksums(sqlite: DatabaseSync): Map<string, string> {
  const rows = sqlite
    .prepare('SELECT version, checksum FROM schema_migrations ORDER BY version')
    .all() as { version: string; checksum: string }[];
  return new Map(rows.map((r) => [r.version, r.checksum]));
}

describe('Fase 4.8 (#58) — Higiene técnica do migrator', () => {
  describe('checksum por conteúdo', () => {
    it('grava, num DB novo, o checksum de conteúdo de cada migração', () => {
      const dbPath = newTempDbPath('cms-checksum-new-');
      const ctx = createDatabase(dbPath);
      try {
        const stored = rawChecksums(ctx.sqlite);
        expect(stored.size).toBe(ALL_MIGRATIONS.length);
        for (const migration of ALL_MIGRATIONS) {
          expect(stored.get(migration.version)).toBe(computeMigrationChecksum(migration));
        }
      } finally {
        ctx.close();
      }
    });

    it('altera o checksum quando o conteúdo (source ou corpo do up) muda', () => {
      const base: MigrationDefinition = {
        version: '9x1',
        name: 'base',
        source: 'CREATE TABLE a (id TEXT);',
        legacySource: 'base-v1',
        up() {
          void 'corpo-a';
        },
      };
      const otherSource: MigrationDefinition = { ...base, source: 'CREATE TABLE a (id TEXT, b TEXT);' };
      const otherBody: MigrationDefinition = {
        ...base,
        up() {
          void 'corpo-b';
        },
      };
      const sameContent: MigrationDefinition = { ...base, up: base.up };

      expect(computeMigrationChecksum(base)).not.toBe(computeMigrationChecksum(otherSource));
      expect(computeMigrationChecksum(base)).not.toBe(computeMigrationChecksum(otherBody));
      // Mesma substância → mesmo checksum (determinístico).
      expect(computeMigrationChecksum(base)).toBe(computeMigrationChecksum(sameContent));
    });

    it('é determinístico entre execuções do migrator (idempotência de checksum)', () => {
      const dbPath = newTempDbPath('cms-checksum-idem-');
      const ctx1 = createDatabase(dbPath);
      const first = rawChecksums(ctx1.sqlite);
      ctx1.close();

      const ctx2 = createDatabase(dbPath);
      try {
        expect(ctx2.migrationResult.appliedVersions).toEqual([]);
        expect(rawChecksums(ctx2.sqlite)).toEqual(first);
      } finally {
        ctx2.close();
      }
    });
  });

  describe('auto-heal de banco legado (algoritmo antigo: sha256(source))', () => {
    it('reconhece e cura os checksums sem falhar num DB legado válido', () => {
      const dbPath = newTempDbPath('cms-legacy-heal-');
      const created = createDatabase(dbPath);
      created.close();

      // Simula um DB gravado pelo algoritmo antigo.
      const raw = new DatabaseSync(dbPath);
      const legacyHashes = new Map<string, string>();
      for (const migration of ALL_MIGRATIONS) {
        const legacy = computeLegacyMigrationChecksum(migration.legacySource);
        legacyHashes.set(migration.version, legacy);
        raw
          .prepare('UPDATE schema_migrations SET checksum = ? WHERE version = ?')
          .run(legacy, migration.version);
      }
      raw.close();

      const healed = createDatabase(dbPath);
      try {
        // Não lançou e nada foi reaplicado.
        expect(healed.migrationResult.appliedVersions).toEqual([]);
        const stored = rawChecksums(healed.sqlite);
        for (const migration of ALL_MIGRATIONS) {
          // Deixou de ser o hash legado...
          expect(stored.get(migration.version)).not.toBe(legacyHashes.get(migration.version));
          // ...e passou a ser o checksum de conteúdo atual.
          expect(stored.get(migration.version)).toBe(computeMigrationChecksum(migration));
        }
      } finally {
        healed.close();
      }
    });

    it('aborta com erro claro quando o conteúdo aplicado foi adulterado', () => {
      const dbPath = newTempDbPath('cms-tamper-');
      const db = new DatabaseSync(dbPath);
      try {
        runMigrations(db);
        db.prepare('UPDATE schema_migrations SET checksum = ? WHERE version = ?').run(
          'f'.repeat(64),
          '0001',
        );
        expect(() => runMigrations(db)).toThrow(/Checksum mismatch na migração 0001/);
      } finally {
        db.close();
      }
    });
  });

  describe('migração 0004 — UNIQUE(revision_id, step_order) nomeado', () => {
    it('faz dedup defensiva e cria o índice único nomeado', () => {
      const db = new DatabaseSync(':memory:');
      try {
        db.exec(`
          CREATE TABLE revision_track_steps (
            id TEXT PRIMARY KEY,
            revision_id TEXT NOT NULL,
            step_order INTEGER NOT NULL,
            title TEXT NOT NULL,
            target_content_item_id TEXT NOT NULL,
            estimated_time_min INTEGER NOT NULL,
            objective TEXT NOT NULL,
            reflection_question TEXT
          );
          CREATE TABLE track_step_quizzes (
            id TEXT PRIMARY KEY,
            track_step_id TEXT NOT NULL,
            position INTEGER NOT NULL,
            question TEXT NOT NULL,
            explanation TEXT NOT NULL
          );
          CREATE TABLE track_quiz_options (
            id TEXT PRIMARY KEY,
            quiz_id TEXT NOT NULL,
            option_order INTEGER NOT NULL,
            option_text TEXT NOT NULL,
            is_correct INTEGER NOT NULL
          );
        `);

        const insertStep = db.prepare(
          'INSERT INTO revision_track_steps (id, revision_id, step_order, title, target_content_item_id, estimated_time_min, objective) VALUES (?, ?, ?, ?, ?, ?, ?)',
        );
        insertStep.run('step-a', 'rev-1', 1, 'A', 'item-1', 10, 'obj');
        insertStep.run('step-dup', 'rev-1', 1, 'Duplicada', 'item-1', 10, 'obj'); // duplicata de (rev-1, 1)
        insertStep.run('step-b', 'rev-1', 2, 'B', 'item-1', 10, 'obj');
        db.prepare(
          'INSERT INTO track_step_quizzes (id, track_step_id, position, question, explanation) VALUES (?, ?, ?, ?, ?)',
        ).run('quiz-dup', 'step-dup', 1, 'Q', 'E');
        db.prepare(
          'INSERT INTO track_quiz_options (id, quiz_id, option_order, option_text, is_correct) VALUES (?, ?, ?, ?, ?)',
        ).run('opt-dup', 'quiz-dup', 0, 'O', 1);

        // Executa a migração (dedup + índice).
        migration0004RevisionTrackStepsUniqueOrder.up(db);

        const remaining = db
          .prepare('SELECT id FROM revision_track_steps ORDER BY revision_id, step_order')
          .all() as { id: string }[];
        // Mantém a de menor rowid (a mais antiga) de cada (revision_id, step_order).
        expect(remaining.map((r) => r.id)).toEqual(['step-a', 'step-b']);
        // Dependentes da linha removida foram limpos.
        expect(db.prepare('SELECT COUNT(*) AS n FROM track_step_quizzes').get()).toEqual({ n: 0 });
        expect(db.prepare('SELECT COUNT(*) AS n FROM track_quiz_options').get()).toEqual({ n: 0 });

        const index = db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'ux_revision_track_steps_order'",
          )
          .get();
        expect(index).toEqual({ name: 'ux_revision_track_steps_order' });

        // Estado final: (revision_id, step_order) não pode mais duplicar.
        expect(() =>
          insertStep.run('step-dup-2', 'rev-1', 1, 'X', 'item-1', 10, 'obj'),
        ).toThrow(/UNIQUE constraint failed: revision_track_steps\.revision_id, revision_track_steps\.step_order/);

        // Idempotente: rodar de novo não quebra.
        expect(() => migration0004RevisionTrackStepsUniqueOrder.up(db)).not.toThrow();
      } finally {
        db.close();
      }
    });
  });

  describe('migração 0005 — remove role_permissions (tabela morta)', () => {
    it('remove a tabela numa base nova', () => {
      const dbPath = newTempDbPath('cms-drop-rp-');
      const ctx = createDatabase(dbPath);
      try {
        const rp = ctx.sqlite
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'role_permissions'")
          .get();
        expect(rp).toBeUndefined();

        const migrations = ctx.sqlite
          .prepare('SELECT version FROM schema_migrations ORDER BY version')
          .all() as { version: string }[];
        expect(migrations.map((m) => m.version)).toContain('0005');
      } finally {
        ctx.close();
      }
    });

    it('a 0005 é idempotente mesmo sem a tabela', () => {
      const db = new DatabaseSync(':memory:');
      try {
        expect(() => migration0005DropRolePermissions.up(db)).not.toThrow();
        expect(() => migration0005DropRolePermissions.up(db)).not.toThrow();
      } finally {
        db.close();
      }
    });
  });

  describe('migração 0007 — remove users.last_login_at (coluna morta)', () => {
    it('remove a coluna numa base nova', () => {
      const dbPath = newTempDbPath('cms-drop-lla-');
      const ctx = createDatabase(dbPath);
      try {
        const columns = ctx.sqlite
          .prepare('PRAGMA table_info(users)')
          .all() as { name: string }[];
        expect(columns.map((c) => c.name)).not.toContain('last_login_at');

        const migrations = ctx.sqlite
          .prepare('SELECT version FROM schema_migrations ORDER BY version')
          .all() as { version: string }[];
        expect(migrations.map((m) => m.version)).toContain('0007');
      } finally {
        ctx.close();
      }
    });

    it('a 0007 é idempotente mesmo sem a coluna', () => {
      const db = new DatabaseSync(':memory:');
      try {
        db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL);');
        expect(() => migration0007DropDeadUsersLastLoginAt.up(db)).not.toThrow();
        expect(() => migration0007DropDeadUsersLastLoginAt.up(db)).not.toThrow();
      } finally {
        db.close();
      }
    });
  });

  describe('migração 0008 — índices de performance das listas (#70)', () => {
    const EXPECTED_INDEXES = [
      'idx_content_revisions_updated_at',
      'idx_page_revisions_template_updated_at',
      'idx_pages_route_path',
      'idx_pages_updated_at',
      'idx_categories_position',
      'idx_authors_name',
      'idx_content_templates_type_name',
    ];

    it('cria os índices numa base nova (aplicada pelo runner)', () => {
      const dbPath = newTempDbPath('cms-perf-idx-');
      const ctx = createDatabase(dbPath);
      try {
        const present = (
          ctx.sqlite
            .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
            .all() as { name: string }[]
        ).map((r) => r.name);
        for (const name of EXPECTED_INDEXES) {
          expect(present).toContain(name);
        }
        const versions = (
          ctx.sqlite.prepare('SELECT version FROM schema_migrations ORDER BY version').all() as {
            version: string;
          }[]
        ).map((m) => m.version);
        expect(versions).toContain('0008');
      } finally {
        ctx.close();
      }
    });

    it('a 0008 é idempotente (re-executar não lança)', () => {
      const dbPath = newTempDbPath('cms-perf-idx-idem-');
      const ctx = createDatabase(dbPath);
      try {
        expect(() => migration0008PerfIndexes.up(ctx.sqlite)).not.toThrow();
        expect(() => migration0008PerfIndexes.up(ctx.sqlite)).not.toThrow();
      } finally {
        ctx.close();
      }
    });
  });

  describe('migração 0014 — índice revision_events(created_at DESC) para o recentActivity (#198, A10)', () => {
    const INDEX_NAME = 'idx_revision_events_created_at';

    it('cria o índice (created_at DESC) numa base nova (aplicada pelo runner)', () => {
      const dbPath = newTempDbPath('cms-rev-events-idx-');
      const ctx = createDatabase(dbPath);
      try {
        const row = ctx.sqlite
          .prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?")
          .get(INDEX_NAME) as { sql: string } | undefined;
        expect(row?.sql).toMatch(/ON revision_events\(\s*created_at DESC\s*\)/i);

        const versions = (
          ctx.sqlite.prepare('SELECT version FROM schema_migrations ORDER BY version').all() as {
            version: string;
          }[]
        ).map((m) => m.version);
        expect(versions).toContain('0014');
      } finally {
        ctx.close();
      }
    });

    it('a 0014 é idempotente (re-executar não lança)', () => {
      const dbPath = newTempDbPath('cms-rev-events-idx-idem-');
      const ctx = createDatabase(dbPath);
      try {
        expect(() => migration0014RevisionEventsCreatedAtIndex.up(ctx.sqlite)).not.toThrow();
        expect(() => migration0014RevisionEventsCreatedAtIndex.up(ctx.sqlite)).not.toThrow();
      } finally {
        ctx.close();
      }
    });
  });
});
