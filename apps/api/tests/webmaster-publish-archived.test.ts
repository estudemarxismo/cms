import { describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { faqGroups, faqItems, publishRequests } from '../src/db/schema.js';
import type { GitHubPublisherClient } from '../src/git/github-app.js';
import type { SiteRepoService } from '../src/git/site-repo.js';
import {
  findArchivedParentViolations,
  selectPublishableStructureRows,
} from '../src/services/structure-publication.js';

const WEBMASTER = 'webmaster@estudemarxismo.test';
const COMMIT_SHA = 'd'.repeat(64);
/** Trecho comum das três mensagens de hierarquia inválida (W4). */
const ARCHIVED_PARENT_HINT = 'está sob o';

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
    branchName: 'editorial/structural',
  });
  const createPullRequest = vi.fn().mockResolvedValue({
    number: 40,
    url: 'https://github.com/estudemarxismo/site/pull/40',
    state: 'open',
  });

  const siteRepo = { baseBranch: 'main', commitAndPushBranch } as unknown as SiteRepoService;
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

interface NavItemDto {
  id: string;
  menuId: string;
  parentId: string | null;
  itemKind: string;
  label: string;
  href: string | null;
  workflowStatus: string;
}

interface FaqGroupDto {
  id: string;
  slug: string;
  title: string;
  workflowStatus: string;
}

interface FaqItemDto {
  id: string;
  groupId: string;
  question: string;
  workflowStatus: string;
}

/** Lê os itens de navegação de um menu (inclui os não deletados de qualquer status). */
async function navItemsOf(h: Harness, menuId: string): Promise<NavItemDto[]> {
  const res = await h.req(WEBMASTER, `/api/webmaster/navigation/items?menuId=${menuId}`);
  return ((await res.json()) as { items: NavItemDto[] }).items;
}

/** Descobre o id do menu pelo `code` canônico. */
async function menuIdOf(h: Harness, code: string): Promise<string> {
  const res = await h.req(WEBMASTER, '/api/webmaster/navigation/menus');
  const menus = ((await res.json()) as { menus: { id: string; code: string }[] }).menus;
  return menus.find((menu) => menu.code === code)!.id;
}

/** Cria um item de navegação no menu informado e devolve o id. */
async function createNavItem(
  h: Harness,
  menuId: string,
  body: Record<string, unknown>,
): Promise<string> {
  const res = await h.req(WEBMASTER, '/api/webmaster/navigation/items', {
    method: 'POST',
    body: { menuId, ...body },
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { item: { id: string } }).item.id;
}

/** Semeia um cabeçalho válido (2 links + 1 submenu + CTA) e devolve os ids. */
async function seedHeader(
  h: Harness,
): Promise<{ inicioId: string; groupId: string; autoresId: string; ctaId: string }> {
  const menuId = await menuIdOf(h, 'header_main');
  const inicioId = await createNavItem(h, menuId, {
    itemKind: 'link',
    label: 'Início',
    href: '/',
    position: 0,
  });
  const groupId = await createNavItem(h, menuId, {
    itemKind: 'group',
    label: 'Conteúdos',
    href: '/textos/',
    position: 1,
  });
  const autoresId = await createNavItem(h, menuId, {
    itemKind: 'link',
    label: 'Autores',
    href: '/textos/autores/',
    parentId: groupId,
    position: 0,
  });
  const ctaId = await createNavItem(h, menuId, {
    itemKind: 'cta',
    label: 'Por onde começar?',
    href: '/trilhas/#diagnostico',
    position: 2,
  });
  return { inicioId, groupId, autoresId, ctaId };
}

/** Arquiva uma linha estrutural pela rota de status (webmaster). */
async function archiveRow(h: Harness, path: string): Promise<void> {
  const res = await h.req(WEBMASTER, path, { method: 'POST', body: { status: 'archived' } });
  expect(res.status).toBe(200);
}

/** Lê os grupos do FAQ (inclui arquivados). */
async function faqGroupsOf(h: Harness): Promise<FaqGroupDto[]> {
  const res = await h.req(WEBMASTER, '/api/webmaster/faq/groups');
  return ((await res.json()) as { groups: FaqGroupDto[] }).groups;
}

/** Lê as perguntas do FAQ (inclui arquivadas). */
async function faqItemsOf(h: Harness): Promise<FaqItemDto[]> {
  const res = await h.req(WEBMASTER, '/api/webmaster/faq/items');
  return ((await res.json()) as { items: FaqItemDto[] }).items;
}

describe('W4 — política de publicação estrutural (módulo puro)', () => {
  it('descarta linhas arquivadas e mantém as demais', () => {
    const rows = [
      { id: 'a', workflowStatus: 'draft' },
      { id: 'b', workflowStatus: 'archived' },
      { id: 'c', workflowStatus: 'pr_open' },
      { id: 'd', workflowStatus: 'published' },
    ];
    expect(selectPublishableStructureRows(rows).map((row) => row.id)).toEqual(['a', 'c', 'd']);
  });

  it('acusa filho ativo de pai arquivado — e ignora os casos válidos', () => {
    const rows = [
      { id: 'menu', parentId: null, label: 'Conteúdos', workflowStatus: 'archived' },
      { id: 'filho', parentId: 'menu', label: 'Autores', workflowStatus: 'draft' },
      { id: 'arquivado', parentId: 'menu', label: 'Antigo', workflowStatus: 'archived' },
      { id: 'raiz', parentId: null, label: 'Início', workflowStatus: 'draft' },
      { id: 'ok', parentId: 'raiz', label: 'Sobre', workflowStatus: 'draft' },
    ];

    const violations = findArchivedParentViolations(rows, { parent: 'item' });
    expect(violations).toHaveLength(1);
    expect(violations[0].message).toContain(ARCHIVED_PARENT_HINT);
    expect(violations[0].message).toContain('"Autores"');
    expect(violations[0].message).toContain('"Conteúdos"');
  });
});

describe('W4 — navegação: item arquivado não é publicado', () => {
  it('mantém o item arquivado fora do navigation.ts e com o status archived', async () => {
    const h = setupApp();
    try {
      const { inicioId, groupId, autoresId, ctaId } = await seedHeader(h);
      const menuId = await menuIdOf(h, 'header_main');
      const arquivadoId = await createNavItem(h, menuId, {
        itemKind: 'link',
        label: 'Fora do acervo',
        href: '/sobre/',
        position: 9,
      });
      await archiveRow(h, `/api/webmaster/navigation/items/${arquivadoId}/status`);

      const res = await h.req(WEBMASTER, '/api/webmaster/navigation/publish', {
        method: 'POST',
        body: { menuCode: 'header_main' },
      });
      expect(res.status).toBe(200);

      const call = h.commitAndPushBranch.mock.calls[0][0] as { fileContent: string };
      expect(call.fileContent).toContain("label: 'Início'");
      expect(call.fileContent).not.toContain('Fora do acervo');
      expect(call.fileContent).not.toContain('/sobre/');

      const items = await navItemsOf(h, menuId);
      expect(items.find((item) => item.id === arquivadoId)!.workflowStatus).toBe('archived');
      for (const id of [inicioId, groupId, autoresId, ctaId]) {
        expect(items.find((item) => item.id === id)!.workflowStatus).toBe('pr_open');
      }
    } finally {
      h.close();
    }
  });

  it('recusa publicar hierarquia com filho ativo de item arquivado (400, sem tocar no Git)', async () => {
    const h = setupApp();
    try {
      const { groupId, autoresId, inicioId } = await seedHeader(h);
      await archiveRow(h, `/api/webmaster/navigation/items/${groupId}/status`);

      const res = await h.req(WEBMASTER, '/api/webmaster/navigation/publish', {
        method: 'POST',
        body: { menuCode: 'header_main' },
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string; errors: { message: string }[] };
      expect(body.error).toBe('NAVIGATION_VALIDATION_ERROR');
      const hint = body.errors.find((error) => error.message.includes(ARCHIVED_PARENT_HINT));
      expect(hint?.message).toContain('"Autores"');
      expect(hint?.message).toContain('"Conteúdos"');
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();
      expect(h.createPullRequest).not.toHaveBeenCalled();

      const menuId = await menuIdOf(h, 'header_main');
      const items = await navItemsOf(h, menuId);
      expect(items.find((item) => item.id === groupId)!.workflowStatus).toBe('archived');
      expect(items.find((item) => item.id === autoresId)!.workflowStatus).toBe('draft');
      expect(items.find((item) => item.id === inicioId)!.workflowStatus).toBe('draft');
    } finally {
      h.close();
    }
  });
});

describe('W4 — rodapé: item arquivado não é publicado', () => {
  it('mantém o link arquivado fora do footer.ts e com o status archived', async () => {
    const h = setupApp();
    try {
      const menuId = await menuIdOf(h, 'footer_columns');
      const items = await navItemsOf(h, menuId);
      const rss = items.find((item) => item.href === '/rss.xml')!;
      await archiveRow(h, `/api/webmaster/navigation/items/${rss.id}/status`);

      const res = await h.req(WEBMASTER, '/api/webmaster/footer/publish', {
        method: 'POST',
        body: {},
      });
      expect(res.status).toBe(200);

      const call = h.commitAndPushBranch.mock.calls[0][0] as { fileContent: string };
      expect(call.fileContent).toContain("title: 'Estudar',");
      expect(call.fileContent).not.toContain('/rss.xml');

      const after = await navItemsOf(h, menuId);
      expect(after.find((item) => item.id === rss.id)!.workflowStatus).toBe('archived');
      expect(
        after.filter((item) => item.id !== rss.id).every((item) => item.workflowStatus === 'pr_open'),
      ).toBe(true);

      const prs = await h.db
        .select()
        .from(publishRequests)
        .where(eq(publishRequests.scope, 'footer'))
        .all();
      expect(prs).toHaveLength(1);
    } finally {
      h.close();
    }
  });

  it('recusa publicar coluna arquivada com links ativos (400, sem tocar no Git)', async () => {
    const h = setupApp();
    try {
      const menuId = await menuIdOf(h, 'footer_columns');
      const items = await navItemsOf(h, menuId);
      const projeto = items.find((item) => item.label === 'Projeto')!;
      await archiveRow(h, `/api/webmaster/navigation/items/${projeto.id}/status`);

      const res = await h.req(WEBMASTER, '/api/webmaster/footer/publish', {
        method: 'POST',
        body: {},
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string; errors: { message: string }[] };
      expect(body.error).toBe('FOOTER_VALIDATION_ERROR');
      const hint = body.errors.find((error) => error.message.includes(ARCHIVED_PARENT_HINT));
      expect(hint?.message).toContain('"Projeto"');
      expect(hint?.message).toContain('"Sobre"');
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();

      const after = await navItemsOf(h, menuId);
      expect(after.find((item) => item.id === projeto.id)!.workflowStatus).toBe('archived');
      expect(
        after.filter((item) => item.parentId === projeto.id).every((i) => i.workflowStatus === 'draft'),
      ).toBe(true);
    } finally {
      h.close();
    }
  });
});

describe('W4 — FAQ: grupo/pergunta arquivados não são publicados', () => {
  it('mantém grupo e perguntas arquivadas fora do faq.ts, com o status archived', async () => {
    const h = setupApp();
    try {
      const groups = await faqGroupsOf(h);
      const mitos = groups.find((group) => group.slug === 'mitos')!;
      const items = await faqItemsOf(h);
      const mitosItems = items.filter((item) => item.groupId === mitos.id);
      expect(mitosItems.length).toBeGreaterThan(0);
      for (const item of mitosItems) {
        await archiveRow(h, `/api/webmaster/faq/items/${item.id}/status`);
      }
      await archiveRow(h, `/api/webmaster/faq/groups/${mitos.id}/status`);

      const res = await h.req(WEBMASTER, '/api/webmaster/faq/publish', {
        method: 'POST',
        body: {},
      });
      expect(res.status).toBe(200);

      const call = h.commitAndPushBranch.mock.calls[0][0] as { fileContent: string };
      expect(call.fileContent).toContain("id: 'comecar',");
      expect(call.fileContent).not.toContain("id: 'mitos',");
      expect(call.fileContent).not.toContain('Esclarecendo equívocos comuns sobre o marxismo');

      const afterGroups = await h.db.select().from(faqGroups).all();
      expect(afterGroups.find((group) => group.id === mitos.id)!.workflowStatus).toBe('archived');
      expect(
        afterGroups.filter((group) => group.id !== mitos.id).every((g) => g.workflowStatus === 'pr_open'),
      ).toBe(true);

      const afterItems = await h.db.select().from(faqItems).all();
      for (const item of mitosItems) {
        expect(afterItems.find((row) => row.id === item.id)!.workflowStatus).toBe('archived');
      }
      expect(
        afterItems
          .filter((row) => row.groupId !== mitos.id)
          .every((row) => row.workflowStatus === 'pr_open'),
      ).toBe(true);
    } finally {
      h.close();
    }
  });

  it('recusa publicar grupo arquivado com pergunta ativa (400, sem tocar no Git)', async () => {
    const h = setupApp();
    try {
      const groups = await faqGroupsOf(h);
      const mitos = groups.find((group) => group.slug === 'mitos')!;
      await archiveRow(h, `/api/webmaster/faq/groups/${mitos.id}/status`);

      const res = await h.req(WEBMASTER, '/api/webmaster/faq/publish', {
        method: 'POST',
        body: {},
      });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: string; errors: { message: string }[] };
      expect(body.error).toBe('FAQ_VALIDATION_ERROR');
      const hint = body.errors.find((error) => error.message.includes(ARCHIVED_PARENT_HINT));
      expect(hint?.message).toContain('"Esclarecendo equívocos comuns sobre o marxismo"');
      expect(hint?.message).toContain('determinismo econômico');
      expect(h.commitAndPushBranch).not.toHaveBeenCalled();

      const afterItems = await h.db
        .select()
        .from(faqItems)
        .where(eq(faqItems.groupId, mitos.id))
        .all();
      expect(afterItems.every((row) => row.workflowStatus === 'draft')).toBe(true);
      const afterGroups = await h.db.select().from(faqGroups).all();
      expect(
        afterGroups.every((row) => row.workflowStatus === (row.id === mitos.id ? 'archived' : 'draft')),
      ).toBe(true);
    } finally {
      h.close();
    }
  });
});
