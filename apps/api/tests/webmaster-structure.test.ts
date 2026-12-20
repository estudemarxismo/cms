import { describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { migration0010StructureWorkflowStatus } from '../src/db/migrations/0010_structure_workflow_status.js';
import { auditLogs, siteSettings } from '../src/db/schema.js';
import {
  structureAuditAction,
  validateSiteSettingValue,
} from '../src/services/structure-workflow.js';

const WEBMASTER = 'webmaster@estudemarxismo.test';
const ESCRITOR = 'escritor@estudemarxismo.test';
const REVISOR = 'revisor@estudemarxismo.test';

interface Harness {
  db: ReturnType<typeof createDatabase>['db'];
  close: () => void;
  req: (
    asEmail: string | null,
    path: string,
    init?: { method?: string; body?: unknown },
  ) => Promise<Response>;
  seedUser: (email: string, role: 'escritor' | 'revisor') => Promise<void>;
}

function setupApp(): Harness {
  const { db, close } = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Webmaster',
  });
  const app = createApp({
    db,
    nodeEnv: 'production',
    verifier: async (token) => ({ email: token.toLowerCase(), sub: `sub-${token.toLowerCase()}` }),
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

  async function seedUser(email: string, role: 'escritor' | 'revisor'): Promise<void> {
    const res = await req(WEBMASTER, '/api/users', {
      method: 'POST',
      body: { email, name: `${role} de teste`, role },
    });
    expect(res.status).toBe(201);
  }

  return { db, close, req, seedUser };
}

async function createMenu(h: Harness, code = 'header'): Promise<string> {
  const res = await h.req(WEBMASTER, '/api/webmaster/navigation/menus', {
    method: 'POST',
    body: { code, title: `Menu ${code}` },
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { menu: { id: string } }).menu.id;
}

async function createFaqGroup(h: Harness, slug = 'estudantes'): Promise<string> {
  const res = await h.req(WEBMASTER, '/api/webmaster/faq/groups', {
    method: 'POST',
    body: { slug, eyebrow: 'Dúvidas', title: 'Perguntas de estudantes' },
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { group: { id: string } }).group.id;
}

describe('Issue #51 — migração 0010 (workflow_status por linha, ADR-0012)', () => {
  it('aplica a 0010 e adiciona workflow_status default "draft" às 4 tabelas', () => {
    const { sqlite, close } = createDatabase(':memory:');
    try {
      for (const table of ['navigation_items', 'faq_groups', 'faq_items', 'site_settings']) {
        const cols = sqlite
          .prepare(`PRAGMA table_info(${table})`)
          .all() as { name: string; dflt_value: string | null }[];
        const wf = cols.find((c) => c.name === 'workflow_status');
        expect(wf, `${table}.workflow_status`).toBeDefined();
        expect(wf?.dflt_value).toContain('draft');
      }
    } finally {
      close();
    }
  });

  it('remove faq_items.is_published (fonte duplicada de verdade — ADR-0012 §2.1.6)', () => {
    const { sqlite, close } = createDatabase(':memory:');
    try {
      const cols = sqlite.prepare('PRAGMA table_info(faq_items)').all() as { name: string }[];
      expect(cols.some((c) => c.name === 'is_published')).toBe(false);
      expect(cols.some((c) => c.name === 'workflow_status')).toBe(true);
    } finally {
      close();
    }
  });

  it('a migração 0010 é idempotente (reexecução direta não lança)', () => {
    const { sqlite, close } = createDatabase(':memory:');
    try {
      expect(() => migration0010StructureWorkflowStatus.up(sqlite)).not.toThrow();
      const cols = sqlite.prepare('PRAGMA table_info(faq_items)').all() as { name: string }[];
      expect(cols.filter((c) => c.name === 'workflow_status')).toHaveLength(1);
      expect(cols.some((c) => c.name === 'is_published')).toBe(false);
    } finally {
      close();
    }
  });
});

describe('Issue #51 — RBAC (leitura autenticada, escrita webmaster-only)', () => {
  it('GET de leitura: webmaster/escritor 200; anônimo 401', async () => {
    const h = setupApp();
    try {
      await h.seedUser(ESCRITOR, 'escritor');
      expect((await h.req(WEBMASTER, '/api/webmaster/navigation/menus')).status).toBe(200);
      expect((await h.req(ESCRITOR, '/api/webmaster/navigation/menus')).status).toBe(200);
      expect((await h.req(null, '/api/webmaster/navigation/menus')).status).toBe(401);
    } finally {
      h.close();
    }
  });

  it('escrita: escritor/revisor 403; webmaster 201; anônimo 401', async () => {
    const h = setupApp();
    try {
      await h.seedUser(ESCRITOR, 'escritor');
      await h.seedUser(REVISOR, 'revisor');
      const body = { code: 'footer', title: 'Rodapé' };
      expect(
        (await h.req(ESCRITOR, '/api/webmaster/navigation/menus', { method: 'POST', body })).status,
      ).toBe(403);
      expect(
        (await h.req(REVISOR, '/api/webmaster/navigation/menus', { method: 'POST', body })).status,
      ).toBe(403);
      expect(
        (await h.req(null, '/api/webmaster/navigation/menus', { method: 'POST', body })).status,
      ).toBe(401);
      expect(
        (await h.req(WEBMASTER, '/api/webmaster/navigation/menus', { method: 'POST', body })).status,
      ).toBe(201);
    } finally {
      h.close();
    }
  });
});

describe('Issue #51 — navegação (menus + itens)', () => {
  it('CRUD de menu: cria, conflito de código, atualiza, exclui', async () => {
    const h = setupApp();
    try {
      const menuId = await createMenu(h, 'header');

      const dup = await h.req(WEBMASTER, '/api/webmaster/navigation/menus', {
        method: 'POST',
        body: { code: 'header', title: 'Outro' },
      });
      expect(dup.status).toBe(409);
      expect(((await dup.json()) as { error: string }).error).toBe(
        'NAVIGATION_MENU_ALREADY_EXISTS',
      );

      const patch = await h.req(WEBMASTER, `/api/webmaster/navigation/menus/${menuId}`, {
        method: 'PATCH',
        body: { title: 'Cabeçalho do site' },
      });
      expect(patch.status).toBe(200);
      expect(((await patch.json()) as { menu: { title: string } }).menu.title).toBe(
        'Cabeçalho do site',
      );

      const del = await h.req(WEBMASTER, `/api/webmaster/navigation/menus/${menuId}`, {
        method: 'DELETE',
      });
      expect(del.status).toBe(200);
      const list = await h.req(WEBMASTER, '/api/webmaster/navigation/menus');
      const menus = ((await list.json()) as { menus: { id: string }[] }).menus;
      // A base de teste traz menus semeados (header_main etc.); o criado aqui deve sumir.
      expect(menus.some((m) => m.id === menuId)).toBe(false);
    } finally {
      h.close();
    }
  });

  it('cria item (nasce draft), valida XOR de destino e menu inexistente', async () => {
    const h = setupApp();
    try {
      const menuId = await createMenu(h);

      const ok = await h.req(WEBMASTER, '/api/webmaster/navigation/items', {
        method: 'POST',
        body: { menuId, itemKind: 'link', label: 'Início', href: '/' },
      });
      expect(ok.status).toBe(201);
      expect(((await ok.json()) as { item: { workflowStatus: string } }).item.workflowStatus).toBe(
        'draft',
      );

      const xor = await h.req(WEBMASTER, '/api/webmaster/navigation/items', {
        method: 'POST',
        body: {
          menuId,
          itemKind: 'link',
          label: 'X',
          targetPageId: 'p1',
          targetContentItemId: 'c1',
        },
      });
      expect(xor.status).toBe(400);
      expect(((await xor.json()) as { error: string }).error).toBe('VALIDATION_ERROR');

      const missingMenu = await h.req(WEBMASTER, '/api/webmaster/navigation/items', {
        method: 'POST',
        body: { menuId: 'nao-existe', itemKind: 'link', label: 'X' },
      });
      expect(missingMenu.status).toBe(404);
    } finally {
      h.close();
    }
  });

  it('bloqueia exclusão de menu com itens ativos e de item com filhos', async () => {
    const h = setupApp();
    try {
      const menuId = await createMenu(h);
      const parentRes = await h.req(WEBMASTER, '/api/webmaster/navigation/items', {
        method: 'POST',
        body: { menuId, itemKind: 'group', label: 'Grupo' },
      });
      const parentId = ((await parentRes.json()) as { item: { id: string } }).item.id;
      await h.req(WEBMASTER, '/api/webmaster/navigation/items', {
        method: 'POST',
        body: { menuId, parentId, itemKind: 'link', label: 'Filho', href: '/x' },
      });

      const menuDel = await h.req(WEBMASTER, `/api/webmaster/navigation/menus/${menuId}`, {
        method: 'DELETE',
      });
      expect(menuDel.status).toBe(409);
      expect(((await menuDel.json()) as { error: string }).error).toBe('NAVIGATION_MENU_IN_USE');

      const itemDel = await h.req(WEBMASTER, `/api/webmaster/navigation/items/${parentId}`, {
        method: 'DELETE',
      });
      expect(itemDel.status).toBe(409);
      expect(((await itemDel.json()) as { error: string }).error).toBe(
        'NAVIGATION_ITEM_HAS_CHILDREN',
      );
    } finally {
      h.close();
    }
  });

  it('workflow: draft→in_review→changes_requested→in_review→archived→draft; audit por transição', async () => {
    const h = setupApp();
    try {
      const menuId = await createMenu(h);
      const created = await h.req(WEBMASTER, '/api/webmaster/navigation/items', {
        method: 'POST',
        body: { menuId, itemKind: 'link', label: 'Início', href: '/' },
      });
      const id = ((await created.json()) as { item: { id: string } }).item.id;

      const step = async (status: string, expected = 200): Promise<Response> => {
        const res = await h.req(WEBMASTER, `/api/webmaster/navigation/items/${id}/status`, {
          method: 'POST',
          body: { status },
        });
        expect(res.status, `transição para ${status}`).toBe(expected);
        return res;
      };

      expect(
        ((await (await step('in_review')).json()) as { item: { workflowStatus: string } }).item
          .workflowStatus,
      ).toBe('in_review');
      await step('changes_requested');
      await step('in_review');
      await step('archived');
      await step('draft');

      // Estados reservados ao publish/PR (#12–#14) ficam bloqueados nesta fase.
      await step('in_review');
      const reserved = await step('published', 403);
      expect(((await reserved.json()) as { error: string }).error).toBe('FORBIDDEN_TRANSITION');
      await step('pr_open', 403);

      // Valor inválido → 400; transição repetida → 403.
      const bogus = await h.req(WEBMASTER, `/api/webmaster/navigation/items/${id}/status`, {
        method: 'POST',
        body: { status: 'inexistente' },
      });
      expect(bogus.status).toBe(400);

      const logs = await h.db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.action, structureAuditAction('navigation_item', 'workflow_status_changed')))
        .all();
      // 6 transições permitidas (in_review×3, changes_requested, archived, draft) + in_review.
      expect(logs.length).toBe(6);
      const last = JSON.parse(logs[0].metadataJson) as { fromStatus: string; toStatus: string };
      expect(last.toStatus).toBeDefined();
    } finally {
      h.close();
    }
  });
});

describe('Issue #51 — FAQ (grupos + perguntas)', () => {
  it('CRUD de grupo: cria, conflito de slug, exclui só sem itens', async () => {
    const h = setupApp();
    try {
      const groupId = await createFaqGroup(h, 'estudantes');

      const dup = await h.req(WEBMASTER, '/api/webmaster/faq/groups', {
        method: 'POST',
        body: { slug: 'estudantes', eyebrow: 'x', title: 'y' },
      });
      expect(dup.status).toBe(409);
      expect(((await dup.json()) as { error: string }).error).toBe('FAQ_GROUP_ALREADY_EXISTS');

      await h.req(WEBMASTER, '/api/webmaster/faq/items', {
        method: 'POST',
        body: { groupId, question: 'O que é?', answer: 'Materialismo histórico.' },
      });
      const inUse = await h.req(WEBMASTER, `/api/webmaster/faq/groups/${groupId}`, {
        method: 'DELETE',
      });
      expect(inUse.status).toBe(409);
      expect(((await inUse.json()) as { error: string }).error).toBe('FAQ_GROUP_IN_USE');
    } finally {
      h.close();
    }
  });

  it('cria pergunta (sem is_published), valida grupo e faz workflow', async () => {
    const h = setupApp();
    try {
      const groupId = await createFaqGroup(h);
      const created = await h.req(WEBMASTER, '/api/webmaster/faq/items', {
        method: 'POST',
        body: { groupId, question: 'Como participar?', answer: 'Inscreva-se.' },
      });
      expect(created.status).toBe(201);
      const item = (await created.json()) as { item: Record<string, unknown> };
      expect(item.item.workflowStatus).toBe('draft');
      expect(item.item).not.toHaveProperty('isPublished');
      const id = item.item.id as string;

      const missing = await h.req(WEBMASTER, '/api/webmaster/faq/items', {
        method: 'POST',
        body: { groupId: 'nao-existe', question: 'x', answer: 'y' },
      });
      expect(missing.status).toBe(404);

      const st = await h.req(WEBMASTER, `/api/webmaster/faq/items/${id}/status`, {
        method: 'POST',
        body: { status: 'in_review' },
      });
      expect(st.status).toBe(200);
      expect(((await st.json()) as { item: { workflowStatus: string } }).item.workflowStatus).toBe(
        'in_review',
      );

      const logs = await h.db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.action, structureAuditAction('faq_item', 'created')))
        .all();
      expect(logs).toHaveLength(1);
    } finally {
      h.close();
    }
  });
});

describe('Issue #51 — configurações institucionais (site_settings)', () => {
  it('upsert (cria 201, atualiza 200), lista e lê por chave', async () => {
    const h = setupApp();
    try {
      const create = await h.req(WEBMASTER, '/api/webmaster/settings/brand.name', {
        method: 'PUT',
        body: { groupCode: 'brand', valueType: 'string', valueText: 'Estude Marxismo' },
      });
      expect(create.status).toBe(201);

      const update = await h.req(WEBMASTER, '/api/webmaster/settings/brand.name', {
        method: 'PUT',
        body: { groupCode: 'brand', valueType: 'string', valueText: 'EM' },
      });
      expect(update.status).toBe(200);

      const get = await h.req(WEBMASTER, '/api/webmaster/settings/brand.name');
      expect(((await get.json()) as { setting: { valueText: string } }).setting.valueText).toBe('EM');

      const list = await h.req(WEBMASTER, '/api/webmaster/settings?group=brand');
      const settings = ((await list.json()) as { settings: { key: string; valueText: string }[] })
        .settings;
      expect(settings.find((s) => s.key === 'brand.name')?.valueText).toBe('EM');
    } finally {
      h.close();
    }
  });

  it('valida valor por tipo, chave inválida e grupo gerenciado', async () => {
    const h = setupApp();
    try {
      const badJson = await h.req(WEBMASTER, '/api/webmaster/settings/seo.data', {
        method: 'PUT',
        body: { groupCode: 'seo', valueType: 'json', valueText: '{nao-json' },
      });
      expect(badJson.status).toBe(400);
      expect(((await badJson.json()) as { error: string }).error).toBe('VALIDATION_ERROR');

      const badBool = await h.req(WEBMASTER, '/api/webmaster/settings/seo.flag', {
        method: 'PUT',
        body: { groupCode: 'seo', valueType: 'boolean', valueText: 'sim' },
      });
      expect(badBool.status).toBe(400);

      const badKey = await h.req(WEBMASTER, '/api/webmaster/settings/Brand.Name', {
        method: 'PUT',
        body: { groupCode: 'brand', valueType: 'string', valueText: 'x' },
      });
      expect(badKey.status).toBe(400);

      const managed = await h.req(WEBMASTER, '/api/webmaster/settings/maintenance.enabled', {
        method: 'PUT',
        body: { groupCode: 'maintenance', valueType: 'boolean', valueText: 'true' },
      });
      expect(managed.status).toBe(409);
      expect(((await managed.json()) as { error: string }).error).toBe('SETTING_MANAGED_ELSEWHERE');
    } finally {
      h.close();
    }
  });

  it('DELETE arquiva (estado terminal): some da lista, volta com includeArchived e restaura via status', async () => {
    const h = setupApp();
    try {
      await h.req(WEBMASTER, '/api/webmaster/settings/footer_legal.cnpj', {
        method: 'PUT',
        body: { groupCode: 'footer_legal', valueType: 'string', valueText: '00.000' },
      });

      const del = await h.req(WEBMASTER, '/api/webmaster/settings/footer_legal.cnpj', {
        method: 'DELETE',
      });
      expect(del.status).toBe(200);
      expect((await del.json()) as Record<string, unknown>).toMatchObject({
        deleted: true,
        archived: true,
      });

      const hidden = await h.req(WEBMASTER, '/api/webmaster/settings');
      const hiddenKeys = ((await hidden.json()) as { settings: { key: string }[] }).settings.map(
        (s) => s.key,
      );
      expect(hiddenKeys).not.toContain('footer_legal.cnpj');
      const shown = await h.req(WEBMASTER, '/api/webmaster/settings?includeArchived=true');
      const shownKeys = ((await shown.json()) as { settings: { key: string }[] }).settings.map(
        (s) => s.key,
      );
      expect(shownKeys).toContain('footer_legal.cnpj');

      const again = await h.req(WEBMASTER, '/api/webmaster/settings/footer_legal.cnpj', {
        method: 'DELETE',
      });
      expect(again.status).toBe(409);

      // archived → draft é permitido (restaura).
      const restore = await h.req(WEBMASTER, '/api/webmaster/settings/footer_legal.cnpj/status', {
        method: 'POST',
        body: { status: 'draft' },
      });
      expect(restore.status).toBe(200);
      const back = await h.req(WEBMASTER, '/api/webmaster/settings/footer_legal.cnpj');
      expect(((await back.json()) as { setting: { workflowStatus: string } }).setting.workflowStatus).toBe(
        'draft',
      );

      const row = await h.db
        .select()
        .from(siteSettings)
        .where(and(eq(siteSettings.key, 'footer_legal.cnpj'), eq(siteSettings.groupCode, 'footer_legal')))
        .get();
      expect(row).toBeDefined();
    } finally {
      h.close();
    }
  });
});

describe('Issue #51 — unidade do serviço de workflow estrutural', () => {
  it('validateSiteSettingValue aceita/rejeita por tipo', () => {
    expect(validateSiteSettingValue('boolean', 'true').ok).toBe(true);
    expect(validateSiteSettingValue('boolean', 'sim').ok).toBe(false);
    expect(validateSiteSettingValue('json', '{"a":1}').ok).toBe(true);
    expect(validateSiteSettingValue('json', '{oops').ok).toBe(false);
    expect(validateSiteSettingValue('url', 'https://a.b').ok).toBe(true);
    expect(validateSiteSettingValue('url', 'ftp://a.b').ok).toBe(false);
    expect(validateSiteSettingValue('url', 'nao-url').ok).toBe(false);
    expect(validateSiteSettingValue('text', 'qualquer coisa').ok).toBe(true);
  });
});

describe('achado W3 — allowlist de esquema nos hrefs (borda da API)', () => {
  const BLOCKED = [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'java\tscript:alert(1)',
    '//evil.example/x',
    'foo/bar',
  ];
  const ALLOWED = [
    'https://www.marxists.org/',
    'http://localhost:4321/',
    'mailto:contato@estudemarxismo.com.br',
    'tel:+5511999999999',
    '/sobre/',
    '#conteudo',
  ];

  it('POST/PATCH de item de navegação recusam esquema fora da allowlist e aceitam os permitidos', async () => {
    const h = setupApp();
    try {
      const menuId = await createMenu(h);

      for (const href of BLOCKED) {
        const res = await h.req(WEBMASTER, '/api/webmaster/navigation/items', {
          method: 'POST',
          body: { menuId, itemKind: 'link', label: 'Clique', href },
        });
        expect(res.status, href).toBe(400);
        const body = (await res.json()) as { error: string; issues: Record<string, string[]> };
        expect(body.error).toBe('VALIDATION_ERROR');
        expect(body.issues.href?.join(' '), href).toContain('Destino não permitido');
      }

      const ids: string[] = [];
      for (const href of ALLOWED) {
        const res = await h.req(WEBMASTER, '/api/webmaster/navigation/items', {
          method: 'POST',
          body: { menuId, itemKind: 'link', label: `Item ${href}`, href },
        });
        expect(res.status, href).toBe(201);
        ids.push(((await res.json()) as { item: { id: string } }).item.id);
      }

      const patched = await h.req(WEBMASTER, `/api/webmaster/navigation/items/${ids[0]}`, {
        method: 'PATCH',
        body: { href: 'javascript:alert(1)' },
      });
      expect(patched.status).toBe(400);
      expect(((await patched.json()) as { error: string }).error).toBe('VALIDATION_ERROR');
    } finally {
      h.close();
    }
  });

  it('POST de pergunta do FAQ recusa linkHref fora da allowlist e aceita os permitidos', async () => {
    const h = setupApp();
    try {
      const groupId = await createFaqGroup(h);

      for (const linkHref of BLOCKED) {
        const res = await h.req(WEBMASTER, '/api/webmaster/faq/items', {
          method: 'POST',
          body: { groupId, question: 'Como?', answer: 'Assim.', linkLabel: 'Clique', linkHref },
        });
        expect(res.status, linkHref).toBe(400);
        const body = (await res.json()) as { error: string; issues: Record<string, string[]> };
        expect(body.error).toBe('VALIDATION_ERROR');
        expect(body.issues.linkHref?.join(' '), linkHref).toContain('Destino não permitido');
      }

      for (const linkHref of ALLOWED) {
        const res = await h.req(WEBMASTER, '/api/webmaster/faq/items', {
          method: 'POST',
          body: { groupId, question: `Pergunta ${linkHref}`, answer: 'Resposta.', linkLabel: 'Abrir', linkHref },
        });
        expect(res.status, linkHref).toBe(201);
      }
    } finally {
      h.close();
    }
  });
});
