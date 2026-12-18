/**
 * Endpoint público `GET /api/maintenance/state` (issue #30-follow).
 *
 * Cobre os três shapes do contrato, o `Cache-Control` de 15 s, o CORS do portal
 * cross-origin, a ausência de credenciais/ids vazados e a garantia de que exceções
 * inesperadas (bug) **não** são mascaradas como "CF inacessível".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { createLogger } from '../src/observability/logger.js';
import {
  MAINTENANCE_STATE_CACHE_CONTROL,
  MAINTENANCE_STATE_ENDPOINT_PATH,
  createMaintenanceStateRouter,
} from '../src/routes/maintenance.js';
import { CloudflareMaintenanceService } from '../src/services/cloudflare-maintenance.js';

const ZONE_ID = 'zone-abc123';
const TOKEN = 'cf-super-secret-token-xyz';
const RULE_ID = 'rule-maintenance-0001';
const RULESET_ID = 'ruleset-entrypoint-1';

const ENV_KEYS = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ZONE_ID', 'CLOUDFLARE_MAINTENANCE_RULE_ID'] as const;

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Cloudflare Rulesets API em memória: só o `GET` do entrypoint importa aqui. */
function entrypointFetch(enabled: boolean) {
  return vi.fn(async (): Promise<Response> =>
    jsonResponse({
      success: true,
      result: {
        id: RULESET_ID,
        last_updated: '2026-01-01T00:00:00Z',
        rules: [
          {
            id: RULE_ID,
            version: '3',
            enabled,
            action: 'redirect',
            expression: '(http.request.uri.path eq "/manutencao")',
          },
        ],
      },
    }),
  );
}

function setupApp() {
  const { db, close } = createDatabase(':memory:', { initialWebmasterEmail: 'webmaster@x.test' });
  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token.toLowerCase(), sub: token }),
  });
  return { db, close, app };
}

function configureCloudflare(): void {
  process.env.CLOUDFLARE_API_TOKEN = TOKEN;
  process.env.CLOUDFLARE_ZONE_ID = ZONE_ID;
  process.env.CLOUDFLARE_MAINTENANCE_RULE_ID = RULE_ID;
}

describe('Issue #30-follow — GET /api/maintenance/state (público)', () => {
  let savedEnv: Record<string, string | undefined>;

  beforeEach(() => {
    savedEnv = {};
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sem envs → 200 { enabled: null, configured: false }, sem auth e com Cache-Control/CORS', async () => {
    const { close, app } = setupApp();
    try {
      const res = await app.request(MAINTENANCE_STATE_ENDPOINT_PATH); // SEM header de auth
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ enabled: null, configured: false });
      expect(res.headers.get('Cache-Control')).toBe(MAINTENANCE_STATE_CACHE_CONTROL);
      expect(res.headers.get('Cache-Control')).toBe('public, max-age=15');
      // CORS: o portal (estudemarxismo.com.br) é cross-origin para o CMS (central.*).
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    } finally {
      close();
    }
  });

  it('envs + regra habilitada → 200 { enabled: true, configured: true }', async () => {
    configureCloudflare();
    vi.stubGlobal('fetch', entrypointFetch(true));
    const { close, app } = setupApp();
    try {
      const res = await app.request(MAINTENANCE_STATE_ENDPOINT_PATH);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ enabled: true, configured: true });
    } finally {
      close();
    }
  });

  it('envs + regra desabilitada → 200 { enabled: false, configured: true }', async () => {
    configureCloudflare();
    vi.stubGlobal('fetch', entrypointFetch(false));
    const { close, app } = setupApp();
    try {
      const res = await app.request(MAINTENANCE_STATE_ENDPOINT_PATH);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ enabled: false, configured: true });
    } finally {
      close();
    }
  });

  it('falha de rede/timeout da CF → 200 fail-open com error: cf_unreachable', async () => {
    configureCloudflare();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (): Promise<Response> => {
        throw new Error('ECONNREFUSED');
      }),
    );
    const { close, app } = setupApp();
    try {
      const res = await app.request(MAINTENANCE_STATE_ENDPOINT_PATH);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ enabled: null, configured: true, error: 'cf_unreachable' });
    } finally {
      close();
    }
  });

  it('resposta de erro da CF (403 do token) → 200 cf_unreachable', async () => {
    configureCloudflare();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (): Promise<Response> =>
        jsonResponse({ success: false, errors: [{ code: 10000, message: `Invalid token ${TOKEN}` }] }, 403),
      ),
    );
    const { close, app } = setupApp();
    try {
      const res = await app.request(MAINTENANCE_STATE_ENDPOINT_PATH);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ enabled: null, configured: true, error: 'cf_unreachable' });
    } finally {
      close();
    }
  });

  it('regra ausente no entrypoint (rule_id errado) → 200 cf_unreachable', async () => {
    configureCloudflare();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (): Promise<Response> =>
        jsonResponse({ success: true, result: { id: RULESET_ID, rules: [{ id: 'outra-regra', enabled: true }] } }),
      ),
    );
    const { close, app } = setupApp();
    try {
      const res = await app.request(MAINTENANCE_STATE_ENDPOINT_PATH);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ enabled: null, configured: true, error: 'cf_unreachable' });
    } finally {
      close();
    }
  });

  it('não vaza token, zone_id, rule_id nem mensagem da CF em nenhum dos shapes', async () => {
    const scenarios: Array<{ label: string; setup: () => void }> = [
      { label: 'sem envs', setup: () => undefined },
      { label: 'ok', setup: () => vi.stubGlobal('fetch', entrypointFetch(true)) },
      {
        label: 'cf falhando',
        setup: () =>
          vi.stubGlobal(
            'fetch',
            vi.fn(async (): Promise<Response> =>
              jsonResponse({ success: false, errors: [{ code: 10000, message: `token ${TOKEN}` }] }, 403),
            ),
          ),
      },
    ];

    for (const scenario of scenarios) {
      for (const key of ENV_KEYS) delete process.env[key];
      vi.unstubAllGlobals();
      if (scenario.label !== 'sem envs') configureCloudflare();
      scenario.setup();

      const { close, app } = setupApp();
      try {
        const res = await app.request(MAINTENANCE_STATE_ENDPOINT_PATH);
        const raw = await res.text();
        for (const secret of [TOKEN, ZONE_ID, RULE_ID, RULESET_ID]) {
          expect(raw, `vazou ${secret} no cenário "${scenario.label}"`).not.toContain(secret);
        }
        expect(Object.keys(JSON.parse(raw) as object).sort()).toEqual(
          scenario.label === 'cf falhando'
            ? ['configured', 'enabled', 'error']
            : ['configured', 'enabled'],
        );
      } finally {
        close();
      }
    }
  });

  it('não é logada como erro: falha da CF só emite linha `debug` (sem warn/error)', async () => {
    configureCloudflare();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (): Promise<Response> => {
        throw new Error('ECONNREFUSED');
      }),
    );
    const lines: string[] = [];
    const { db, close } = createDatabase(':memory:', { initialWebmasterEmail: 'webmaster@x.test' });
    const app = createApp({
      db,
      nodeEnv: 'production',
      logger: createLogger({ level: 'debug', sink: (line) => lines.push(line) }),
    });
    try {
      const res = await app.request(MAINTENANCE_STATE_ENDPOINT_PATH);
      expect(res.status).toBe(200);
      const parsed = lines.map((line) => JSON.parse(line) as { level: string; msg: string });
      expect(parsed.some((entry) => entry.msg === 'maintenance.state_unreachable')).toBe(true);
      expect(parsed.filter((entry) => entry.level === 'warn' || entry.level === 'error')).toHaveLength(0);
    } finally {
      close();
    }
  });

  it('exceção inesperada (bug) NÃO é mascarada como cf_unreachable — vira 500 do boundary', async () => {
    const exploding = {
      isConfigured: () => true,
      getState: async () => {
        throw new TypeError('bug inesperado');
      },
    } as unknown as CloudflareMaintenanceService;
    const app = new Hono();
    app.route('/api/maintenance', createMaintenanceStateRouter({ maintenanceService: exploding }));
    const res = await app.request('/api/maintenance/state');
    // Sem `cf_unreachable`/200: a exceção sobe e o Hono responde 500 (error boundary real
    // do `createApp` ainda loga + audita). Nada de mentir "Cloudflare inacessível" para um bug.
    expect(res.status).toBe(500);
    expect(await res.text()).not.toContain('cf_unreachable');
  });
});
