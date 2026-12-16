import { createRemoteJWKSet, jwtVerify, type CryptoKey, type JWTVerifyGetKey, type KeyObject } from 'jose';

/**
 * Identidade extraída de um JWT do Cloudflare Access já validado (assinatura,
 * emissor e audience conferidos).
 */
export interface VerifiedAccessIdentity {
  /** E-mail do colaborador (normalizado: `trim` + minúsculas). */
  email: string;
  /** `sub` do token; quando ausente cai no e-mail normalizado. */
  sub: string;
}

/**
 * Verificador de token do Cloudflare Access: recebe o JWT bruto
 * (`cf-access-jwt-assertion`) e resolve a identidade autenticada.
 *
 * @param token JWT do header `cf-access-jwt-assertion`.
 * @returns Identidade (`email`/`sub`) do colaborador autenticado.
 * @throws Error quando o JWT é inválido/expirado ou não traz claim de e-mail.
 */
export type AccessTokenVerifier = (token: string) => Promise<VerifiedAccessIdentity>;

/**
 * Opções de construção do verificador do Cloudflare Access.
 */
export interface CloudflareAccessVerifierOptions {
  /** Domínio do time (`https://<time>.cloudflareaccess.com`); normalizado por `normalizeTeamDomain`. */
  teamDomain: string;
  /** Audience esperada no claim `aud` (`CF_ACCESS_AUD`). */
  aud: string;
  /** Fonte de chaves JWKS; default: JWKS remoto do time. Injetável para testes determinísticos. */
  keySource?: JWTVerifyGetKey | CryptoKey | KeyObject;
}

/**
 * Normaliza o domínio do time do Cloudflare Access para uma URL `https://` sem
 * barra final, aceitando a forma curta (`time.cloudflareaccess.com`).
 *
 * @param teamDomain Domínio do time (com ou sem esquema/barra final).
 * @returns URL normalizada (`https://…`) sem barra final.
 */
export function normalizeTeamDomain(teamDomain: string): string {
  const trimmed = teamDomain.trim().replace(/\/+$/, '');
  if (!trimmed.startsWith('https://')) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

/**
 * Cria o verificador de JWT do Cloudflare Access (JWKS do time + `issuer`/`audience`).
 *
 * @param options Domínio do time, audience e (opcional) fonte de chaves injetável.
 * @returns Função que valida o token e devolve `{ email, sub }` normalizados.
 * @throws Error na construção quando `teamDomain`/`aud` estão vazios.
 * @example
 * ```ts
 * const verifier = createCloudflareAccessVerifier({
 *   teamDomain: 'estudemarxismo.cloudflareaccess.com',
 *   aud: process.env.CF_ACCESS_AUD!,
 * });
 * ```
 */
export function createCloudflareAccessVerifier(
  options: CloudflareAccessVerifierOptions,
): AccessTokenVerifier {
  const issuer = normalizeTeamDomain(options.teamDomain);
  const audience = options.aud.trim();

  if (!issuer || !audience) {
    throw new Error('CF_ACCESS_TEAM_DOMAIN e CF_ACCESS_AUD são obrigatórios para validação JWT.');
  }

  const keySource =
    options.keySource ?? createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));

  return async (token: string): Promise<VerifiedAccessIdentity> => {
    const verifyResult =
      typeof keySource === 'function'
        ? await jwtVerify(token, keySource, { issuer, audience })
        : await jwtVerify(token, keySource, { issuer, audience });

    const rawEmail = verifyResult.payload.email;
    const rawSub = verifyResult.payload.sub;

    if (typeof rawEmail !== 'string' || !rawEmail.trim()) {
      throw new Error('Token Cloudflare Access sem claim de e-mail.');
    }

    return {
      email: rawEmail.trim().toLowerCase(),
      sub: typeof rawSub === 'string' && rawSub.trim() ? rawSub.trim() : rawEmail.trim().toLowerCase(),
    };
  };
}
