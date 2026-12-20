import { describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { createDatabase, withTransaction } from '../src/db/client.js';
import { auditLogs, siteSettings } from '../src/db/schema.js';
import { structureAuditAction } from '../src/services/structure-workflow.js';

/**
 * Achado **W6** do review `docs/reviews/webmaster-endpoints-review.md` — `PUT
 * /api/webmaster/settings/:key` não pode sobrescrever uma configuração `archived`.
 *
 * `site_settings` não tem soft-delete: `archived` é o **estado terminal** (ADR-0012
 * §2.1.5) e o `DELETE` arquiva a linha. O `PUT`, porém, gravava o `value_text` de uma
 * linha já arquivada (200, auditado como `updated`) enquanto ela continuava `archived` —
 * um caminho de edição que o próprio `DELETE` proíbe e que deixa o estado inconsistente.
 * Contrato novo: `409 SETTING_ARCHIVED` sem escrever nem auditar; a volta é explícita
 * (`archived → draft` em `POST /settings/:key/status`), simétrica ao
 * `409 SETTING_ALREADY_ARCHIVED` do `DELETE`.
 */

const WEBMASTER = 'webmaster@estudemarxismo.test';
const KEY = 'footer_legal.cnpj';

interface Harness {
  db: ReturnType<typeof createDatabase>['db'];
  sqlite: ReturnType<typeof createDatabase>['sqlite'];
  close: () => void;
  req: (
    path: string,
    init?: { method?: string; body?: unknown },
  ) => Promise<Response>;
  put: (valueText: string) => Promise<Response>;
}

function setupApp(): Harness {
  const { db, sqlite, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });
  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token.toLowerCase()}` }),
  });

  async function req(
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<Response> {
    return app.request(path, {
      method: init.method ?? 'GET',
      headers: {
        'Cf-Access-Jwt-Assertion': WEBMASTER,
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  }

  const put = (valueText: string) =>
    req(`/api/webmaster/settings/${KEY}`, {
      method: 'PUT',
      body: { groupCode: 'footer_legal', valueType: 'string', valueText },
    });

  return { db, sqlite, close, req, put };
}

/** Lê a linha direto do banco (o GET não esconde arquivadas). */
async function readRow(h: Harness) {
  return h.db.select().from(siteSettings).where(eq(siteSettings.key, KEY)).get();
}

/** Deferred controlável para segurar a fila de transações numa corrida determinística. */
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/** Deixa o event loop (microtasks/macrotasks) drenar uma volta. */
const flushMicrotasks = () => new Promise<void>((r) => setTimeout(r, 0));

describe('W6 — PUT /settings/:key em configuração arquivada', () => {
  it('arquivada ⇒ 409 SETTING_ARCHIVED, sem sobrescrever o valor nem auditar `updated`', async () => {
    const h = setupApp();
    try {
      expect((await h.put('00.000')).status).toBe(201);

      const del = await h.req(`/api/webmaster/settings/${KEY}`, { method: 'DELETE' });
      expect(del.status).toBe(200);

      const refused = await h.put('99.999');
      expect(refused.status).toBe(409);
      expect(((await refused.json()) as { error: string }).error).toBe('SETTING_ARCHIVED');

      const row = await readRow(h);
      expect(row?.workflowStatus).toBe('archived');
      expect(row?.valueText).toBe('00.000');

      // A tentativa recusada não grava auditoria: sobra só o `updated` da criação.
      const audits = await h.db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.entityId, KEY))
        .all();
      expect(
        audits.filter((a) => a.action === structureAuditAction('site_setting', 'updated')),
      ).toHaveLength(1);
    } finally {
      h.close();
    }
  });

  it('arquivada → status draft → PUT ⇒ 200 (volta explícita pela rota de status)', async () => {
    const h = setupApp();
    try {
      expect((await h.put('00.000')).status).toBe(201);
      expect((await h.req(`/api/webmaster/settings/${KEY}`, { method: 'DELETE' })).status).toBe(200);
      expect((await h.put('99.999')).status).toBe(409);

      const restore = await h.req(`/api/webmaster/settings/${KEY}/status`, {
        method: 'POST',
        body: { status: 'draft' },
      });
      expect(restore.status).toBe(200);

      const updated = await h.put('99.999');
      expect(updated.status).toBe(200);
      expect(
        ((await updated.json()) as { setting: { valueText: string; workflowStatus: string } })
          .setting,
      ).toMatchObject({ valueText: '99.999', workflowStatus: 'draft' });

      const row = await readRow(h);
      expect(row?.valueText).toBe('99.999');
    } finally {
      h.close();
    }
  });

  it('corrida D→A: `archived` comita entre a leitura e a escrita do PUT ⇒ 409 (revalidação na tx)', async () => {
    const h = setupApp();
    try {
      expect((await h.put('00.000')).status).toBe(201);

      // Retém a fila de transações (module-level) para ordenar `arquivamento → put.tx`.
      const hold = deferred();
      const held = withTransaction(h.db, async () => {
        await hold.promise;
      });
      await flushMicrotasks();

      // O PUT lê a linha ainda `draft` FORA da transação e enfileira a escrita.
      const latePut = h.put('99.999');
      await flushMicrotasks();
      await flushMicrotasks();

      // O "concorrente" comita `archived` antes da tx do PUT: o UPDATE roda no handle
      // síncrono (não passa pela fila) e entra no COMMIT da transação retida.
      h.sqlite
        .prepare("UPDATE site_settings SET workflow_status = 'archived' WHERE key = ?")
        .run(KEY);

      hold.resolve();
      await held;

      const refused = await latePut;
      expect(refused.status).toBe(409);
      expect(((await refused.json()) as { error: string }).error).toBe('SETTING_ARCHIVED');

      const row = await readRow(h);
      expect(row?.workflowStatus).toBe('archived');
      expect(row?.valueText).toBe('00.000');
    } finally {
      h.close();
    }
  });
});
