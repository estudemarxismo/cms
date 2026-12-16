import { and, desc, eq, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import type { AuditLog } from '@estudemarxismo/shared';
import { requireRole } from '../auth/middleware.js';
import type { CmsDatabase } from '../db/client.js';
import { auditLogs, type AuditLogRow } from '../db/schema.js';
import type { AppEnv } from '../types.js';

function mapAuditRow(row: AuditLogRow): AuditLog {
  let metadata: Record<string, unknown> = {};
  try {
    metadata = JSON.parse(row.metadataJson) as Record<string, unknown>;
  } catch {
    metadata = {};
  }

  return {
    id: row.id,
    actorId: row.actorId,
    actorEmail: row.actorEmailSnapshot,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    metadata,
    createdAt: row.createdAt,
  };
}

/**
 * Router de auditoria montado em `/api/audit-logs` (autenticado; `revisor`/`webmaster`).
 *
 * @param db Banco do CMS.
 * @returns Hono router que expõe a leitura da trilha de auditoria.
 * @example
 * ```http
 * GET /api/audit-logs?entityType=draft&entityId=<id>&limit=50
 * 200 → { "logs": [ { "id": "…", "action": "draft.updated", "createdAt": "…" } ] }
 * ```
 */
export function createAuditRouter(db: CmsDatabase) {
  const router = new Hono<AppEnv>();

  router.use('*', requireRole('revisor', 'webmaster'));

  router.get('/', async (c) => {
    const entityType = c.req.query('entityType');
    const entityId = c.req.query('entityId');
    const rawLimit = Number(c.req.query('limit') ?? 50);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 200) : 50;

    const conditions: SQL[] = [];
    if (entityType) conditions.push(eq(auditLogs.entityType, entityType));
    if (entityId) conditions.push(eq(auditLogs.entityId, entityId));

    const query = db.select().from(auditLogs);
    const rows =
      conditions.length > 0
        ? await query
            .where(and(...conditions))
            .orderBy(desc(auditLogs.createdAt))
            .limit(limit)
            .all()
        : await query.orderBy(desc(auditLogs.createdAt)).limit(limit).all();

    return c.json({ logs: rows.map(mapAuditRow) });
  });

  return router;
}
