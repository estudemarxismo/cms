import { describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { navigationItems, navigationMenus, publishRequests } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import { PUBLISH_ATTRIBUTION_LINE } from '../src/git/publish-attribution.js';
import type { SiteRepoService } from '../src/git/site-repo.js';

const WEBMASTER = 'webmaster@estudemarxismo.test';
const ESCRITOR = 'escritor@estudemarxismo.test';
const COMMIT_SHA = 'b'.repeat(64);

interface Harness {
  db: ReturnType<typeof createDatabase>['db'];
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
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });

  const commitAndPushBranch = vi.fn().mockResolvedValue({
    commitSha: COMMIT_SHA,
    branchName: 'editorial/footer-footer_columns',
  });
  const createPullRequest = vi.fn().mockResolvedValue({
    number: 13,
    url: 'https://github.com/estudemarxismo/site/pull/13',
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

  return { db, close, commitAndPushBranch, createPullRequest, req };
}

/** Devolve o menu de rodapé semeado (migração 0012). */
async function footerMenu(h: Harness): Promise<{ id: string; code: string; title: string }> {
  const res = await h.req(WEBMASTER, '/api/webmaster/navigation/menus');
  const menus = ((await res.json()) as { menus: { id: string; code: string; title: string }[] })
    .menus;
  return menus.find((m) => m.code === 'footer_columns')!;
}

describe('Issue #13 — seed do rodapé (migração 0012)', () => {
  it('semeia as colunas Estudar/Projeto com os links vigentes', async () => {
    const h = setupApp();
    try {
      const menu = await footerMenu(h);
      const res = await h.req(WEBMASTER, `/api/webmaster/navigation/items?menuId=${menu.id}`);
      const items = (
        (await res.json()) as { items: { itemKind: string; label: string; href: string | null }[] }
      ).items;
      const groups = items.filter((i) => i.itemKind === 'group').map((i) => i.label);
      expect(groups).toEqual(['Estudar', 'Projeto']);
      expect(items.filter((i) => i.itemKind === 'link')).toHaveLength(14);
      expect(items.some((i) => i.href === '/rss.xml')).toBe(true);
    } finally {
      h.close();
    }
  });

  it('semeia os textos do rodapé em site_settings', async () => {
    const h = setupApp();
    try {
      const res = await h.req(WEBMASTER, '/api/webmaster/settings?group=footer_legal');
      const settings = ((await res.json()) as { settings: { key: string; valueText: string }[] })
        .settings;
      const keys = settings.map((s) => s.key);
      expect(keys).toEqual(
        expect.arrayContaining([
          'footer.copyright_lead',
          'footer.copyright_middle',
          'footer.archive_label',
          'footer.license_label',
          'footer.contribute_label',
          'footer.privacy_notice',
        ]),
      );
    } finally {
      h.close();
    }
  });
});

describe('Issue #13 — publish estrutural do rodapé', () => {
  it('gera footer.ts, abre PR, grava publish_requests e marca itens pr_open', async () => {
    const h = setupApp();
    try {
      const res = await h.req(WEBMASTER, '/api/webmaster/footer/publish', {
        method: 'POST',
        body: {},
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        published: boolean;
        branchName: string;
        relativePath: string;
        pr: { number: number; url: string };
      };
      expect(body.published).toBe(true);
      expect(body.branchName).toBe('editorial/footer-footer_columns');
      expect(body.relativePath).toBe('src/data/footer.ts');
      expect(body.pr.number).toBe(13);

      expect(h.commitAndPushBranch).toHaveBeenCalledOnce();
      const call = h.commitAndPushBranch.mock.calls[0][0] as {
        relativePath: string;
        fileContent: string;
        commitMessage: string;
        runAstroCheck: boolean;
      };
      expect(call.relativePath).toBe('src/data/footer.ts');
      expect(call.commitMessage).toContain('#13');
      expect(call.runAstroCheck).toBe(false);
      expect(call.fileContent).toContain('export const FOOTER_GROUPS');
      expect(call.fileContent).toContain("title: 'Estudar',");
      expect(call.fileContent).toContain("{ label: 'Feed RSS', href: '/rss.xml' },");
      expect(call.fileContent).toContain('export const FOOTER_TEXTS');
      expect(call.fileContent).toContain("copyrightLead: 'Estude Marxismo. Textos curados a partir do',");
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

      const prs = await h.db
        .select()
        .from(publishRequests)
        .where(eq(publishRequests.scope, 'footer'))
        .all();
      expect(prs).toHaveLength(1);
      expect(prs[0].prNumber).toBe(13);
      expect(prs[0].prStatus).toBe('open');

      const menu = await footerMenu(h);
      const items = await h.db
        .select()
        .from(navigationItems)
        .where(eq(navigationItems.menuId, menu.id))
        .all();
      expect(items.length).toBeGreaterThan(0);
      expect(items.every((item) => item.workflowStatus === 'pr_open')).toBe(true);
    } finally {
      h.close();
    }
  });

  it('recusa link interno inválido (400 FOOTER_VALIDATION_ERROR, sem tocar no Git)', async () => {
    const h = setupApp();
    try {
      const menu = await footerMenu(h);
      const itemsRes = await h.req(WEBMASTER, `/api/webmaster/navigation/items?menuId=${menu.id}`);
      const items = (
        (await itemsRes.json()) as { items: { id: string; itemKind: string }[] }
      ).items;
      const link = items.find((i) => i.itemKind === 'link')!;

      const patch = await h.req(WEBMASTER, `/api/webmaster/navigation/items/${link.id}`, {
        method: 'PATCH',
        body: { href: '/rota-inexistente/' },
      });
      expect(patch.status).toBe(200);

      const res = await h.req(WEBMASTER, '/api/webmaster/footer/publish', {
        method: 'POST',
        body: {},
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string; errors: { message: string }[] };
      expect(body.error).toBe('FOOTER_VALIDATION_ERROR');
      expect(body.errors.some((e) => e.message.includes('não corresponde a nenhuma rota'))).toBe(
        true,
      );
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });

  it('recusa publicar com texto do rodapé ausente (400 FOOTER_SETTINGS_MISSING)', async () => {
    const h = setupApp();
    try {
      const del = await h.req(WEBMASTER, '/api/webmaster/settings/footer.license_label', {
        method: 'DELETE',
      });
      expect(del.status).toBe(200);

      const res = await h.req(WEBMASTER, '/api/webmaster/footer/publish', {
        method: 'POST',
        body: {},
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string; missing: string[] };
      expect(body.error).toBe('FOOTER_SETTINGS_MISSING');
      expect(body.missing).toContain('footer.license_label');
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
      expect(
        (await h.req(ESCRITOR, '/api/webmaster/footer/publish', { method: 'POST', body: {} }))
          .status,
      ).toBe(403);
      expect(
        (await h.req(null, '/api/webmaster/footer/publish', { method: 'POST', body: {} })).status,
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
      const res = await app.request('/api/webmaster/footer/publish', {
        method: 'POST',
        headers: {
          'Cf-Access-Jwt-Assertion': WEBMASTER,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });
      expect(res.status).toBe(503);
      expect(((await res.json()) as { error: string }).error).toBe('PUBLISHER_NOT_CONFIGURED');
    } finally {
      close();
    }
  });

  it('404 quando o menu de rodapé não existe', async () => {
    const h = setupApp();
    try {
      const menu = await footerMenu(h);
      // Renomeia o código do menu: é o cenário de "menu canônico ausente" sem
      // violar a FK de `navigation_items` (não há hard delete de menu).
      await h.db
        .update(navigationMenus)
        .set({ code: 'footer_columns_antigo' })
        .where(eq(navigationMenus.id, menu.id))
        .run();
      const res = await h.req(WEBMASTER, '/api/webmaster/footer/publish', {
        method: 'POST',
        body: {},
      });
      expect(res.status).toBe(404);
      expect(((await res.json()) as { error: string }).error).toBe('FOOTER_MENU_NOT_FOUND');
    } finally {
      h.close();
    }
  });
});

describe('Issue #13 — itens ocultos não são serializados', () => {
  it('ignora isVisible=false no módulo gerado', async () => {
    const h = setupApp();
    try {
      const menu = await footerMenu(h);
      const res = await h.req(WEBMASTER, '/api/webmaster/navigation/items', {
        method: 'POST',
        body: {
          menuId: menu.id,
          itemKind: 'group',
          label: 'Coluna oculta',
          position: 9,
          isVisible: false,
        },
      });
      expect(res.status).toBe(201);

      const publish = await h.req(WEBMASTER, '/api/webmaster/footer/publish', {
        method: 'POST',
        body: {},
      });
      expect(publish.status).toBe(200);
      const call = h.commitAndPushBranch.mock.calls[0][0] as { fileContent: string };
      expect(call.fileContent).not.toContain('Coluna oculta');
    } finally {
      h.close();
    }
  });
});
