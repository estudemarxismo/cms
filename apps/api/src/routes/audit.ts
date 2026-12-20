import { and, desc, eq, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import type { AuditLog } from '@estudemarxismo/shared';
import { requireRole } from '../auth/middleware.js';
import type { CmsDatabase } from '../db/client.js';
import { auditLogs, type AuditLogRow } from '../db/schema.js';
import { parsePagination } from '../http/pagination.js';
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
 * Router de auditoria montado em `/api/audit-logs` (autenticado; **somente**
 * `webmaster` — menor privilégio, ver achado A3 do review de auth e R11 da spec
 * `autenticacao-e-rbac`).
 *
 * A trilha carrega `actor_email_snapshot` e `metadata` de mutações
 * (`user.created` inclusive): é PII de colegas e responsabilização
 * administrativa, não insumo de revisão de texto.
 *
 * @param db Banco do CMS.
 * @returns Hono router que expõe a leitura da trilha de auditoria.
 * @example
 * ```http
 * GET /api/audit-logs?entityType=draft&entityId=<id>&limit=50
 * 200 → { "logs": [ { "id": "…", "action": "draft.updated", "createdAt": "…" } ] }
 * 403 → { "error": "FORBIDDEN_ROLE", "message": "…" }   (revisor/escritor)
 * ```
 */
export function createAuditRouter(db: CmsDatabase) {
  const router = new Hono<AppEnv>();

  router.use('*', requireRole('webmaster'));

  router.get('/', async (c) => {
    const entityType = c.req.query('entityType');
    const entityId = c.req.query('entityId');
    const { limit, offset } = parsePagination(c);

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
            .offset(offset)
            .all()
        : await query.orderBy(desc(auditLogs.createdAt)).limit(limit).offset(offset).all();

    return c.json({ logs: rows.map(mapAuditRow) });
  });

  return router;
}
