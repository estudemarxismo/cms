/**
 * Testes do backup automático do SQLite (Fase 4.1 / issue #16).
 *
 * Cobrem: assinatura SigV4 contra **vetores independentes** (suíte oficial
 * aws-sig-v4-test-suite + vetores do transporte R2 do Hermes, computados com
 * botocore — ver `NousResearch/hermes-agent` `tests/scripts/test_release_r2.py`),
 * cifra AES-256-GCM (round-trip, detecção de adulteração, `authTagLength` explícito
 * e leitura de fixture no formato anterior), retenção 14 diários
 * + 4 semanais, e o ciclo real **backup → integridade → restore** em banco
 * descartável (nunca o DB de produção).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync, utimesSync, writeSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  computeSigV4,
  buildS3PutRequest,
  buildS3HeadRequest,
  EMPTY_SHA256,
  hashFile,
  sanitizeTimestamp,
  selectBackupsToPrune,
  resolveConfig,
  resolveEncryptionKey,
  ENC_MAGIC,
  encryptBuffer,
  decryptBuffer,
  createSnapshot,
  verifyIntegrity,
  runBackup,
} from '../../../scripts/backup-sqlite.mjs';
import { restoreArtifact, isEncrypted, verifyCmsDatabase, REQUIRED_TABLES } from '../../../scripts/restore-sqlite.mjs';

/** Cria (num banco aberto) as tabelas mínimas de identidade do CMS (B10). */
function createCmsCoreTables(db: DatabaseSync) {
  db.exec('CREATE TABLE schema_migrations(version TEXT PRIMARY KEY, name TEXT, checksum TEXT, applied_at TEXT)');
  db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY, email TEXT)');
  db.exec('CREATE TABLE content_items(id INTEGER PRIMARY KEY, title TEXT)');
  db.exec('CREATE TABLE content_revisions(id INTEGER PRIMARY KEY, content_item_id INTEGER)');
  db.exec('CREATE TABLE audit_logs(id INTEGER PRIMARY KEY, actor_email TEXT)');
}

// ── Vetores independentes de SigV4 ─────────────────────────────────────────

const AKID = 'AKIDEXAMPLE';
const SECRET = 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY';
const NOW = '20150830T123600Z';
const EMPTY_SHA = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

describe('computeSigV4 — vetores independentes', () => {
  const vectors = [
    {
      label: 'get-vanilla (aws-sig-v4-test-suite, us-east-1/service)',
      p: {
        method: 'GET',
        host: 'example.com',
        canonicalUri: '/',
        payloadHash: EMPTY_SHA,
        includeContentSha: false,
        region: 'us-east-1',
        service: 'service',
      },
      authz:
        'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/us-east-1/service/aws4_request, ' +
        'SignedHeaders=host;x-amz-date, Signature=' +
        '33399fd3d4a9d6104710c7c04005f7c959f8b1f8bf41b823587ed36b079e453f',
    },
    {
      label: 'r2-put-payload (S3, region auto)',
      p: {
        method: 'PUT',
        host: 'abc123.r2.cloudflarestorage.com',
        canonicalUri: '/hermes-releases/HermesBundled-0.28.0-win-x64.msix',
        payloadHash: '44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072',
        includeContentSha: true,
        region: 'auto',
        service: 's3',
      },
      authz:
        'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/auto/s3/aws4_request, ' +
        'SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=' +
        '05ba50acfb54042fac330848af50877e5fb477c4f2063c2f77f9cc80855eb1e9',
    },
    {
      label: 'r2-list (ListObjectsV2, query canônica)',
      p: {
        method: 'GET',
        host: 'abc123.r2.cloudflarestorage.com',
        canonicalUri: '/hermes-releases',
        canonicalQuery: 'list-type=2&max-keys=1000&prefix=HermesBundled-0.28.0-',
        payloadHash: EMPTY_SHA,
        includeContentSha: true,
        region: 'auto',
        service: 's3',
      },
      authz:
        'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/auto/s3/aws4_request, ' +
        'SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=' +
        '3ec423c452a318664c85fbcc25667ad07201aedce688e3bb6b345b4baaa39d90',
    },
    {
      label: 'r2-delete (region auto)',
      p: {
        method: 'DELETE',
        host: 'abc123.r2.cloudflarestorage.com',
        canonicalUri: '/hermes-releases/HermesBundled-0.28.0+canary.20260818T000000Z-win-arm64.msix',
        payloadHash: EMPTY_SHA,
        includeContentSha: true,
        region: 'auto',
        service: 's3',
      },
      authz:
        'AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20150830/auto/s3/aws4_request, ' +
        'SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=' +
        '40dba7bf7356837cf496d950605dfc2c62d82ca2b30aa45c8c0dc8dab7bc1bd1',
    },
  ];

  for (const v of vectors) {
    it(v.label, () => {
      const out = computeSigV4({ ...v.p, accessKeyId: AKID, secretAccessKey: SECRET, amzDate: NOW });
      expect(out.authorization).toBe(v.authz);
    });
  }

  it('buildS3PutRequest monta URL path-style e assina o payload', () => {
    const body = Buffer.from('hello world');
    const { url, headers } = buildS3PutRequest({
      endpoint: 'https://abc123.r2.cloudflarestorage.com',
      bucket: 'cms-backups',
      key: 'backups/cms-backup-20261217T030000Z.db.enc',
      body,
      accessKeyId: AKID,
      secretAccessKey: SECRET,
      now: new Date('2015-08-30T12:36:00Z'),
    });
    expect(url).toBe(
      'https://abc123.r2.cloudflarestorage.com/cms-backups/backups/cms-backup-20261217T030000Z.db.enc',
    );
    expect(headers['x-amz-date']).toBe(NOW);
    expect(headers.Authorization).toContain('Credential=AKIDEXAMPLE/20150830/auto/s3/aws4_request');
    expect(headers.Authorization).toContain('SignedHeaders=host;x-amz-content-sha256;x-amz-date');
  });
});

// ── Timestamp / nomes ──────────────────────────────────────────────────────

describe('sanitizeTimestamp', () => {
  it('formata em UTC no padrão do nome do arquivo', () => {
    expect(sanitizeTimestamp(new Date('2026-12-17T03:04:05.678Z'))).toBe('20261217T030405Z');
  });
});

// ── Retenção ───────────────────────────────────────────────────────────────

describe('selectBackupsToPrune', () => {
  const mk = (stamp: string) => ({ name: `cms-backup-${stamp}.db` });

  it('mantém 14 dias distintos (o tier semanal preserva 1 dia extra mais antigo)', () => {
    // 20 dias consecutivos (2026-01-01..2026-01-20), 1 por dia.
    const entries = Array.from({ length: 20 }, (_, i) => {
      const day = String(i + 1).padStart(2, '0');
      return mk(`202601${day}T030000Z`);
    });
    const del = selectBackupsToPrune(entries, { dailyKeep: 14, weeklyKeep: 4 });
    // dailyKeep mantém 2026-01-07..20 (14 dias); weeklyKeep preserva ainda o
    // último dia da 4ª semana ISO mais recente (2026-01-04) → 15 mantidos.
    expect(del).toHaveLength(5);
    expect(del).toContain('cms-backup-20260101T030000Z.db');
    expect(del).not.toContain('cms-backup-20260104T030000Z.db');
    expect(del).not.toContain('cms-backup-20260120T030000Z.db');
  });

  it('mantém o mais recente de cada semana ISO além do tier diário', () => {
    // 8 semanas, 1 snapshot por semana (segunda-feira de cada semana ISO).
    const entries = [
      '20260105T030000Z',
      '20260112T030000Z',
      '20260119T030000Z',
      '20260126T030000Z',
      '20260202T030000Z',
      '20260209T030000Z',
      '20260216T030000Z',
      '20260223T030000Z',
    ].map(mk);
    const del = selectBackupsToPrune(entries, { dailyKeep: 1, weeklyKeep: 4 });
    // dailyKeep=1 mantém a semana mais recente; weeklyKeep=4 mantém as 4 últimas
    // semanas → união cobre 4 → 4 removidos.
    expect(del).toHaveLength(4);
    expect(del).not.toContain('cms-backup-20260223T030000Z.db');
    expect(del).not.toContain('cms-backup-20260216T030000Z.db');
  });

  it('nunca remove o snapshot recém-criado (protect)', () => {
    const entries = ['20260101T030000Z', '20260102T030000Z', '20260103T030000Z'].map(mk);
    const del = selectBackupsToPrune(entries, { dailyKeep: 1, weeklyKeep: 1, protect: 'cms-backup-20260101T030000Z.db' });
    expect(del).not.toContain('cms-backup-20260101T030000Z.db');
  });

  it('ignora nomes que não são snapshots', () => {
    const del = selectBackupsToPrune([{ name: 'not-a-backup.txt' }, mk('20260101T030000Z')], {
      dailyKeep: 1,
      weeklyKeep: 1,
    });
    expect(del).toEqual([]);
  });
});

// ── Configuração da retenção (B2 do review backup-restore-r2) ───────────────

describe('resolveConfig — retenção (B2)', () => {
  const caught = (fn: () => unknown): (Error & { code?: string }) | null => {
    try {
      fn();
      return null;
    } catch (err) {
      return err as Error & { code?: string };
    }
  };

  it('rejeita dailyKeep + weeklyKeep === 0 (apagaria o snapshot recém-criado) com code config_invalid', () => {
    const err = caught(() => resolveConfig({ BACKUP_RETENTION_DAILY: '0', BACKUP_RETENTION_WEEKLY: '0' }));
    expect(err).not.toBeNull();
    expect(err?.code).toBe('config_invalid');
  });

  it('aceita 0 diários desde que o tier semanal exista', () => {
    const config = resolveConfig({ BACKUP_RETENTION_DAILY: '0', BACKUP_RETENTION_WEEKLY: '1' }) as {
      dailyKeep: number;
      weeklyKeep: number;
    };
    expect(config).toMatchObject({ dailyKeep: 0, weeklyKeep: 1 });
  });
});

// ── Cifra ──────────────────────────────────────────────────────────────────

describe('cifra AES-256-GCM', () => {
  const key = Buffer.alloc(32, 7);

  it('resolve chave base64 (32 bytes) e hex (64 chars)', () => {
    const b64 = Buffer.alloc(32, 1).toString('base64');
    expect(resolveEncryptionKey(b64)).toHaveLength(32);
    expect(resolveEncryptionKey('0'.repeat(64))).toHaveLength(32);
    expect(resolveEncryptionKey(undefined)).toBeNull();
    expect(resolveEncryptionKey('')).toBeNull();
    expect(() => resolveEncryptionKey('curta')).toThrow(/BACKUP_ENCRYPTION_KEY/);
  });

  it('round-trip preserva os bytes e o cabeçalho tem o magic', () => {
    const plain = Buffer.from('conteúdo do banco');
    const enc = encryptBuffer(plain, key);
    expect(isEncrypted(enc)).toBe(true);
    expect(decryptBuffer(enc, key).equals(plain)).toBe(true);
  });

  it('detecta adulteração (auth tag do GCM)', () => {
    const enc = encryptBuffer(Buffer.from('dados'), key);
    enc[enc.length - 1] ^= 0xff;
    expect(() => decryptBuffer(enc, key)).toThrow();
  });

  it('rejeita payload com magic errado', () => {
    expect(() => decryptBuffer(Buffer.alloc(40, 0x41), key)).toThrow(/magic/);
  });
});

// ── GCM: `authTagLength` explícito (achado Semgrep [ALTO] gcm-no-tag-length) ─

describe('GCM — authTagLength explícito (gcm-no-tag-length)', () => {
  const key = Buffer.alloc(32, 7);
  const IV_BYTES = 12;
  const TAG_BYTES = 16;
  /**
   * Snapshot cifrado pelo formato ANTERIOR da correção (IV fixo de 12 bytes e
   * `createCipheriv('aes-256-gcm', key, iv)` **sem** `authTagLength`) — é o que os
   * backups já gravados em produção contêm. Literal e determinístico: não precisa
   * regenerar (a receita é `randomBytes` trocado por IV fixo, no mesmo layout).
   */
  const FIXTURE_HEX =
    '454d424b310a000102030405060708090a0b0acd64f1d35d4ed4337a17677ba9a0cc' +
    '6bef88006e61b63d57d38be8872a0595931c752e3801184364aba01d4d7402';

  it('decifra fixture gerada pelo formato anterior (compatibilidade de leitura)', () => {
    const fixture = Buffer.from(FIXTURE_HEX, 'hex');
    const plain = Buffer.from('snapshot anterior à correção', 'utf8');
    expect(fixture.length).toBe(plain.length + ENC_MAGIC.length + IV_BYTES + TAG_BYTES);
    expect(decryptBuffer(fixture, key).equals(plain)).toBe(true);
  });

  it('não muda o layout do artefato (magic || iv12 || tag16 || ciphertext)', () => {
    const plain = Buffer.from('layout do snapshot cifrado');
    const enc = encryptBuffer(plain, key);
    expect(enc.subarray(0, ENC_MAGIC.length).equals(ENC_MAGIC)).toBe(true);
    expect(enc.length).toBe(plain.length + ENC_MAGIC.length + IV_BYTES + TAG_BYTES);
  });

  it('rejeita auth tag curta (8 bytes) em vez de aceitar tag truncada', () => {
    const fixture = Buffer.from(FIXTURE_HEX, 'hex');
    const off = ENC_MAGIC.length;
    const iv = fixture.subarray(off, off + IV_BYTES);
    const tag = fixture.subarray(off + IV_BYTES, off + IV_BYTES + TAG_BYTES);
    const ciphertext = fixture.subarray(off + IV_BYTES + TAG_BYTES);
    const shortTag = Buffer.concat([ENC_MAGIC, iv, tag.subarray(0, 8), ciphertext]);
    // Falha na verificação AEAD (não no magic nem no tamanho do payload): a tag
    // truncada é rejeitada, e não 'completada' com bytes do ciphertext.
    expect(() => decryptBuffer(shortTag, key)).toThrow(/authenticate|auth tag/i);
  });

  it('todo createCipheriv/createDecipheriv de GCM no script declara authTagLength', () => {
    const src = readFileSync(new URL('../../../scripts/backup-sqlite.mjs', import.meta.url), 'utf8');
    const calls = src.match(/create(?:Cipheriv|Decipheriv)\([^)]*\)/g) ?? [];
    const gcm = calls.filter((call) => call.includes('aes-256-gcm'));
    expect(gcm.length).toBeGreaterThanOrEqual(3);
    expect(gcm.filter((call) => !call.includes('authTagLength'))).toEqual([]);
  });
});

// ── Ciclo real backup → integridade → restore ───────────────────────────────

describe('backup → restore (banco descartável em tmp)', () => {
  let dir: string;
  let dbPath: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'cms-backup-test-'));
    dbPath = path.join(dir, 'cms.db');
    const db = new DatabaseSync(dbPath);
    db.exec('PRAGMA journal_mode=WAL');
    createCmsCoreTables(db);
    // TLD reservado (`.test`) — regra LGPD do repo para e-mails de fixture.
    db.exec("INSERT INTO users(email) VALUES('a@example.test'),('b@example.test'),('c@example.test')");
    db.exec("INSERT INTO content_items(title) VALUES('Manifesto')");
    db.close();
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function rowCount(file: string, table: string): number {
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      return (db.prepare(`SELECT count(*) AS c FROM ${table}`).get() as { c: number }).c;
    } finally {
      db.close();
    }
  }

  it('cria snapshot autocontido (sem -wal/-shm) e íntegro', async () => {
    const out = path.join(dir, 'backups');
    const result = await runBackup({
      dbPath,
      backupDir: out,
      dailyKeep: 14,
      weeklyKeep: 4,
      encryptionKey: null,
      healthchecksUrl: null,
      r2: { endpoint: '', bucket: '', accessKeyId: '', secretAccessKey: '', prefix: 'backups' },
    });
    expect(result.ok).toBe(true);
    expect(result.encrypted).toBe(false);
    const files = readdirSync(out);
    expect(files).toEqual([result.file]);
    expect(files.some((f) => f.endsWith('-wal') || f.endsWith('-shm'))).toBe(false);
    expect(verifyIntegrity(path.join(out, result.file!)).ok).toBe(true);
    expect(rowCount(path.join(out, result.file!), 'users')).toBe(3);
  });

  it('restaura um artefato cifrado com os mesmos dados', async () => {
    const out = path.join(dir, 'backups');
    const key = Buffer.alloc(32, 9);
    const result = await runBackup({
      dbPath,
      backupDir: out,
      dailyKeep: 14,
      weeklyKeep: 4,
      encryptionKey: key,
      healthchecksUrl: null,
      r2: { endpoint: '', bucket: '', accessKeyId: '', secretAccessKey: '', prefix: 'backups' },
    });
    expect(result.encrypted).toBe(true);
    // Nenhum `.plain`/`.ct`/`.tmp` sobrando ao lado do artefato (B5).
    expect(readdirSync(out)).toEqual([result.file]);

    const artifact = path.join(out, result.file!);
    expect(isEncrypted(readFileSync(artifact))).toBe(true);

    // verify-only não grava.
    const verify = restoreArtifact({ inPath: artifact, key, verifyOnly: true });
    expect(verify.ok).toBe(true);

    // restore real.
    const dest = path.join(dir, 'restored', 'cms.db');
    const done = restoreArtifact({ inPath: artifact, outPath: dest, key, force: true });
    expect(done.ok).toBe(true);
    expect(existsSync(dest)).toBe(true);
    expect(rowCount(dest, 'users')).toBe(3);
    expect(rowCount(dest, 'content_items')).toBe(1);
    expect(verifyIntegrity(dest).ok).toBe(true);
  });

  it('restore sem a chave falha com KEY_REQUIRED', async () => {
    const out = path.join(dir, 'backups');
    const result = await runBackup({
      dbPath,
      backupDir: out,
      dailyKeep: 14,
      weeklyKeep: 4,
      encryptionKey: Buffer.alloc(32, 3),
      healthchecksUrl: null,
      r2: { endpoint: '', bucket: '', accessKeyId: '', secretAccessKey: '', prefix: 'backups' },
    });
    const res = restoreArtifact({ inPath: path.join(out, result.file!), key: null, verifyOnly: true });
    expect(res.ok).toBe(false);
    expect(res.code).toBe('KEY_REQUIRED');
  });

  it('não sobrescreve destino existente sem --force', () => {
    const artifact = path.join(dir, 'art.db');
    writeFileSync(artifact, readFileSync(dbPath));
    // Garante que o artefato é um snapshot válido antes do teste.
    expect(verifyIntegrity(artifact).ok).toBe(true);
    const dest = path.join(dir, 'existing.db');
    writeFileSync(dest, 'já existe');
    const res = restoreArtifact({ inPath: artifact, outPath: dest, key: null, force: false });
    expect(res.ok).toBe(false);
    expect(res.code).toBe('TARGET_EXISTS');
  });

  it('fonte ausente retorna SOURCE_MISSING', () => {
    const res = restoreArtifact({ inPath: path.join(dir, 'nope.db'), key: null, verifyOnly: true });
    expect(res.ok).toBe(false);
    expect(res.code).toBe('SOURCE_MISSING');
  });

  it('falha no meio da escrita não cria destino parcial nem deixa .tmp (B3)', () => {
    const artifact = path.join(dir, 'art-atomic.db');
    writeFileSync(artifact, readFileSync(dbPath));
    const dest = path.join(dir, 'restored-atomic', 'cms.db');
    const res = restoreArtifact({
      inPath: artifact,
      outPath: dest,
      key: null,
      force: true,
      // Injeção determinística de disco cheio: grava 16 bytes no `.tmp` e falha.
      writeDeps: {
        write: (fd: number, buf: Buffer) => {
          writeSync(fd, buf.subarray(0, 16));
          throw new Error('ENOSPC: no space left on device');
        },
      },
    });
    expect(res.ok).toBe(false);
    expect(res.code).toBe('WRITE_FAILED');
    expect(existsSync(dest)).toBe(false);
    // Nada de `<dest>.tmp` órfão no diretório do destino.
    expect(readdirSync(path.dirname(dest))).toEqual([]);
  });

  it('falha na escrita com destino pré-existente preserva o banco anterior, sem truncar (B3)', () => {
    const artifact = path.join(dir, 'art-atomic2.db');
    writeFileSync(artifact, readFileSync(dbPath));
    const dest = path.join(dir, 'current.db');
    writeFileSync(dest, 'banco-anterior-intacto');
    const res = restoreArtifact({
      inPath: artifact,
      outPath: dest,
      key: null,
      force: true,
      writeDeps: {
        write: () => {
          throw new Error('EIO: i/o error');
        },
      },
    });
    expect(res.ok).toBe(false);
    expect(res.code).toBe('WRITE_FAILED');
    // O caminho de recuperação nunca pode deixar `/data/cms.db` truncado.
    expect(readFileSync(dest, 'utf8')).toBe('banco-anterior-intacto');
  });

  it('falha ao cifrar não deixa `.ct`/`.tmp`/`.plain` órfãos nem destino parcial (B5)', async () => {
    const out = path.join(dir, 'backups-encrypt-fail');
    // Colisão injetada: o nome final já existe como DIRETÓRIO ⇒ o `rename` atômico
    // do fim falha (equivalente a ENOSPC/EACCES no fecho do artefato).
    const finalPath = path.join(out, 'cms-backup-20260101T030000Z.db.enc');
    mkdirSync(finalPath, { recursive: true });
    const result = await runBackup(
      {
        dbPath,
        backupDir: out,
        dailyKeep: 14,
        weeklyKeep: 4,
        encryptionKey: Buffer.alloc(32, 4),
        healthchecksUrl: null,
        r2: { endpoint: '', bucket: '', accessKeyId: '', secretAccessKey: '', prefix: 'backups' },
      },
      { now: () => new Date('2026-01-01T03:00:00Z'), logger: () => {} },
    );
    expect(result.ok).toBe(false);
    expect(result.code).toBe('ENCRYPT_FAILED');
    const leftovers = readdirSync(out).filter((f) => /\.(ct|tmp|plain)$/.test(f));
    expect(leftovers).toEqual([]);
  });
});

// ── Camadas best-effort: R2 e Healthchecks (fetch injetado) ────────────────

describe('runBackup — camadas opcionais', () => {
  let dir: string;
  let dbPath: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'cms-backup-opt-'));
    dbPath = path.join(dir, 'cms.db');
    const db = new DatabaseSync(dbPath);
    db.exec('PRAGMA journal_mode=WAL');
    db.exec('CREATE TABLE t(a INTEGER PRIMARY KEY)');
    db.exec('INSERT INTO t DEFAULT VALUES');
    db.close();
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const baseConfig = (over: Record<string, unknown> = {}) => ({
    dbPath,
    backupDir: path.join(dir, 'backups'),
    dailyKeep: 14,
    weeklyKeep: 4,
    encryptionKey: null as Buffer | null,
    healthchecksUrl: null as string | null,
    r2: { endpoint: '', bucket: '', accessKeyId: '', secretAccessKey: '', prefix: 'backups' },
    ...over,
  });

  it('sem R2 nem healthchecks: apenas avisa e conclui com ok', async () => {
    const warn = vi.fn();
    const result = await runBackup(baseConfig(), {
      logger: (lvl: string, msg: string, f?: object) => lvl === 'warn' && warn(msg, f),
      fetchFn: vi.fn() as unknown as typeof fetch,
    });
    expect(result.ok).toBe(true);
    expect(warn).toHaveBeenCalledWith('backup.upload_disabled', expect.anything());
  });

  it('a retenção nunca apaga o snapshot recém-criado (protect na produção) (B2)', async () => {
    const backupDir = path.join(dir, 'backups');
    mkdirSync(backupDir, { recursive: true });
    // Snapshots existentes MAIS RECENTES que o `now` injetado: sem `protect`, a
    // política (1 diário, 0 semanais) podaria justamente o arquivo recém-gerado.
    for (const stamp of ['20261220T030000Z', '20261219T030000Z']) {
      writeFileSync(path.join(backupDir, `cms-backup-${stamp}.db`), 'antigo');
    }
    const result = await runBackup(baseConfig({ dailyKeep: 1, weeklyKeep: 0 }), {
      now: () => new Date('2026-01-01T03:00:00Z'),
      fetchFn: vi.fn() as unknown as typeof fetch,
      logger: () => {},
    });
    expect(result.ok).toBe(true);
    expect(result.pruned).not.toContain(result.file);
    expect(readdirSync(backupDir)).toContain(result.file);
    expect(result.pruned).toContain('cms-backup-20261219T030000Z.db');
  });

  it('a retenção limpa temporários órfãos antigos e preserva os do ciclo corrente (B5)', async () => {
    const backupDir = path.join(dir, 'backups');
    mkdirSync(backupDir, { recursive: true });
    const stale = path.join(backupDir, 'cms-backup-20261201T030000Z.db.enc.ct');
    const fresh = path.join(backupDir, 'cms-backup-20261220T030000Z.db.enc.tmp');
    writeFileSync(stale, 'orfao');
    writeFileSync(fresh, 'em uso');
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    utimesSync(stale, twoHoursAgo, twoHoursAgo);
    const result = await runBackup(baseConfig(), {
      fetchFn: vi.fn() as unknown as typeof fetch,
      logger: () => {},
    });
    expect(result.ok).toBe(true);
    expect(existsSync(stale)).toBe(false);
    expect(existsSync(fresh)).toBe(true);
  });

  const r2Full = {
    endpoint: 'https://abc123.r2.cloudflarestorage.com',
    bucket: 'cms-backups',
    accessKeyId: 'AKID',
    secretAccessKey: 'SECRET',
    prefix: 'backups',
  };

  /** `fetch` mock que aceita o PUT e responde ao HEAD com tamanho+ETag do artefato. */
  const okR2Fetch = (backupDir: string) =>
    vi.fn(async (_url: string, init: { method: string; headers?: Record<string, string> }) => {
      if (init.method === 'PUT') return { ok: true, status: 200, headers: new Headers() };
      const [file] = readdirSync(backupDir).filter((f) => /\.db(\.enc)?$/.test(f));
      const { md5, sizeBytes } = await hashFile(path.join(backupDir, file));
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-length': String(sizeBytes), etag: `"${md5}"` }),
      };
    });

  it('faz upload assinado e verifica o objeto (HEAD) quando R2 + chave estão configurados', async () => {
    const backupDir = path.join(dir, 'backups');
    const fetchFn = okR2Fetch(backupDir);
    const result = await runBackup(
      baseConfig({ encryptionKey: Buffer.alloc(32, 5), r2: r2Full }),
      { fetchFn: fetchFn as unknown as typeof fetch },
    );
    expect(result.ok).toBe(true);
    expect(result.uploaded).toBe(true);
    expect((result as { degraded?: boolean }).degraded).toBeUndefined();
    const [url, init] = fetchFn.mock.calls[0];
    expect(String(url)).toContain('/cms-backups/backups/cms-backup-');
    expect(init.method).toBe('PUT');
    expect(init.headers?.Authorization).toContain('AWS4-HMAC-SHA256');
    // Verificação pós-PUT: o PUT é seguido de um HEAD do mesmo objeto.
    const headCall = fetchFn.mock.calls.find((c) => (c[1] as { method: string }).method === 'HEAD');
    expect(headCall).toBeDefined();
    expect(String(headCall![0])).toBe(String(url));
  });

  it('objeto truncado no bucket ⇒ warn upload_verify_failed, uploaded=false e ciclo degradado (B7/R1)', async () => {
    const backupDir = path.join(dir, 'backups');
    const warn = vi.fn();
    const fetchFn = vi.fn(async (_url: string, init: { method: string }) => {
      if (init.method === 'PUT') return { ok: true, status: 200, headers: new Headers() };
      const [file] = readdirSync(backupDir).filter((f) => /\.db(\.enc)?$/.test(f));
      const sizeBytes = statSync(path.join(backupDir, file)).size;
      // Objeto truncado no bucket: Content-Length menor que o artefato local.
      return { ok: true, status: 200, headers: new Headers({ 'content-length': String(sizeBytes - 512) }) };
    });
    const result = await runBackup(
      baseConfig({ encryptionKey: Buffer.alloc(32, 5), r2: r2Full, healthchecksUrl: 'https://hc-ping.com/uuid' }),
      {
        fetchFn: fetchFn as unknown as typeof fetch,
        logger: (lvl: string, msg: string, f?: object) => lvl === 'warn' && warn(msg, f),
      },
    );
    expect(result.ok).toBe(true);
    expect(result.uploaded).toBe(false);
    expect((result as { degraded?: boolean }).degraded).toBe(true);
    expect(warn).toHaveBeenCalledWith('backup.upload_verify_failed', expect.objectContaining({ reason: 'size_mismatch' }));
    expect(warn).not.toHaveBeenCalledWith('backup.uploaded', expect.anything());
    // O dead-man recebe /fail, não a URL de sucesso.
    const urls = fetchFn.mock.calls.map((c) => String(c[0]));
    expect(urls).toContain('https://hc-ping.com/uuid/fail');
  });

  it('HEAD indisponível (404/erro) ⇒ warn e uploaded=false (B7)', async () => {
    const warn = vi.fn();
    const fetchFn = vi.fn(async (_url: string, init: { method: string }) =>
      init.method === 'PUT'
        ? { ok: true, status: 200, headers: new Headers() }
        : { ok: false, status: 404, headers: new Headers() },
    );
    const result = await runBackup(
      baseConfig({ encryptionKey: Buffer.alloc(32, 5), r2: r2Full }),
      {
        fetchFn: fetchFn as unknown as typeof fetch,
        logger: (lvl: string, msg: string, f?: object) => lvl === 'warn' && warn(msg, f),
      },
    );
    expect(result.uploaded).toBe(false);
    expect(warn).toHaveBeenCalledWith('backup.upload_verify_failed', expect.objectContaining({ reason: 'head_failed' }));
  });

  it('não faz upload em claro (R2 sem chave → skip com warn)', async () => {
    const fetchFn = vi.fn();
    const warn = vi.fn();
    const result = await runBackup(
      baseConfig({ r2: r2Full }),
      { fetchFn: fetchFn as unknown as typeof fetch, logger: (lvl: string, msg: string, f?: object) => lvl === 'warn' && warn(msg, f) },
    );
    expect(result.uploaded).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith('backup.upload_skipped_no_key', expect.anything());
  });

  it('pinga o Healthchecks no fim OK', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    await runBackup(baseConfig({ healthchecksUrl: 'https://hc-ping.com/uuid' }), {
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    expect(fetchFn).toHaveBeenCalledWith(
      'https://hc-ping.com/uuid',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('pinga /fail quando a origem some', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const result = await runBackup(
      baseConfig({ dbPath: path.join(dir, 'missing.db'), healthchecksUrl: 'https://hc-ping.com/uuid' }),
      { fetchFn: fetchFn as unknown as typeof fetch },
    );
    expect(result.ok).toBe(false);
    expect(result.code).toBe('SOURCE_MISSING');
    expect(fetchFn).toHaveBeenCalledWith(
      'https://hc-ping.com/uuid/fail',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  // ── B1: R2 configurado sem chave ⇒ offsite degradado (ping /fail) ─────────

  it('R2 configurado sem chave ⇒ ping /fail e degradado, mas o ciclo local segue ok (B1)', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, status: 200, headers: new Headers() });
    const warn = vi.fn();
    const result = await runBackup(
      baseConfig({ healthchecksUrl: 'https://hc-ping.com/uuid', r2: r2Full }),
      {
        fetchFn: fetchFn as unknown as typeof fetch,
        logger: (lvl: string, msg: string, f?: object) => lvl === 'warn' && warn(msg, f),
      },
    );
    // O snapshot local continua ok — não regride o caminho local.
    expect(result.ok).toBe(true);
    expect(result.uploaded).toBe(false);
    expect((result as { degraded?: boolean }).degraded).toBe(true);
    // Offsite recusado (nunca em claro) e o monitor acusa via /fail.
    expect(warn).toHaveBeenCalledWith('backup.upload_skipped_no_key', expect.anything());
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(String(fetchFn.mock.calls[0][0])).toBe('https://hc-ping.com/uuid/fail');
  });

  it('R2 + chave ⇒ upload ok e ping de sucesso (não degrada) (B1)', async () => {
    const backupDir = path.join(dir, 'backups');
    const fetchFn = okR2Fetch(backupDir);
    const result = await runBackup(
      baseConfig({
        encryptionKey: Buffer.alloc(32, 5),
        healthchecksUrl: 'https://hc-ping.com/uuid',
        r2: r2Full,
      }),
      { fetchFn: fetchFn as unknown as typeof fetch },
    );
    expect(result.ok).toBe(true);
    expect(result.uploaded).toBe(true);
    expect((result as { degraded?: boolean }).degraded).toBeUndefined();
    // PUT no R2 + HEAD de verificação + ping no fim OK (sem /fail).
    const urls = fetchFn.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes('/cms-backups/backups/cms-backup-'))).toBe(true);
    expect(urls).toContain('https://hc-ping.com/uuid');
    expect(urls).not.toContain('https://hc-ping.com/uuid/fail');
  });

  // ── R1: R2 completo + chave, mas o PUT falha ⇒ ciclo degradado ────────────

  it('PUT rejeitado (ECONNRESET) ⇒ ok:true, uploaded:false, degraded:true e ping /fail (R1)', async () => {
    const warn = vi.fn();
    const fetchFn = vi.fn(async (_url: string, init: { method: string }) => {
      if (init.method === 'PUT') throw new Error('ECONNRESET');
      return { ok: true, status: 200, headers: new Headers() };
    });
    const result = await runBackup(
      baseConfig({
        encryptionKey: Buffer.alloc(32, 5),
        healthchecksUrl: 'https://hc-ping.com/uuid',
        r2: r2Full,
      }),
      {
        fetchFn: fetchFn as unknown as typeof fetch,
        logger: (lvl: string, msg: string, f?: object) => lvl === 'warn' && warn(msg, f),
      },
    );
    expect(result.ok).toBe(true);
    expect(result.uploaded).toBe(false);
    expect((result as { degraded?: boolean }).degraded).toBe(true);
    expect(warn).toHaveBeenCalledWith('backup.upload_failed', expect.objectContaining({ status: 'network' }));
    const urls = fetchFn.mock.calls.map((c) => String(c[0]));
    expect(urls).toContain('https://hc-ping.com/uuid/fail');
    expect(urls).not.toContain('https://hc-ping.com/uuid');
  });

  it('R2 responde 5xx no PUT ⇒ mesmo desfecho degradado + ping /fail (R1)', async () => {
    const warn = vi.fn();
    const fetchFn = vi.fn(async (_url: string, init: { method: string }) =>
      init.method === 'PUT'
        ? { ok: false, status: 503, headers: new Headers() }
        : { ok: true, status: 200, headers: new Headers() },
    );
    const result = await runBackup(
      baseConfig({
        encryptionKey: Buffer.alloc(32, 5),
        healthchecksUrl: 'https://hc-ping.com/uuid',
        r2: r2Full,
      }),
      {
        fetchFn: fetchFn as unknown as typeof fetch,
        logger: (lvl: string, msg: string, f?: object) => lvl === 'warn' && warn(msg, f),
      },
    );
    expect(result.ok).toBe(true);
    expect(result.uploaded).toBe(false);
    expect((result as { degraded?: boolean }).degraded).toBe(true);
    expect(warn).toHaveBeenCalledWith('backup.upload_failed', expect.objectContaining({ status: 503 }));
    expect(fetchFn.mock.calls.map((c) => String(c[0]))).toContain('https://hc-ping.com/uuid/fail');
  });

  // ── R2: BACKUP_R2_* parcial ⇒ ciclo degradado (sem offsite) ───────────────

  it('BACKUP_R2_* parcial (endpoint+bucket sem credenciais) ⇒ degraded:true e ping /fail (R2)', async () => {
    const env = {
      DATABASE_PATH: dbPath,
      BACKUP_DIR: path.join(dir, 'backups'),
      BACKUP_R2_ENDPOINT: r2Full.endpoint,
      BACKUP_R2_BUCKET: r2Full.bucket,
      BACKUP_HEALTHCHECKS_URL: 'https://hc-ping.com/uuid',
    };
    const config = resolveConfig(env) as Record<string, unknown>;
    expect(config.r2Partial).toBe(true);
    const warn = vi.fn();
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, status: 200, headers: new Headers() });
    const result = await runBackup(config as never, {
      fetchFn: fetchFn as unknown as typeof fetch,
      logger: (lvl: string, msg: string, f?: object) => lvl === 'warn' && warn(msg, f),
    });
    expect(result.ok).toBe(true);
    expect(result.uploaded).toBe(false);
    expect((result as { degraded?: boolean }).degraded).toBe(true);
    expect(warn).toHaveBeenCalledWith(
      'backup.upload_config_partial',
      expect.objectContaining({
        missing: expect.arrayContaining(['BACKUP_R2_ACCESS_KEY_ID', 'BACKUP_R2_SECRET_ACCESS_KEY']),
      }),
    );
    // Nenhum upload tentado; só o ping, e na URL de falha.
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(String(fetchFn.mock.calls[0][0])).toBe('https://hc-ping.com/uuid/fail');
  });

  it('sem nenhuma BACKUP_R2_* e sem chave ⇒ ok:true, sem degraded e ping de sucesso (no-op intencional)', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, status: 200, headers: new Headers() });
    const result = await runBackup(
      baseConfig({ healthchecksUrl: 'https://hc-ping.com/uuid' }),
      { fetchFn: fetchFn as unknown as typeof fetch, logger: () => {} },
    );
    expect(result.ok).toBe(true);
    expect((result as { degraded?: boolean }).degraded).toBeUndefined();
    const urls = fetchFn.mock.calls.map((c) => String(c[0]));
    expect(urls).toEqual(['https://hc-ping.com/uuid']);
  });

  it('só BACKUP_R2_PREFIX (default do .env.example) ⇒ no-op intencional, sem degraded e ping verde (M1)', async () => {
    // Reproduz o bug M1: `.env.example` traz `BACKUP_R2_PREFIX=backups` não
    // comentado; copiado sem R2, não pode degradar o ciclo nem pingar `/fail`.
    const env = {
      DATABASE_PATH: dbPath,
      BACKUP_DIR: path.join(dir, 'backups'),
      BACKUP_R2_PREFIX: 'backups',
      BACKUP_HEALTHCHECKS_URL: 'https://hc-ping.com/uuid',
    };
    const config = resolveConfig(env) as Record<string, unknown>;
    expect(config.r2Partial).toBe(false);
    const warn = vi.fn();
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, status: 200, headers: new Headers() });
    const result = await runBackup(config as never, {
      fetchFn: fetchFn as unknown as typeof fetch,
      logger: (lvl: string, msg: string, f?: object) => lvl === 'warn' && warn(msg, f),
    });
    expect(result.ok).toBe(true);
    expect((result as { degraded?: boolean }).degraded).toBeUndefined();
    expect(warn).not.toHaveBeenCalledWith('backup.upload_config_partial', expect.anything());
    expect(fetchFn.mock.calls.map((c) => String(c[0]))).toEqual(['https://hc-ping.com/uuid']);
  });

  // ── B4: nenhuma chamada de rede pode travar o ciclo ───────────────────────

  /** `fetch` que só rejeita quando o `AbortSignal` do requisito dispara. */
  const hangingFetch = (): typeof fetch =>
    ((_input: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (!signal) return;
        signal.addEventListener('abort', () => reject(signal.reason));
      })) as unknown as typeof fetch;

  it('timeout no upload do R2 não trava o ciclo: retorna ok com uploaded:false e degradado (B4)', async () => {
    const warn = vi.fn();
    const t0 = Date.now();
    const result = await runBackup(
      baseConfig({
        encryptionKey: Buffer.alloc(32, 5),
        networkTimeoutMs: 50,
        healthchecksUrl: 'https://hc-ping.com/uuid',
        r2: r2Full,
      }),
      {
        fetchFn: hangingFetch(),
        logger: (lvl: string, msg: string, f?: object) => lvl === 'warn' && warn(msg, f),
      },
    );
    expect(Date.now() - t0).toBeLessThan(5_000);
    expect(result.ok).toBe(true);
    expect(result.uploaded).toBe(false);
    expect((result as { degraded?: boolean }).degraded).toBe(true);
    expect(warn).toHaveBeenCalledWith('backup.upload_timeout', expect.anything());
    expect(warn).toHaveBeenCalledWith('backup.healthcheck_timeout', expect.anything());
  });

  it('timeout no ping do Healthchecks não trava o ciclo (B4)', async () => {
    const warn = vi.fn();
    const t0 = Date.now();
    const result = await runBackup(
      baseConfig({ healthchecksUrl: 'https://hc-ping.com/uuid', networkTimeoutMs: 50 }),
      {
        fetchFn: hangingFetch(),
        logger: (lvl: string, msg: string, f?: object) => lvl === 'warn' && warn(msg, f),
      },
    );
    expect(Date.now() - t0).toBeLessThan(5_000);
    expect(result.ok).toBe(true);
    expect(warn).toHaveBeenCalledWith('backup.healthcheck_timeout', expect.anything());
  });

  it('timeout > 2^32−1 não faz runBackup rejeitar (S1 — `fetchQuiet` nunca lança)', async () => {
    // `AbortSignal.timeout(5_000_000_000)` lança `RangeError`; como o sinal é
    // criado DENTRO do `try`, o ciclo resolve com `ok:true` (antes, o ping
    // propagava o `RangeError` e `runBackup` rejeitava).
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, status: 200, headers: new Headers() });
    const result = await runBackup(
      baseConfig({ healthchecksUrl: 'https://hc-ping.com/uuid', networkTimeoutMs: 5_000_000_000 }),
      { fetchFn: fetchFn as unknown as typeof fetch, logger: () => {} },
    );
    expect(result.ok).toBe(true);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

// ── createSnapshot preserva o conteúdo de um banco com WAL ─────────────────

describe('createSnapshot', () => {
  it('captura dados que ainda estão no WAL (não só no cms.db)', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'cms-wal-'));
    const src = path.join(dir, 'live.db');
    const writer = new DatabaseSync(src);
    writer.exec('PRAGMA journal_mode=WAL');
    writer.exec('CREATE TABLE t(a INTEGER PRIMARY KEY, b TEXT)');
    writer.exec("INSERT INTO t(b) VALUES('no-wal-1')");
    // dado adicional só no WAL (writer segue aberto, sem checkpoint)
    writer.exec("INSERT INTO t(b) VALUES('no-wal-2')");
    const dest = path.join(dir, 'snap.db');
    await createSnapshot(src, dest);
    const copy = new DatabaseSync(dest, { readOnly: true });
    const { c } = copy.prepare('SELECT count(*) AS c FROM t').get() as { c: number };
    copy.close();
    expect(c).toBe(2);
    writer.close();
    rmSync(dir, { recursive: true, force: true });
  });
});

// ── resolveConfig — BACKUP_NETWORK_TIMEOUT_MS (B4) e R2 parcial (R2) ────────

describe('resolveConfig — timeout de rede e R2 parcial', () => {
  const cfg = (env: Record<string, string | undefined>) => resolveConfig(env) as Record<string, unknown>;

  it('BACKUP_NETWORK_TIMEOUT_MS: 50 → 50 ms', () => {
    expect(cfg({ BACKUP_NETWORK_TIMEOUT_MS: '50' }).networkTimeoutMs).toBe(50);
  });

  it.each([['0'], ['-5'], ['abc'], ['']])(
    'BACKUP_NETWORK_TIMEOUT_MS=%j cai no default 30000 (nunca abre mão do timeout)',
    (raw) => {
      expect(cfg({ BACKUP_NETWORK_TIMEOUT_MS: raw }).networkTimeoutMs).toBe(30_000);
    },
  );

  it.each([['3e4'], ['2147483648'], ['5000000000'], ['600001'], [' 50 x']])(
    'BACKUP_NETWORK_TIMEOUT_MS=%j (não-decimal / acima do teto) cai no default — sem overflow nem RangeError (S1)',
    (raw) => {
      // `parseInt('3e4')` = 3 ms e `AbortSignal.timeout(>2^31−1)` estoura para
      // 1 ms / lança RangeError; o valor bruto nunca deve chegar ao timer.
      expect(cfg({ BACKUP_NETWORK_TIMEOUT_MS: raw }).networkTimeoutMs).toBe(30_000);
    },
  );

  it('BACKUP_NETWORK_TIMEOUT_MS: teto de produto 600000 é aceito; acima, volta ao default (S1)', () => {
    expect(cfg({ BACKUP_NETWORK_TIMEOUT_MS: '600000' }).networkTimeoutMs).toBe(600_000);
    expect(cfg({ BACKUP_NETWORK_TIMEOUT_MS: '45000' }).networkTimeoutMs).toBe(45_000);
  });

  it('BACKUP_NETWORK_TIMEOUT_MS ausente → default 30000', () => {
    expect(cfg({}).networkTimeoutMs).toBe(30_000);
  });

  it('marca r2Partial quando alguma das QUATRO credenciais está definida sem as outras (R2)', () => {
    expect(cfg({ BACKUP_R2_ENDPOINT: 'https://x.r2.cloudflarestorage.com' }).r2Partial).toBe(true);
    expect(cfg({ BACKUP_R2_BUCKET: 'b' }).r2Partial).toBe(true);
    expect(cfg({ BACKUP_R2_ACCESS_KEY_ID: 'AKID' }).r2Partial).toBe(true);
    expect(cfg({ BACKUP_R2_SECRET_ACCESS_KEY: 'S' }).r2Partial).toBe(true);
  });

  it('BACKUP_R2_PREFIX sozinho NÃO conta como R2 parcial (tem default; M1)', () => {
    // O `.env.example` traz `BACKUP_R2_PREFIX=backups` não comentado: copiá-lo
    // sem R2 não pode deixar o ciclo degradado para sempre.
    expect(cfg({ BACKUP_R2_PREFIX: 'foo' }).r2Partial).toBe(false);
    expect(cfg({ BACKUP_R2_PREFIX: 'backups' }).r2Partial).toBe(false);
  });

  it('não marca r2Partial com as quatro definidas nem com nenhuma', () => {
    const full = {
      BACKUP_R2_ENDPOINT: 'https://x.r2.cloudflarestorage.com',
      BACKUP_R2_BUCKET: 'b',
      BACKUP_R2_ACCESS_KEY_ID: 'AKID',
      BACKUP_R2_SECRET_ACCESS_KEY: 'S',
    };
    expect(cfg({ ...full, BACKUP_R2_PREFIX: 'backups' }).r2Partial).toBe(false);
    expect(cfg({}).r2Partial).toBe(false);
  });
});

// ── B6 — hash em streaming (sem carregar o arquivo em memória) ─────────────

describe('hashFile (B6 — streaming)', () => {
  it('calcula sha256/md5/tamanho de um arquivo grande em blocos', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'cms-hash-'));
    const file = path.join(dir, 'blob.bin');
    const bytes = Buffer.alloc(1024 * 64 + 7, 0xab);
    writeFileSync(file, bytes);
    const out = await hashFile(file);
    expect(out.sizeBytes).toBe(bytes.length);
    expect(out.sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
    expect(out.md5).toBe(createHash('md5').update(bytes).digest('hex'));
    rmSync(dir, { recursive: true, force: true });
  });

  it('buildS3HeadRequest assina o HEAD com payload vazio e a mesma URL do PUT', () => {
    const p = {
      endpoint: 'https://abc123.r2.cloudflarestorage.com',
      bucket: 'cms-backups',
      key: 'backups/cms-backup-20261217T030000Z.db.enc',
      accessKeyId: AKID,
      secretAccessKey: SECRET,
      now: new Date('2015-08-30T12:36:00Z'),
    };
    const head = buildS3HeadRequest(p);
    const put = buildS3PutRequest({ ...p, body: Buffer.from('x') });
    expect(head.url).toBe(put.url);
    expect(head.headers['x-amz-content-sha256']).toBe(EMPTY_SHA256);
    expect(head.headers.Authorization).toContain('AWS4-HMAC-SHA256');
  });

  it('buildS3PutRequest aceita payloadHash (streaming) e rejeita sem body nem payloadHash', () => {
    const p = {
      endpoint: 'https://abc123.r2.cloudflarestorage.com',
      bucket: 'cms-backups',
      key: 'backups/x.db.enc',
      accessKeyId: AKID,
      secretAccessKey: SECRET,
      now: new Date('2015-08-30T12:36:00Z'),
    };
    const withHash = buildS3PutRequest({ ...p, payloadHash: EMPTY_SHA256 });
    expect(withHash.headers['x-amz-content-sha256']).toBe(EMPTY_SHA256);
    expect(() => buildS3PutRequest(p)).toThrow(/payloadHash/);
  });
});

// ── B10 — identidade do banco no restore ───────────────────────────────────

describe('restore — check de identidade do banco do CMS (B10)', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'cms-identity-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('RECUSA um SQLite íntegro de outro sistema e não grava nada', () => {
    const foreign = path.join(dir, 'other.db');
    const db = new DatabaseSync(foreign);
    db.exec('CREATE TABLE invoices(id INTEGER PRIMARY KEY, total REAL)');
    db.exec('INSERT INTO invoices(total) VALUES(9.99)');
    db.close();
    // É um SQLite estruturalmente íntegro — o integrity_check sozinho aprovaria.
    expect(verifyIntegrity(foreign).ok).toBe(true);

    const out = path.join(dir, 'out.db');
    const res = restoreArtifact({ inPath: foreign, outPath: out, key: null, force: true });
    expect(res.ok).toBe(false);
    expect(res.code).toBe('WRONG_DATABASE');
    expect(res.missingTables).toEqual(expect.arrayContaining(['schema_migrations', 'users']));
    expect(existsSync(out)).toBe(false);
  });

  it('recusa também no --verify-only (não confia num artefato alheio)', () => {
    const foreign = path.join(dir, 'other2.db');
    const db = new DatabaseSync(foreign);
    db.exec('CREATE TABLE t(a INTEGER)');
    db.close();
    const res = restoreArtifact({ inPath: foreign, key: null, verifyOnly: true });
    expect(res.ok).toBe(false);
    expect(res.code).toBe('WRONG_DATABASE');
  });

  it('aceita e grava um banco do CMS (tabelas núcleo presentes)', () => {
    const good = path.join(dir, 'cms.db');
    const db = new DatabaseSync(good);
    createCmsCoreTables(db);
    db.close();
    expect(verifyCmsDatabase(good).ok).toBe(true);
    expect(verifyCmsDatabase(good).missing).toEqual([]);
    expect(REQUIRED_TABLES).toContain('schema_migrations');

    const out = path.join(dir, 'restored.db');
    const res = restoreArtifact({ inPath: good, outPath: out, key: null, force: true });
    expect(res.ok).toBe(true);
    expect(existsSync(out)).toBe(true);
  });
});

// ── B9 — aviso de `--key` no argv (único comportamento novo sem teste) ──────

describe('restore-sqlite CLI — aviso restore.key_on_argv (B9)', () => {
  const scriptPath = fileURLToPath(new URL('../../../scripts/restore-sqlite.mjs', import.meta.url));

  it('--key emite `warn restore.key_on_argv` sem ecoar o valor da chave', () => {
    const key = Buffer.alloc(32, 7).toString('base64');
    let stdout = '';
    try {
      execFileSync(
        process.execPath,
        [scriptPath, '--in', 'artefato-inexistente.db', '--verify-only', '--key', key],
        {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          // O `vitest.config.ts` força `LOG_LEVEL=error` no processo de teste; o
          // filho precisa de `warn` para emitir o aviso (que é nível warn).
          env: { ...process.env, LOG_LEVEL: 'warn' },
        },
      );
    } catch (err) {
      // `--in` inexistente ⇒ SOURCE_MISSING ⇒ exit 1; o warn já foi para o stdout.
      stdout = (err as { stdout?: string }).stdout ?? '';
    }
    expect(stdout).toContain('restore.key_on_argv');
    expect(stdout).not.toContain(key);
  });
});
