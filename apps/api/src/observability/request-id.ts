/**
 * `X-Request-Id` (Fase 4.6 / issue #56).
 *
 * O id de correlação é aceito de quem chamou **quando ele é seguro** (o Cloudflare
 * Tunnel/um proxy pode já ter gerado um) e, caso contrário, gerado pela API.
 * A validação do formato é deliberada: o valor entra num header de resposta e numa
 * linha de log, então aceitar texto arbitrário abriria espaço para *log injection*
 * (`\n` forjando linhas) e para header smuggling.
 */
import { generateUuidV7 } from '../db/uuid.js';

/** Nome do header HTTP que carrega o id de correlação do request. */
export const REQUEST_ID_HEADER = 'X-Request-Id';

/**
 * 8–128 caracteres, começando por alfanumérico, restrito a `[A-Za-z0-9._:-]`
 * (o alfabeto de UUID, W3C Trace Context, `req-…`, `x-amzn-trace-id`-like).
 */
const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;

/** Aceita o id entrante válido; senão gera um UUID v7 (ordenável por tempo). */
export function resolveRequestId(incoming?: string | null): string {
  const candidate = incoming?.trim();
  return candidate && REQUEST_ID_PATTERN.test(candidate) ? candidate : generateUuidV7();
}
