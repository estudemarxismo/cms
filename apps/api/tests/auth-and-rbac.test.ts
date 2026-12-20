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
    initialWebmasterEmail: 'webmaster@estudemarxismo.test',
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
    devAuthEmail: 'webmaster@estudemarxismo.test', // deve ser ignorado em production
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
      const token = await signToken('webmaster@estudemarxismo.test');
      const res = await app.request('/api/me', {
        headers: { 'Cf-Access-Jwt-Assertion': token },
      });
      expect(res.status).toBe(200);
      const parsed = MeResponseSchema.parse(await res.json());
      expect(parsed.user.email).toBe('webmaster@estudemarxismo.test');
      expect(parsed.user.role).toBe('webmaster');
      expect(parsed.permissions.canManageUsers).toBe(true);
      expect(parsed.permissions.canManageWebmaster).toBe(true);
    } finally {
      close();
    }
  });

  it('rejeita token expirado, audiência incorreta e emissor inválido com 401 INVALID_ACCESS_TOKEN', async () => {
    const { app, close, signToken } = await setupSignedTestApp();
    try {
      const expired = await signToken('webmaster@estudemarxismo.test', { exp: '-1m' });
      const wrongAud = await signToken('webmaster@estudemarxismo.test', { aud: 'outro-aud' });
      const wrongIss = await signToken('webmaster@estudemarxismo.test', {
        iss: 'https://outro.cloudflareaccess.com',
      });

      for (const token of [expired, wrongAud, wrongIss]) {
        const res = await app.request('/api/me', {
          headers: { 'Cf-Access-Jwt-Assertion': token },
        });
        expect(res.status).toBe(401);
        // O FRONT decide logout pelo `error` (spec §2.3): status sozinho não prova o contrato.
        expect(((await res.json()) as { error: string }).error).toBe('INVALID_ACCESS_TOKEN');
      }
    } finally {
      close();
    }
  });

  it('retorna 403 USER_NOT_PROVISIONED/USER_INACTIVE para e-mail autenticado no Access mas não cadastrado ou desativado no SQLite', async () => {
    const { app, close, signToken } = await setupSignedTestApp();
    try {
      const unknownToken = await signToken('desconhecido@estudemarxismo.test');
      const resUnknown = await app.request('/api/me', {
        headers: { 'Cf-Access-Jwt-Assertion': unknownToken },
      });
      expect(resUnknown.status).toBe(403);
      expect(((await resUnknown.json()) as { error: string }).error).toBe('USER_NOT_PROVISIONED');

      // Cadastra escritor e depois desativa
      const wmToken = await signToken('webmaster@estudemarxismo.test');
      const createRes = await app.request('/api/users', {
        method: 'POST',
        headers: {
          'Cf-Access-Jwt-Assertion': wmToken,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: 'inativo@estudemarxismo.test',
          name: 'Escritor Inativo',
          role: 'escritor',
          active: false,
        }),
      });
      expect(createRes.status).toBe(201);

      const inactiveToken = await signToken('inativo@estudemarxismo.test');
      const resInactive = await app.request('/api/me', {
        headers: { 'Cf-Access-Jwt-Assertion': inactiveToken },
      });
      expect(resInactive.status).toBe(403);
      expect(((await resInactive.json()) as { error: string }).error).toBe('USER_INACTIVE');
    } finally {
      close();
    }
  });

  it('permite DEV_AUTH_EMAIL apenas em NODE_ENV=development', async () => {
    const { db, close } = createDatabase(':memory:', {
      initialWebmasterEmail: 'dev@estudemarxismo.test',
    });
    try {
      const app = createApp({
        db,
        nodeEnv: 'development',
        devAuthEmail: 'dev@estudemarxismo.test',
      });
      const res = await app.request('/api/me');
      expect(res.status).toBe(200);
      const parsed = MeResponseSchema.parse(await res.json());
      expect(parsed.user.email).toBe('dev@estudemarxismo.test');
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
        body: JSON.stringify({ email: 'webmaster@estudemarxismo.test' }),
      });
      expect(devLoginRes.status).toBe(404);

      const forgedCookieRes = await app.request('/api/me', {
        headers: { Cookie: 'cms_dev_email=webmaster@estudemarxismo.test' },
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
      initialWebmasterEmail: 'wm@estudemarxismo.test',
      initialWebmasterName: 'Pedro Webmaster',
    });
    try {
      const app = createApp({
        db,
        nodeEnv: 'development',
        devAuthEmail: 'wm@estudemarxismo.test',
      });

      // Cadastra uma escritora ativa
      const createWriter = await app.request('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'clara@estudemarxismo.test',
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
      expect(((await afterLogoutMe.json()) as { error: string }).error).toBe('LOGGED_OUT');

      // Config de dev lista usuários ativos para troca de papel
      const cfgRes = await app.request('/api/auth/config');
      const cfg = (await cfgRes.json()) as {
        mode: string;
        devUsers: { email: string; role: string }[];
      };
      expect(cfg.mode).toBe('development');
      expect(cfg.devUsers.map((u) => u.email)).toEqual([
        'wm@estudemarxismo.test',
        'clara@estudemarxismo.test',
      ]);

      // Login como escritora troca a sessão sem reiniciar a API
      const loginRes = await app.request('/api/auth/dev-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'clara@estudemarxismo.test' }),
      });
      expect(loginRes.status).toBe(200);
      const loginCookie = loginRes.headers.get('set-cookie')?.split(';')[0] ?? '';

      const writerMeRes = await app.request('/api/me', {
        headers: { Cookie: loginCookie },
      });
      expect(writerMeRes.status).toBe(200);
      const writerMe = MeResponseSchema.parse(await writerMeRes.json());
      expect(writerMe.user.email).toBe('clara@estudemarxismo.test');
      expect(writerMe.user.role).toBe('escritor');
      expect(writerMe.permissions.canManageUsers).toBe(false);
    } finally {
      close();
    }
  });

  it('responde 503 AUTH_MISCONFIGURED quando há JWT mas o servidor não tem verificador (B3, fail-closed)', async () => {
    const { db, close } = createDatabase(':memory:', {
      initialWebmasterEmail: 'webmaster@estudemarxismo.test',
    });
    try {
      // Sem `verifier` (CF_ACCESS_TEAM_DOMAIN/AUD ausentes): a rota não autentica nem
      // cai para anônimo — fail-closed com 503, nunca 200.
      const app = createApp({ db, nodeEnv: 'production' });

      const withToken = await app.request('/api/me', {
        headers: { 'Cf-Access-Jwt-Assertion': 'token-opaco-sem-verificador' },
      });
      expect(withToken.status).toBe(503);
      expect(((await withToken.json()) as { error: string }).error).toBe('AUTH_MISCONFIGURED');

      // Contraste: sem header nenhum a identidade está ausente (401), não é anônimo.
      const anonymous = await app.request('/api/me');
      expect(anonymous.status).toBe(401);
      expect(((await anonymous.json()) as { error: string }).error).toBe('MISSING_ACCESS_TOKEN');
    } finally {
      close();
    }
  });

  it('requireRole: FORBIDDEN_ROLE em /api/users para escritor/revisor e no publish para escritor (caso E)', async () => {
    const { app, close, signToken } = await setupSignedTestApp();
    try {
      const wmToken = await signToken('webmaster@estudemarxismo.test');
      for (const payload of [
        { email: 'escritor@estudemarxismo.test', name: 'Escritor QA', role: 'escritor' },
        { email: 'revisor@estudemarxismo.test', name: 'Revisor QA', role: 'revisor' },
      ]) {
        const created = await app.request('/api/users', {
          method: 'POST',
          headers: { 'Cf-Access-Jwt-Assertion': wmToken, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        expect(created.status).toBe(201);
      }

      const writerToken = await signToken('escritor@estudemarxismo.test');
      const revisorToken = await signToken('revisor@estudemarxismo.test');

      // Gestão de usuários é webmaster-only: escritor e revisor recebem FORBIDDEN_ROLE.
      for (const token of [writerToken, revisorToken]) {
        const res = await app.request('/api/users', {
          headers: { 'Cf-Access-Jwt-Assertion': token },
        });
        expect(res.status).toBe(403);
        expect(((await res.json()) as { error: string }).error).toBe('FORBIDDEN_ROLE');
      }

      // Publish (revisor|webmaster): o middleware barra o escritor ANTES do handler; o
      // revisor atravessa e o handler responde o 404 do lookup (id inexistente).
      const publish = (token: string) =>
        app.request('/api/drafts/inexistente/publish', {
          method: 'POST',
          headers: { 'Cf-Access-Jwt-Assertion': token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ expectedVersion: 1 }),
        });

      const writerPublish = await publish(writerToken);
      expect(writerPublish.status).toBe(403);
      expect(((await writerPublish.json()) as { error: string }).error).toBe('FORBIDDEN_ROLE');

      const revisorPublish = await publish(revisorToken);
      expect(revisorPublish.status).toBe(404);
      expect(((await revisorPublish.json()) as { error: string }).error).toBe('DRAFT_NOT_FOUND');
    } finally {
      close();
    }
  });
});
