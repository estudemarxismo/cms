import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import {
  CATEGORY_META,
  CONTENT_TYPES,
  ROLE_PERMISSIONS,
  USER_ROLES,
  WEBMASTER_AREAS,
  type ApiHealth,
} from '@estudemarxismo/shared';
import type { AccessTokenVerifier } from './auth/cloudflare-access.js';
import { createAuthMiddleware } from './auth/middleware.js';
import { createDatabase, type CmsDatabase } from './db/client.js';
import type { GitHubPublisherClient } from './git/github-app.js';
import type { SiteRepoService } from './git/site-repo.js';
import { createAuditRouter } from './routes/audit.js';
import { createDraftsRouter } from './routes/drafts.js';
import { createPublishRouter } from './routes/publish.js';
import { createSiteContentRouter } from './routes/site-content.js';
import { createUsersRouter } from './routes/users.js';
import type { AppEnv } from './types.js';

export interface CreateAppOptions {
  db?: CmsDatabase;
  verifier?: AccessTokenVerifier;
  nodeEnv?: string;
  devAuthEmail?: string;
  siteRepo?: SiteRepoService;
  githubClient?: GitHubPublisherClient;
  runAstroCheck?: boolean;
}

export function createApp(options: CreateAppOptions = {}) {
  const app = new Hono<AppEnv>();
  const db = options.db ?? createDatabase(':memory:').db;

  // Endpoints públicos (healthcheck Coolify/Docker e metadados estáticos)
  app.get('/api/health', (c) => {
    const body: ApiHealth = {
      status: 'ok',
      service: 'estudemarxismo-cms',
      version: '0.1.0',
      timestamp: new Date().toISOString(),
    };
    return c.json(body);
  });

  app.get('/api/meta', (c) => {
    return c.json({
      roles: USER_ROLES,
      contentTypes: CONTENT_TYPES,
      webmasterAreas: WEBMASTER_AREAS,
      categories: CATEGORY_META,
    });
  });

  // Endpoints protegidos por Cloudflare Access JWT + RBAC no SQLite
  const authMiddleware = createAuthMiddleware({
    db,
    verifier: options.verifier,
    nodeEnv: options.nodeEnv,
    devAuthEmail: options.devAuthEmail,
  });

  app.use('/api/me', authMiddleware);
  app.use('/api/users', authMiddleware);
  app.use('/api/users/*', authMiddleware);
  app.use('/api/drafts', authMiddleware);
  app.use('/api/drafts/*', authMiddleware);
  app.use('/api/audit-logs', authMiddleware);
  app.use('/api/audit-logs/*', authMiddleware);
  app.use('/api/site', authMiddleware);
  app.use('/api/site/*', authMiddleware);

  app.get('/api/me', (c) => {
    const user = c.get('user');
    return c.json({
      user,
      permissions: ROLE_PERMISSIONS[user.role],
    });
  });

  app.route('/api/users', createUsersRouter(db));
  app.route(
    '/api/drafts',
    createPublishRouter({
      db,
      siteRepo: options.siteRepo,
      githubClient: options.githubClient,
      runAstroCheck: options.runAstroCheck,
    }),
  );
  app.route('/api/drafts', createDraftsRouter(db));
  app.route('/api/audit-logs', createAuditRouter(db));
  app.route('/api/site', createSiteContentRouter(options.siteRepo));

  const webDist = resolve(process.cwd(), 'apps/web/dist');
  if (existsSync(webDist)) {
    app.use('/*', serveStatic({ root: './apps/web/dist' }));
    app.get('*', serveStatic({ path: './apps/web/dist/index.html' }));
  }

  return app;
}
