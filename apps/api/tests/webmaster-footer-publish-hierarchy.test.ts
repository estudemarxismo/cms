import { describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { navigationItems, publishRequests } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import type { SiteRepoService } from '../src/git/site-repo.js';

const WEBMASTER = 'webmaster@estudemarxismo.test';
const COMMIT_SHA = 'b'.repeat(64);
const FOOTER_MENU_CODE = 'footer_columns';
const HEADER_MENU_CODE = 'header_main';

/** Subconjunto do item de navegação devolvido pela API usado nas asserções. */
interface ItemDto {
  id: string;
  menuId: string;
  parentId: string | null;
  itemKind: string;
  label: string;
}

/** Dependências do corpo de uma chamada HTTP do harness. */
interface RequestInit {
  method?: string;
  body?: unknown;
}

interface Harness {
  db: ReturnType<typeof createDatabase>['db'];
  close: () => void;
  commitAndPushBranch: ReturnType<typeof vi.fn>;
  createPullRequest: ReturnType<typeof vi.fn>;
  req: (asEmail: string | null, path: string, init?: RequestInit) => Promise<Response>;
  menuId: (code: string) => Promise<string>;
  items: (menuId: string) => Promise<ItemDto[]>;
  createItem: (body: Record<string, unknown>) => Promise<ItemDto>;
  publishFooter: () => Promise<{ status: number; body: unknown; fileContent: string }>;
}

/** Sobe o app com o motor Git/GitHub mockado (mesmo harness do publish da #13). */
function setupApp(): Harness {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });

  const commitAndPushBranch = vi.fn().mockResolvedValue({
    commitSha: COMMIT_SHA,
    branchName: `editorial/footer-${FOOTER_MENU_CODE}`,
  });
  const createPullRequest = vi.fn().mockResolvedValue({
    number: 13,
    url: 'https://github.com/estudemarxismo/site/pull/13',
    state: 'open',
  });

  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token.toLowerCase()}` }),
    siteRepo: { baseBranch: 'main', commitAndPushBranch } as unknown as SiteRepoService,
    githubClient: { createPullRequest } as unknown as GitHubPublisherClient,
    runAstroCheck: false,
  });

  async function req(
    asEmail: string | null,
    path: string,
    init: RequestInit = {},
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

  async function menuId(code: string): Promise<string> {
    const res = await req(WEBMASTER, '/api/webmaster/navigation/menus');
    const menus = ((await res.json()) as { menus: { id: string; code: string }[] }).menus;
    const menu = menus.find((m) => m.code === code);
    if (!menu) throw new Error(`menu ${code} não encontrado`);
    return menu.id;
  }

  async function items(menuIdValue: string): Promise<ItemDto[]> {
    const res = await req(WEBMASTER, `/api/webmaster/navigation/items?menuId=${menuIdValue}`);
    return ((await res.json()) as { items: ItemDto[] }).items;
  }

  async function createItem(body: Record<string, unknown>): Promise<ItemDto> {
    const res = await req(WEBMASTER, '/api/webmaster/navigation/items', { method: 'POST', body });
    expect(res.status, JSON.stringify(await res.clone().json())).toBe(201);
    return ((await res.json()) as { item: ItemDto }).item;
  }

  async function publishFooter(): Promise<{
    status: number;
    body: unknown;
    fileContent: string;
  }> {
    const res = await req(WEBMASTER, '/api/webmaster/footer/publish', {
      method: 'POST',
      body: {},
    });
    const call = commitAndPushBranch.mock.calls.at(-1)?.[0] as
      | { fileContent: string }
      | undefined;
    return { status: res.status, body: await res.json(), fileContent: call?.fileContent ?? '' };
  }

  return {
    db,
    close,
    commitAndPushBranch,
    createPullRequest,
    req,
    menuId,
    items,
    createItem,
    publishFooter,
  };
}

/** Corpo de erro do publish estrutural (rota + lista `path`/`message`). */
interface PublishErrorBody {
  error: string;
  message?: string;
  errors: { path: string; message: string }[];
}

describe('follow-up W1 — publish do rodapé recusa hierarquia corrompida (defesa em profundidade)', () => {
  it('link com pai de OUTRO menu gravado direto no banco ⇒ 400 sem tocar no Git', async () => {
    const h = setupApp();
    try {
      const footerId = await h.menuId(FOOTER_MENU_CODE);
      const link = (await h.items(footerId)).find((item) => item.itemKind === 'link')!;

      // Simula linha legada: pai real de outro menu, estado que o PATCH antigo aceitava.
      const headerId = await h.menuId(HEADER_MENU_CODE);
      const parentElsewhere = await h.createItem({
        menuId: headerId,
        itemKind: 'group',
        label: 'Grupo de outro menu',
        href: '/textos/',
      });
      await h.db
        .update(navigationItems)
        .set({ parentId: parentElsewhere.id })
        .where(eq(navigationItems.id, link.id))
        .run();

      const published = await h.publishFooter();
      expect(published.status).toBe(400);
      const body = published.body as PublishErrorBody;
      expect(body.error).toBe('FOOTER_VALIDATION_ERROR');
      expect(body.errors.some((e) => e.path === link.id && e.message.includes('não pertence a este menu'))).toBe(true);
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
      expect(h.createPullRequest).not.toHaveBeenCalled();
      expect(await h.db.select().from(publishRequests).all()).toHaveLength(0);
    } finally {
      h.close();
    }
  });

  it('auto-pai (coluna apontando para si) gravado direto no banco ⇒ 400 sem tocar no Git', async () => {
    const h = setupApp();
    try {
      const footerId = await h.menuId(FOOTER_MENU_CODE);
      const group = (await h.items(footerId)).find((item) => item.itemKind === 'group')!;
      // Auto-pai some com a coluna INTEIRA do footer.ts (grupo cai do conjunto de
      // topo e os filhos perdem o destino) — o publish não pode aceitar em silêncio.
      await h.db
        .update(navigationItems)
        .set({ parentId: group.id })
        .where(eq(navigationItems.id, group.id))
        .run();

      const published = await h.publishFooter();
      expect(published.status).toBe(400);
      const body = published.body as PublishErrorBody;
      expect(body.error).toBe('FOOTER_VALIDATION_ERROR');
      expect(
        body.errors.some(
          (e) => e.path === group.id && e.message.includes('ciclo de hierarquia'),
        ),
      ).toBe(true);
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
      expect(h.createPullRequest).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });

  it('link cujo pai é outro link (não é coluna) ⇒ 400 em vez de sumir do footer.ts', async () => {
    const h = setupApp();
    try {
      const footerId = await h.menuId(FOOTER_MENU_CODE);
      const links = (await h.items(footerId)).filter((item) => item.itemKind === 'link');
      const [parentLink, childLink] = links;
      // Rodapé é de dois níveis (coluna → link): filho de link não é serializado e
      // desapareceria do arquivo publicado sem erro.
      await h.db
        .update(navigationItems)
        .set({ parentId: parentLink.id })
        .where(eq(navigationItems.id, childLink.id))
        .run();

      const published = await h.publishFooter();
      expect(published.status).toBe(400);
      const body = published.body as PublishErrorBody;
      expect(body.error).toBe('FOOTER_VALIDATION_ERROR');
      expect(
        body.errors.some(
          (e) => e.path === childLink.id && e.message.includes('diretamente sob um item de topo'),
        ),
      ).toBe(true);
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
      expect(h.createPullRequest).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });
});

describe('follow-up W1 — semântica de coluna oculta (documentada em arquitetura-cms § Estrutura)', () => {
  it('coluna com isVisible=false oculta também os links dela, sem reprovar o publish', async () => {
    const h = setupApp();
    try {
      const footerId = await h.menuId(FOOTER_MENU_CODE);
      const hiddenColumn = await h.createItem({
        menuId: footerId,
        itemKind: 'group',
        label: 'Coluna oculta',
        position: 9,
        isVisible: false,
      });
      const hiddenChild = await h.createItem({
        menuId: footerId,
        itemKind: 'link',
        label: 'Link sob coluna oculta',
        href: '/textos/',
        parentId: hiddenColumn.id,
        position: 9,
      });

      const published = await h.publishFooter();
      expect(published.status).toBe(200);
      expect(published.fileContent).not.toContain('Coluna oculta');
      expect(published.fileContent).not.toContain(hiddenChild.label);
      expect(h.commitAndPushBranch).toHaveBeenCalledOnce();
    } finally {
      h.close();
    }
  });
});
