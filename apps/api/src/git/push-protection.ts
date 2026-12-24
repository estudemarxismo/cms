/**
 * Detecção do **secret scanning push protection** do GitHub no publish do CMS (card
 * `t_3a447d62`).
 *
 * O publish empurra a branch editorial com `git push` — e o GitHub recusa com
 * **GH013** devolvendo a URL `…/security/secret-scanning/unblock-secret/<token>`.
 * O cliente da API (`createGitHubAppClient`) também lê o corpo `secret_scanning` de
 * um 409/422. Este módulo é a fonte única dos sinais, da extração da URL e da
 * instrução acionável — consumido por `site-repo.ts` (classificação do push),
 * `github-app.ts` (corpo da API) e `observability/errors.ts` (contrato HTTP).
 */

/**
 * Instrução acionável exibida ao autor quando o push protection bloqueia o publish.
 *
 * Estável (sem detalhe volátil): o detalhe técnico (saída crua do git / corpo da API)
 * fica só no log e na auditoria — nunca vai para a resposta ao cliente.
 */
export const SECRET_SCANNING_BLOCKED_HINT =
  'O GitHub bloqueou a publicação porque o conteúdo contém algo com aparência de segredo ' +
  '(secret scanning push protection). Nada foi enviado ao repositório. Revise o conteúdo ' +
  '(um blob base64, uma string parecida com token numa citação ou uma URL com `?key=…`) e ' +
  'remova o trecho que parece segredo; se for um falso positivo, peça o bypass a quem ' +
  'administra o repositório usando a URL de bypass devolvida pelo GitHub (só quem tem ' +
  'escrita no repositório pode liberar) e publique novamente.';

/**
 * `true` quando a saída crua de um `git push` é a rejeição de push protection do GitHub.
 *
 * Sinais (qualquer um): `GITHUB PUSH PROTECTION`, `Push cannot contain secrets` ou a URL
 * `…/security/secret-scanning/unblock-secret/…`. **`GH013` sozinho NÃO basta** — o GitHub
 * usa o mesmo código para outras regras de repositório (ex.: exigir Pull Request).
 *
 * @param output stdout+stderr+mensagem do `git push`.
 * @returns `true` para bloqueio de segredo; `false` para qualquer outra falha.
 * @example
 * ```ts
 * isPushProtectionOutput('remote: - GITHUB PUSH PROTECTION'); // true
 * isPushProtectionOutput(' ! [rejected] HEAD -> x (stale info)'); // false
 * ```
 */
export function isPushProtectionOutput(output: string): boolean {
  const text = output ?? '';
  return (
    /github push protection/i.test(text) ||
    /push cannot contain secrets/i.test(text) ||
    /security\/secret-scanning\/unblock-secret\//i.test(text)
  );
}

/**
 * Extrai a URL de bypass (`…/security/secret-scanning/unblock-secret/<token>`) devolvida
 * pelo GitHub no bloqueio de push protection.
 *
 * @param text Saída crua do `git push` (ou corpo de erro da API).
 * @returns A URL absoluta, ou `null` quando o texto não traz uma.
 * @example
 * ```ts
 * extractPushProtectionBypassUrl(
 *   'remote: https://github.com/estudemarxismo/site/security/secret-scanning/unblock-secret/AbC123',
 * ); // 'https://github.com/estudemarxismo/site/security/secret-scanning/unblock-secret/AbC123'
 * ```
 */
export function extractPushProtectionBypassUrl(text: string): string | null {
  const match =
    /https:\/\/[A-Za-z0-9.-]+(?::\d+)?\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/security\/secret-scanning\/unblock-secret\/[A-Za-z0-9_-]+/i.exec(
      text ?? '',
    );
  return match ? match[0] : null;
}

/** Dados extraídos de um corpo de erro da API do GitHub que indica push protection. */
export interface ApiPushProtectionBlock {
  /** URL de bypass, quando o corpo a traz. */
  bypassUrl: string | null;
  /** Ids de placeholder (`bypass_placeholders[].placeholder_id`) para criar o bypass via API. */
  placeholderIds: string[];
}

/** Estreita `unknown` para objeto simples (`null`/array → `null`). */
function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Lê `bypass_url`/`unblock_url` (string https) de um objeto, se presente. */
function readBypassUrlField(source: Record<string, unknown> | null): string | null {
  for (const key of ['bypass_url', 'unblock_url']) {
    const value = source?.[key];
    if (typeof value === 'string' && /^https:\/\//i.test(value.trim())) return value.trim();
  }
  return null;
}

/**
 * Reconhece um corpo de erro da API do GitHub com `secret_scanning` (push protection).
 *
 * Aceita os status em que os endpoints de commit do GitHub bloqueiam conteúdo — **409**
 * (documentado para `PUT /contents`/`POST /git/blobs`) e **422** (variante descrita no
 * card) — e lê `secret_scanning` no topo do corpo ou em `metadata.secret_scanning`
 * (`bypass_placeholders[].placeholder_id` e uma eventual URL de bypass).
 *
 * @param status Status HTTP da resposta do GitHub.
 * @param bodyText Corpo cru (texto) da resposta.
 * @returns `{ bypassUrl, placeholderIds }` quando é bloqueio de segredo; `null` para qualquer outro erro.
 * @example
 * ```ts
 * parsePushProtectionApiBody(422, '{"metadata":{"secret_scanning":{"bypass_placeholders":[]}}}');
 * // { bypassUrl: null, placeholderIds: [] }
 * parsePushProtectionApiBody(422, '{"message":"Validation Failed"}'); // null
 * ```
 */
export function parsePushProtectionApiBody(
  status: number,
  bodyText: string,
): ApiPushProtectionBlock | null {
  if (status !== 409 && status !== 422) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return null;
  }
  const root = asRecord(parsed);
  if (!root) return null;

  const metadata = asRecord(root.metadata);
  const marker = root.secret_scanning ?? metadata?.secret_scanning;
  if (marker === undefined || marker === null || marker === false) return null;

  const secretScanning = asRecord(marker);
  const placeholders = Array.isArray(secretScanning?.bypass_placeholders)
    ? secretScanning.bypass_placeholders
    : [];
  const placeholderIds = placeholders
    .map((item) => asRecord(item)?.placeholder_id)
    .filter((id): id is string => typeof id === 'string' && id.trim().length > 0);

  return {
    bypassUrl:
      readBypassUrlField(secretScanning) ??
      readBypassUrlField(root) ??
      extractPushProtectionBypassUrl(bodyText),
    placeholderIds,
  };
}
