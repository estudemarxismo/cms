import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { createCloudflareAccessVerifier } from './auth/cloudflare-access.js';
import { createDatabase } from './db/client.js';

const port = Number(process.env.PORT ?? 3000);
const nodeEnv = process.env.NODE_ENV ?? 'development';
const dbPath = process.env.DATABASE_PATH ?? '/data/cms.db';
const teamDomain = process.env.CF_ACCESS_TEAM_DOMAIN?.trim();
const aud = process.env.CF_ACCESS_AUD?.trim();

const { db } = createDatabase(dbPath, {
  initialWebmasterEmail: process.env.INITIAL_WEBMASTER_EMAIL,
});

const verifier =
  teamDomain && aud ? createCloudflareAccessVerifier({ teamDomain, aud }) : undefined;

const app = createApp({
  db,
  verifier,
  nodeEnv,
  devAuthEmail: process.env.DEV_AUTH_EMAIL,
});

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Estude Marxismo CMS API listening on http://0.0.0.0:${info.port}`);
});
