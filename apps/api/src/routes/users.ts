import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { CreateUserInputSchema, UpdateUserInputSchema } from '@estudemarxismo/shared';
import { mapUserRow, requireRole } from '../auth/middleware.js';
import { recordAuditLog, type CmsDatabase } from '../db/client.js';
import { users } from '../db/schema.js';
import type { AppEnv } from '../types.js';

export function createUsersRouter(db: CmsDatabase) {
  const router = new Hono<AppEnv>();

  router.use('*', requireRole('webmaster'));

  router.get('/', async (c) => {
    const rows = await db.select().from(users).orderBy(asc(users.createdAt)).all();
    return c.json({ users: rows.map(mapUserRow) });
  });

  router.post('/', async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = CreateUserInputSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: 'VALIDATION_ERROR', issues: parsed.error.flatten().fieldErrors },
        400,
      );
    }

    const existing = await db.select().from(users).where(eq(users.email, parsed.data.email)).get();
    if (existing) {
      return c.json(
        { error: 'USER_ALREADY_EXISTS', message: 'Já existe um usuário com este e-mail.' },
        409,
      );
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    const id = randomUUID();

    await db
      .insert(users)
      .values({
        id,
        email: parsed.data.email,
        name: parsed.data.name,
        role: parsed.data.role,
        active: parsed.data.active,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    await recordAuditLog(db, {
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'user.created',
      entityType: 'user',
      entityId: id,
      metadata: { email: parsed.data.email, role: parsed.data.role },
    });

    const created = (await db.select().from(users).where(eq(users.id, id)).get())!;
    return c.json({ user: mapUserRow(created) }, 201);
  });

  router.patch('/:id', async (c) => {
    const targetId = c.req.param('id');
    const existing = await db.select().from(users).where(eq(users.id, targetId)).get();
    if (!existing) {
      return c.json({ error: 'USER_NOT_FOUND', message: 'Usuário não encontrado.' }, 404);
    }

    const raw = await c.req.json().catch(() => null);
    const parsed = UpdateUserInputSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: 'VALIDATION_ERROR', issues: parsed.error.flatten().fieldErrors },
        400,
      );
    }

    const actor = c.get('user');
    if (actor.id === targetId && (parsed.data.active === false || (parsed.data.role && parsed.data.role !== 'webmaster'))) {
      return c.json(
        {
          error: 'CANNOT_DEMOTE_SELF',
          message: 'Você não pode desativar ou remover o próprio papel de webmaster.',
        },
        400,
      );
    }

    const now = new Date().toISOString();
    await db
      .update(users)
      .set({
        name: parsed.data.name ?? existing.name,
        role: parsed.data.role ?? existing.role,
        active: parsed.data.active ?? existing.active,
        updatedAt: now,
      })
      .where(eq(users.id, targetId))
      .run();

    await recordAuditLog(db, {
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'user.updated',
      entityType: 'user',
      entityId: targetId,
      metadata: parsed.data,
    });

    const updated = (await db.select().from(users).where(eq(users.id, targetId)).get())!;
    return c.json({ user: mapUserRow(updated) });
  });

  return router;
}
