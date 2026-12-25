import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  CATEGORY_META,
  CONTENT_TYPES,
  ROLE_PERMISSIONS,
  USER_ROLES,
  WEBMASTER_AREAS,
  type AuthConfigResponse,
  type UserRole,
} from '@estudemarxismo/shared';
import type { AccessTokenVerifier } from './auth/cloudflare-access.js';
import {
  createAuthMiddleware,
  DEV_AUTH_COOKIE_NAME,
  DEV_LOGGED_OUT_SENTINEL,
  mapUserRow,
} from './auth/middleware.js';
import { createDatabase, type CmsDatabase } from './db/client.js';
import { categories, users } from './db/schema.js';
import type { GitHubPublisherClient } from './git/github-app.js';
import type { SiteRepoService } from './git/site-repo.js';
import { buildHealthReport, healthHttpStatus } from './health.js';
import type { AlertSink } from './observability/alert.js';
import { createErrorHandler } from './observability/errors.js';
import { createLogger, type Logger } from './observability/logger.js';
import { createRequestObservability } from './observability/middleware.js';
import { createAuditRouter } from './routes/audit.js';
import { createCatalogRouter } from './routes/catalog.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { createDraftsRouter } from './routes/drafts.js';
import { createMaintenanceStateRouter } from './routes/maintenance.js';
import { createMediaRouter } from './routes/media.js';
import { createPagesRouter } from './routes/pages.js';
import { createPublishRouter } from './routes/publish.js';
import { createSiteContentRouter } from './routes/site-content.js';
import { createUsersRouter } from './routes/users.js';
import { createWebhooksRouter } from './routes/webhooks.js';
import { createWebmasterRouter } from './routes/webmaster.js';
import { createWebmasterNavigationRouter } from './routes/webmaster-navigation.js';
import { createWebmasterFooterRouter } from './routes/webmaster-footer.js';
import { createWebmasterFaqRouter } from './routes/webmaster-faq.js';
import { createWebmasterCategoriesRouter } from './routes/webmaster-categories.js';
import { createWebmasterStructureRouter } from './routes/webmaster-structure.js';
import type { AppEnv } from './types.js';
import { buildVersionInfo } from './version.js';

/**
 * Dependências injetáveis da aplicação Hono. Todas opcionais: em testes sem
 * `db`, `createApp` sobe um SQLite `:memory:`; sem `siteRepo`/`githubClient` as
 * rotas de publicação degradam para operações locais.
 */
export interface CreateAppOptions {
  /** Banco SQLite/Drizzle; default: `:memory:` (usado em testes). */
  db?: CmsDatabase;
  verifier?: AccessTokenVerifier;
  nodeEnv?: string;
  devAuthEmail?: string;
  siteRepo?: SiteRepoService;
  githubClient?: GitHubPublisherClient;
  runAstroCheck?: boolean;
  mediaDir?: string;
  /**
   * Diretório do build da SPA servido por `serveStatic`; default:
   * `apps/web/dist` sob o `cwd`. Existe para os testes exercitarem o `serveStatic`
   * com um build controlado (a CI roda os testes ANTES do `build`).
   */
  webDistDir?: string;
  githubWebhookSecret?: string;
  /** Logger injetável (testes); default: JSON em stdout/stderr com `LOG_LEVEL`. */
  logger?: Logger;
  /** Nível cru de `LOG_LEVEL` quando o logger não é injetado. */
  logLevel?: string;
  /**
   * Sink de alertas operacionais (Fase 4.9 / #59), construído a partir do env em
   * `index.ts` e injetado aqui. Ausente → alertas desligados (no-op silencioso).
   */
  alertSink?: AlertSink;
}

/**
 * Monta a aplicação Hono do CMS: middlewares globais (observabilidade, error
 * boundary), endpoints públicos e os routers autenticados.
 *
 * Rotas públicas: `GET /api/health`, `GET /api/version`, `GET /api/meta`,
 * `GET /api/auth/config`, `POST /api/auth/logout`, `POST /api/auth/dev-login`,
 * `POST /api/webhooks/*` e `GET /api/maintenance/state`. Demais rotas passam pelo
 * `createAuthMiddleware`.
 *
 * @param options Dependências injetáveis (banco, verificador, site repo, logger, alert sink…).
 * @returns Instância `Hono<AppEnv>` pronta para `serve()`.
 * @example
 * ```ts
 * GET /api/health  → 200 { "status":"ok", "checks":{ "db":{…}, "wal":{…} } }
 * GET /api/version → 200 { "version":"0.7.0", "commit":"1577e3d", "env":"production" }
 * ```
 */
export function createApp(options: CreateAppOptions = {}) {
  const app = new Hono<AppEnv>();
  const fallbackContext = options.db ? undefined : createDatabase(':memory:');
  const db = options.db ?? fallbackContext!.db;
  const logger = options.logger ?? createLogger({ level: options.logLevel ?? process.env.LOG_LEVEL });

  const resolvedNodeEnv = options.nodeEnv ?? process.env.NODE_ENV ?? 'development';

  // Observabilidade (Fase 4.6 / #56). Precisa ser o PRIMEIRO middleware: no Hono a
  // ordem de execução é a de registro, e todo request — inclusive as rotas
  // públicas abaixo — deve ganhar `X-Request-Id` e uma linha de log.
  app.use('*', createRequestObservability({ logger }));

  // Error boundary central: qualquer exceção não tratada vira JSON com `code`,
  // linha de log com o `reqId` e registro em `audit_logs` (ver observability/errors.ts).
  // Fase 4.9 (#59): o mesmo boundary emite alerta no canal do dono em 5xx.
  app.onError(createErrorHandler({ logger, db, nodeEnv: resolvedNodeEnv, alert: options.alertSink }));

  // Endpoints públicos (healthcheck Coolify/Docker e metadados)
  app.get('/api/health', async (c) => {
    // Health profundo (#56): verifica SQLite (`SELECT 1`), `journal_mode`, estado
    // das migrações e o clone local do site. Crítico falhando → 503, o que torna
    // o container `unhealthy` e impede o `cloudflared` de subir (compose #46).
    const report = await buildHealthReport({
      db,
      siteRepoPath: options.siteRepo?.repoPath,
    });
    return c.json(report, healthHttpStatus(report));
  });

  // Issue #64: metadados de versão do build (qual commit está no ar). Público por
  // design (SHA curto + instante de build — rastreabilidade, não segredo, sem PII),
  // ao lado de `/api/health`. `Cache-Control` curto evita polling agressivo.
  app.get('/api/version', (c) => {
    c.header('Cache-Control', 'public, max-age=60');
    return c.json(buildVersionInfo({ ...process.env, NODE_ENV: resolvedNodeEnv }));
  });

  app.get('/api/meta', async (c) => {
    const dbCategories = await db
      .select()
      .from(categories)
      .where(isNull(categories.deletedAt))
      .orderBy(asc(categories.position))
      .all();

    const categoryMap =
      dbCategories.length > 0
        ? Object.fromEntries(
            dbCategories.map((cat) => [cat.slug, { label: cat.title, color: cat.colorHex }]),
          )
        : CATEGORY_META;

    return c.json({
      roles: USER_ROLES,
      contentTypes: CONTENT_TYPES,
      webmasterAreas: WEBMASTER_AREAS,
      categories: categoryMap,
    });
  });

  const isDevAuthEnabled =
    resolvedNodeEnv === 'development' && Boolean(options.devAuthEmail?.trim());

  app.get('/api/auth/config', async (c) => {
    if (!isDevAuthEnabled) {
      const payload: AuthConfigResponse = {
        mode: 'cloudflare',
        logoutUrl: '/cdn-cgi/access/logout',
      };
      return c.json(payload);
    }

    const activeUsers = await db
      .select()
      .from(users)
      .where(and(eq(users.isActive, true), isNull(users.deletedAt)))
      .orderBy(asc(users.createdAt))
      .all();

    const payload: AuthConfigResponse = {
      mode: 'development',
      logoutUrl: '/api/auth/logout',
      devUsers: activeUsers.map((row) => ({
        id: row.id,
        email: row.email,
        name: row.name,
        role: row.roleCode as UserRole,
      })),
    };
    return c.json(payload);
  });

  app.post('/api/auth/logout', (c) => {
    if (!isDevAuthEnabled) {
      return c.json({
        loggedOut: true,
        mode: 'cloudflare' as const,
        logoutUrl: '/cdn-cgi/access/logout',
      });
    }

    c.header(
      'Set-Cookie',
      `${DEV_AUTH_COOKIE_NAME}=${DEV_LOGGED_OUT_SENTINEL}; Path=/; HttpOnly; SameSite=Lax`,
    );
    return c.json({
      loggedOut: true,
      mode: 'development' as const,
      logoutUrl: '/api/auth/logout',
    });
  });

  app.post('/api/auth/dev-login', async (c) => {
    if (!isDevAuthEnabled) {
      return c.json(
        {
          error: 'NOT_FOUND',
          message: 'Login local indisponível fora do ambiente de desenvolvimento.',
        },
        404,
      );
    }

    const raw = (await c.req.json().catch(() => null)) as { email?: unknown } | null;
    const normalizedEmail = typeof raw?.email === 'string' ? raw.email.trim().toLowerCase() : '';
    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      return c.json(
        { error: 'INVALID_EMAIL', message: 'Informe um e-mail válido cadastrado no CMS.' },
        400,
      );
    }

    const row = await db
      .select()
      .from(users)
      .where(and(eq(users.email, normalizedEmail), isNull(users.deletedAt)))
      .get();
    if (!row) {
      return c.json(
        { error: 'USER_NOT_FOUND', message: 'Nenhum colaborador cadastrado com este e-mail.' },
        404,
      );
    }

    const user = mapUserRow(row);
    if (!user.active) {
      return c.json(
        { error: 'USER_INACTIVE', message: 'Este colaborador está desativado no CMS.' },
        403,
      );
    }

    c.header(
      'Set-Cookie',
      `${DEV_AUTH_COOKIE_NAME}=${encodeURIComponent(user.email)}; Path=/; HttpOnly; SameSite=Lax`,
    );
    return c.json({
      user,
      permissions: ROLE_PERMISSIONS[user.role],
    });
  });

  // Estado do modo manutenção para a página estática `/manutencao` do portal (issue
  // #30-follow). PÚBLICO **por design**: expõe só o booleano `enabled` (`enabled: null`
  // quando não configurado/CF inacessível) e **precisa** de política de *Bypass* no
  // Cloudflare Access, como `/api/health` — senão o Access responde `302` e o script da
  // página nunca lê o estado (ver `docs/arquitetura-cms.md` § Modo manutenção).
  app.route('/api/maintenance', createMaintenanceStateRouter({ logger }));

  // Endpoints protegidos por Cloudflare Access JWT + RBAC no SQLite
  const authMiddleware = createAuthMiddleware({
    db,
    verifier: options.verifier,
    nodeEnv: options.nodeEnv,
    devAuthEmail: options.devAuthEmail,
  });

  app.use('/api/me', authMiddleware);
  app.use('/api/dashboard', authMiddleware);
  app.use('/api/dashboard/*', authMiddleware);
  app.use('/api/users', authMiddleware);
  app.use('/api/users/*', authMiddleware);
  app.use('/api/drafts', authMiddleware);
  app.use('/api/drafts/*', authMiddleware);
  app.use('/api/audit-logs', authMiddleware);
  app.use('/api/audit-logs/*', authMiddleware);
  app.use('/api/site', authMiddleware);
  app.use('/api/site/*', authMiddleware);
  app.use('/api/media', authMiddleware);
  app.use('/api/media/*', authMiddleware);
  app.use('/api/catalog', authMiddleware);
  app.use('/api/catalog/*', authMiddleware);
  app.use('/api/pages', authMiddleware);
  app.use('/api/pages/*', authMiddleware);
  app.use('/api/webmaster', authMiddleware);
  app.use('/api/webmaster/*', authMiddleware);

  app.get('/api/me', (c) => {
    const user = c.get('user');
    return c.json({
      user,
      permissions: ROLE_PERMISSIONS[user.role],
    });
  });

  app.route('/api/users', createUsersRouter(db));
  app.route('/api/dashboard', createDashboardRouter({ db, logger }));
  app.route(
    '/api/drafts',
    createPublishRouter({
      db,
      siteRepo: options.siteRepo,
      githubClient: options.githubClient,
      runAstroCheck: options.runAstroCheck,
      alert: options.alertSink,
      logger,
    }),
  );
  app.route('/api/drafts', createDraftsRouter(db));
  app.route('/api/audit-logs', createAuditRouter(db));
  app.route('/api/site', createSiteContentRouter(options.siteRepo, db, logger));
  app.route(
    '/api/media',
    createMediaRouter(db, options.mediaDir ?? resolve(process.cwd(), 'data/uploads')),
  );
  app.route('/api/catalog', createCatalogRouter(db));
  app.route('/api/pages', createPagesRouter(db));
  app.route('/api/webmaster', createWebmasterRouter({ db, logger }));
  app.route('/api/webmaster', createWebmasterStructureRouter(db));
  app.route(
    '/api/webmaster/navigation',
    createWebmasterNavigationRouter({
      db,
      siteRepo: options.siteRepo,
      githubClient: options.githubClient,
      runAstroCheck: options.runAstroCheck,
      logger,
    }),
  );

  app.route(
    '/api/webmaster/footer',
    createWebmasterFooterRouter({
      db,
      siteRepo: options.siteRepo,
      githubClient: options.githubClient,
      runAstroCheck: options.runAstroCheck,
      logger,
    }),
  );

  app.route(
    '/api/webmaster/faq',
    createWebmasterFaqRouter({
      db,
      siteRepo: options.siteRepo,
      githubClient: options.githubClient,
      runAstroCheck: options.runAstroCheck,
      logger,
    }),
  );

  app.route(
    '/api/webmaster/categories',
    createWebmasterCategoriesRouter({
      db,
      siteRepo: options.siteRepo,
      githubClient: options.githubClient,
      runAstroCheck: options.runAstroCheck,
      logger,
    }),
  );

  // Webhook GitHub → CMS (Issue #45). PÚBLICO (sem Cloudflare Access): a origem é
  // validada por assinatura HMAC-SHA256 do próprio GitHub.
  app.route(
    '/api/webhooks',
    createWebhooksRouter({
      db,
      siteRepo: options.siteRepo,
      webhookSecret: options.githubWebhookSecret,
      logger,
    }),
  );

  const webDist = resolve(options.webDistDir ?? resolve(process.cwd(), 'apps/web/dist'));
  if (existsSync(webDist)) {
    app.use('/*', serveStatic({ root: webDist }));
    app.get('*', serveStatic({ path: join(webDist, 'index.html') }));
  }

  return app;
}
