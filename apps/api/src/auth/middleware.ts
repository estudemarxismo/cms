import { eq } from 'drizzle-orm';
import type { MiddlewareHandler } from 'hono';
import type { User, UserRole } from '@estudemarxismo/shared';
import type { CmsDatabase } from '../db/client.js';
import { users, type UserRow } from '../db/schema.js';
import type { AppEnv } from '../types.js';
import type { AccessTokenVerifier } from './cloudflare-access.js';

export function mapUserRow(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role as UserRole,
    active: Boolean(row.active),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export interface AuthMiddlewareOptions {
  db: CmsDatabase;
  verifier?: AccessTokenVerifier;
  nodeEnv?: string;
  devAuthEmail?: string;
}

export function createAuthMiddleware(options: AuthMiddlewareOptions): MiddlewareHandler<AppEnv> {
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const normalizedDevEmail = options.devAuthEmail?.trim().toLowerCase();

  return async (c, next) => {
    const token = c.req.header('cf-access-jwt-assertion')?.trim();
    let email: string | null = null;

    if (token) {
      if (!options.verifier) {
        return c.json(
          {
            error: 'AUTH_MISCONFIGURED',
            message: 'Validação do Cloudflare Access não configurada no servidor.',
          },
          503,
        );
      }

      try {
        const identity = await options.verifier(token);
        email = identity.email;
      } catch {
        return c.json(
          {
            error: 'INVALID_ACCESS_TOKEN',
            message: 'Token de autenticação Cloudflare Access inválido ou expirado.',
          },
          401,
        );
      }
    } else if (nodeEnv === 'development' && normalizedDevEmail) {
      email = normalizedDevEmail;
    } else {
      return c.json(
        {
          error: 'MISSING_ACCESS_TOKEN',
          message: 'Autenticação obrigatória via Cloudflare Access.',
        },
        401,
      );
    }

    const row = await options.db.select().from(users).where(eq(users.email, email)).get();
    if (!row) {
      return c.json(
        {
          error: 'USER_NOT_PROVISIONED',
          message: 'Usuário autenticado no Cloudflare Access, mas ainda não cadastrado no CMS.',
        },
        403,
      );
    }

    const user = mapUserRow(row);
    if (!user.active) {
      return c.json(
        {
          error: 'USER_INACTIVE',
          message: 'Seu acesso ao CMS está temporariamente desativado.',
        },
        403,
      );
    }

    c.set('user', user);
    await next();
  };
}

export function requireRole(...allowedRoles: UserRole[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const user = c.get('user');
    if (!user || !allowedRoles.includes(user.role)) {
      return c.json(
        {
          error: 'FORBIDDEN_ROLE',
          message: 'Você não tem permissão para executar esta ação.',
        },
        403,
      );
    }
    await next();
  };
}
