#!/usr/bin/env node
/**
 * Restore de um snapshot do SQLite do CMS — Fase 4.1 / issue #16.
 *
 * Par do `scripts/backup-sqlite.mjs`: pega um artefato gerado por ele (`.db` ou
 * `.db.enc`), **decifra se necessário** (AES-256-GCM, mesma chave do backup),
 * **verifica a integridade** e só então grava o destino. Nunca sobrescreve um
 * arquivo existente sem `--force`, e avisa se houver `-wal`/`-shm` órfãos ao
 * lado do destino (um WAL de outro banco corrompe o restore — ver runbook).
 *
 * ## Uso
 * ```bash
 * # verifica sem gravar
 * node scripts/restore-sqlite.mjs --in /backups/cms-backup-20261217T030000Z.db.enc --verify-only
 * # restaura para um caminho novo
 * node scripts/restore-sqlite.mjs --in <artefato> --out /data/cms.db --force
 * ```
 *
 * A chave vem de `--key` **ou** de `BACKUP_ENCRYPTION_KEY` (mesma do backup).
 * Em produção use **sempre** a env: `--key` fica no argv (`ps`, histórico do
 * shell) e serve só para um drill local com chave descartável (B9).
 */
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, writeFileSync, existsSync, statSync, rmSync, mkdtempSync, mkdirSync, openSync, writeSync, fsyncSync, closeSync, renameSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLogger, decryptBuffer, resolveEncryptionKey, verifyIntegrity, ENC_MAGIC } from './backup-sqlite.mjs';

/**
 * Tabelas mínimas que **todo** banco do CMS tem desde a migração `0001`
 * (normalized schema). Servem para recusar um SQLite íntegro de **outro**
 * sistema antes de gravá-lo em `/data/cms.db` (B10). Não são todas as tabelas —
 * só o conjunto estável que prova a identidade do banco.
 */
export const REQUIRED_TABLES = [
  'schema_migrations',
  'users',
  'content_items',
  'content_revisions',
  'audit_logs',
];

/**
 * Confere que o arquivo é o banco do CMS (e não um SQLite qualquer) checando a
 * presença das tabelas de `REQUIRED_TABLES`. `PRAGMA integrity_check` só diz que
 * o arquivo é um SQLite consistente — nada sobre a **identidade** do schema.
 *
 * @param {string} dbPath
 * @returns {{ ok: boolean, missing: string[], present: number }}
 */
export function verifyCmsDatabase(dbPath) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const rows = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
    const present = new Set(rows.map((r) => String(Object.values(r)[0])));
    const missing = REQUIRED_TABLES.filter((t) => !present.has(t));
    return { ok: missing.length === 0, missing, present: present.size };
  } finally {
    db.close();
  }
}

/**
 * Indica se um buffer está no formato cifrado do script (começa com o magic).
 *
 * @param {Buffer} buf
 * @returns {boolean}
 * @example
 * isEncrypted(readFileSync('/backups/cms-backup-20261217T030000Z.db.enc')); // true
 */
export function isEncrypted(buf) {
  return buf.length >= ENC_MAGIC.length && buf.subarray(0, ENC_MAGIC.length).equals(ENC_MAGIC);
}

/** `fsync` do diretório (durabilidade do `rename`); best-effort onde não há suporte. */
function fsyncDir(dir) {
  let fd;
  try {
    fd = openSync(dir, 'r');
    fsyncSync(fd);
  } catch {
    // Windows não abre diretório como fd e alguns FS de rede recusam fsync:
    // a garantia de atomicidade do rename continua valendo, só a de durabilidade não.
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        // fd já inválido — nada a fazer.
      }
    }
  }
}

/**
 * Grava `data` num destino de forma **atômica**: escreve em `<dest>.tmp` no
 * **mesmo diretório**, faz `fsync` e só então `rename` para o destino (atômico
 * no mesmo FS).
 *
 * É o caminho de recuperação de desastre: uma falha no meio da escrita (disco
 * cheio, OOM, `docker stop`) não pode deixar `/data/cms.db` truncado, porque o
 * banco antigo já foi renomeado pelo runbook §5. Em qualquer erro o `.tmp` é
 * removido e o destino permanece intacto/ausente — nunca parcial (B3).
 *
 * @param {string} targetPath Destino final.
 * @param {Buffer} data Conteúdo já decifrado e verificado.
 * @param {object} [deps] Primitivas injetáveis (teste de falha parcial).
 * @param {(fd:number, buf:Buffer)=>number} [deps.write] Default `fs.writeSync`.
 * @param {(fd:number)=>void} [deps.fsync] Default `fs.fsyncSync`.
 * @returns {{ tmpPath: string }} O caminho do temporário usado (= `<dest>.tmp`).
 * @throws {Error} Falha de I/O; o `.tmp` já foi limpo quando lança.
 * @example
 * writeFileAtomic('/data/cms.db', readFileSync('/backups/snap.db'), {});
 */
export function writeFileAtomic(targetPath, data, deps = {}) {
  const write = deps.write ?? writeSync;
  const fsync = deps.fsync ?? fsyncSync;
  const tmpPath = `${targetPath}.tmp`;
  let fd = null;
  try {
    mkdirSync(path.dirname(targetPath), { recursive: true });
    fd = openSync(tmpPath, 'w');
    for (let off = 0; off < data.length; ) {
      const written = write(fd, data.subarray(off));
      if (!(written > 0)) throw new Error('escrita curta no arquivo temporário do restore');
      off += written;
    }
    fsync(fd);
    closeSync(fd);
    fd = null;
    renameSync(tmpPath, targetPath);
    fsyncDir(path.dirname(targetPath));
    return { tmpPath };
  } catch (err) {
    if (fd !== null) {
      try {
        closeSync(fd);
      } catch {
        // fd já inválido — a limpeza do `.tmp` abaixo é o que importa.
      }
    }
    rmSync(tmpPath, { force: true });
    throw err;
  }
}

/**
 * Grava o conteúdo já verificado e devolve o resultado final do restore,
 * traduzindo falha de I/O em código estável (`WRITE_FAILED`) — o
 * `restoreArtifact` devolve resultado, não lança.
 *
 * @param {object} p
 * @param {string} p.outPath Destino final.
 * @param {Buffer} p.plain Conteúdo decifrado e íntegro.
 * @param {object} [p.writeDeps] Injetável (ver `writeFileAtomic`).
 * @param {boolean} p.encrypted Proveniência do artefato (eco no resultado).
 * @param {string[]} p.integrity Saída do `PRAGMA integrity_check`.
 * @param {(lvl:string,msg:string,fields?:object)=>void} p.logger
 * @returns {{ ok: boolean, code?: string, encrypted: boolean, sizeBytes: number, integrity: string[] }}
 * @example
 * persistRestore({ outPath: '/data/cms.db', plain: buf, encrypted: true, integrity: ['ok'], logger });
 */
function persistRestore({ outPath, plain, writeDeps, encrypted, integrity, logger }) {
  try {
    writeFileAtomic(outPath, plain, writeDeps);
    logger('info', 'restore.written', { outPath, sizeBytes: plain.length });
    return { ok: true, encrypted, sizeBytes: plain.length, integrity };
  } catch (err) {
    logger('error', 'restore.write_failed', {
      outPath,
      error: err instanceof Error ? err.message : 'unknown',
    });
    return { ok: false, code: 'WRITE_FAILED', encrypted };
  }
}

/** Roda `integrity_check` **e** o check de identidade (B10) num buffer, via temp. */
function inspectBuffer(buf) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'restore-'));
  const tmp = path.join(dir, 'candidate.db');
  try {
    writeFileSync(tmp, buf);
    const integrity = verifyIntegrity(tmp);
    const schema = integrity.ok ? verifyCmsDatabase(tmp) : { ok: false, missing: [] };
    return { integrity, schema };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Recusa o artefato quando o `integrity_check` falha ou quando ele não é o
 * banco do CMS (B10: um SQLite íntegro de outro sistema passaria no integrity).
 * Devolve o resultado de falha, ou `null` quando o artefato é válido.
 *
 * @param {object} p
 * @param {{ ok: boolean, result: string[] }} p.integrity
 * @param {{ ok: boolean, missing: string[] }} p.schema
 * @param {boolean} p.encrypted
 * @param {number} p.sizeBytes
 * @param {(lvl:string,msg:string,fields?:object)=>void} p.logger
 * @returns {{ ok: false, code: string, encrypted: boolean, missingTables?: string[] } | null}
 */
function rejectInvalidArtifact({ integrity, schema, encrypted, sizeBytes, logger }) {
  if (!integrity.ok) {
    logger('error', 'restore.integrity_failed', { checks: integrity.result });
    return { ok: false, code: 'INTEGRITY_FAILED', encrypted };
  }
  logger('info', 'restore.integrity_ok', { encrypted, sizeBytes });
  if (!schema.ok) {
    logger('error', 'restore.wrong_database', {
      missing: schema.missing,
      hint: 'o artefato não é um banco do CMS (faltam tabelas exigidas) — restore recusado',
    });
    return { ok: false, code: 'WRONG_DATABASE', encrypted, missingTables: schema.missing };
  }
  return null;
}

/**
 * Restaura (ou apenas verifica) um artefato de backup.
 *
 * @param {object} p
 * @param {string} p.inPath Artefato (`.db` ou `.db.enc`).
 * @param {string} [p.outPath] Destino; obrigatório quando não é `verifyOnly`.
 * @param {Buffer|null} [p.key] Chave AES-256 (necessária se o artefato for cifrado).
 * @param {boolean} [p.verifyOnly] Só verifica, não grava.
 * @param {boolean} [p.force] Permite sobrescrever o destino.
 * @param {object} [p.writeDeps] Primitivas injetáveis de escrita (ver `writeFileAtomic`).
 * @param {(lvl:string,msg:string,fields?:object)=>void} [p.logger]
 * @returns {{ ok: boolean, code?: string, encrypted?: boolean, sizeBytes?: number, integrity?: string[], missingTables?: string[] }}
 * @example
 * restoreArtifact({ inPath: '/backups/snap.db.enc', outPath: '/data/cms.db', key, force: true });
 */
export function restoreArtifact(p) {
  const logger = p.logger ?? createLogger();
  const verifyOnly = Boolean(p.verifyOnly);

  if (!p.inPath || !existsSync(p.inPath)) {
    logger('error', 'restore.source_missing', { inPath: p.inPath });
    return { ok: false, code: 'SOURCE_MISSING' };
  }

  const raw = readFileSync(p.inPath);
  const encrypted = isEncrypted(raw);
  let plain = raw;
  if (encrypted) {
    if (!p.key) {
      logger('error', 'restore.key_required');
      return { ok: false, code: 'KEY_REQUIRED', encrypted };
    }
    try {
      plain = decryptBuffer(raw, p.key);
    } catch (err) {
      logger('error', 'restore.decrypt_failed', { error: err instanceof Error ? err.message : 'unknown' });
      return { ok: false, code: 'DECRYPT_FAILED', encrypted };
    }
  }

  const { integrity, schema } = inspectBuffer(plain);
  const rejection = rejectInvalidArtifact({ integrity, schema, encrypted, sizeBytes: plain.length, logger });
  if (rejection) return rejection;

  if (verifyOnly) return { ok: true, encrypted, sizeBytes: plain.length, integrity: integrity.result };

  if (!p.outPath) {
    logger('error', 'restore.out_required');
    return { ok: false, code: 'OUT_REQUIRED', encrypted };
  }
  if (existsSync(p.outPath) && !p.force) {
    logger('error', 'restore.target_exists', { outPath: p.outPath, hint: 'use --force para sobrescrever' });
    return { ok: false, code: 'TARGET_EXISTS', encrypted };
  }
  for (const sidecar of [`${p.outPath}-wal`, `${p.outPath}-shm`]) {
    if (existsSync(sidecar)) {
      logger('warn', 'restore.stale_sidecar', {
        sidecar,
        hint: 'WAL/SHM órfão de outro banco corrompe o restore — remova antes de subir a API',
      });
    }
  }
  return persistRestore({
    outPath: p.outPath,
    plain,
    writeDeps: p.writeDeps,
    encrypted,
    integrity: integrity.result,
    logger,
  });
}

const HELP = `Restore de snapshot do SQLite do CMS (issue #16)

Uso: node scripts/restore-sqlite.mjs --in <artefato> [--out <destino>] [--verify-only] [--force]

  --in <caminho>   Artefato do backup-sqlite.mjs (.db ou .db.enc)  [obrigatório]
  --out <caminho>  Destino do banco restaurado (obrigatório p/ gravar)
  --verify-only    Só decifra e checa integridade; não grava
  --force          Permite sobrescrever um destino existente
  --key <valor>    Chave AES (base64 32B ou hex 64); default: $BACKUP_ENCRYPTION_KEY
                   ATENÇÃO (B9): --key vai para o argv (visível em \`ps\` e no
                   histórico do shell). Use-o SÓ em drill local com chave
                   descartável — NUNCA a chave de produção. Em produção use a
                   env BACKUP_ENCRYPTION_KEY (o container já a tem).

O restore só grava se o artefato for um banco do CMS: além do integrity_check,
confere a presença de schema_migrations e das tabelas núcleo. Um SQLite íntegro de
outro sistema é recusado com restore.wrong_database (B10).
`;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--in') args.inPath = argv[++i];
    else if (a === '--out') args.outPath = argv[++i];
    else if (a === '--key') args.key = argv[++i];
    else if (a === '--verify-only') args.verifyOnly = true;
    else if (a === '--force') args.force = true;
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(HELP);
    return;
  }
  const logger = createLogger({ level: process.env.LOG_LEVEL });
  if (args.key) {
    // B9: --key na CLI fica exposto no argv (ps, histórico). Nunca usar a chave
    // de produção por aqui; serve só para drill local com chave descartável.
    logger('warn', 'restore.key_on_argv', {
      hint: 'use BACKUP_ENCRYPTION_KEY em produção; --key só em drill local com chave descartável',
    });
  }
  let key = null;
  try {
    key = resolveEncryptionKey(args.key ?? process.env.BACKUP_ENCRYPTION_KEY);
  } catch (err) {
    logger('error', 'restore.key_invalid', { error: err instanceof Error ? err.message : 'unknown' });
    process.exitCode = 1;
    return;
  }
  const result = restoreArtifact({
    inPath: args.inPath,
    outPath: args.outPath,
    key,
    verifyOnly: args.verifyOnly,
    force: args.force,
    logger,
  });
  if (result.ok && !args.verifyOnly && args.outPath) {
    logger('info', 'restore.done', { outPath: args.outPath, sizeBytes: statSync(args.outPath).size });
  }
  process.exitCode = result.ok ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
