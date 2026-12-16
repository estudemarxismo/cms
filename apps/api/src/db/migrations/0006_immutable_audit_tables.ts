import type { MigrationDefinition } from './types.js';

/**
 * Migração 0006 (Fase 4.6 / issue #56) — torna `audit_logs` e `revision_events`
 * **append-only** por imposição do banco.
 *
 * ## Por que
 * As duas tabelas são a trilha de auditoria e o histórico editorial do CMS: o
 * valor delas está em serem *imutáveis*. Nada no código atual as atualiza ou
 * apaga (só `INSERT`/`SELECT`), mas nada **impedia** que um UPDATE/DELETE futuro
 * (um `DELETE FROM users` com cascade, um endpoint de manutenção, um script
 * avulso) reescrevesse o passado. Sem trigger, a garantia dependia de disciplina.
 *
 * ## Como
 * Triggers `BEFORE UPDATE`/`BEFORE DELETE` com `RAISE(ABORT, …)`: a operação
 * falha com uma mensagem explícita e a transação é abortada. São 4 triggers
 * (2 tabelas × 2 operações), criadas com `IF NOT EXISTS` (idempotente, como as
 * demais migrações).
 *
 * Efeitos colaterais aceitos e documentados:
 * - `UPDATE`/`DELETE` nessas tabelas passam a ser impossíveis inclusive para
 *   correções manuais de operador — a correção é inserir um novo registro.
 * - A única saída para reescrever o histórico seria `DROP TRIGGER` + a operação,
 *   o que é um ato explícito e auditável no próprio DDL.
 * - `INSERT` continua livre: é o único caminho de escrita esperado.
 */
const MIGRATION_0006_SQL = `
CREATE TRIGGER IF NOT EXISTS trg_audit_logs_immutable_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs é imutável: UPDATE não é permitido (insira um novo registro)');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_logs_immutable_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs é imutável: DELETE não é permitido (insira um novo registro)');
END;

CREATE TRIGGER IF NOT EXISTS trg_revision_events_immutable_update
BEFORE UPDATE ON revision_events
BEGIN
  SELECT RAISE(ABORT, 'revision_events é imutável: UPDATE não é permitido (insira um novo registro)');
END;

CREATE TRIGGER IF NOT EXISTS trg_revision_events_immutable_delete
BEFORE DELETE ON revision_events
BEGIN
  SELECT RAISE(ABORT, 'revision_events é imutável: DELETE não é permitido (insira um novo registro)');
END;
`;

/** Nomes das triggers — usados pelos testes e por diagnóstico. */
export const IMMUTABILITY_TRIGGERS = [
  'trg_audit_logs_immutable_update',
  'trg_audit_logs_immutable_delete',
  'trg_revision_events_immutable_update',
  'trg_revision_events_immutable_delete',
] as const;

/** Migração 0006: torna `audit_logs` e `revision_events` append-only via triggers. */
export const migration0006ImmutableAuditTables: MigrationDefinition = {
  version: '0006',
  name: 'immutable_audit_logs_and_revision_events',
  source: MIGRATION_0006_SQL,
  legacySource: MIGRATION_0006_SQL,
  up(sqlite) {
    sqlite.exec(MIGRATION_0006_SQL);
  },
};
