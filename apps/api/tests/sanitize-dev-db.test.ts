/**
 * Testes do sanitizador do banco de **desenvolvimento** (`scripts/sanitize-dev-db.mjs`).
 *
 * Motivo (achado A7 do review `autenticacao-rbac`, LGPD): o SQLite local
 * `apps/api/data/cms-dev.db` guardava e-mails **reais** enquanto a política do repo
 * exige TLD reservado `.test` (RFC 2606) em fixture/dado de teste.
 *
 * Contrato provado aqui:
 * - reescreve e-mail fora da política para fixture `<papel>@estudemarxismo.test` em
 *   **qualquer** coluna TEXT (inclusive `audit_logs`, que tem trigger de imutabilidade),
 *   preservando as linhas;
 * - o nome de exibição do usuário vira `<Papel> de Teste` (o e-mail não é o único PII);
 * - restaura os triggers de imutabilidade byte a byte (depois, UPDATE em `audit_logs`
 *   volta a abortar);
 * - é **fail-closed**: e-mail real que não pertence a nenhum usuário (logo, sem papel
 *   para nomear a fixture) aborta sem escrever nada;
 * - é **idempotente**: a segunda execução não altera linha nenhuma;
 * - preserva um backup do estado anterior antes de tocar no arquivo.
 *
 * Nenhum e-mail de domínio real é usado aqui: o "legado" é
 * `dominio-legado.example` (RFC 2606), e o alvo esperado é derivado do **papel** do
 * usuário — por isso a fixture é estável sem precisar conhecer o e-mail original.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  sanitizeDevDb,
  findOffendingEmails,
  TEST_DOMAIN,
  FIXTURE_ROLE_LABELS,
} from '../../../scripts/sanitize-dev-db.mjs';

/** E-mail "real" sintético (domínio reservado) para provar o mapeamento PII → fixture. */
const LEGACY_WEBMASTER = 'webmaster@dominio-legado.example';
const LEGACY_WRITER = 'pessoa.real@dominio-legado.example';
const FIXTURE_WEBMASTER = `webmaster@${TEST_DOMAIN}`;
const FIXTURE_WRITER = `escritor@${TEST_DOMAIN}`;

/** Trigger real de imutabilidade da auditoria (mesmo texto da migração). */
const AUDIT_TRIGGER = `CREATE TRIGGER trg_audit_logs_immutable_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs é imutável: UPDATE não é permitido (insira um novo registro)');
END`;

/**
 * Cria um banco de dev mínimo (schema real das tabelas tocadas + trigger).
 *
 * @param file Caminho do arquivo SQLite a criar.
 * @returns Nada; o banco fica pronto para o sanitizador.
 * @example
 * ```ts
 * seedDevDb(path.join(dir, 'cms-dev.db'));
 * ```
 */
function seedDevDb(file: string): void {
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE roles (code TEXT PRIMARY KEY) STRICT;
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      role_code TEXT NOT NULL REFERENCES roles(code) ON DELETE RESTRICT,
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    ) STRICT;
    CREATE TABLE audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_email_snapshot TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    ) STRICT;
    CREATE TABLE content_revisions (
      id TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      notes TEXT
    ) STRICT;
    ${AUDIT_TRIGGER};
  `);
  db.exec("INSERT INTO roles (code) VALUES ('webmaster'), ('escritor')");
  const insertUser = db.prepare(
    'INSERT INTO users (id, email, name, role_code, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  );
  insertUser.run('u-1', LEGACY_WEBMASTER, 'Pessoa Real', 'webmaster', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
  insertUser.run('u-2', LEGACY_WRITER, 'Pessoa Real', 'escritor', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
  db.prepare(
    'INSERT INTO audit_logs (id, actor_id, actor_email_snapshot, action, entity_type, entity_id, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    'a-1',
    'u-1',
    LEGACY_WEBMASTER,
    'user.created',
    'user',
    'u-2',
    JSON.stringify({ email: LEGACY_WRITER, role: 'escritor' }),
    '2026-01-01T00:00:00.000Z',
  );
  db.exec("INSERT INTO content_revisions (id, payload_json, notes) VALUES ('r-1', '{\"autor\":\"x\"}', NULL)");
  db.close();
}

/** Lê `id → {email, name}` dos usuários do banco de teste. */
function readUsers(file: string): Record<string, { email: string; name: string }> {
  const db = new DatabaseSync(file, { readOnly: true });
  const rows = db.prepare('SELECT id, email, name FROM users ORDER BY id').all() as unknown as {
    id: string;
    email: string;
    name: string;
  }[];
  db.close();
  return Object.fromEntries(rows.map((r) => [r.id, { email: r.email, name: r.name }]));
}

describe('sanitizeDevDb — LGPD no banco de desenvolvimento', () => {
  let dir: string;
  let dbPath: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'cms-dev-sanitize-'));
    dbPath = path.join(dir, 'cms-dev.db');
    seedDevDb(dbPath);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('reescreve e-mail real para fixture .test pelo papel, em users e audit_logs', () => {
    const report = sanitizeDevDb({ dbPath });

    expect(readUsers(dbPath)).toEqual({
      'u-1': { email: FIXTURE_WEBMASTER, name: `${FIXTURE_ROLE_LABELS.webmaster} de Teste` },
      'u-2': { email: FIXTURE_WRITER, name: `${FIXTURE_ROLE_LABELS.escritor} de Teste` },
    });
    expect(report.before.sort()).toEqual([LEGACY_WEBMASTER, LEGACY_WRITER].sort());
    expect(report.after).toEqual([]);
    expect(report.changed).toBeGreaterThan(0);

    // A linha de auditoria sobreviveu (não foi apagada), só o e-mail virou fixture.
    const db = new DatabaseSync(dbPath, { readOnly: true });
    const audit = db.prepare('SELECT actor_email_snapshot, metadata_json FROM audit_logs WHERE id = ?').get('a-1') as {
      actor_email_snapshot: string;
      metadata_json: string;
    };
    db.close();
    expect(audit.actor_email_snapshot).toBe(FIXTURE_WEBMASTER);
    expect(JSON.parse(audit.metadata_json).email).toBe(FIXTURE_WRITER);
  });

  it('restaura o trigger de imutabilidade de audit_logs (UPDATE volta a abortar)', () => {
    const report = sanitizeDevDb({ dbPath });
    expect(report.triggersRestored).toContain('trg_audit_logs_immutable_update');

    const db = new DatabaseSync(dbPath);
    expect(() => db.exec("UPDATE audit_logs SET action = 'hack' WHERE id = 'a-1'")).toThrow(/imutável/);
    db.close();
  });

  it('é idempotente: a segunda execução não altera nada', () => {
    sanitizeDevDb({ dbPath });
    const second = sanitizeDevDb({ dbPath });
    expect(second.changed).toBe(0);
    expect(second.before).toEqual([]);
    expect(second.backupReused).toBe(true);
  });

  it('preserva um backup com o estado anterior ao reset', () => {
    const backupPath = path.join(dir, 'cms-dev.db.bak-sanitize');
    sanitizeDevDb({ dbPath, backupPath });

    expect(existsSync(backupPath)).toBe(true);
    expect(readUsers(backupPath)['u-1'].email).toBe(LEGACY_WEBMASTER);
    expect(readUsers(backupPath)['u-2'].email).toBe(LEGACY_WRITER);
  });

  it('fail-closed: e-mail real sem usuário correspondente aborta sem escrever nada', () => {
    const db = new DatabaseSync(dbPath);
    db.prepare(
      'INSERT INTO audit_logs (id, actor_id, actor_email_snapshot, action, entity_type, entity_id, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(
      'a-2',
      'u-1',
      'desconhecido@outro-dominio.example',
      'user.updated',
      'user',
      'u-1',
      '{}',
      '2026-01-01T00:00:00.000Z',
    );
    db.close();

    expect(() => sanitizeDevDb({ dbPath, backupPath: path.join(dir, 'b.bak') })).toThrow(/sem usuário correspondente/);
    // Nada foi escrito: os e-mails originais continuam lá.
    expect(readUsers(dbPath)['u-2'].email).toBe(LEGACY_WRITER);
  });

  it('dry-run relata as ocorrências sem tocar no banco', () => {
    const report = sanitizeDevDb({ dbPath, dryRun: true });
    expect(report.dryRun).toBe(true);
    expect(report.before).toHaveLength(2);
    expect(readUsers(dbPath)['u-1'].email).toBe(LEGACY_WEBMASTER);
  });

  it('nenhum byte do e-mail real sobrevive ao VACUUM', () => {
    sanitizeDevDb({ dbPath });
    const raw = readFileSync(dbPath);
    expect(raw.includes(Buffer.from(LEGACY_WEBMASTER, 'utf8'))).toBe(false);
    expect(raw.includes(Buffer.from(LEGACY_WRITER, 'utf8'))).toBe(false);
  });

  it('findOffendingEmails devolve só e-mails fora da política .test', () => {
    expect(findOffendingEmails(dbPath).sort()).toEqual([LEGACY_WEBMASTER, LEGACY_WRITER].sort());
  });
});
