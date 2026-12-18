import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { auditLogs, siteSettings } from '../src/db/schema.js';
import { createLogger } from '../src/observability/logger.js';
import { MAINTENANCE_SETTING_KEY, MAINTENANCE_TOGGLE_ACTION } from '../src/routes/webmaster.js';
import {
  buildRuleUpdatePayload,
  CloudflareApiError,
  CloudflareMaintenanceService,
  MaintenanceNotConfiguredError,
  redactSecrets,
  resolveMaintenanceConfig,
} from '../src/services/cloudflare-maintenance.js';

const WEBMASTER = 'webmaster@estudemarxismo.test';
const ESCRITOR = 'escritor@estudemarxismo.test';
const REVISOR = 'revisor@estudemarxismo.test';

const ZONE_ID = 'zone-abc123';
const TOKEN = 'cf-super-secret-token-xyz';
const RULE_ID = 'rule-maintenance-0001';
const RULESET_ID = 'ruleset-entrypoint-1';

const ENV_KEYS = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ZONE_ID', 'CLOUDFLARE_MAINTENANCE_RULE_ID'] as const;

const ORIGINAL_RULE = {
  id: RULE_ID,
  version: '3',
  enabled: false,
  action: 'redirect',
  description: 'Modo Manutenção (teste)',
  ref: 'maintenance-redirect',
  expression: '(http.request.uri.path eq "/manutencao")',
  action_parameters: {
    from_value: { status_code: 302, target_url: { value: 'https://estudemarxismo.com.br/manutencao' } },
  },
};

const ORIGINAL_RULE_DEFINITION = {
  enabled: false,
  action: ORIGINAL_RULE.action,
  description: ORIGINAL_RULE.description,
  ref: ORIGINAL_RULE.ref,
  expression: ORIGINAL_RULE.expression,
  action_parameters: ORIGINAL_RULE.action_parameters,
};

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

interface CloudflareMock {
  fetchFn: ReturnType<typeof vi.fn>;
  state: {
    rulesetId: string;
    lastUpdated: string;
    rule: Record<string, unknown>;
    /** Corpos efetivamente enviados no `PATCH` (ordem de chegada). */
    patchBodies: Record<string, unknown>[];
  };
}

/**
 * Cloudflare Rulesets API em memória, com a semântica **real** do `PATCH` de regra:
 * o corpo **substitui a definição inteira** (campos omitidos somem) e um corpo sem
 * `expression`/`action` é rejeitado com `400` — exatamente o que acontecia com o
 * body parcial (`{ enabled }`) do P0.
 */
function createCloudflareMock(): CloudflareMock {
  const state = {
    rulesetId: RULESET_ID,
    lastUpdated: '2026-01-01T00:00:00Z',
    rule: JSON.parse(JSON.stringify({ ...ORIGINAL_RULE })) as Record<string, unknown>,
    patchBodies: [] as Record<string, unknown>[],
  };
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url.endsWith('/rulesets/phases/http_request_dynamic_redirect/entrypoint') && method === 'GET') {
      return jsonResponse({
        success: true,
        result: { id: state.rulesetId, last_updated: state.lastUpdated, rules: [{ ...state.rule }] },
      });
    }
    if (url.endsWith(`/rulesets/${state.rulesetId}/rules/${RULE_ID}`) && method === 'PATCH') {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      state.patchBodies.push(body);
      // A CF substitui a definição inteira: corpo incompleto é inválido.
      if (typeof body.expression !== 'string' || body.expression.trim() === '' || typeof body.action !== 'string') {
        return jsonResponse(
          {
            success: false,
            errors: [
              { code: 2011, message: 'rules[0] is invalid: expression and action are required' },
            ],
          },
          400,
        );
      }
      state.rule = { id: RULE_ID, version: '4', ...body };
      state.lastUpdated = '2026-01-02T00:00:00Z';
      return jsonResponse({ success: true, result: { ...state.rule, last_updated: state.lastUpdated } });
    }
    return jsonResponse({ success: false, errors: [{ code: 7003, message: 'Could not route to endpoint.' }] }, 404);
  });
  return { fetchFn, state };
}

function setupApp(loggerLines?: string[]) {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });
  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token.toLowerCase()}` }),
    ...(loggerLines
      ? { logger: createLogger({ level: 'debug', sink: (line) => loggerLines.push(line) }) }
      : {}),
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

  return { db, close, app, req, seedUser };
}

function configureCloudflare(): void {
  process.env.CLOUDFLARE_API_TOKEN = TOKEN;
  process.env.CLOUDFLARE_ZONE_ID = ZONE_ID;
  process.env.CLOUDFLARE_MAINTENANCE_RULE_ID = RULE_ID;
}

describe('Issue #30 — Toggle de manutenção via Cloudflare Rulesets API', () => {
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

  it('GET sem envs degrada graciosamente com { enabled: null, configured: false }', async () => {
    const { close, req } = setupApp();
    try {
      const res = await req(WEBMASTER, '/api/webmaster/maintenance');
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ enabled: null, configured: false });
    } finally {
      close();
    }
  });

  it('POST sem envs responde 503 MAINTENANCE_NOT_CONFIGURED com hint', async () => {
    const { close, req } = setupApp();
    try {
      const res = await req(WEBMASTER, '/api/webmaster/maintenance/toggle', {
        method: 'POST',
        body: { enabled: true, confirm: true },
      });
      expect(res.status).toBe(503);
      const body = (await res.json()) as { error: string; hint: string };
      expect(body.error).toBe('MAINTENANCE_NOT_CONFIGURED');
      expect(body.hint).toContain('CLOUDFLARE_API_TOKEN');
    } finally {
      close();
    }
  });

  it('POST valida o corpo: sem confirm → 400 VALIDATION_ERROR', async () => {
    configureCloudflare();
    const { close, req } = setupApp();
    try {
      const res = await req(WEBMASTER, '/api/webmaster/maintenance/toggle', {
        method: 'POST',
        body: { enabled: true },
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string; issues: Record<string, string[]> };
      expect(body.error).toBe('VALIDATION_ERROR');
      expect(body.issues.confirm).toBeDefined();
    } finally {
      close();
    }
  });

  it('lê o estado REAL da Cloudflare (GET entrypoint), não o espelho local', async () => {
    configureCloudflare();
    const { fetchFn, state } = createCloudflareMock();
    vi.stubGlobal('fetch', fetchFn);
    const { close, req } = setupApp();
    try {
      let res = await req(WEBMASTER, '/api/webmaster/maintenance');
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ enabled: false, ruleId: RULE_ID, configured: true });

      // Regra alterada externamente → o GET reflete o novo estado real.
      state.rule.enabled = true;
      res = await req(WEBMASTER, '/api/webmaster/maintenance');
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ enabled: true, ruleId: RULE_ID, configured: true });
    } finally {
      close();
    }
  });

  it('(i) PATCH envia a definição COMPLETA da regra, só com `enabled` trocado (falharia com o body parcial)', async () => {
    configureCloudflare();
    const { fetchFn, state } = createCloudflareMock();
    vi.stubGlobal('fetch', fetchFn);
    const { close, req } = setupApp();
    try {
      const on = await req(WEBMASTER, '/api/webmaster/maintenance/toggle', {
        method: 'POST',
        body: { enabled: true, confirm: true },
      });
      expect(on.status).toBe(200);
      expect(await on.json()).toMatchObject({ enabled: true, ruleId: RULE_ID, configured: true });

      expect(state.patchBodies).toHaveLength(1);
      // Corpo = definição inteira lida do entrypoint + `enabled` novo. A CF substitui
      // a regra no PATCH, então `expression`/`action`/`action_parameters` TÊM de ir.
      expect(state.patchBodies[0]).toEqual({ ...ORIGINAL_RULE_DEFINITION, enabled: true });
      // Campos read-only não vão no corpo (a CF recusaria).
      expect(state.patchBodies[0]).not.toHaveProperty('id');
      expect(state.patchBodies[0]).not.toHaveProperty('version');
      expect(state.patchBodies[0]).not.toHaveProperty('last_updated');

      // A regra "na Cloudflare" continua íntegra, com o switch ligado.
      expect(state.rule).toMatchObject({ ...ORIGINAL_RULE_DEFINITION, enabled: true });
    } finally {
      close();
    }
  });

  it('(ii) on→off preserva expression/action_parameters nos dois sentidos', async () => {
    configureCloudflare();
    const { fetchFn, state } = createCloudflareMock();
    vi.stubGlobal('fetch', fetchFn);
    const { close, req } = setupApp();
    try {
      const on = await req(WEBMASTER, '/api/webmaster/maintenance/toggle', {
        method: 'POST',
        body: { enabled: true, confirm: true },
      });
      expect(on.status).toBe(200);

      const off = await req(WEBMASTER, '/api/webmaster/maintenance/toggle', {
        method: 'POST',
        body: { enabled: false, confirm: true },
      });
      expect(off.status).toBe(200);
      expect(await off.json()).toMatchObject({ enabled: false, configured: true });

      expect(state.patchBodies).toHaveLength(2);
      expect(state.patchBodies[0]).toEqual({ ...ORIGINAL_RULE_DEFINITION, enabled: true });
      expect(state.patchBodies[1]).toEqual({ ...ORIGINAL_RULE_DEFINITION, enabled: false });
      expect(state.rule).toMatchObject({ ...ORIGINAL_RULE_DEFINITION, enabled: false });
    } finally {
      close();
    }
  });

  it('RBAC: webmaster ok; escritor/revisor 403; anônimo 401', async () => {
    configureCloudflare();
    const { fetchFn } = createCloudflareMock();
    vi.stubGlobal('fetch', fetchFn);
    const { close, req, seedUser } = setupApp();
    try {
      await seedUser(ESCRITOR, 'escritor');
      await seedUser(REVISOR, 'revisor');
      const body = { enabled: true, confirm: true };

      expect(
        (await req(ESCRITOR, '/api/webmaster/maintenance/toggle', { method: 'POST', body })).status,
      ).toBe(403);
      expect(
        (await req(REVISOR, '/api/webmaster/maintenance/toggle', { method: 'POST', body })).status,
      ).toBe(403);
      expect(
        (await req(null, '/api/webmaster/maintenance/toggle', { method: 'POST', body })).status,
      ).toBe(401);
      expect(
        (await req(WEBMASTER, '/api/webmaster/maintenance/toggle', { method: 'POST', body })).status,
      ).toBe(200);
    } finally {
      close();
    }
  });

  it('persiste em site_settings (group_code maintenance) e escreve audit_log (de→para)', async () => {
    configureCloudflare();
    const { fetchFn } = createCloudflareMock();
    vi.stubGlobal('fetch', fetchFn);
    const { close, req, db } = setupApp();
    try {
      const res = await req(WEBMASTER, '/api/webmaster/maintenance/toggle', {
        method: 'POST',
        body: { enabled: true, confirm: true },
      });
      expect(res.status).toBe(200);

      const setting = await db
        .select()
        .from(siteSettings)
        .where(eq(siteSettings.key, MAINTENANCE_SETTING_KEY))
        .get();
      expect(setting).toBeDefined();
      expect(setting?.groupCode).toBe('maintenance');
      expect(setting?.valueText).toBe('true');

      const log = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.action, MAINTENANCE_TOGGLE_ACTION))
        .get();
      expect(log).toBeDefined();
      const metadata = JSON.parse(log!.metadataJson) as { from: boolean; to: boolean; changed: boolean };
      expect(metadata).toMatchObject({ from: false, to: true, changed: true });
    } finally {
      close();
    }
  });

  it('idempotência: toggle para o estado atual não quebra e não dispara PATCH', async () => {
    configureCloudflare();
    const { fetchFn, state } = createCloudflareMock();
    state.rule.enabled = true; // já ligado
    vi.stubGlobal('fetch', fetchFn);
    const { close, req } = setupApp();
    try {
      const res = await req(WEBMASTER, '/api/webmaster/maintenance/toggle', {
        method: 'POST',
        body: { enabled: true, confirm: true },
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ enabled: true, configured: true });
      const patchCalls = fetchFn.mock.calls.filter((call) => (call[1] as RequestInit)?.method === 'PATCH');
      expect(patchCalls).toHaveLength(0);
    } finally {
      close();
    }
  });

  it('(iii) CF recusa o PATCH → 502 CLOUDFLARE_API_ERROR com cfCode/message e token redigido', async () => {
    configureCloudflare();
    const loggerLines: string[] = [];
    const fetchFn = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'GET') {
        return jsonResponse({
          success: true,
          result: { id: RULESET_ID, last_updated: '2026-01-01T00:00:00Z', rules: [{ ...ORIGINAL_RULE }] },
        });
      }
      return jsonResponse(
        { success: false, errors: [{ code: 10000, message: `Authentication error: token ${TOKEN} sem permissão` }] },
        403,
      );
    });
    vi.stubGlobal('fetch', fetchFn);
    const { close, req } = setupApp(loggerLines);
    try {
      const res = await req(WEBMASTER, '/api/webmaster/maintenance/toggle', {
        method: 'POST',
        body: { enabled: true, confirm: true },
      });
      expect(res.status).toBe(502);
      const body = (await res.json()) as { error: string; message: string; cfCode: number };
      expect(body.error).toBe('CLOUDFLARE_API_ERROR');
      expect(body.cfCode).toBe(10000);
      expect(body.message).not.toContain(TOKEN);
      expect(body.message).toContain('***');
      expect(loggerLines.join('\n')).not.toContain(TOKEN);
    } finally {
      close();
    }
  });

  it('erro da Cloudflare → 502 CLOUDFLARE_API_ERROR com token redigido (resposta e log)', async () => {
    configureCloudflare();
    const loggerLines: string[] = [];
    const failingFetch = vi.fn(async (): Promise<Response> =>
      jsonResponse({ success: false, errors: [{ code: 6003, message: `Invalid token ${TOKEN}` }] }, 403),
    );
    vi.stubGlobal('fetch', failingFetch);
    const { close, req } = setupApp(loggerLines);
    try {
      const res = await req(WEBMASTER, '/api/webmaster/maintenance/toggle', {
        method: 'POST',
        body: { enabled: true, confirm: true },
      });
      expect(res.status).toBe(502);
      const body = (await res.json()) as { error: string; message: string; cfCode: number };
      expect(body.error).toBe('CLOUDFLARE_API_ERROR');
      expect(body.cfCode).toBe(6003);
      expect(body.message).not.toContain(TOKEN);
      expect(body.message).toContain('***');
      expect(loggerLines.join('\n')).not.toContain(TOKEN);
    } finally {
      close();
    }
  });

  it('falha de rede/timeout → 502 CLOUDFLARE_API_ERROR', async () => {
    configureCloudflare();
    const failingFetch = vi.fn(async (): Promise<Response> => {
      throw new Error('ECONNREFUSED');
    });
    vi.stubGlobal('fetch', failingFetch);
    const { close, req } = setupApp();
    try {
      const res = await req(WEBMASTER, '/api/webmaster/maintenance/toggle', {
        method: 'POST',
        body: { enabled: true, confirm: true },
      });
      expect(res.status).toBe(502);
      expect((await res.json()) as { error: string }).toMatchObject({ error: 'CLOUDFLARE_API_ERROR' });
    } finally {
      close();
    }
  });
});

describe('Issue #30 — unidade do serviço Cloudflare', () => {
  it('buildRuleUpdatePayload clona a definição inteira e troca só `enabled` (CF não faz patch parcial)', () => {
    expect(buildRuleUpdatePayload({ ...ORIGINAL_RULE }, true)).toEqual({
      ...ORIGINAL_RULE_DEFINITION,
      enabled: true,
    });
    expect(buildRuleUpdatePayload({ ...ORIGINAL_RULE, logging: { enabled: false } }, false)).toEqual({
      ...ORIGINAL_RULE_DEFINITION,
      enabled: false,
      logging: { enabled: false },
    });
  });

  it('buildRuleUpdatePayload aborta quando a regra vem sem expression/action (não reescreve incompleta)', () => {
    expect(() => buildRuleUpdatePayload({ id: RULE_ID, enabled: false }, true)).toThrow(CloudflareApiError);
    expect(() =>
      buildRuleUpdatePayload({ id: RULE_ID, expression: '', action: 'redirect', enabled: false }, true),
    ).toThrow(CloudflareApiError);
  });

  it('resolveMaintenanceConfig exige as três envs', () => {
    expect(resolveMaintenanceConfig({})).toBeNull();
    expect(resolveMaintenanceConfig({ CLOUDFLARE_API_TOKEN: 't', CLOUDFLARE_ZONE_ID: 'z' })).toBeNull();
    expect(
      resolveMaintenanceConfig({
        CLOUDFLARE_API_TOKEN: 't',
        CLOUDFLARE_ZONE_ID: 'z',
        CLOUDFLARE_MAINTENANCE_RULE_ID: 'r',
      }),
    ).toEqual({ apiToken: 't', zoneId: 'z', ruleId: 'r' });
  });

  it('redactSecrets remove o token (nenhum segredo sai em mensagem)', () => {
    expect(redactSecrets(`erro com ${TOKEN} dentro`, [TOKEN])).toBe('erro com *** dentro');
    expect(redactSecrets('texto', ['ab'])).toBe('texto');
  });

  it('getState/setEnabled lançam MaintenanceNotConfiguredError sem envs', async () => {
    const service = new CloudflareMaintenanceService({ env: {} });
    expect(service.isConfigured()).toBe(false);
    await expect(service.getState()).rejects.toBeInstanceOf(MaintenanceNotConfiguredError);
    await expect(service.setEnabled(true)).rejects.toBeInstanceOf(MaintenanceNotConfiguredError);
  });

  it('erro de rede vira CloudflareApiError sem vazar o token', async () => {
    const service = new CloudflareMaintenanceService({
      env: {
        CLOUDFLARE_API_TOKEN: TOKEN,
        CLOUDFLARE_ZONE_ID: ZONE_ID,
        CLOUDFLARE_MAINTENANCE_RULE_ID: RULE_ID,
      },
      fetchFn: vi.fn(async (): Promise<Response> => {
        throw new Error(`boom ${TOKEN}`);
      }) as unknown as typeof fetch,
    });
    const error = await service.getState().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CloudflareApiError);
    expect((error as Error).message).not.toContain(TOKEN);
  });

  it('regra ausente no entrypoint → CloudflareApiError acionável', async () => {
    const service = new CloudflareMaintenanceService({
      env: {
        CLOUDFLARE_API_TOKEN: TOKEN,
        CLOUDFLARE_ZONE_ID: ZONE_ID,
        CLOUDFLARE_MAINTENANCE_RULE_ID: 'nao-existe',
      },
      fetchFn: vi.fn(async (): Promise<Response> =>
        jsonResponse({ success: true, result: { id: RULESET_ID, rules: [{ ...ORIGINAL_RULE }] } }),
      ) as unknown as typeof fetch,
    });
    await expect(service.getState()).rejects.toBeInstanceOf(CloudflareApiError);
  });
});
