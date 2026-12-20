#!/usr/bin/env node
/**
 * Backup automático do SQLite do CMS — Fase 4.1 / issue #16 (CMS #16).
 *
 * ## Por que existe
 * O banco operacional (`/data/cms.db`, WAL ligado) guarda dados reais (usuários,
 * espelhos, auditoria) e **não havia nenhuma rotina de backup** — só o
 * procedimento manual em `docs/runbooks/backup-restore.md`. Este script é a
 * rotina automatizada: snapshot consistente, verificação de integridade,
 * retenção (14 diários + 4 semanais), cifra opcional e envio offsite opcional.
 *
 * ## Como (e por que assim)
 * - **Snapshot consistente via `node:sqlite`** (`backup()` — a *online backup
 *   API*, equivalente a `sqlite3 .backup`): lê o banco com **uma conexão
 *   read-only** e grava um arquivo único consistente mesmo com o WAL aberto e
 *   escritores concorrentes. Nunca copia `cms.db`/`cms.db-wal` com `cp`.
 * - **Zero dependências pesadas**: tudo em módulos nativos do Node
 *   (`node:sqlite`, `node:crypto`, `node:fs`, `fetch`). Roda na imagem
 *   `node:24-alpine` sem instalar `sqlite3`, `openssl`, `age` nem SDK de nuvem.
 * - **Nunca toca o DB de produção**: a conexão é `readOnly`; o script só lê.
 * - **Camadas independentes e best-effort**: retenção local sempre roda; cifra,
 *   upload offsite e ping do monitor são *opt-in* por env e, ausentes, viram
 *   **no-op com `warn`** (o backup local continua funcionando).
 *
 * ## Uso
 * ```bash
 * node scripts/backup-sqlite.mjs                # um snapshot (default)
 * node scripts/backup-sqlite.mjs --loop          # loop (serviço do compose)
 * node scripts/backup-sqlite.mjs --db /data/cms.db --out /backups
 * node scripts/backup-sqlite.mjs --help
 * ```
 *
 * ## Env (todas opcionais exceto `DATABASE_PATH`/`BACKUP_DIR` terem default)
 * | Variável | Default | Efeito |
 * | :--- | :--- | :--- |
 * | `DATABASE_PATH` | `/data/cms.db` | Banco de origem (read-only). |
 * | `BACKUP_DIR` | `/backups` | Diretório de snapshots (volume persistente). |
 * | `BACKUP_RETENTION_DAILY` | `14` | Dias distintos mantidos. |
 * | `BACKUP_RETENTION_WEEKLY` | `4` | Semanas ISO distintas mantidas. |
 * | `BACKUP_ENCRYPTION_KEY` | — | Chave AES-256 (base64 de 32 bytes OU hex de 64). |
 * | `BACKUP_HEALTHCHECKS_URL` | — | Dead-man's switch: `GET` no fim OK, `/fail` em erro. |
 * | `BACKUP_R2_ENDPOINT` | — | Ex.: `https://<accountid>.r2.cloudflarestorage.com`. |
 * | `BACKUP_R2_BUCKET` | — | Bucket R2. |
 * | `BACKUP_R2_ACCESS_KEY_ID` | — | Credencial S3/R2. |
 * | `BACKUP_R2_SECRET_ACCESS_KEY` | — | Credencial S3/R2. |
 * | `BACKUP_R2_PREFIX` | `backups` | Prefixo (pasta) das chaves no bucket. |
 * | `BACKUP_INTERVAL_SECONDS` | `86400` | Intervalo do `--loop`. |
 * | `BACKUP_NETWORK_TIMEOUT_MS` | `30000` | Timeout de rede (ms) do upload R2, do HEAD e do ping; inteiro decimal estrito, teto `600000`. |
 */
import { DatabaseSync, backup } from 'node:sqlite';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------------------
// Constantes
// ---------------------------------------------------------------------------

/** Prefixo dos snapshots — usado para reconhecer nossos arquivos na retenção. */
export const BACKUP_PREFIX = 'cms-backup-';

/** Regex dos snapshots: `<prefix>YYYYMMDDTHHMMSSZ.db[.enc]`. */
export const BACKUP_NAME_RE = /^cms-backup-(\d{8})T(\d{6})Z\.db(\.enc)?$/;

/** Magic de 6 bytes no cabeçalho dos snapshots cifrados (`EMBK1\n`). */
export const ENC_MAGIC = Buffer.from('EMBK1\n', 'ascii');

/** Tamanho do IV (AES-GCM) em bytes. */
const IV_LEN = 12;

/** Tamanho do auth tag (AES-GCM) em bytes. */
const TAG_LEN = 16;

const LEVEL_WEIGHT = { debug: 10, info: 20, warn: 30, error: 40 };

/**
 * Timeout (ms) default das chamadas de rede best-effort (upload R2 + ping do
 * monitor). Sem ele, um endpoint pendurado trava o processo inteiro (B4).
 * Sobrescrevível por `BACKUP_NETWORK_TIMEOUT_MS`.
 */
export const DEFAULT_NETWORK_TIMEOUT_MS = 30_000;

/**
 * Teto de produto (10 min) do timeout de rede. Valores acima disso são quase
 * certamente erro de digitação (ou um `BACKUP_NETWORK_TIMEOUT_MS` em unidade
 * errada) e caem no default; acima de `2^31−1` o `AbortSignal.timeout`
 * estouraria o timer para 1 ms e acima de `2^32−1` lançaria `RangeError`.
 */
export const MAX_NETWORK_TIMEOUT_MS = 600_000;

// ---------------------------------------------------------------------------
// Logger estruturado (uma linha JSON por evento) — mesma forma do logger da API
// ---------------------------------------------------------------------------

/**
 * Cria um logger JSON com destino injetável (testes).
 *
 * @param {object} [opts]
 * @param {string} [opts.level] Nível mínimo (`debug|info|warn|error`), default `info`.
 * @param {(line: string, level: string) => void} [opts.sink] Destino; default stdout/stderr.
 * @param {() => Date} [opts.now] Relógio injetável.
 * @returns {(level: string, msg: string, fields?: object) => void}
 */
export function createLogger(opts = {}) {
  const level = LEVEL_WEIGHT[opts.level] ? opts.level : 'info';
  const now = opts.now ?? (() => new Date());
  const sink =
    opts.sink ??
    ((line, lvl) => {
      (lvl === 'error' ? process.stderr : process.stdout).write(`${line}\n`);
    });
  return (lvl, msg, fields = {}) => {
    if ((LEVEL_WEIGHT[lvl] ?? 20) < LEVEL_WEIGHT[level]) return;
    sink(JSON.stringify({ ts: now().toISOString(), level: lvl, msg, ...fields }), lvl);
  };
}

// ---------------------------------------------------------------------------
// Helpers de tempo / nomes
// ---------------------------------------------------------------------------

/**
 * Formata um `Date` no sufixo de timestamp UTC do nome do arquivo
 * (`YYYYMMDDTHHMMSSZ`).
 *
 * @param {Date} date
 * @returns {string}
 */
export function sanitizeTimestamp(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Constrói o nome do arquivo de snapshot.
 *
 * @param {Date} date
 * @param {boolean} encrypted
 * @returns {string}
 */
export function backupFileName(date, encrypted) {
  return `${BACKUP_PREFIX}${sanitizeTimestamp(date)}.db${encrypted ? '.enc' : ''}`;
}

/** Extrai o `Date` (UTC) embutido no nome do snapshot; `null` se não casar. */
function parseBackupDate(name) {
  const m = BACKUP_NAME_RE.exec(name);
  if (!m) return null;
  const [, ymd, hms] = m;
  const y = Number(ymd.slice(0, 4));
  const mo = Number(ymd.slice(4, 6));
  const d = Number(ymd.slice(6, 8));
  const h = Number(hms.slice(0, 2));
  const mi = Number(hms.slice(2, 4));
  const s = Number(hms.slice(4, 6));
  return new Date(Date.UTC(y, mo - 1, d, h, mi, s));
}

/** `YYYY-MM-DD` (UTC) de um `Date`. */
function dayKey(date) {
  return date.toISOString().slice(0, 10);
}

/** Chave de semana ISO (`YYYY-Www`) de um `Date`. */
function weekKey(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = (d.getUTCDay() + 6) % 7; // seg=0
  d.setUTCDate(d.getUTCDate() - dayNum + 3); // quinta da semana ISO
  const isoYear = d.getUTCFullYear();
  const firstThursday = new Date(Date.UTC(isoYear, 0, 4));
  const firstDayNum = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNum + 3);
  const week = 1 + Math.round((d - firstThursday) / (7 * 24 * 3600 * 1000));
  return `${isoYear}-W${String(week).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// Retenção
// ---------------------------------------------------------------------------

/**
 * Decide quais snapshots **excluir** (função pura — testável sem disco).
 *
 * Política *grandfather-father-son*: mantém o snapshot **mais recente de cada
 * dia** para os `dailyKeep` dias distintos mais recentes e o mais recente de
 * cada **semana ISO** para as `weeklyKeep` semanas mais recentes. O resultado é
 * a união (as semanas recentes normalmente já estão cobertas pelo tier diário).
 * Um snapshot recém-criado nunca aparece na lista de exclusão.
 *
 * @param {{name: string}[]} entries Arquivos candidatos (só nomes são lidos).
 * @param {object} [opts]
 * @param {number} [opts.dailyKeep] Default 14.
 * @param {number} [opts.weeklyKeep] Default 4.
 * @param {string} [opts.protect] Nome a nunca excluir (o recém-criado).
 * @returns {string[]} Nomes a excluir.
 */
export function selectBackupsToPrune(entries, opts = {}) {
  const dailyKeep = opts.dailyKeep ?? 14;
  const weeklyKeep = opts.weeklyKeep ?? 4;
  const protect = opts.protect;

  const parsed = entries
    .map((e) => ({ name: e.name, date: parseBackupDate(e.name) }))
    .filter((e) => e.date !== null)
    .sort((a, b) => b.date - a.date); // mais recente primeiro

  const keep = new Set();
  if (protect) keep.add(protect);

  const dailyDays = [];
  const weeklyWeeks = [];
  for (const e of parsed) {
    const dk = dayKey(e.date);
    const wk = weekKey(e.date);
    const isNewDay = !dailyDays.includes(dk);
    const isNewWeek = !weeklyWeeks.includes(wk);
    const withinDaily = isNewDay && dailyDays.length < dailyKeep;
    const withinWeekly = isNewWeek && weeklyWeeks.length < weeklyKeep;
    if (withinDaily || withinWeekly) {
      keep.add(e.name);
      if (isNewDay && dailyDays.length < dailyKeep) dailyDays.push(dk);
      if (isNewWeek && weeklyWeeks.length < weeklyKeep) weeklyWeeks.push(wk);
    }
  }

  return parsed.filter((e) => !keep.has(e.name)).map((e) => e.name);
}

// ---------------------------------------------------------------------------
// Cifra (AES-256-GCM) — formato: magic(6) || iv(12) || tag(16) || ciphertext
// ---------------------------------------------------------------------------

/**
 * Resolve a chave AES-256 a partir de material base64 (32 bytes) ou hex (64
 * chars). `undefined`/vazio → `null` (cifra desabilitada).
 *
 * @param {string|undefined} raw
 * @returns {Buffer|null}
 * @throws {Error} Quando o valor está presente mas não tem 32 bytes.
 */
export function resolveEncryptionKey(raw) {
  const value = raw?.trim();
  if (!value) return null;
  let key = null;
  if (/^[0-9a-fA-F]{64}$/.test(value)) {
    key = Buffer.from(value, 'hex');
  } else {
    const b64 = Buffer.from(value, 'base64');
    if (b64.length === 32) key = b64;
  }
  if (!key || key.length !== 32) {
    throw new Error('BACKUP_ENCRYPTION_KEY inválida: use base64 de 32 bytes ou hex de 64');
  }
  return key;
}

/**
 * Cifra um buffer no formato do script.
 *
 * O `authTagLength` é declarado explicitamente (16 bytes) — exigência da regra
 * Semgrep `javascript.node-crypto.security.gcm-no-tag-length`: sem ele o Node
 * inferiria o tamanho da auth tag a partir do `setAuthTag`, aceitando tag de
 * tamanho diferente de 16 caso o formato evolua (o leitor fatia sempre `TAG_LEN`
 * bytes, então o formato atual não é afetado).
 * O layout (`magic || iv || tag || ciphertext`, tag de 16 bytes) **não muda**,
 * então snapshots antigos continuam legíveis.
 *
 * @param {Buffer} plain
 * @param {Buffer} key 32 bytes.
 * @returns {Buffer} `magic || iv || tag || ciphertext`.
 * @example
 * encryptBuffer(Buffer.from('db'), Buffer.alloc(32, 7)).subarray(0, 6).toString(); // 'EMBK1\n'
 */
export function encryptBuffer(plain, key) {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_LEN });
  const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([ENC_MAGIC, iv, cipher.getAuthTag(), ciphertext]);
}

/**
 * Decifra um buffer no formato do script e valida o auth tag (GCM).
 *
 * O `authTagLength` (16 bytes) fixa o tamanho esperado da tag: o guard de tamanho
 * mínimo e o `slice` fixo de `TAG_LEN` bytes já rejeitavam tag truncada (ataque de
 * encurtamento de tag GCM); a opção impede que o leitor aceite tag de tamanho
 * diferente de 16 caso o formato evolua.
 *
 * @param {Buffer} payload
 * @param {Buffer} key 32 bytes.
 * @returns {Buffer}
 * @throws {Error} Se o magic não bate ou o auth tag falha (arquivo corrompido/errado).
 * @example
 * decryptBuffer(snapshotCifrado, Buffer.alloc(32, 7)); // Buffer com o SQLite em claro
 */
export function decryptBuffer(payload, key) {
  if (payload.length < ENC_MAGIC.length + IV_LEN + TAG_LEN) {
    throw new Error('artefato cifrado truncado');
  }
  const magic = payload.subarray(0, ENC_MAGIC.length);
  if (!timingSafeEqual(magic, ENC_MAGIC)) {
    throw new Error('magic de cifra inválido (não é um snapshot EMBK1)');
  }
  let off = ENC_MAGIC.length;
  const iv = payload.subarray(off, (off += IV_LEN));
  const tag = payload.subarray(off, (off += TAG_LEN));
  const ciphertext = payload.subarray(off);
  const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_LEN });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

/**
 * Cifra um arquivo (stream) no mesmo formato de `encryptBuffer`, de forma
 * **atômica**: o artefato só aparece em `dest` no `rename` final.
 *
 * Fluxo: corpo cifrado em `<dest>.ct` (o auth tag só existe após `final()`),
 * cabeçalho + corpo gravados em `<dest>.tmp`, e `rename` para `dest`. Qualquer
 * falha (disco cheio, OOM, `docker stop`) cai no `finally` que remove os dois
 * temporários — nunca sobra `.ct` órfão (imune à retenção, que só olha nomes de
 * snapshot) nem um arquivo parcial com o nome definitivo (B5).
 *
 * @param {string} src Snapshot em claro.
 * @param {string} dest Artefato final (mesmo diretório de `src`).
 * @param {Buffer} key Chave AES-256 (32 bytes).
 * @returns {Promise<void>}
 * @throws {Error} Propaga a falha de I/O/cifra após limpar os temporários.
 */
async function encryptFile(src, dest, key) {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_LEN });
  const tmpBody = `${dest}.ct`;
  const tmpOut = `${dest}.tmp`;
  try {
    // 1º cifra o corpo para um temporário (o auth tag só existe após `final()`).
    await pipeline(createReadStream(src), cipher, createWriteStream(tmpBody));
    const header = Buffer.concat([ENC_MAGIC, iv, cipher.getAuthTag()]);
    // 2º grava `header || corpo` no temporário e só então promove para `dest`.
    const out = createWriteStream(tmpOut);
    await new Promise((resolve, reject) => out.write(header, (e) => (e ? reject(e) : resolve())));
    await pipeline(createReadStream(tmpBody), out);
    renameSync(tmpOut, dest);
  } finally {
    rmSync(tmpBody, { force: true });
    rmSync(tmpOut, { force: true });
  }
}

// ---------------------------------------------------------------------------
// Snapshot + integridade (node:sqlite)
// ---------------------------------------------------------------------------

/**
 * Cria um snapshot consistente do banco com a *online backup API* e normaliza a
 * cópia para um **arquivo único e autocontido** (sem `-wal`/`-shm`).
 *
 * A cópia herda o modo WAL do banco de origem (é persistido no header); abrir
 * depois a cópia para leitura criaria `-wal`/`-shm` órfãos ao lado. Por isso
 * aqui a cópia é comutada para `journal_mode=DELETE` (que faz checkpoint do WAL)
 * e os sidecars residuais são removidos — o artefato final é um só arquivo.
 *
 * @param {string} dbPath Origem (aberta `readOnly`).
 * @param {string} destPath Destino (arquivo único).
 */
export async function createSnapshot(dbPath, destPath) {
  const source = new DatabaseSync(dbPath, { readOnly: true });
  try {
    await backup(source, destPath);
  } finally {
    source.close();
  }
  const copy = new DatabaseSync(destPath);
  try {
    copy.exec('PRAGMA journal_mode=DELETE');
  } finally {
    copy.close();
  }
  removeSidecars(destPath);
}

/** Remove `-wal`/`-shm` órfãos ao lado de um arquivo (best-effort). */
function removeSidecars(filePath) {
  for (const suffix of ['-wal', '-shm']) rmSync(`${filePath}${suffix}`, { force: true });
}

/**
 * Roda `PRAGMA integrity_check` num arquivo e devolve o resultado bruto.
 *
 * @param {string} dbPath
 * @returns {{ ok: boolean, result: string[] }}
 */
export function verifyIntegrity(dbPath) {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const rows = db.prepare('PRAGMA integrity_check').all();
    const result = rows.map((r) => String(Object.values(r)[0]));
    return { ok: result.length === 1 && result[0] === 'ok', result };
  } finally {
    db.close();
  }
}

// ---------------------------------------------------------------------------
// AWS Signature V4 (S3-compatible — Cloudflare R2)
// ---------------------------------------------------------------------------

/** SHA-256 hex de um buffer. */
function sha256Hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

/** SHA-256 hex do corpo vazio (payload das requisições `HEAD`/`GET` sem body). */
export const EMPTY_SHA256 = sha256Hex(Buffer.alloc(0));

/**
 * Calcula `sha256`, `md5` e o tamanho de um arquivo **em streaming**, lendo-o
 * em blocos (nunca carrega o arquivo inteiro em memória). É o que permite
 * assinar e verificar o upload de um snapshot de centenas de MB sem pico de
 * RSS no container.
 *
 * @param {string} filePath
 * @returns {Promise<{ sha256: string, md5: string, sizeBytes: number }>}
 */
export async function hashFile(filePath) {
  const sha = createHash('sha256');
  const md5 = createHash('md5');
  let sizeBytes = 0;
  for await (const chunk of createReadStream(filePath)) {
    sizeBytes += chunk.length;
    sha.update(chunk);
    md5.update(chunk);
  }
  return { sha256: sha.digest('hex'), md5: md5.digest('hex'), sizeBytes };
}

/** HMAC-SHA256 (buffer). */
function hmac(key, data) {
  return createHmac('sha256', key).update(data).digest();
}

/**
 * Computa a assinatura AWS Signature V4 de forma genérica (S3/R2 e não-S3).
 *
 * Extraído para ser **validável contra vetores independentes** (a suíte
 * `aws-sig-v4-test-suite` e vetores do transporte R2 do Hermes): o teste pinta
 * `computeSigV4` com creds/timestamp fixos, sem depender de rede ou backend.
 *
 * @param {object} p
 * @param {string} p.method Ex.: `PUT`, `GET`, `DELETE`.
 * @param {string} p.host Host (sem esquema).
 * @param {string} p.canonicalUri Caminho já codificado (ex.: `/bucket/key`).
 * @param {string} [p.canonicalQuery] Query canônica (default vazia).
 * @param {string} p.payloadHash SHA-256 hex do corpo (sempre entra no canonical request).
 * @param {boolean} [p.includeContentSha] Assina `x-amz-content-sha256` (S3: sim).
 * @param {string} p.accessKeyId
 * @param {string} p.secretAccessKey
 * @param {string} p.region
 * @param {string} p.service
 * @param {string} [p.amzDate] `YYYYMMDDTHHMMSSZ`; default: agora em UTC.
 * @returns {{ authorization: string, amzDate: string, scope: string, signedHeaders: string, canonicalRequest: string, stringToSign: string }}
 */
export function computeSigV4(p) {
  const amzDate = p.amzDate ?? new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const dateStamp = amzDate.slice(0, 8);
  const signedHeaders = p.includeContentSha
    ? 'host;x-amz-content-sha256;x-amz-date'
    : 'host;x-amz-date';
  const canonicalHeaders = p.includeContentSha
    ? `host:${p.host}\n` + `x-amz-content-sha256:${p.payloadHash}\n` + `x-amz-date:${amzDate}\n`
    : `host:${p.host}\n` + `x-amz-date:${amzDate}\n`;
  const canonicalRequest = [
    p.method,
    p.canonicalUri,
    p.canonicalQuery ?? '',
    canonicalHeaders,
    signedHeaders,
    p.payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${p.region}/${p.service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256Hex(Buffer.from(canonicalRequest, 'utf8')),
  ].join('\n');

  const kDate = hmac(Buffer.from(`AWS4${p.secretAccessKey}`, 'utf8'), dateStamp);
  const kRegion = hmac(kDate, p.region);
  const kService = hmac(kRegion, p.service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${p.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return { authorization, amzDate, scope, signedHeaders, canonicalRequest, stringToSign };
}

/**
 * Monta o `canonicalUri` *path-style* (`/<bucket>/<key>`), codificando cada
 * segmento. Reutilizado por `PUT`/`HEAD`/`GET` para que a assinatura seja
 * idêntica entre as chamadas do mesmo objeto.
 *
 * @param {string} endpoint
 * @param {string} bucket
 * @param {string} key
 * @returns {string}
 */
function canonicalUriFor(endpoint, bucket, key) {
  const url = new URL(endpoint);
  return `${url.pathname.replace(/\/$/, '')}/${bucket}/${key}`
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

/**
 * Assina um `PUT` de objeto S3 (SigV4) — suficiente para Cloudflare R2.
 *
 * Sem dependência de SDK: monta a *canonical request*, o *string to sign* e a
 * assinatura com `node:crypto`. URL no estilo *path-style*
 * (`<endpoint>/<bucket>/<key>`) para funcionar com qualquer endpoint R2.
 *
 * Aceita `body` (Buffer) **ou** `payloadHash` pré-computado — o segundo permite
 * enviar o corpo por *stream* (o hash foi obtido em streaming por `hashFile`)
 * sem carregar o arquivo em memória. Exatamente um dos dois deve ser passado.
 *
 * @param {object} p
 * @param {string} p.endpoint Ex.: `https://<acct>.r2.cloudflarestorage.com`.
 * @param {string} p.bucket
 * @param {string} p.key Chave do objeto.
 * @param {Buffer} [p.body] Corpo do PUT (alternativa a `payloadHash`).
 * @param {string} [p.payloadHash] SHA-256 hex do corpo (alternativa a `body`).
 * @param {string} p.accessKeyId
 * @param {string} p.secretAccessKey
 * @param {string} [p.region] Default `auto` (R2).
 * @param {Date} [p.now]
 * @returns {{ url: string, headers: Record<string,string> }}
 */
export function buildS3PutRequest(p) {
  const region = p.region ?? 'auto';
  if (p.payloadHash === undefined && p.body === undefined) {
    throw new Error('buildS3PutRequest: informe `body` (Buffer) ou `payloadHash` (sha256 hex)');
  }
  const payloadHash = p.payloadHash ?? sha256Hex(p.body);

  const url = new URL(p.endpoint);
  const canonicalUri = canonicalUriFor(p.endpoint, p.bucket, p.key);

  const signed = computeSigV4({
    method: 'PUT',
    host: url.host,
    canonicalUri,
    payloadHash,
    includeContentSha: true,
    accessKeyId: p.accessKeyId,
    secretAccessKey: p.secretAccessKey,
    region,
    service: 's3',
    amzDate: (p.now ?? new Date()).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z'),
  });

  return {
    url: `${url.origin}${canonicalUri}`,
    headers: {
      Authorization: signed.authorization,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': signed.amzDate,
      'Content-Type': 'application/octet-stream',
    },
  };
}

/**
 * Assina um `HEAD` de objeto S3 (SigV4, payload vazio) — usado para a
 * **verificação pós-PUT** (B7): confere `Content-Length`/`ETag` do objeto no
 * bucket contra o artefato local antes de considerar o upload bem-sucedido.
 *
 * @param {object} p
 * @param {string} p.endpoint
 * @param {string} p.bucket
 * @param {string} p.key
 * @param {string} p.accessKeyId
 * @param {string} p.secretAccessKey
 * @param {string} [p.region] Default `auto` (R2).
 * @param {Date} [p.now]
 * @returns {{ url: string, headers: Record<string,string> }}
 */
export function buildS3HeadRequest(p) {
  const region = p.region ?? 'auto';
  const url = new URL(p.endpoint);
  const canonicalUri = canonicalUriFor(p.endpoint, p.bucket, p.key);

  const signed = computeSigV4({
    method: 'HEAD',
    host: url.host,
    canonicalUri,
    payloadHash: EMPTY_SHA256,
    includeContentSha: true,
    accessKeyId: p.accessKeyId,
    secretAccessKey: p.secretAccessKey,
    region,
    service: 's3',
    amzDate: (p.now ?? new Date()).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z'),
  });

  return {
    url: `${url.origin}${canonicalUri}`,
    headers: {
      Authorization: signed.authorization,
      'x-amz-content-sha256': EMPTY_SHA256,
      'x-amz-date': signed.amzDate,
    },
  };
}

// ---------------------------------------------------------------------------
// Configuração
// ---------------------------------------------------------------------------

/** Converte um env inteiro não-negativo; ausente/inválido cai no `fallback`. */
const toInt = (raw, fallback) => {
  const n = Number.parseInt((raw ?? '').trim(), 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
};

/**
 * Converte um env em inteiro **decimal estrito**. Ao contrário de `parseInt`,
 * rejeita notação científica (`3e4` virava 3 ms), sinal, espaço interno e
 * qualquer coisa fora de `[min, max]` — caindo no `fallback` em vez de aceitar
 * um valor que o `AbortSignal.timeout` não consegue honrar (S1 do review
 * `backup-degraded-r2`).
 */
const toStrictInt = (raw, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) => {
  const s = (raw ?? '').trim();
  if (!/^\d+$/.test(s)) return fallback;
  const n = Number(s);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback;
};

/** Configuração de R2: só as QUATRO credenciais obrigatórias sinalizam intenção
 * de offsite. `BACKUP_R2_PREFIX` tem default (`backups`) e, sozinho, não
 * habilita nada — por isso fica de fora (M1 do review `backup-degraded-r2`). */
const R2_ENV_KEYS = [
  'BACKUP_R2_ENDPOINT',
  'BACKUP_R2_BUCKET',
  'BACKUP_R2_ACCESS_KEY_ID',
  'BACKUP_R2_SECRET_ACCESS_KEY',
];

/** Alguma `BACKUP_R2_*` está definida (não-vazia) no ambiente? */
function hasAnyR2Env(env) {
  return R2_ENV_KEYS.some((name) => (env[name] ?? '').trim() !== '');
}

/** R2 configurado? (endpoint + bucket + as duas credenciais). */
function isR2Configured(r2) {
  if (!r2) return false;
  return Boolean(r2.endpoint && r2.bucket && r2.accessKeyId && r2.secretAccessKey);
}

/**
 * Lê o bloco `BACKUP_R2_*` do ambiente e diz se há R2 completo **ou parcial**
 * (alguma das quatro credenciais obrigatórias definida, sem todas ⇒ o ciclo
 * fica degradado). `BACKUP_R2_PREFIX` **não** entra na conta: tem default
 * (`backups`) e, sozinho, não sinaliza intenção de usar o offsite.
 *
 * @param {Record<string,string|undefined>} env
 * @returns {{ r2: {endpoint:string, bucket:string, accessKeyId:string, secretAccessKey:string, prefix:string}, r2Partial: boolean }}
 */
function resolveR2Config(env) {
  const r2 = {
    endpoint: (env.BACKUP_R2_ENDPOINT ?? '').trim(),
    bucket: (env.BACKUP_R2_BUCKET ?? '').trim(),
    accessKeyId: (env.BACKUP_R2_ACCESS_KEY_ID ?? '').trim(),
    secretAccessKey: (env.BACKUP_R2_SECRET_ACCESS_KEY ?? '').trim(),
    prefix: (env.BACKUP_R2_PREFIX ?? 'backups').trim().replace(/^\/+|\/+$/g, ''),
  };
  const r2Partial = hasAnyR2Env(env) && !isR2Configured(r2);
  return { r2, r2Partial };
}

/**
 * Resolve a configuração a partir de env + args de linha de comando.
 *
 * @param {Record<string,string|undefined>} env
 * @param {Record<string,string|undefined>} args Já parseados (`--db`,`--out`).
 * @returns {object}
 * @throws {Error & { code?: string }} `code: 'config_invalid'` quando a retenção
 *   ficaria autodestrutiva (`dailyKeep + weeklyKeep === 0`).
 * @example
 * resolveConfig({ BACKUP_RETENTION_DAILY: '0', BACKUP_RETENTION_WEEKLY: '0' }); // lança config_invalid
 */
export function resolveConfig(env, args = {}) {
  const dailyKeep = toInt(env.BACKUP_RETENTION_DAILY, 14);
  const weeklyKeep = toInt(env.BACKUP_RETENTION_WEEKLY, 4);
  // 0 + 0 = política que apagaria TODO snapshot: o recém-criado sobreviveria só
  // até o próximo ciclo (o `protect` vale para o ciclo corrente) e o backup
  // existiria por segundos. Recusa no boot em vez de aceitar retenção
  // autodestrutiva (B2 do review backup-restore-r2).
  if (dailyKeep + weeklyKeep === 0) {
    const err = new Error(
      'BACKUP_RETENTION_DAILY + BACKUP_RETENTION_WEEKLY não podem ser 0 ao mesmo tempo (a retenção apagaria o snapshot recém-criado)',
    );
    err.code = 'config_invalid';
    throw err;
  }
  // Timeout de rede (B4/S1): default 30 s; inteiro decimal estrito com teto de
  // produto (MAX_NETWORK_TIMEOUT_MS). Inválido/fora do intervalo cai no default
  // — nunca abrir mão do timeout, e nunca aceitar um valor que o
  // `AbortSignal.timeout` estoure para 1 ms (`TimeoutOverflowWarning`) ou
  // rejeite com `RangeError` (o ping do dead-man nem chegaria ao Healthchecks).
  const netTimeout = toStrictInt(env.BACKUP_NETWORK_TIMEOUT_MS, DEFAULT_NETWORK_TIMEOUT_MS, {
    max: MAX_NETWORK_TIMEOUT_MS,
  });
  // R2 parcial: alguma `BACKUP_R2_*` definida sem as quatro obrigatórias é erro de
  // configuração humano e silencioso — o ciclo marca `degraded:true` e o ping vai
  // para `<url>/fail` (sem isso o operador acha que tem offsite e o monitor concorda).
  const { r2, r2Partial } = resolveR2Config(env);
  return {
    dbPath: args.db ?? env.DATABASE_PATH ?? '/data/cms.db',
    backupDir: args.out ?? env.BACKUP_DIR ?? '/backups',
    dailyKeep,
    weeklyKeep,
    encryptionKey: resolveEncryptionKey(env.BACKUP_ENCRYPTION_KEY),
    healthchecksUrl: (env.BACKUP_HEALTHCHECKS_URL ?? '').trim() || null,
    r2,
    r2Partial,
    intervalSeconds: toInt(env.BACKUP_INTERVAL_SECONDS, 86_400),
    networkTimeoutMs: netTimeout,
    loop: Boolean(args.loop),
  };
}

// ---------------------------------------------------------------------------
// Orquestração
// ---------------------------------------------------------------------------

/**
 * Requisição HTTP best-effort (**nunca lança**) com **timeout obrigatório**.
 *
 * Sem `AbortSignal`, um R2/Healthchecks pendurado trava o processo inteiro: o
 * job agendado não termina, a próxima execução não começa e o dead-man só
 * dispara pelo período do check (B4). O timeout é injetável (default 30 s).
 * O retorno diz se a falha foi **timeout** (`AbortError`/`TimeoutError`) — para
 * o chamador logar um evento distinto de uma falha de rede/HTTP comum.
 *
 * @param {typeof fetch} fetchFn
 * @param {string} url
 * @param {RequestInit} [init]
 * @param {number} [timeoutMs]
 * @returns {Promise<{ res: Response|null, timedOut: boolean }>}
 */
async function fetchQuiet(fetchFn, url, init = {}, timeoutMs = DEFAULT_NETWORK_TIMEOUT_MS) {
  try {
    // O sinal é criado DENTRO do try: `AbortSignal.timeout` lança `RangeError`
    // para delay > 2^32−1, e o contrato deste helper é **nunca lançar** (S1).
    const signal = init.signal ?? AbortSignal.timeout(timeoutMs);
    const res = await fetchFn(url, { ...init, signal });
    return { res, timedOut: false };
  } catch (err) {
    const name = typeof err?.name === 'string' ? err.name : '';
    return { res: null, timedOut: name === 'TimeoutError' || name === 'AbortError' };
  }
}

/**
 * R2 **parcial** pelos campos do config: algum dos quatro obrigatórios está
 * preenchido, mas não todos. Espelha o `r2Partial` do `resolveConfig` (usado
 * quando a config é montada à mão nos testes).
 */
function isR2Partial(r2) {
  if (!r2 || isR2Configured(r2)) return false;
  return Boolean(r2.endpoint || r2.bucket || r2.accessKeyId || r2.secretAccessKey);
}

/** Nomes das `BACKUP_R2_*` obrigatórias em falta (só nomes — nunca valores). */
function missingR2Vars(r2) {
  return [
    ['BACKUP_R2_ENDPOINT', r2.endpoint],
    ['BACKUP_R2_BUCKET', r2.bucket],
    ['BACKUP_R2_ACCESS_KEY_ID', r2.accessKeyId],
    ['BACKUP_R2_SECRET_ACCESS_KEY', r2.secretAccessKey],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);
}

/**
 * Pinga o dead-man's switch (best-effort, com timeout). O monitor recebe
 * `<url>/fail` quando o ciclo falha (`ok:false`) **ou** fica degradado — offsite
 * ausente por R2 parcial, R2 sem chave de cifra ou upload/verificação que falhou
 * (B1 + residuais R1/R2) — e `<url>` só quando o ciclo terminou **saudável**.
 * Sem URL, é no-op.
 */
async function pingHealthchecks(healthchecksUrl, { ok, degraded, timeoutMs, fetchFn, logger }) {
  if (!healthchecksUrl) return;
  const base = healthchecksUrl.replace(/\/+$/, '');
  const url = ok && !degraded ? base : `${base}/fail`;
  const { res, timedOut } = await fetchQuiet(fetchFn, url, { method: 'GET' }, timeoutMs);
  logger(res ? 'info' : 'warn', timedOut ? 'backup.healthcheck_timeout' : 'backup.healthcheck_ping', {
    ok,
    degraded,
  });
}

/**
 * Aplica a retenção no diretório (mantém os recentes; exclui os antigos) e
 * varre temporários órfãos de ciclos interrompidos.
 *
 * `protectName` é o snapshot **recém-criado**: sem ele, uma política agressiva
 * (ex.: `BACKUP_RETENTION_DAILY=0` + `weeklyKeep` pequeno e um relógio que
 * regrediu) apagaria justamente o arquivo que o ciclo acabou de gerar (B2).
 *
 * A varredura pega `cms-backup-*.(plain|ct|tmp)` com **mtime > 1 h**: um
 * temporário em uso pelo ciclo corrente é sempre recém-criado, então o guard de
 * idade nunca alcança um arquivo legítimo em escrita.
 *
 * @param {string} backupDir
 * @param {{dailyKeep:number, weeklyKeep:number}} config
 * @param {(lvl:string,msg:string,fields?:object)=>void} logger
 * @param {string} [protectName] Snapshot recém-criado (nunca excluído).
 * @returns {{deleted:string[], temps:string[]}} `deleted` = snapshots podados;
 *   `temps` = temporários órfãos removidos.
 */
function applyRetention(backupDir, config, logger, protectName) {
  let names;
  try {
    names = readdirSync(backupDir);
  } catch {
    return { deleted: [], temps: [] };
  }
  const entries = names.filter((n) => BACKUP_NAME_RE.test(n)).map((name) => ({ name }));
  const toDelete = selectBackupsToPrune(entries, {
    dailyKeep: config.dailyKeep,
    weeklyKeep: config.weeklyKeep,
    protect: protectName,
  });
  for (const name of toDelete) {
    try {
      rmSync(path.join(backupDir, name), { force: true });
    } catch (err) {
      logger('warn', 'backup.retention_delete_failed', {
        file: name,
        error: err instanceof Error ? err.name : 'unknown',
      });
    }
  }
  return { deleted: toDelete, temps: removeStaleTemps(backupDir, names, logger) };
}

/** Prefixo/sufixos dos temporários de um ciclo (`<snapshot>.plain|.ct|.tmp`). */
const TEMP_NAME_RE = /^cms-backup-.*\.(plain|ct|tmp)$/;

/** Idade mínima (1 h) para considerar um temporário órfão e removível. */
const STALE_TEMP_MS = 60 * 60 * 1000;

/**
 * Remove temporários órfãos de ciclos interrompidos (SIGKILL/OOM no meio da
 * cifra). Eles não casam com `BACKUP_NAME_RE` e por isso jamais seriam podados
 * pela retenção — o diretório cresceria para sempre (B5).
 *
 * Só toca em arquivos com mtime > `STALE_TEMP_MS`; um `.tmp` do ciclo corrente
 * tem mtime de segundos atrás e é preservado.
 *
 * @param {string} backupDir
 * @param {string[]} names Entradas já lidas do diretório.
 * @param {(lvl:string,msg:string,fields?:object)=>void} logger
 * @returns {string[]} Nomes removidos.
 */
function removeStaleTemps(backupDir, names, logger) {
  const cutoff = Date.now() - STALE_TEMP_MS;
  const removed = [];
  for (const name of names) {
    if (!TEMP_NAME_RE.test(name)) continue;
    const full = path.join(backupDir, name);
    try {
      const stat = statSync(full);
      if (!stat.isFile() || stat.mtimeMs > cutoff) continue;
      rmSync(full, { force: true });
      removed.push(name);
    } catch (err) {
      logger('warn', 'backup.temp_cleanup_failed', {
        file: name,
        error: err instanceof Error ? err.name : 'unknown',
      });
    }
  }
  if (removed.length > 0) logger('info', 'backup.temp_cleanup', { removed });
  return removed;
}

/**
 * Verifica o objeto recém-enviado no bucket (B7): `HEAD` assinado e compara
 * `Content-Length` (obrigatório) e `ETag` (quando for um MD5 hex de 32 chars)
 * com o artefato local. Um objeto truncado no bucket deixa de passar silencioso
 * e vira `warn` antes de logar `backup.uploaded`. O `HEAD` usa o mesmo timeout
 * de rede do `PUT` (B4) — um bucket pendurado não trava o ciclo.
 *
 * @param {object} r2
 * @param {object} p
 * @param {string} p.keyObject Chave do objeto no bucket.
 * @param {number} p.sizeBytes Tamanho local (bytes).
 * @param {string} p.md5 MD5 hex do artefato local.
 * @param {typeof fetch} p.fetchFn
 * @param {() => Date} p.now
 * @param {number} [p.timeoutMs] Timeout (ms) do HEAD; default `DEFAULT_NETWORK_TIMEOUT_MS`.
 * @returns {Promise<{ ok: boolean, reason?: string, remote?: unknown, local?: unknown }>}
 */
async function verifyRemoteObject(r2, { keyObject, sizeBytes, md5, fetchFn, now, timeoutMs }) {
  const head = buildS3HeadRequest({
    endpoint: r2.endpoint,
    bucket: r2.bucket,
    key: keyObject,
    accessKeyId: r2.accessKeyId,
    secretAccessKey: r2.secretAccessKey,
    now: now(),
  });
  const { res, timedOut } = await fetchQuiet(fetchFn, head.url, { method: 'HEAD', headers: head.headers }, timeoutMs);
  if (!res || !res.ok) {
    return {
      ok: false,
      reason: 'head_failed',
      remote: res ? res.status : timedOut ? 'timeout' : 'network',
    };
  }
  const rawLen = res.headers?.get?.('content-length');
  const len = rawLen == null ? Number.NaN : Number(rawLen);
  if (!Number.isFinite(len)) return { ok: false, reason: 'content_length_missing' };
  if (len !== sizeBytes) return { ok: false, reason: 'size_mismatch', remote: len, local: sizeBytes };
  const etag = (res.headers?.get?.('etag') ?? '').replace(/"/g, '').toLowerCase();
  // Só compara o ETag quando ele é um MD5 hex (R2/S3 de PUT único); um ETag de
  // multipart (`...-N`) não é comparável com o MD5 local e é ignorado.
  if (/^[0-9a-f]{32}$/.test(etag) && etag !== md5) {
    return { ok: false, reason: 'etag_mismatch', remote: etag, local: md5 };
  }
  return { ok: true };
}

/**
 * Envia o artefato para o R2 (best-effort). Nunca lança:
 * - sem `BACKUP_R2_*` → `warn` (no-op);
 * - com `BACKUP_R2_*` **parcial** → `warn backup.upload_config_partial` (o
 *   offsite não existe; o ciclo marca `degraded` e pinga `<url>/fail`);
 * - com R2 mas sem chave de cifra → `warn` e **não envia** (nunca subir em claro);
 * - falha de rede/HTTP → `warn`;
 * - rede pendurada além do timeout → `warn backup.upload_timeout` (nunca trava);
 * - objeto ausente/truncado no bucket na verificação pós-PUT (B7) → `warn`
 *   (`backup.upload_verify_failed`) e **não** loga `backup.uploaded`.
 *
 * O corpo é enviado por **stream** (B6) e o hash/tamanho são calculados lendo o
 * arquivo em blocos — nada de `readFileSync`, então o pico de memória é O(1)
 * mesmo com um snapshot de centenas de MB.
 *
 * @returns {Promise<boolean>} `true` só quando o PUT foi aceito **e** verificado.
 */
async function uploadOffsite(r2, { finalPath, fileName, encrypted, fetchFn, logger, now, timeoutMs, r2Partial }) {
  if (!isR2Configured(r2)) {
    // Usa o `r2Partial` do `resolveConfig` (fonte única do estado) em vez de
    // recalcular só pelos quatro campos — o log nunca contradiz `degraded:true`.
    if (r2Partial ?? isR2Partial(r2)) {
      logger('warn', 'backup.upload_config_partial', {
        missing: missingR2Vars(r2),
        hint: 'BACKUP_R2_* incompleta — defina as quatro ou remova todas (ciclo degradado)',
      });
    } else {
      logger('warn', 'backup.upload_disabled', { reason: 'BACKUP_R2_* ausente (no-op)' });
    }
    return false;
  }
  if (!encrypted) {
    logger('warn', 'backup.upload_skipped_no_key', {
      reason: 'defina BACKUP_ENCRYPTION_KEY antes de enviar para o R2 (nunca subir em claro)',
    });
    return false;
  }
  try {
    const { sha256, md5, sizeBytes } = await hashFile(finalPath);
    const keyObject = r2.prefix ? `${r2.prefix}/${fileName}` : fileName;
    const signed = buildS3PutRequest({
      endpoint: r2.endpoint,
      bucket: r2.bucket,
      key: keyObject,
      payloadHash: sha256,
      accessKeyId: r2.accessKeyId,
      secretAccessKey: r2.secretAccessKey,
      now: now(),
    });
    const bodyStream = createReadStream(finalPath);
    let put;
    try {
      put = await fetchQuiet(
        fetchFn,
        signed.url,
        {
          method: 'PUT',
          headers: { ...signed.headers, 'Content-Length': String(sizeBytes) },
          body: Readable.toWeb(bodyStream),
          duplex: 'half',
        },
        timeoutMs,
      );
    } finally {
      // Fecha o fd mesmo se o fetch injetado não consumir o corpo (testes).
      bodyStream.destroy();
    }
    const { res, timedOut } = put;
    if (!res || !res.ok) {
      logger('warn', timedOut ? 'backup.upload_timeout' : 'backup.upload_failed', {
        status: res ? res.status : 'network',
      });
      return false;
    }

    const verification = await verifyRemoteObject(r2, { keyObject, sizeBytes, md5, fetchFn, now, timeoutMs });
    if (!verification.ok) {
      logger('warn', 'backup.upload_verify_failed', {
        bucket: r2.bucket,
        key: keyObject,
        reason: verification.reason,
        remote: verification.remote,
        local: verification.local,
      });
      return false;
    }

    logger('info', 'backup.uploaded', { bucket: r2.bucket, key: keyObject, sizeBytes, verified: true });
    return true;
  } catch (err) {
    logger('warn', 'backup.upload_failed', { error: err instanceof Error ? err.name : 'unknown' });
    return false;
  }
}

/**
 * Ciclo **degradado**: o snapshot local está ok (`ok:true`), mas o offsite não
 * existe de fato — R2 parcial, R2 completo sem chave de cifra, ou upload /
 * verificação pós-PUT que não terminou em `uploaded:true`. Sem nenhuma
 * `BACKUP_R2_*` (`r2Configured` e `r2Partial` falsos) o no-op é saudável.
 *
 * @param {{ ok: boolean, r2Configured: boolean, r2Partial: boolean, encrypted: boolean, uploaded?: boolean }} p
 * @returns {boolean}
 */
function isDegradedCycle({ ok, r2Configured, r2Partial, encrypted, uploaded }) {
  if (!ok) return false;
  if (r2Partial) return true;
  if (!r2Configured) return false;
  if (!encrypted) return true;
  return uploaded !== true;
}

/**
 * Resolve dependências e estado derivado do ciclo (`deps` injetáveis + R2/
 * cifra/timeout da config), para manter `runBackup` enxuta.
 *
 * @param {object} config Saída de `resolveConfig`.
 * @param {object} deps
 * @returns {object}
 */
function resolveBackupDeps(config, deps) {
  const r2 = config.r2 ?? {};
  return {
    logger: deps.logger ?? createLogger(),
    fetchFn: deps.fetchFn ?? fetch,
    now: deps.now ?? (() => new Date()),
    networkTimeoutMs: config.networkTimeoutMs ?? DEFAULT_NETWORK_TIMEOUT_MS,
    encrypted: config.encryptionKey !== null && config.encryptionKey !== undefined,
    r2,
    r2Configured: isR2Configured(r2),
    // `r2Partial` vem de `resolveConfig` (alguma das quatro credenciais
    // obrigatórias sem todas); para configs montadas à mão (testes), deriva dos
    // quatro campos. `BACKUP_R2_PREFIX` sozinho não conta (M1).
    r2Partial: config.r2Partial ?? isR2Partial(r2),
  };
}

/**
 * Executa **um** ciclo de backup: snapshot → integridade → cifra → retenção →
 * upload offsite (se configurado) → ping do monitor (se configurado).
 *
 * Best-effort nas camadas opcionais: ausência de credencial vira `warn` e o
 * ciclo segue; falha no banco/integridade é fatal (retorna `ok: false`).
 *
 * @param {object} config Saída de `resolveConfig`.
 * @param {object} [deps]
 * @param {(level:string,msg:string,fields?:object)=>void} [deps.logger]
 * @param {typeof fetch} [deps.fetchFn]
 * @param {() => Date} [deps.now]
 * @returns {Promise<{ok:boolean, code?:string, file?:string, sizeBytes?:number, encrypted?:boolean, uploaded?:boolean, pruned?:string[], degraded?:boolean}>}
 */
export async function runBackup(config, deps = {}) {
  const { logger, fetchFn, now, networkTimeoutMs, encrypted, r2, r2Configured, r2Partial } =
    resolveBackupDeps(config, deps);

  const finish = async (result) => {
    // Offsite ausente/doente com o snapshot local ok ⇒ ciclo **degradado** (nunca
    // silencioso): o ping vai para `<url>/fail` em vez de verde.
    //  - R2 parcial (alguma BACKUP_R2_* sem as quatro) → não há offsite (R2);
    //  - R2 completo sem chave de cifra → upload recusado (nunca subir em claro, B1);
    //  - R2 completo + chave + upload falhou (rede/HTTP/timeout, R1) ou a
    //    verificação pós-PUT falhou (`uploaded:false`, B7) → objeto fora do bucket.
    // Sem nenhuma BACKUP_R2_* o no-op intencional segue verde (sem `degraded`).
    const degraded = isDegradedCycle({
      ok: Boolean(result.ok),
      r2Configured,
      r2Partial,
      encrypted,
      uploaded: result.uploaded,
    });
    await pingHealthchecks(config.healthchecksUrl, {
      ok: Boolean(result.ok),
      degraded,
      timeoutMs: networkTimeoutMs,
      fetchFn,
      logger,
    });
    return degraded ? { ...result, degraded: true } : result;
  };

  if (!existsSync(config.dbPath)) {
    logger('error', 'backup.source_missing', { dbPath: config.dbPath });
    return finish({ ok: false, code: 'SOURCE_MISSING' });
  }

  mkdirSync(config.backupDir, { recursive: true });
  const fileName = backupFileName(now(), encrypted);
  const plainPath = path.join(config.backupDir, `${fileName}.plain`);
  const finalPath = path.join(config.backupDir, fileName);

  // 1) Snapshot consistente (readOnly na origem — nunca escreve no DB de prod).
  try {
    await createSnapshot(config.dbPath, plainPath);
  } catch (err) {
    logger('error', 'backup.snapshot_failed', {
      dbPath: config.dbPath,
      error: err instanceof Error ? err.message : 'unknown',
    });
    rmSync(plainPath, { force: true });
    return finish({ ok: false, code: 'SNAPSHOT_FAILED' });
  }

  // 2) Integridade da cópia (não do banco vivo).
  const integrity = verifyIntegrity(plainPath);
  if (!integrity.ok) {
    logger('error', 'backup.integrity_failed', { checks: integrity.result });
    rmSync(plainPath, { force: true });
    return finish({ ok: false, code: 'INTEGRITY_FAILED' });
  }

  // 3) Cifra (se houver chave) — senão o snapshot fica em claro.
  if (encrypted) {
    try {
      await encryptFile(plainPath, finalPath, config.encryptionKey);
    } catch (err) {
      logger('error', 'backup.encrypt_failed', {
        file: fileName,
        error: err instanceof Error ? err.message : 'unknown',
      });
      // Nunca deixar a cópia EM CLARO do banco no volume depois de uma falha.
      rmSync(plainPath, { force: true });
      return finish({ ok: false, code: 'ENCRYPT_FAILED' });
    }
    rmSync(plainPath, { force: true });
  } else {
    renameSync(plainPath, finalPath);
  }

  const sizeBytes = statSync(finalPath).size;
  logger('info', 'backup.snapshot_ok', { file: fileName, sizeBytes, encrypted, integrity: 'ok' });

  // 4) Retenção local (14 diários + 4 semanais) + limpeza de temporários órfãos.
  // `fileName` vai como `protect`: a política nunca pode apagar o snapshot que
  // este ciclo acabou de criar (B2).
  const { deleted } = applyRetention(config.backupDir, config, logger, fileName);
  if (deleted.length > 0) logger('info', 'backup.retention_applied', { deleted });

  // 5) Upload offsite (R2) — best-effort.
  const uploaded = await uploadOffsite(r2, {
    finalPath,
    fileName,
    encrypted,
    fetchFn,
    logger,
    now,
    timeoutMs: networkTimeoutMs,
    r2Partial,
  });

  return finish({ ok: true, file: fileName, sizeBytes, encrypted, uploaded, pruned: deleted });
}

/** Executa o backup em loop (modo do serviço do compose). */
export async function runBackupLoop(config, deps = {}) {
  const logger = deps.logger ?? createLogger();
  for (;;) {
    await runBackup(config, deps);
    logger('info', 'backup.loop_sleep', { seconds: config.intervalSeconds });
    await new Promise((resolve) => setTimeout(resolve, config.intervalSeconds * 1000));
  }
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--loop') args.loop = true;
    else if (a === '--db') args.db = argv[++i];
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

const HELP = `Backup do SQLite do CMS (issue #16)

Uso: node scripts/backup-sqlite.mjs [opções]

  --db <caminho>   Banco de origem (default: $DATABASE_PATH ou /data/cms.db)
  --out <dir>      Diretório dos snapshots (default: $BACKUP_DIR ou /backups)
  --loop           Repete a cada $BACKUP_INTERVAL_SECONDS (default 86400); uso no container
  --help           Esta ajuda

Camadas opcionais por env (ausentes → no-op com warn):
  BACKUP_ENCRYPTION_KEY   cifra AES-256-GCM (base64 32B ou hex 64)
  BACKUP_R2_*             upload offsite (Cloudflare R2, S3 SigV4)
  BACKUP_HEALTHCHECKS_URL dead-man's switch (Healthchecks.io)
  BACKUP_NETWORK_TIMEOUT_MS  timeout (ms) das chamadas de rede (default 30000)
`;

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(HELP);
    return;
  }
  const logger = createLogger({ level: process.env.LOG_LEVEL });
  let config;
  try {
    config = resolveConfig(process.env, args);
  } catch (err) {
    logger('error', 'backup.config_invalid', { error: err instanceof Error ? err.message : 'unknown' });
    process.exitCode = 1;
    return;
  }
  if (config.loop) {
    await runBackupLoop(config, { logger });
    return;
  }
  const result = await runBackup(config, { logger });
  process.exitCode = result.ok ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => {
    process.stderr.write(`${JSON.stringify({ level: 'error', msg: 'backup.fatal', error: String(err) })}\n`);
    process.exitCode = 1;
  });
}
