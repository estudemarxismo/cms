import type { MigrationDefinition } from './types.js';

/**
 * Migração 0004 (Issue #58) — garante a unicidade de `(revision_id, step_order)`
 * em `revision_track_steps` através de um índice único **nomeado**
 * (`ux_revision_track_steps_order`), tornando a regra explícita e referenciável
 * (a DDL original da 0001 depende de um `sqlite_autoindex` anônimo).
 *
 * Dedup defensiva: `CREATE UNIQUE INDEX` falha se existirem duplicatas. Antes de
 * criar o índice removemos, de forma documentada, linhas duplicadas de
 * `(revision_id, step_order)`, mantendo a de **menor `rowid`** (a mais antiga) e
 * descartando suas dependências (`track_step_quizzes` → `track_quiz_options`),
 * já que órfãos seriam inválidos. Como o runner roda com `PRAGMA foreign_keys = OFF`,
 * a remoção em cascata abaixo é feita manualmente.
 *
 * Todo o bloco roda dentro da transação (`BEGIN IMMEDIATE … COMMIT`) aberta pelo
 * runner — ver `runMigrations` / Issue #38.
 */
const MIGRATION_0004_SQL = `
DELETE FROM track_quiz_options
WHERE quiz_id IN (
  SELECT id FROM track_step_quizzes
  WHERE track_step_id IN (
    SELECT id FROM revision_track_steps
    WHERE rowid NOT IN (
      SELECT MIN(rowid) FROM revision_track_steps GROUP BY revision_id, step_order
    )
  )
);

DELETE FROM track_step_quizzes
WHERE track_step_id IN (
  SELECT id FROM revision_track_steps
  WHERE rowid NOT IN (
    SELECT MIN(rowid) FROM revision_track_steps GROUP BY revision_id, step_order
  )
);

DELETE FROM revision_track_steps
WHERE rowid NOT IN (
  SELECT MIN(rowid) FROM revision_track_steps GROUP BY revision_id, step_order
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_revision_track_steps_order
  ON revision_track_steps(revision_id, step_order);
`;

/** Migração 0004: cria o índice único nomeado `(revision_id, step_order)` em `revision_track_steps`. */
export const migration0004RevisionTrackStepsUniqueOrder: MigrationDefinition = {
  version: '0004',
  name: 'revision_track_steps_unique_order',
  source: MIGRATION_0004_SQL,
  legacySource: MIGRATION_0004_SQL,
  up(sqlite) {
    sqlite.exec(MIGRATION_0004_SQL);
  },
};
