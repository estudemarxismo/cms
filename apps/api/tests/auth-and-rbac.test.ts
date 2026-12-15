import { generateKeyPair, SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { MeResponseSchema } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createCloudflareAccessVerifier } from '../src/auth/cloudflare-access.js';
import { createDatabase } from '../src/db/client.js';

const TEAM_DOMAIN = 'https://estudemarxismo.cloudflareaccess.com';
const AUD = 'aud-estudemarxismo-cms-test';

async function setupSignedTestApp() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: 'webmaster@estudemarxismo.com.br',
    initialWebmasterName: 'Pedro Webmaster',
  });

  const verifier = createCloudflareAccessVerifier({
    teamDomain: TEAM_DOMAIN,
    aud: AUD,
    keySource: publicKey,
  });

  const app = createApp({
    db,
    verifier,
    nodeEnv: 'production',
    devAuthEmail: 'webmaster@estudemarxismo.com.br', // deve ser ignorado em production
  });

  async function signToken(
    email: string,
    overrides: { iss?: string; aud?: string; exp?: string } = {},
  ) {
    return new SignJWT({ email })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(overrides.iss ?? TEAM_DOMAIN)
      .setAudience(overrides.aud ?? AUD)
      .setSubject(`sub-${email}`)
      .setIssuedAt()
      .setExpirationTime(overrides.exp ?? '10m')
      .sign(privateKey);
  }

  return { app, db, close, signToken };
}

describe('Fase 1.1 — Autenticação Cloudflare Access (JWT/JWKS) e RBAC', () => {
  it('rejeita requisição sem token em produção mesmo com DEV_AUTH_EMAIL definido', async () => {
    const { app, close } = await setupSignedTestApp();
    try {
      const res = await app.request('/api/me');
      expect(res.status).toBe(401);
      const body = (await res.json()) as { error: string };
      expect(body.error).toBe('MISSING_ACCESS_TOKEN');
    } finally {
      close();
    }
  });

  it('autentica webmaster com JWT válido e retorna permissões em GET /api/me', async () => {
    const { app, close, signToken } = await setupSignedTestApp();
    try {
      const token = await signToken('webmaster@estudemarxismo.com.br');
      const res = await app.request('/api/me', {
        headers: { 'Cf-Access-Jwt-Assertion': token },
      });
      expect(res.status).toBe(200);
      const parsed = MeResponseSchema.parse(await res.json());
      expect(parsed.user.email).toBe('webmaster@estudemarxismo.com.br');
      expect(parsed.user.role).toBe('webmaster');
      expect(parsed.permissions.canManageUsers).toBe(true);
      expect(parsed.permissions.canManageWebmaster).toBe(true);
    } finally {
      close();
    }
  });

  it('rejeita token expirado, audiência incorreta e emissor inválido com 401', async () => {
    const { app, close, signToken } = await setupSignedTestApp();
    try {
      const expired = await signToken('webmaster@estudemarxismo.com.br', { exp: '-1m' });
      const wrongAud = await signToken('webmaster@estudemarxismo.com.br', { aud: 'outro-aud' });
      const wrongIss = await signToken('webmaster@estudemarxismo.com.br', {
        iss: 'https://outro.cloudflareaccess.com',
      });

      for (const token of [expired, wrongAud, wrongIss]) {
        const res = await app.request('/api/me', {
          headers: { 'Cf-Access-Jwt-Assertion': token },
        });
        expect(res.status).toBe(401);
      }
    } finally {
      close();
    }
  });

  it('retorna 403 para e-mail autenticado no Access mas não cadastrado ou desativado no SQLite', async () => {
    const { app, close, signToken } = await setupSignedTestApp();
    try {
      const unknownToken = await signToken('desconhecido@estudemarxismo.com.br');
      const resUnknown = await app.request('/api/me', {
        headers: { 'Cf-Access-Jwt-Assertion': unknownToken },
      });
      expect(resUnknown.status).toBe(403);

      // Cadastra escritor e depois desativa
      const wmToken = await signToken('webmaster@estudemarxismo.com.br');
      const createRes = await app.request('/api/users', {
        method: 'POST',
        headers: {
          'Cf-Access-Jwt-Assertion': wmToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: 'inativo@estudemarxismo.com.br',
          name: 'Escritor Inativo',
          role: 'escritor',
          active: false,
        }),
      });
      expect(createRes.status).toBe(201);

      const inactiveToken = await signToken('inativo@estudemarxismo.com.br');
      const resInactive = await app.request('/api/me', {
        headers: { 'Cf-Access-Jwt-Assertion': inactiveToken },
      });
      expect(resInactive.status).toBe(403);
    } finally {
      close();
    }
  });

  it('permite DEV_AUTH_EMAIL apenas em NODE_ENV=development', async () => {
    const { db, close } = createDatabase(':memory:', {
      initialWebmasterEmail: 'dev@estudemarxismo.com.br',
    });
    try {
      const app = createApp({
        db,
        nodeEnv: 'development',
        devAuthEmail: 'dev@estudemarxismo.com.br',
      });
      const res = await app.request('/api/me');
      expect(res.status).toBe(200);
      const parsed = MeResponseSchema.parse(await res.json());
      expect(parsed.user.email).toBe('dev@estudemarxismo.com.br');
    } finally {
      close();
    }
  });

  it('fornece logout Cloudflare em produção sem expor login dev e bloqueia cookie dev (#26)', async () => {
    const { app, close } = await setupSignedTestApp();
    try {
      const cfgRes = await app.request('/api/auth/config');
      expect(cfgRes.status).toBe(200);
      const cfg = (await cfgRes.json()) as { mode: string; logoutUrl: string; devUsers?: unknown };
      expect(cfg.mode).toBe('cloudflare');
      expect(cfg.logoutUrl).toBe('/cdn-cgi/access/logout');
      expect(cfg.devUsers).toBeUndefined();

      const devLoginRes = await app.request('/api/auth/dev-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'webmaster@estudemarxismo.com.br' }),
      });
      expect(devLoginRes.status).toBe(404);

      const forgedCookieRes = await app.request('/api/me', {
        headers: { Cookie: 'cms_dev_email=webmaster@estudemarxismo.com.br' },
      });
      expect(forgedCookieRes.status).toBe(401);

      const logoutRes = await app.request('/api/auth/logout', { method: 'POST' });
      expect(logoutRes.status).toBe(200);
      expect(await logoutRes.json()).toEqual({
        loggedOut: true,
        mode: 'cloudflare',
        logoutUrl: '/cdn-cgi/access/logout',
      });
    } finally {
      close();
    }
  });

  it('permite sair e trocar de usuário/papel via cookie em NODE_ENV=development (#26)', async () => {
    const { db, close } = createDatabase(':memory:', {
      initialWebmasterEmail: 'wm@estudemarxismo.com.br',
      initialWebmasterName: 'Pedro Webmaster',
    });
    try {
      const app = createApp({
        db,
        nodeEnv: 'development',
        devAuthEmail: 'wm@estudemarxismo.com.br',
      });

      // Cadastra uma escritora ativa
      const createWriter = await app.request('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'clara@estudemarxismo.com.br',
          name: 'Clara Escritora',
          role: 'escritor',
        }),
      });
      expect(createWriter.status).toBe(201);

      // Logout define cookie __logged_out__ e derruba auto-login em /api/me
      const logoutRes = await app.request('/api/auth/logout', { method: 'POST' });
      expect(logoutRes.status).toBe(200);
      const logoutCookie = logoutRes.headers.get('set-cookie')?.split(';')[0] ?? '';
      expect(logoutCookie).toContain('cms_dev_email=__logged_out__');

      const afterLogoutMe = await app.request('/api/me', {
        headers: { Cookie: logoutCookie },
      });
      expect(afterLogoutMe.status).toBe(401);

      // Config de dev lista usuários ativos para troca de papel
      const cfgRes = await app.request('/api/auth/config');
      const cfg = (await cfgRes.json()) as {
        mode: string;
        devUsers: { email: string; role: string }[];
      };
      expect(cfg.mode).toBe('development');
      expect(cfg.devUsers.map((u) => u.email)).toEqual([
        'wm@estudemarxismo.com.br',
        'clara@estudemarxismo.com.br',
      ]);

      // Login como escritora troca a sessão sem reiniciar a API
      const loginRes = await app.request('/api/auth/dev-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'clara@estudemarxismo.com.br' }),
      });
      expect(loginRes.status).toBe(200);
      const loginCookie = loginRes.headers.get('set-cookie')?.split(';')[0] ?? '';

      const writerMeRes = await app.request('/api/me', {
        headers: { Cookie: loginCookie },
      });
      expect(writerMeRes.status).toBe(200);
      const writerMe = MeResponseSchema.parse(await writerMeRes.json());
      expect(writerMe.user.email).toBe('clara@estudemarxismo.com.br');
      expect(writerMe.user.role).toBe('escritor');
      expect(writerMe.permissions.canManageUsers).toBe(false);
    } finally {
      close();
    }
  });
});
