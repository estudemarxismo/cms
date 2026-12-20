import { describe, expect, it } from 'vitest';
import type { AuditLog, Draft, DraftHistoryEvent } from '@estudemarxismo/shared';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';

/**
 * Escopo por papel da PII de ator (achado A3/L1 dos reviews de auth e LGPD).
 *
 * - `GET /api/audit-logs` é **webmaster-only** (menor privilégio): `revisor` e
 *   `escritor` recebem `403 FORBIDDEN_ROLE`.
 * - `GET /api/drafts/:id/history` e `GET /api/pages/:id/history` continuam
 *   legíveis por quem enxerga o rascunho/página, mas o `actorEmail` só é
 *   devolvido ao `webmaster`; para os demais papéis vem vazio (`''`) — o nome do
 *   ator e a linha do tempo permanecem intactos.
 */

const WEBMASTER = 'webmaster@estudemarxismo.test';
const REVISOR = 'revisor@estudemarxismo.test';
const ESCRITOR = 'escritor@estudemarxismo.test';

interface Harness {
  close: () => void;
  req: (
    asEmail: string,
    path: string,
    init?: { method?: string; body?: unknown },
  ) => Promise<Response>;
}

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
    asEmail: string,
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<Response> {
    return app.request(path, {
      method: init.method ?? 'GET',
      headers: {
        'Cf-Access-Jwt-Assertion': asEmail,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  }

  return { close, req };
}

async function seedUsers(h: Harness): Promise<void> {
  for (const payload of [
    { email: ESCRITOR, name: 'Escritor Um', role: 'escritor' },
    { email: REVISOR, name: 'Revisor Chefe', role: 'revisor' },
  ]) {
    expect((await h.req(WEBMASTER, '/api/users', { method: 'POST', body: payload })).status).toBe(
      201,
    );
  }
}

async function createDraftWithHistory(h: Harness): Promise<Draft> {
  const created = await h.req(ESCRITOR, '/api/drafts', {
    method: 'POST',
    body: {
      targetType: 'textos',
      slug: 'pii-de-ator',
      title: 'Título original',
      payload: { categoria: 'materialismo-historico' },
      bodyMdx: '## Intro\nlinha mantida',
    },
  });
  expect(created.status).toBe(201);
  const draft = ((await created.json()) as { draft: Draft }).draft;

  const edited = await h.req(ESCRITOR, `/api/drafts/${draft.id}`, {
    method: 'PATCH',
    body: { title: 'Título revisado', bodyMdx: '## Intro\nlinha mantida\nlinha nova' },
  });
  expect(edited.status).toBe(200);

  const submitted = await h.req(ESCRITOR, `/api/drafts/${draft.id}/status`, {
    method: 'POST',
    body: { status: 'in_review' },
  });
  expect(submitted.status).toBe(200);

  return draft;
}

describe('Escopo por papel da PII de ator (A3/L1)', () => {
  it('webmaster lê a trilha completa e o histórico com e-mail de ator', async () => {
    const h = setupApp();
    try {
      await seedUsers(h);
      const draft = await createDraftWithHistory(h);

      const auditRes = await h.req(WEBMASTER, '/api/audit-logs');
      expect(auditRes.status).toBe(200);
      const logs = ((await auditRes.json()) as { logs: AuditLog[] }).logs;
      expect(logs.length).toBeGreaterThan(0);
      expect(logs.every((log) => log.actorEmail.includes('@'))).toBe(true);
      expect(logs.map((log) => log.action)).toContain('user.created');
      expect(logs.map((log) => log.action)).toContain('draft.created');

      const historyRes = await h.req(WEBMASTER, `/api/drafts/${draft.id}/history`);
      expect(historyRes.status).toBe(200);
      const events = ((await historyRes.json()) as { events: DraftHistoryEvent[] }).events;
      expect(events.length).toBeGreaterThanOrEqual(3);
      expect(events.every((event) => event.actorName.length > 0)).toBe(true);
      expect(events.every((event) => event.actorEmail === ESCRITOR)).toBe(true);
    } finally {
      h.close();
    }
  });

  it('revisor recebe 403 FORBIDDEN_ROLE na trilha e vê só o nome do ator no histórico', async () => {
    const h = setupApp();
    try {
      await seedUsers(h);
      const draft = await createDraftWithHistory(h);

      const auditRes = await h.req(REVISOR, '/api/audit-logs');
      expect(auditRes.status).toBe(403);
      expect(((await auditRes.json()) as { error: string }).error).toBe('FORBIDDEN_ROLE');
      expect(auditRes.headers.get('content-type')).toContain('application/json');

      const historyRes = await h.req(REVISOR, `/api/drafts/${draft.id}/history`);
      expect(historyRes.status).toBe(200);
      const events = ((await historyRes.json()) as { events: DraftHistoryEvent[] }).events;
      const webmasterHistory = await h.req(WEBMASTER, `/api/drafts/${draft.id}/history`);
      const reference = ((await webmasterHistory.json()) as { events: DraftHistoryEvent[] })
        .events;

      // Linha do tempo intacta: mesmos eventos, tipos, ações e datas.
      expect(events.map((event) => [event.id, event.kind, event.action, event.createdAt])).toEqual(
        reference.map((event) => [event.id, event.kind, event.action, event.createdAt]),
      );
      expect(events.map((event) => event.actorName)).toEqual(
        reference.map((event) => event.actorName),
      );
      expect(events.every((event) => event.actorEmail === '')).toBe(true);
    } finally {
      h.close();
    }
  });

  it('escritor (autor) também não lê a trilha e o histórico vem sem e-mail', async () => {
    const h = setupApp();
    try {
      await seedUsers(h);
      const draft = await createDraftWithHistory(h);

      const auditRes = await h.req(ESCRITOR, '/api/audit-logs');
      expect(auditRes.status).toBe(403);
      expect(((await auditRes.json()) as { error: string }).error).toBe('FORBIDDEN_ROLE');

      const historyRes = await h.req(ESCRITOR, `/api/drafts/${draft.id}/history`);
      expect(historyRes.status).toBe(200);
      const events = ((await historyRes.json()) as { events: DraftHistoryEvent[] }).events;
      expect(events.length).toBeGreaterThan(0);
      expect(events.every((event) => event.actorEmail === '')).toBe(true);
    } finally {
      h.close();
    }
  });

  it('histórico de página segue a mesma minimização (webmaster vê; revisor não)', async () => {
    const h = setupApp();
    try {
      await seedUsers(h);

      const created = await h.req(WEBMASTER, '/api/pages', {
        method: 'POST',
        body: {
          slug: 'apoie-estado',
          routePath: '/apoie-estado/',
          pageTemplateCode: 'support-campaign',
          title: 'Apoie o Estude Marxismo',
          subtitle: 'Projeto livre e sem fins lucrativos.',
        },
      });
      expect(created.status).toBe(201);
      const pageId = ((await created.json()) as { page: { id: string } }).page.id;

      const asWebmaster = await h.req(WEBMASTER, `/api/pages/${pageId}/history`);
      expect(asWebmaster.status).toBe(200);
      const webmasterEvents = ((await asWebmaster.json()) as { events: DraftHistoryEvent[] })
        .events;
      expect(webmasterEvents.length).toBeGreaterThan(0);
      expect(webmasterEvents.every((event) => event.actorEmail === WEBMASTER)).toBe(true);

      const asRevisor = await h.req(REVISOR, `/api/pages/${pageId}/history`);
      expect(asRevisor.status).toBe(200);
      const revisorEvents = ((await asRevisor.json()) as { events: DraftHistoryEvent[] }).events;
      expect(revisorEvents.map((event) => [event.kind, event.actorName])).toEqual(
        webmasterEvents.map((event) => [event.kind, event.actorName]),
      );
      expect(revisorEvents.every((event) => event.actorEmail === '')).toBe(true);
    } finally {
      h.close();
    }
  });
});
