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
 * A chave vem de `--key` ou de `BACKUP_ENCRYPTION_KEY` (mesma do backup).
 */
import { readFileSync, writeFileSync, existsSync, statSync, rmSync, mkdtempSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLogger, decryptBuffer, resolveEncryptionKey, verifyIntegrity, ENC_MAGIC } from './backup-sqlite.mjs';

/**
 * Indica se um buffer está no formato cifrado do script (começa com o magic).
 *
 * @param {Buffer} buf
 * @returns {boolean}
 */
export function isEncrypted(buf) {
  return buf.length >= ENC_MAGIC.length && buf.subarray(0, ENC_MAGIC.length).equals(ENC_MAGIC);
}

/** Roda `integrity_check` num buffer, escrevendo-o num arquivo temporário. */
function integrityOfBuffer(buf) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'restore-'));
  const tmp = path.join(dir, 'candidate.db');
  try {
    writeFileSync(tmp, buf);
    return verifyIntegrity(tmp);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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
 * @param {(lvl:string,msg:string,fields?:object)=>void} [p.logger]
 * @returns {{ ok: boolean, code?: string, encrypted?: boolean, sizeBytes?: number, integrity?: string[] }}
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

  const integrity = integrityOfBuffer(plain);
  if (!integrity.ok) {
    logger('error', 'restore.integrity_failed', { checks: integrity.result });
    return { ok: false, code: 'INTEGRITY_FAILED', encrypted };
  }
  logger('info', 'restore.integrity_ok', { encrypted, sizeBytes: plain.length });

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
  mkdirSync(path.dirname(p.outPath), { recursive: true });
  writeFileSync(p.outPath, plain);
  logger('info', 'restore.written', { outPath: p.outPath, sizeBytes: plain.length });
  return { ok: true, encrypted, sizeBytes: plain.length, integrity: integrity.result };
}

const HELP = `Restore de snapshot do SQLite do CMS (issue #16)

Uso: node scripts/restore-sqlite.mjs --in <artefato> [--out <destino>] [--verify-only] [--force]

  --in <caminho>   Artefato do backup-sqlite.mjs (.db ou .db.enc)  [obrigatório]
  --out <caminho>  Destino do banco restaurado (obrigatório p/ gravar)
  --verify-only    Só decifra e checa integridade; não grava
  --force          Permite sobrescrever um destino existente
  --key <valor>    Chave AES (base64 32B ou hex 64); default: $BACKUP_ENCRYPTION_KEY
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
