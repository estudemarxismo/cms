import { and, eq, isNull } from 'drizzle-orm';
import type { MiddlewareHandler } from 'hono';
import type { User, UserRole } from '@estudemarxismo/shared';
import type { CmsDatabase } from '../db/client.js';
import { users, type UserRow } from '../db/schema.js';
import type { AppEnv } from '../types.js';
import type { AccessTokenVerifier } from './cloudflare-access.js';

/**
 * Converte uma linha de `users` (SQLite/Drizzle) no `User` do contrato público
 * (`@estudemarxismo/shared`): mapeia `role_code`→`role` e `is_active`→`active`.
 *
 * @param row Linha crua da tabela `users`.
 * @returns Usuário no formato exposto à API/front.
 */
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

/** Nome do cookie que guarda o e-mail do login dev (apenas em desenvolvimento). */
export const DEV_AUTH_COOKIE_NAME = 'cms_dev_email';
/** Valor sentinela gravado no cookie após logout dev — força nova escolha de usuário. */
export const DEV_LOGGED_OUT_SENTINEL = '__logged_out__';

/**
 * Lê um valor de cookie do header `Cookie`, sem dependência externa.
 *
 * @param cookieHeader Header `Cookie` cru (ou `undefined`).
 * @param name Nome do cookie a extrair.
 * @returns Valor decodificado (`decodeURIComponent`) ou `null` se ausente.
 */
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

/**
 * Dependências do middleware de autenticação.
 */
export interface AuthMiddlewareOptions {
  /** Banco para localizar o colaborador provisionado pelo e-mail autenticado. */
  db: CmsDatabase;
  /** Verificador do Cloudflare Access; ausente → só login dev em desenvolvimento. */
  verifier?: AccessTokenVerifier;
  /** Ambiente (`NODE_ENV`); `development` habilita o login dev. */
  nodeEnv?: string;
  /** E-mail do login dev (`DEV_AUTH_EMAIL`); ausente → login dev desligado. */
  devAuthEmail?: string;
}

/**
 * Middleware de autenticação + provisionamento (RBAC na camada de dados).
 *
 * Ordem de resolução da identidade: JWT do Cloudflare Access quando presente;
 * senão cookie de login dev (somente `NODE_ENV=development`). O e-mail é então
 * casado com um colaborador ativo de `users`; quem não existe (ou está inativo)
 * recebe `403`.
 *
 * @param options Banco e configuração de autenticação.
 * @returns Middleware Hono que injeta `user` no contexto ou responde `401`/`403`/`503`.
 * @example Respostas de erro: `AUTH_MISCONFIGURED` (503), `INVALID_ACCESS_TOKEN`
 * / `MISSING_ACCESS_TOKEN` / `LOGGED_OUT` (401), `USER_NOT_PROVISIONED` /
 * `USER_INACTIVE` (403).
 */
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
    return await next();
  };
}

/**
 * Guard de autorização por papel: só permite a rota quando o `user` do contexto
 * tem um dos papéis listados.
 *
 * @param allowedRoles Papéis autorizados (`UserRole`).
 * @returns Middleware Hono que responde `403 FORBIDDEN_ROLE` ou segue adiante.
 */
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
    return;
  };
}
