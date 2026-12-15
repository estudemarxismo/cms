import { randomBytes } from 'node:crypto';

let lastTimestampMs = 0;
let lastSeq = 0;

/**
 * Gera um identificador RFC 9562 UUID v7 (ordenável cronologicamente / k-sortable)
 * para reduzir fragmentação de B-Tree no SQLite mantendo compatibilidade com PKs TEXT.
 */
export function generateUuidV7(): string {
  let now = Date.now();
  if (now <= lastTimestampMs) {
    lastSeq = (lastSeq + 1) & 0x0fff;
    if (lastSeq === 0) {
      now = lastTimestampMs + 1;
    } else {
      now = lastTimestampMs;
    }
  } else {
    lastSeq = randomBytes(2).readUInt16BE(0) & 0x0fff;
  }
  lastTimestampMs = now;

  const bytes = randomBytes(16);

  // 48-bit Unix epoch timestamp em milissegundos (big-endian)
  const tsBig = BigInt(now);
  bytes[0] = Number((tsBig >> 40n) & 0xffn);
  bytes[1] = Number((tsBig >> 32n) & 0xffn);
  bytes[2] = Number((tsBig >> 24n) & 0xffn);
  bytes[3] = Number((tsBig >> 16n) & 0xffn);
  bytes[4] = Number((tsBig >> 8n) & 0xffn);
  bytes[5] = Number(tsBig & 0xffn);

  // Versão 7 (0111) + 12 bits de sequência monotônica (rand_a)
  bytes[6] = 0x70 | ((lastSeq >> 8) & 0x0f);
  bytes[7] = lastSeq & 0xff;

  // Variante RFC 4122/9562 (10xxxxxx)
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
