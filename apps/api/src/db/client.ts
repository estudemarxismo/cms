import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { sql } from 'drizzle-orm';
import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import { runMigrations, type MigrationRunResult } from './migrations/runner.js';
import * as schema from './schema.js';
import { generateUuidV7 } from './uuid.js';

/** Banco do CMS: drizzle sobre `node:sqlite` (proxy), tipado pelo schema. */
export type CmsDatabase = SqliteRemoteDatabase<typeof schema>;

/** Contexto do banco: instância drizzle + conexão nativa + resultado das migrações. */
export interface DatabaseContext {
  /** Instância drizzle usada pelas rotas/serviços. */
  db: CmsDatabase;
  /** Conexão `node:sqlite` crua (usada por PRAGMAs/transações). */
  sqlite: DatabaseSync;
  /** Resultado das migrações aplicadas no boot. */
  migrationResult: MigrationRunResult;
  /** Fecha a conexão SQLite. */
  close: () => void;
}

/**
 * Abre o SQLite (WAL, foreign_keys ON), aplica as migrações e (opcionalmente)
 * semeia o webmaster inicial.
 *
 * @param dbPath Caminho do arquivo ou `:memory:` (usado em testes).
 * @param options Semente opcional do webmaster inicial (e-mail/nome).
 * @returns `DatabaseContext` com `db`, `sqlite`, `migrationResult` e `close`.
 * @example
 * ```ts
 * const { db, close } = createDatabase(':memory:');
 * ```
 */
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

/**
 * Transação atômica de escrita (Etapa 0.3 / Issue #38).
 *
 * ## Por que existe
 * O app usa UMA única conexão `node:sqlite` (`DatabaseSync`, síncrona) exposta ao
 * drizzle via `sqlite-proxy`, que NÃO oferece transação nativa (`db.transaction()`).
 * Sem transação, um fluxo que escreve em 4–12 tabelas deixa **estado parcial** se
 * falhar no meio. Este helper agrupa todas as escritas de um request em um único
 * `BEGIN IMMEDIATE … COMMIT`, com `ROLLBACK` + rethrow em caso de erro.
 * (`db.run(sql\`BEGIN IMMEDIATE\`)` é o equivalente, pelo proxy do drizzle, de
 * `sqlite.exec('BEGIN IMMEDIATE')` na conexão compartilhada.)
 *
 * ## Estratégia de aninhamento (documentada)
 * Combinamos **`AsyncLocalStorage`** com uma **fila in-process** (mutex):
 *
 * - A fila serializa apenas as transações de *limite mais externo*. Dois
 *   `BEGIN IMMEDIATE` simultâneos na mesma conexão disparam
 *   `cannot start a transaction within a transaction` (verificado empiricamente),
 *   então cada request aguarda a anterior terminar.
 * - `AsyncLocalStorage` carrega o contexto transacional ao longo da cadeia
 *   assíncrona do request. Assim, uma chamada **aninhada** (mesmo request) detecta
 *   a transação ambiente e simplesmente **participa dela** — não abre um novo
 *   BEGIN nem um SAVEPOINT. É o comportamento pedido para
 *   `syncContentRevisionChildren`, chamado de dentro de fluxos já transacionais.
 * - Distinguir aninhamento (mesma cadeia assíncrona) de concorrência (requests
 *   distintos) é essencial: um contador de profundidade global faria um request
 *   concorrente "entrar" na transação do outro e sofrer o ROLLBACK alheio. O
 *   `AsyncLocalStorage` evita exatamente isso.
 *
 * **Semântica de erro:** um erro em qualquer ponto (inclusive em chamada aninhada)
 * propaga até o limite mais externo, que executa `ROLLBACK` de TUDO. Não há
 * rollback parcial (SAVEPOINT) porque todos os fluxos atuais exigem tudo-ou-nada;
 * callers aninhados NÃO devem engolir o erro.
 *
 * **Regra de ouro:** nunca segurar a transação durante I/O de rede (Git/GitHub).
 * Os fluxos que chamam a rede (`publish`, `sync-pr`) abrem a transação apenas
 * depois das chamadas externas, para a gravação no banco.
 */
interface TransactionContext {
  depth: number;
}

const transactionContext = new AsyncLocalStorage<TransactionContext>();
let transactionQueue: Promise<unknown> = Promise.resolve();

/** `true` quando a execução atual já está dentro de uma transação aberta (deste request). */
export function isTransactionActive(): boolean {
  return transactionContext.getStore() !== undefined;
}

/**
 * Executa `task` dentro de uma transação SQLite (`BEGIN IMMEDIATE … COMMIT`).
 * Chamadas aninhadas participam da transação do limite mais externo.
 */
export async function withTransaction<T>(db: CmsDatabase, task: () => Promise<T>): Promise<T> {
  const ambient = transactionContext.getStore();
  if (ambient) {
    // Chamada aninhada: participa da transação ambiente (sem novo BEGIN).
    ambient.depth += 1;
    try {
      return await task();
    } finally {
      ambient.depth -= 1;
    }
  }

  const run = async (): Promise<T> => {
    await db.run(sql`BEGIN IMMEDIATE`);
    try {
      const result = await transactionContext.run({ depth: 1 }, task);
      await db.run(sql`COMMIT`);
      return result;
    } catch (error) {
      try {
        await db.run(sql`ROLLBACK`);
      } catch {
        // rollback best-effort: a fila já garante que não há transação pendente.
      }
      throw error;
    }
  };

  const next = transactionQueue.then(run, run);
  transactionQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

/**
 * Insere uma linha em `audit_logs` (trilha de auditoria imutável).
 *
 * @param db Banco do CMS.
 * @param entry Ator, ação, entidade e metadados do evento.
 * @returns Promise resolvida após o `INSERT` (sem retorno útil).
 * @example
 * ```ts
 * await recordAuditLog(db, { actorId, actorEmail, action: 'user.bootstrap_webmaster', entityType: 'user', entityId });
 * ```
 */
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
