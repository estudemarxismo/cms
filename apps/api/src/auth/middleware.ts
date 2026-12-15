import { and, eq, isNull } from 'drizzle-orm';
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
    role: row.roleCode as UserRole,
    active: Boolean(row.isActive),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export const DEV_AUTH_COOKIE_NAME = 'cms_dev_email';
export const DEV_LOGGED_OUT_SENTINEL = '__logged_out__';

export function parseCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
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
      const cookieEmail = parseCookieValue(c.req.header('cookie'), DEV_AUTH_COOKIE_NAME);
      if (cookieEmail === DEV_LOGGED_OUT_SENTINEL) {
        return c.json(
          {
            error: 'LOGGED_OUT',
            message: 'Você saiu da sessão local. Escolha um usuário para entrar novamente.',
          },
          401,
        );
      }
      email = cookieEmail?.trim().toLowerCase() || normalizedDevEmail;
    } else {
      return c.json(
        {
          error: 'MISSING_ACCESS_TOKEN',
          message: 'Autenticação obrigatória via Cloudflare Access.',
        },
        401,
      );
    }

    const row = await options.db
      .select()
      .from(users)
      .where(and(eq(users.email, email), isNull(users.deletedAt)))
      .get();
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
