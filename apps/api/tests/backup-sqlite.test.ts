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
import { mkdtempSync, rmSync, existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync, utimesSync, writeSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  computeSigV4,
  buildS3PutRequest,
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
import { restoreArtifact, isEncrypted } from '../../../scripts/restore-sqlite.mjs';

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
    db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY, email TEXT)');
    db.exec("INSERT INTO users(email) VALUES('a@x.com'),('b@x.com'),('c@x.com')");
    db.exec('CREATE TABLE content_items(id INTEGER PRIMARY KEY, title TEXT)');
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

  it('faz upload assinado quando R2 + chave estão configurados', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const result = await runBackup(
      baseConfig({
        encryptionKey: Buffer.alloc(32, 5),
        r2: {
          endpoint: 'https://abc123.r2.cloudflarestorage.com',
          bucket: 'cms-backups',
          accessKeyId: 'AKID',
          secretAccessKey: 'SECRET',
          prefix: 'backups',
        },
      }),
      { fetchFn: fetchFn as unknown as typeof fetch },
    );
    expect(result.ok).toBe(true);
    expect(result.uploaded).toBe(true);
    const [url, init] = fetchFn.mock.calls[0];
    expect(String(url)).toContain('/cms-backups/backups/cms-backup-');
    expect(init.method).toBe('PUT');
    expect(init.headers.Authorization).toContain('AWS4-HMAC-SHA256');
  });

  it('não faz upload em claro (R2 sem chave → skip com warn)', async () => {
    const fetchFn = vi.fn();
    const warn = vi.fn();
    const result = await runBackup(
      baseConfig({
        r2: {
          endpoint: 'https://abc123.r2.cloudflarestorage.com',
          bucket: 'cms-backups',
          accessKeyId: 'AKID',
          secretAccessKey: 'SECRET',
          prefix: 'backups',
        },
      }),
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
    expect(fetchFn).toHaveBeenCalledWith('https://hc-ping.com/uuid', { method: 'GET' });
  });

  it('pinga /fail quando a origem some', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const result = await runBackup(
      baseConfig({ dbPath: path.join(dir, 'missing.db'), healthchecksUrl: 'https://hc-ping.com/uuid' }),
      { fetchFn: fetchFn as unknown as typeof fetch },
    );
    expect(result.ok).toBe(false);
    expect(result.code).toBe('SOURCE_MISSING');
    expect(fetchFn).toHaveBeenCalledWith('https://hc-ping.com/uuid/fail', { method: 'GET' });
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
