import { dirname, join } from 'node:path';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { createCloudflareAccessVerifier } from './auth/cloudflare-access.js';
import { createDatabase } from './db/client.js';
import { createGitHubAppClient } from './git/github-app.js';
import { SiteRepoService } from './git/site-repo.js';

const port = Number(process.env.PORT ?? 3000);
const nodeEnv = process.env.NODE_ENV ?? 'development';
const dbPath = process.env.DATABASE_PATH ?? '/data/cms.db';
const mediaDir = process.env.MEDIA_STORAGE_DIR ?? join(dirname(dbPath), 'uploads');
const siteRepoPath = process.env.SITE_REPO_PATH ?? '/workspace/site';
const siteRepoRemote =
  process.env.SITE_REPO_REMOTE ?? 'https://github.com/estudemarxismo/site.git';
const teamDomain = process.env.CF_ACCESS_TEAM_DOMAIN?.trim();
const aud = process.env.CF_ACCESS_AUD?.trim();
const githubAppId = process.env.GITHUB_APP_ID?.trim();
const githubInstallationId = process.env.GITHUB_APP_INSTALLATION_ID?.trim();
const githubPrivateKeyBase64 = process.env.GITHUB_APP_PRIVATE_KEY_BASE64?.trim();

const { db } = createDatabase(dbPath, {
  initialWebmasterEmail: process.env.INITIAL_WEBMASTER_EMAIL,
});

const verifier =
  teamDomain && aud ? createCloudflareAccessVerifier({ teamDomain, aud }) : undefined;

const githubClient =
  githubAppId && githubInstallationId && githubPrivateKeyBase64
    ? createGitHubAppClient({
        appId: githubAppId,
        installationId: githubInstallationId,
        privateKeyBase64: githubPrivateKeyBase64,
        owner: 'estudemarxismo',
        repo: 'site',
      })
    : undefined;

const siteRepo = new SiteRepoService({
  repoPath: siteRepoPath,
  remoteUrl: siteRepoRemote,
  getAuthToken: githubClient ? () => githubClient.getInstallationToken() : undefined,
});

const app = createApp({
  db,
  verifier,
  nodeEnv,
  devAuthEmail: process.env.DEV_AUTH_EMAIL,
  siteRepo,
  githubClient,
  runAstroCheck: process.env.RUN_ASTRO_CHECK === 'true',
  mediaDir,
});

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Estude Marxismo CMS API listening on http://0.0.0.0:${info.port}`);
});
