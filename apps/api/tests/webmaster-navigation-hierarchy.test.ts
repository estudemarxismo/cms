import { describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { navigationItems } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import type { SiteRepoService } from '../src/git/site-repo.js';

const WEBMASTER = 'webmaster@estudemarxismo.test';
const COMMIT_SHA = 'b'.repeat(64);
const HEADER_MENU_CODE = 'header_main';

/** Subconjunto do item de navegação devolvido pela API usado nas asserções. */
interface ItemDto {
  id: string;
  menuId: string;
  parentId: string | null;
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
  req: (asEmail: string | null, path: string, init?: RequestInit) => Promise<Response>;
  menuId: (code: string) => Promise<string>;
  createItem: (body: Record<string, unknown>) => Promise<ItemDto>;
  patchItem: (id: string, body: Record<string, unknown>) => Promise<Response>;
  itemById: (id: string) => Promise<ItemDto | undefined>;
  publishHeader: () => Promise<{ status: number; body: unknown; fileContent: string }>;
}

/** Sobe o app com o motor Git/GitHub mockado (mesmo harness do publish da #12). */
function setupApp(): Harness {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });

  const commitAndPushBranch = vi.fn().mockResolvedValue({
    commitSha: COMMIT_SHA,
    branchName: `editorial/navigation-${HEADER_MENU_CODE}`,
  });
  const createPullRequest = vi.fn().mockResolvedValue({
    number: 21,
    url: 'https://github.com/estudemarxismo/site/pull/21',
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

  async function createItem(body: Record<string, unknown>): Promise<ItemDto> {
    const res = await req(WEBMASTER, '/api/webmaster/navigation/items', { method: 'POST', body });
    expect(res.status, JSON.stringify(await res.clone().json())).toBe(201);
    return ((await res.json()) as { item: ItemDto }).item;
  }

  function patchItem(id: string, body: Record<string, unknown>): Promise<Response> {
    return req(WEBMASTER, `/api/webmaster/navigation/items/${id}`, { method: 'PATCH', body });
  }

  async function itemById(id: string): Promise<ItemDto | undefined> {
    const res = await req(WEBMASTER, '/api/webmaster/navigation/items');
    const items = ((await res.json()) as { items: ItemDto[] }).items;
    return items.find((item) => item.id === id);
  }

  async function publishHeader(): Promise<{
    status: number;
    body: unknown;
    fileContent: string;
  }> {
    const res = await req(WEBMASTER, '/api/webmaster/navigation/publish', {
      method: 'POST',
      body: { menuCode: HEADER_MENU_CODE },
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
    req,
    menuId,
    createItem,
    patchItem,
    itemById,
    publishHeader,
  };
}

/** Semeia um cabeçalho válido o bastante para publicar (1 item + CTA). */
async function seedPublishableHeader(h: Harness): Promise<ItemDto> {
  const headerId = await h.menuId(HEADER_MENU_CODE);
  await h.createItem({ menuId: headerId, itemKind: 'link', label: 'Início', href: '/', position: 0 });
  const alfa = await h.createItem({
    menuId: headerId,
    itemKind: 'link',
    label: 'Alfa',
    href: '/textos/',
    position: 1,
  });
  await h.createItem({
    menuId: headerId,
    itemKind: 'cta',
    label: 'Comece aqui',
    href: '/trilhas/#diagnostico',
    position: 2,
  });
  return alfa;
}

/** Cria um segundo menu (`header_extra`) — destino do pai cross-menu dos testes. */
async function createExtraMenu(h: Harness): Promise<string> {
  const res = await h.req(WEBMASTER, '/api/webmaster/navigation/menus', {
    method: 'POST',
    body: { code: 'header_extra', title: 'Menu extra' },
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { menu: { id: string } }).menu.id;
}

describe('review W1 — PATCH /navigation/items/:id valida parentId', () => {
  it('recusa pai de outro menu (404) e mantém o item no topo do navigation.ts', async () => {
    const h = setupApp();
    try {
      const alfa = await seedPublishableHeader(h);
      const extraMenuId = await createExtraMenu(h);
      const parentElsewhere = await h.createItem({
        menuId: extraMenuId,
        itemKind: 'group',
        label: 'Grupo de outro menu',
        href: '/textos/',
      });

      const res = await h.patchItem(alfa.id, { parentId: parentElsewhere.id });
      expect(res.status).toBe(404);
      expect((await res.json()) as Record<string, unknown>).toMatchObject({
        error: 'NAVIGATION_ITEM_NOT_FOUND',
      });

      expect((await h.itemById(alfa.id))?.parentId).toBeNull();

      const published = await h.publishHeader();
      expect(published.status).toBe(200);
      expect(published.fileContent).toContain("  { label: 'Alfa', href: '/textos/' },");
    } finally {
      h.close();
    }
  });

  it('recusa auto-pai (400 VALIDATION_ERROR) e o item não desaparece do navigation.ts', async () => {
    const h = setupApp();
    try {
      const alfa = await seedPublishableHeader(h);

      const res = await h.patchItem(alfa.id, { parentId: alfa.id });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string; issues?: Record<string, string[]> };
      expect(body.error).toBe('VALIDATION_ERROR');
      expect(body.issues?.parentId?.length).toBe(1);

      expect((await h.itemById(alfa.id))?.parentId).toBeNull();

      const published = await h.publishHeader();
      expect(published.status).toBe(200);
      expect(published.fileContent).toContain("  { label: 'Alfa', href: '/textos/' },");
    } finally {
      h.close();
    }
  });

  it('recusa ciclo via descendente (A recebe o filho B como pai) e pai inexistente/excluído', async () => {
    const h = setupApp();
    try {
      const headerId = await h.menuId(HEADER_MENU_CODE);
      const grupo = await h.createItem({
        menuId: headerId,
        itemKind: 'group',
        label: 'Conteúdos',
        href: '/textos/',
        position: 0,
      });
      const filho = await h.createItem({
        menuId: headerId,
        itemKind: 'link',
        label: 'Autores',
        href: '/textos/autores/',
        parentId: grupo.id,
        position: 0,
      });

      const cycle = await h.patchItem(grupo.id, { parentId: filho.id });
      expect(cycle.status).toBe(400);
      expect((await cycle.json()) as Record<string, unknown>).toMatchObject({
        error: 'VALIDATION_ERROR',
      });
      expect((await h.itemById(grupo.id))?.parentId).toBeNull();

      const ghost = await h.patchItem(filho.id, { parentId: 'nao-existe' });
      expect(ghost.status).toBe(404);

      const toDelete = await h.createItem({
        menuId: headerId,
        itemKind: 'group',
        label: 'Grupo removido',
        href: '/textos/',
      });
      expect(
        (
          await h.req(WEBMASTER, `/api/webmaster/navigation/items/${toDelete.id}`, {
            method: 'DELETE',
          })
        ).status,
      ).toBe(200);
      const deleted = await h.patchItem(filho.id, { parentId: toDelete.id });
      expect(deleted.status).toBe(404);
      expect((await deleted.json()) as Record<string, unknown>).toMatchObject({
        error: 'NAVIGATION_ITEM_NOT_FOUND',
      });
      expect((await h.itemById(filho.id))?.parentId).toBe(grupo.id);
    } finally {
      h.close();
    }
  });

  it('aceita pai do mesmo menu e desanexa com parentId null', async () => {
    const h = setupApp();
    try {
      const headerId = await h.menuId(HEADER_MENU_CODE);
      const grupo = await h.createItem({
        menuId: headerId,
        itemKind: 'group',
        label: 'Conteúdos',
        href: '/textos/',
      });
      const alfa = await h.createItem({
        menuId: headerId,
        itemKind: 'link',
        label: 'Alfa',
        href: '/textos/',
      });

      const attach = await h.patchItem(alfa.id, { parentId: grupo.id });
      expect(attach.status).toBe(200);
      expect(((await attach.json()) as { item: ItemDto }).item.parentId).toBe(grupo.id);

      const detach = await h.patchItem(alfa.id, { parentId: null });
      expect(detach.status).toBe(200);
      expect(((await detach.json()) as { item: ItemDto }).item.parentId).toBeNull();
    } finally {
      h.close();
    }
  });
});

describe('review W1 — publish recusa hierarquia corrompida (defesa em profundidade)', () => {
  it('pai fora do menu e auto-pai gravados direto no banco viram 400 sem tocar no Git', async () => {
    const h = setupApp();
    try {
      const alfa = await seedPublishableHeader(h);

      // Simula linha legada: pai real de OUTRO menu, estado que o PATCH antigo aceitava.
      const extraMenuId = await createExtraMenu(h);
      const parentElsewhere = await h.createItem({
        menuId: extraMenuId,
        itemKind: 'group',
        label: 'Grupo de outro menu',
        href: '/textos/',
      });
      await h.db
        .update(navigationItems)
        .set({ parentId: parentElsewhere.id })
        .where(eq(navigationItems.id, alfa.id))
        .run();
      const dangling = await h.publishHeader();
      expect(dangling.status).toBe(400);
      const danglingBody = dangling.body as {
        error: string;
        errors: { path: string; message: string }[];
      };
      expect(danglingBody.error).toBe('NAVIGATION_VALIDATION_ERROR');
      expect(
        danglingBody.errors.some(
          (e) => e.path === alfa.id && e.message.includes('não pertence a este menu'),
        ),
      ).toBe(true);
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();

      await h.db
        .update(navigationItems)
        .set({ parentId: alfa.id })
        .where(eq(navigationItems.id, alfa.id))
        .run();
      const selfParent = await h.publishHeader();
      expect(selfParent.status).toBe(400);
      const selfBody = selfParent.body as { error: string; errors: { message: string }[] };
      expect(selfBody.error).toBe('NAVIGATION_VALIDATION_ERROR');
      expect(selfBody.errors.some((e) => e.message.includes('ciclo de hierarquia'))).toBe(true);
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
    } finally {
      h.close();
    }
  });
});

describe('review W1 — charset de navigation_menus.code (branch editorial/navigation-<code>)', () => {
  it('rejeita códigos com espaço, maiúscula, barra ou hífen inicial', async () => {
    const h = setupApp();
    try {
      for (const code of ['Meu Menu', 'Header', 'header/../x', '-header']) {
        const res = await h.req(WEBMASTER, '/api/webmaster/navigation/menus', {
          method: 'POST',
          body: { code, title: `Menu ${code}` },
        });
        expect(res.status, `código ${code}`).toBe(400);
        const body = (await res.json()) as { error: string; issues?: Record<string, string[]> };
        expect(body.error).toBe('VALIDATION_ERROR');
        expect(body.issues?.code?.length, `issues.code de ${code}`).toBe(1);
      }
    } finally {
      h.close();
    }
  });

  it('rejeita PATCH de menu para um código inválido', async () => {
    const h = setupApp();
    try {
      const headerId = await h.menuId(HEADER_MENU_CODE);
      const res = await h.req(WEBMASTER, `/api/webmaster/navigation/menus/${headerId}`, {
        method: 'PATCH',
        body: { code: 'header main' },
      });
      expect(res.status).toBe(400);
      expect((await res.json()) as Record<string, unknown>).toMatchObject({
        error: 'VALIDATION_ERROR',
      });
      expect(await h.menuId(HEADER_MENU_CODE)).toBe(headerId);
    } finally {
      h.close();
    }
  });
});
