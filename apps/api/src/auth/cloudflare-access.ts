import { createRemoteJWKSet, jwtVerify, type CryptoKey, type JWTVerifyGetKey, type KeyObject } from 'jose';

export interface VerifiedAccessIdentity {
  email: string;
  sub: string;
}

export type AccessTokenVerifier = (token: string) => Promise<VerifiedAccessIdentity>;

export interface CloudflareAccessVerifierOptions {
  teamDomain: string;
  aud: string;
  keySource?: JWTVerifyGetKey | CryptoKey | KeyObject;
}

export function normalizeTeamDomain(teamDomain: string): string {
  const trimmed = teamDomain.trim().replace(/\/+$/, '');
  if (!trimmed.startsWith('https://')) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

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
