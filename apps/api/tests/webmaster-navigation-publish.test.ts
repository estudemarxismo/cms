import { describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { navigationItems, navigationMenus, publishRequests } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import { PUBLISH_ATTRIBUTION_LINE } from '../src/git/publish-attribution.js';
import { GitPushError, type SiteRepoService } from '../src/git/site-repo.js';

const WEBMASTER = 'webmaster@estudemarxismo.test';
const ESCRITOR = 'escritor@estudemarxismo.test';
const COMMIT_SHA = 'a'.repeat(64);

interface Harness {
  db: ReturnType<typeof createDatabase>['db'];
  sqlite: ReturnType<typeof createDatabase>['sqlite'];
  close: () => void;
  commitAndPushBranch: ReturnType<typeof vi.fn>;
  createPullRequest: ReturnType<typeof vi.fn>;
  req: (
    asEmail: string | null,
    path: string,
    init?: { method?: string; body?: unknown },
  ) => Promise<Response>;
}

function setupApp(): Harness {
  const { db, sqlite, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });

  const commitAndPushBranch = vi.fn().mockResolvedValue({
    commitSha: COMMIT_SHA,
    branchName: 'editorial/navigation-header_main',
  });
  const createPullRequest = vi.fn().mockResolvedValue({
    number: 12,
    url: 'https://github.com/estudemarxismo/site/pull/12',
    state: 'open',
  });

  const siteRepo = {
    baseBranch: 'main',
    commitAndPushBranch,
  } as unknown as SiteRepoService;
  const githubClient = { createPullRequest } as unknown as GitHubPublisherClient;

  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token.toLowerCase()}` }),
    siteRepo,
    githubClient,
    runAstroCheck: false,
  });

  async function req(
    asEmail: string | null,
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<Response> {
    return app.request(path, {
      method: init.method ?? 'GET',
      headers: {
        ...(asEmail ? { 'Cf-Access-Jwt-Assertion': asEmail } : {}),
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  }

  return { db, sqlite, close, commitAndPushBranch, createPullRequest, req };
}

/** Cria um item de navegação no menu de cabeçalho semeado e devolve o id. */
async function createHeaderItem(
  h: Harness,
  body: Record<string, unknown>,
): Promise<string> {
  const menus = await h.req(WEBMASTER, '/api/webmaster/navigation/menus');
  const header = ((await menus.json()) as { menus: { id: string; code: string }[] }).menus.find(
    (m) => m.code === 'header_main',
  )!;
  const res = await h.req(WEBMASTER, '/api/webmaster/navigation/items', {
    method: 'POST',
    body: { menuId: header.id, ...body },
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { item: { id: string } }).item.id;
}

/** Semeia um cabeçalho válido (2 links + 1 submenu + CTA). */
async function seedHeader(h: Harness): Promise<void> {
  await createHeaderItem(h, { itemKind: 'link', label: 'Início', href: '/', position: 0 });
  const groupId = await createHeaderItem(h, {
    itemKind: 'group',
    label: 'Conteúdos',
    href: '/textos/',
    position: 1,
  });
  await createHeaderItem(h, {
    itemKind: 'link',
    label: 'Autores',
    href: '/textos/autores/',
    parentId: groupId,
    position: 0,
  });
  await createHeaderItem(h, {
    itemKind: 'cta',
    label: 'Por onde começar?',
    href: '/trilhas/#diagnostico',
    position: 2,
  });
}

describe('Issue #12 — publish estrutural da navegação', () => {
  it('gera navigation.ts, abre PR, grava publish_requests e marca itens pr_open', async () => {
    const h = setupApp();
    try {
      await seedHeader(h);

      const res = await h.req(WEBMASTER, '/api/webmaster/navigation/publish', {
        method: 'POST',
        body: { menuCode: 'header_main' },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        published: boolean;
        branchName: string;
        relativePath: string;
        pr: { number: number; url: string };
      };
      expect(body.published).toBe(true);
      expect(body.branchName).toBe('editorial/navigation-header_main');
      expect(body.relativePath).toBe('src/data/navigation.ts');
      expect(body.pr.number).toBe(12);

      // O módulo gerado foi o commitado, com itens, submenu e CTA.
      expect(h.commitAndPushBranch).toHaveBeenCalledOnce();
      const call = h.commitAndPushBranch.mock.calls[0][0] as {
        relativePath: string;
        fileContent: string;
        runAstroCheck: boolean;
      };
      expect(call.relativePath).toBe('src/data/navigation.ts');
      expect(call.runAstroCheck).toBe(false);
      expect(call.fileContent).toContain('export const NAV_ITEMS');
      expect(call.fileContent).toContain("label: 'Conteúdos'");
      expect(call.fileContent).toContain("href: '/textos/'");
      expect(call.fileContent).toContain('children: [');
      expect(call.fileContent).toContain('export const START_CTA');
      expect(h.createPullRequest).toHaveBeenCalledOnce();

      // Achado W5 / decisão D2 (ADR-0014 §8.6): o histórico do GitHub é imutável —
      // nenhum e-mail no corpo do PR e o commit é assinado pelo App.
      const prInput = h.createPullRequest.mock.calls[0][0] as { body: string };
      expect(prInput.body).not.toContain(WEBMASTER);
      expect(prInput.body).not.toMatch(/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/);
      expect(prInput.body).toContain(PUBLISH_ATTRIBUTION_LINE);
      // D2-c: o contrato de `commitAndPushBranch` não tem onde passar identidade humana.
      const gitInput = h.commitAndPushBranch.mock.calls[0][0] as Record<string, unknown>;
      expect(Object.keys(gitInput)).not.toContain('authorName');
      expect(Object.keys(gitInput)).not.toContain('authorEmail');

      // bookkeeping: publish_requests + itens em pr_open
      const prs = await h.db
        .select()
        .from(publishRequests)
        .where(eq(publishRequests.scope, 'navigation'))
        .all();
      expect(prs).toHaveLength(1);
      expect(prs[0].prNumber).toBe(12);
      expect(prs[0].prStatus).toBe('open');

      const headerMenu = (await h.db
        .select()
        .from(navigationMenus)
        .where(eq(navigationMenus.code, 'header_main'))
        .get())!;
      const items = await h.db
        .select()
        .from(navigationItems)
        .where(eq(navigationItems.menuId, headerMenu.id))
        .all();
      expect(items.length).toBeGreaterThan(0);
      expect(items.every((item) => item.workflowStatus === 'pr_open')).toBe(true);
    } finally {
      h.close();
    }
  });

  it('recusa publicar com link interno inválido (400 NAVIGATION_VALIDATION_ERROR, sem tocar no Git)', async () => {
    const h = setupApp();
    try {
      await seedHeader(h);
      await createHeaderItem(h, {
        itemKind: 'link',
        label: 'Quebrado',
        href: '/rota-inexistente/',
        position: 9,
      });

      const res = await h.req(WEBMASTER, '/api/webmaster/navigation/publish', {
        method: 'POST',
        body: {},
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string; errors: { message: string }[] };
      expect(body.error).toBe('NAVIGATION_VALIDATION_ERROR');
      expect(body.errors.some((e) => e.message.includes('não corresponde a nenhuma rota'))).toBe(true);
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });

  it('achado W3 — recusa publicar href com esquema proibido já gravado no banco', async () => {
    const h = setupApp();
    try {
      await seedHeader(h);
      const id = await createHeaderItem(h, {
        itemKind: 'link',
        label: 'Clique',
        href: '/sobre/',
        position: 9,
      });
      // Simula um valor gravado ANTES da allowlist (hoje a borda já recusaria o
      // POST): o publish tem de barrar sozinho, senão o portal renderiza o href.
      h.sqlite
        .prepare('UPDATE navigation_items SET href = ? WHERE id = ?')
        .run('javascript:alert(1)', id);

      const res = await h.req(WEBMASTER, '/api/webmaster/navigation/publish', {
        method: 'POST',
        body: {},
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string; errors: { message: string }[] };
      expect(body.error).toBe('NAVIGATION_VALIDATION_ERROR');
      expect(body.errors.some((e) => e.message.includes('não é permitido'))).toBe(true);
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });

  it('exige o papel webmaster (escritor 403; anônimo 401)', async () => {
    const h = setupApp();
    try {
      await h.req(WEBMASTER, '/api/users', {
        method: 'POST',
        body: { email: ESCRITOR, name: 'Escritor de teste', role: 'escritor' },
      });
      await seedHeader(h);
      expect(
        (await h.req(ESCRITOR, '/api/webmaster/navigation/publish', { method: 'POST', body: {} }))
          .status,
      ).toBe(403);
      expect(
        (await h.req(null, '/api/webmaster/navigation/publish', { method: 'POST', body: {} })).status,
      ).toBe(401);
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });

  it('responde 503 quando o motor Git/GitHub não está configurado', async () => {
    const { db, close } = createDatabase(':memory:', {
      initialWebmasterEmail: WEBMASTER,
      initialWebmasterName: 'Webmaster',
    });
    try {
      const app = createApp({
        db,
        nodeEnv: 'production',
        verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token}` }),
      });
      const req = (path: string, body: unknown = {}) =>
        app.request(path, {
          method: 'POST',
          headers: { 'Cf-Access-Jwt-Assertion': WEBMASTER, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });

      // Semeia um cabeçalho VÁLIDO para que a ausência de config seja o único bloqueio.
      const menus = await app.request('/api/webmaster/navigation/menus', {
        headers: { 'Cf-Access-Jwt-Assertion': WEBMASTER },
      });
      const headerId = ((await menus.json()) as { menus: { id: string; code: string }[] }).menus.find(
        (m) => m.code === 'header_main',
      )!.id;
      await req('/api/webmaster/navigation/items', {
        menuId: headerId,
        itemKind: 'link',
        label: 'Início',
        href: '/',
      });
      await req('/api/webmaster/navigation/items', {
        menuId: headerId,
        itemKind: 'cta',
        label: 'Comece aqui',
        href: '/trilhas/',
      });

      const res = await req('/api/webmaster/navigation/publish');
      expect(res.status).toBe(503);
      expect(((await res.json()) as { error: string }).error).toBe('PUBLISHER_NOT_CONFIGURED');
    } finally {
      close();
    }
  });
});

describe('Issue #12 — publish estrutural: menu ausente', () => {
  it('404 quando o menu não existe', async () => {
    const h = setupApp();
    try {
      const res = await h.req(WEBMASTER, '/api/webmaster/navigation/publish', {
        method: 'POST',
        body: { menuCode: 'inexistente' },
      });
      expect(res.status).toBe(404);
      expect(((await res.json()) as { error: string }).error).toBe('NAVIGATION_MENU_NOT_FOUND');
    } finally {
      h.close();
    }
  });
});

describe('Issue #12 — itens ocultos não são serializados', () => {
  it('ignora isVisible=false no módulo gerado', async () => {
    const h = setupApp();
    try {
      await seedHeader(h);
      await createHeaderItem(h, {
        itemKind: 'link',
        label: 'Oculto',
        href: '/sobre/',
        isVisible: false,
      });
      const res = await h.req(WEBMASTER, '/api/webmaster/navigation/publish', {
        method: 'POST',
        body: {},
      });
      expect(res.status).toBe(200);
      const call = h.commitAndPushBranch.mock.calls[0][0] as { fileContent: string };
      expect(call.fileContent).not.toContain('Oculto');
    } finally {
      h.close();
    }
  });
});

describe('Issue #12 — push protection no publish estrutural (card t_3a447d62)', () => {
  it('push bloqueado por segredo → 422 PUBLISH_SECRET_SCANNING_BLOCKED com bypassUrl (não 502)', async () => {
    const h = setupApp();
    try {
      await seedHeader(h);
      const bypassUrl =
        'https://github.com/estudemarxismo/site/security/secret-scanning/unblock-secret/AbCdEfGhIjKlMnOpQrStUvWxYz012345';
      h.commitAndPushBranch.mockRejectedValueOnce(
        new GitPushError(
          'SECRET_SCANNING_BLOCKED',
          `remote: - GITHUB PUSH PROTECTION\nremote:        ${bypassUrl}`,
          bypassUrl,
        ),
      );

      const res = await h.req(WEBMASTER, '/api/webmaster/navigation/publish', {
        method: 'POST',
        body: { menuCode: 'header_main' },
      });

      expect(res.status).toBe(422);
      const body = (await res.json()) as {
        error: string;
        stage?: string;
        subcode?: string;
        bypassUrl?: string;
      };
      expect(body.error).toBe('PUBLISH_SECRET_SCANNING_BLOCKED');
      expect(body.stage).toBe('push');
      expect(body.subcode).toBe('SECRET_SCANNING_BLOCKED');
      expect(body.bypassUrl).toBe(bypassUrl);
      expect(h.createPullRequest).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });
});
