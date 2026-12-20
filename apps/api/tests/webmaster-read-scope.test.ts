import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';

const WEBMASTER = 'webmaster@estudemarxismo.test';
const ESCRITOR = 'escritor@estudemarxismo.test';
const REVISOR = 'revisor@estudemarxismo.test';

const MAINTENANCE_ENV_KEYS = [
  'CLOUDFLARE_API_TOKEN',
  'CLOUDFLARE_ZONE_ID',
  'CLOUDFLARE_MAINTENANCE_RULE_ID',
] as const;

/**
 * Rotas de LEITURA de `/api/webmaster/*` (achado O1 do review `t_5e1ebecf`).
 *
 * Decisão vigente, ratificada pelo PO em 19/12/2026: escrita `webmaster`, leitura autenticada
 * (`docs/adr/adr-0012-workflow-status-por-linha-itens-estruturais.md` §2.1.3 e §7;
 * `docs/adr/adr-0013-autenticacao-jwks-rbac.md` §2.5;
 * `docs/specs/estrutura-webmaster-workflow.md` R14). Toda leitura exige sessão autenticada
 * e responde a qualquer papel; anônimo ⇒ 401.
 */
const READ_ROUTES: string[] = [
  '/api/webmaster/maintenance',
  '/api/webmaster/navigation/menus',
  '/api/webmaster/navigation/items',
  '/api/webmaster/faq/groups',
  '/api/webmaster/faq/items',
  '/api/webmaster/settings',
  '/api/webmaster/settings/brand.tagline',
];

/**
 * Rotas de ESCRITA dos mesmos routers: seguem `webmaster`-only
 * (`403 FORBIDDEN_ROLE` para escritor/revisor; anônimo ⇒ 401).
 */
const WRITE_ROUTES: Array<{ method: string; path: string; body: unknown }> = [
  {
    method: 'POST',
    path: '/api/webmaster/maintenance/toggle',
    body: { enabled: true, confirm: true },
  },
  { method: 'POST', path: '/api/webmaster/navigation/menus', body: { code: 'x', title: 'X' } },
  { method: 'POST', path: '/api/webmaster/navigation/items', body: {} },
  { method: 'POST', path: '/api/webmaster/faq/groups', body: {} },
  { method: 'POST', path: '/api/webmaster/faq/items', body: {} },
  { method: 'PUT', path: '/api/webmaster/settings/brand.tagline', body: {} },
];

interface Harness {
  close: () => void;
  req: (
    asEmail: string | null,
    path: string,
    init?: { method?: string; body?: unknown },
  ) => Promise<Response>;
  seedUser: (email: string, role: 'escritor' | 'revisor') => Promise<void>;
}

/** Monta a app com banco em memória e usuários semeados por papel. */
function setupApp(): Harness {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });
  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token.toLowerCase()}` }),
  });

  async function req(
    asEmail: string | null,
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<Response> {
    return app.request(path, {
      method: init.method ?? 'GET',
      headers: {
        ...(asEmail ? { 'Cf-Access-Jwt-Assertion': asEmail } : {}),
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  }

  async function seedUser(email: string, role: 'escritor' | 'revisor'): Promise<void> {
    const res = await req(WEBMASTER, '/api/users', {
      method: 'POST',
      body: { email, name: `${role} de teste`, role },
    });
    expect(res.status).toBe(201);
  }

  return { close, req, seedUser };
}

describe('Escopo de leitura de /api/webmaster/* (achado O1 — leitura autenticada, escrita webmaster-only)', () => {
  let savedEnv: Record<string, string | undefined>;

  beforeEach(() => {
    savedEnv = {};
    for (const key of MAINTENANCE_ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of MAINTENANCE_ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
  });

  it.each(READ_ROUTES)('%s — anônimo 401; escritor, revisor e webmaster 200', async (path) => {
    const h = setupApp();
    try {
      await h.seedUser(ESCRITOR, 'escritor');
      await h.seedUser(REVISOR, 'revisor');
      expect((await h.req(null, path)).status, `anônimo → ${path}`).toBe(401);
      for (const role of [ESCRITOR, REVISOR, WEBMASTER]) {
        const res = await h.req(role, path);
        expect(res.status, `${role} → ${path}`).toBe(200);
      }
    } finally {
      h.close();
    }
  });

  it.each(WRITE_ROUTES)(
    '$method $path — escritor/revisor 403 FORBIDDEN_ROLE; anônimo 401',
    async (route) => {
      const h = setupApp();
      try {
        await h.seedUser(ESCRITOR, 'escritor');
        await h.seedUser(REVISOR, 'revisor');
        const anon = await h.req(null, route.path, { method: route.method, body: route.body });
        expect(anon.status, `anônimo → ${route.method} ${route.path}`).toBe(401);
        for (const role of [ESCRITOR, REVISOR]) {
          const res = await h.req(role, route.path, { method: route.method, body: route.body });
          expect(res.status, `${role} → ${route.method} ${route.path}`).toBe(403);
          expect(((await res.json()) as { error: string }).error).toBe('FORBIDDEN_ROLE');
        }
      } finally {
        h.close();
      }
    },
  );

  it('/api/catalog/categories fica FORA desta lista: leitura editorial para escritor e revisor (200)', async () => {
    const h = setupApp();
    try {
      await h.seedUser(ESCRITOR, 'escritor');
      await h.seedUser(REVISOR, 'revisor');
      expect((await h.req(null, '/api/catalog/categories')).status).toBe(401);
      expect((await h.req(ESCRITOR, '/api/catalog/categories')).status).toBe(200);
      expect((await h.req(REVISOR, '/api/catalog/categories')).status).toBe(200);
    } finally {
      h.close();
    }
  });
});
