import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import {
  CATEGORY_META,
  CONTENT_TYPES,
  USER_ROLES,
  WEBMASTER_AREAS,
  type ApiHealth,
} from '@estudemarxismo/shared';

export function createApp() {
  const app = new Hono();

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

  const webDist = resolve(process.cwd(), 'apps/web/dist');
  if (existsSync(webDist)) {
    app.use('/*', serveStatic({ root: './apps/web/dist' }));
    app.get('*', serveStatic({ path: './apps/web/dist/index.html' }));
  }

  return app;
}
