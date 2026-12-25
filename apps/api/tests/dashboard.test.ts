import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createDatabase } from '../src/db/client.js';
import { buildRecentActivityQuery } from '../src/routes/dashboard.js';

/**
 * Contrato de `GET /api/dashboard/summary` (spec `docs/specs/redesign-shell-dashboard.md`
 * §2.2, §3.1 R5/R6/R13, §4 B8/B9/B10 e §8).
 *
 * A rota é montada atrás do `authMiddleware`, não lê query string e recorta os
 * dados pelo papel/id da sessão. A trilha `recentActivity` lê SÓ `revision_events`
 * (nunca `audit_logs`, nunca e-mail) e `actorName` cai em "Equipe editorial"
 * quando `users.name` está em branco.
 */

const WEBMASTER = 'webmaster@estudemarxismo.test';
const REVISOR = 'revisor@estudemarxismo.test';
const ESCRITOR = 'escritor@estudemarxismo.test';
const ESCRITOR2 = 'escritor2@estudemarxismo.test';

/** Base temporal relativa ao relógio real (o endpoint usa `now - 7d`). */
const NOW_MS = Date.now();
function ago(ms: number): string {
  return new Date(NOW_MS - ms).toISOString();
}
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

interface SummaryActionItem {
  id: string;
  kind: 'review' | 'fix_rejected' | 'merge_pr';
  title: string;
  targetType: string;
  subtitle: string;
  draftId: string;
  prNumber: number | null;
  prUrl: string | null;
  updatedAt: string;
}

interface SummaryResponse {
  generatedAt: string;
  role: string;
  kpis: {
    activeDrafts: number;
    activeDraftsDelta7d: number;
    inReviewCount: number;
    openPrsCount: number;
    publishedCatalogCount: number;
  };
  sidebarBadges: { drafts: number; review: number };
  actionItems: SummaryActionItem[];
  recentDrafts: { id: string; title: string; targetType: string; status: string; updatedAt: string }[];
  recentActivity: {
    id: string;
    actorName: string;
    summary: string;
    context: string;
    createdAt: string;
  }[];
}

interface Harness {
  db: ReturnType<typeof createDatabase>['db'];
  sqlite: ReturnType<typeof createDatabase>['sqlite'];
  close: () => void;
  req: (
    asEmail: string | null,
    path: string,
    init?: { method?: string; body?: unknown },
  ) => Promise<Response>;
}

function setupApp(): Harness {
  const ctx = createDatabase(':memory:', {
    initialWebmasterEmail: WEBMASTER,
    initialWebmasterName: 'Wanda Webmaster',
  });
  const app = createApp({
    db: ctx.db,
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

  return { db: ctx.db, sqlite: ctx.sqlite, close: ctx.close, req };
}

/** Cria o usuário via API (users) e devolve o id real do banco. */
async function createUser(h: Harness, email: string, name: string, role: string): Promise<string> {
  const res = await h.req(WEBMASTER, '/api/users', {
    method: 'POST',
    body: { email, name, role },
  });
  expect(res.status).toBe(201);
  const body = (await res.json()) as { user: { id: string } };
  return body.user.id;
}

interface SeedRevisionInput {
  id: string;
  title: string;
  type?: string;
  status?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  itemId?: string;
  itemLifecycle?: string;
}

function lookupId(h: Harness, table: 'categories' | 'sources'): string {
  const row = h.sqlite
    .prepare(
      table === 'categories'
        ? 'SELECT id FROM categories WHERE deleted_at IS NULL LIMIT 1'
        : 'SELECT id FROM sources LIMIT 1',
    )
    .get() as { id: string } | undefined;
  if (!row) throw new Error(`seed ausente em ${table}`);
  return row.id;
}

function seedRevision(h: Harness, input: SeedRevisionInput): void {
  const itemId = input.itemId ?? `item-${input.id}`;
  const existingItem = h.sqlite
    .prepare('SELECT id FROM content_items WHERE id = ?')
    .get(itemId) as { id: string } | undefined;
  if (!existingItem) {
    h.sqlite
      .prepare(
        `INSERT INTO content_items (id, content_type, language_code, slug, lifecycle_status, created_by, created_at, updated_at)
         VALUES (?, ?, 'pt-br', ?, ?, ?, ?, ?)`,
      )
      .run(
        itemId,
        input.type ?? 'textos',
        `slug-${itemId}`,
        input.itemLifecycle ?? 'rascunho',
        input.createdBy,
        input.createdAt,
        input.updatedAt,
      );
  }
  h.sqlite
    .prepare(
      `INSERT INTO content_revisions
         (id, content_item_id, revision_number, workflow_status, version, title, summary, body_mdx,
          category_id, license_code, source_id, copyright_reviewed, created_by,
          deleted_at, created_at, updated_at)
       VALUES (?, ?, 1, ?, 1, ?, '', '', ?, 'CC BY-SA 4.0', ?, 1, ?, ?, ?, ?)`,
    )
    .run(
      input.id,
      itemId,
      input.status ?? 'draft',
      input.title,
      lookupId(h, 'categories'),
      lookupId(h, 'sources'),
      input.createdBy,
      input.deletedAt ?? null,
      input.createdAt,
      input.updatedAt,
    );
}

function seedEvent(
  h: Harness,
  input: { id: string; revisionId: string; actorId: string; eventType: string; createdAt: string; note?: string },
): void {
  const rev = h.sqlite
    .prepare('SELECT content_item_id FROM content_revisions WHERE id = ?')
    .get(input.revisionId) as { content_item_id: string } | undefined;
  h.sqlite
    .prepare(
      `INSERT INTO revision_events (id, content_item_id, content_revision_id, actor_id, event_type, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.id,
      rev?.content_item_id ?? null,
      input.revisionId,
      input.actorId,
      input.eventType,
      input.note ?? null,
      input.createdAt,
    );
}

function seedPublishRequest(
  h: Harness,
  input: { id: string; revisionId: string; requestedBy: string; prNumber?: number | null; prUrl?: string | null },
): void {
  const now = ago(HOUR);
  h.sqlite
    .prepare(
      `INSERT INTO publish_requests
         (id, scope, content_revision_id, requested_by, branch_name, pr_number, pr_url, pr_status, ci_status, created_at, updated_at)
       VALUES (?, 'content', ?, ?, ?, ?, ?, 'open', 'unknown', ?, ?)`,
    )
    .run(
      input.id,
      input.revisionId,
      input.requestedBy,
      `editorial/${input.revisionId}`,
      input.prNumber ?? null,
      input.prUrl ?? null,
      now,
      now,
    );
}

async function getSummary(h: Harness, asEmail: string, path = '/api/dashboard/summary'): Promise<SummaryResponse> {
  const res = await h.req(asEmail, path);
  expect(res.status).toBe(200);
  return (await res.json()) as SummaryResponse;
}

/** Base compartilhada: 4 usuários e revisões em todos os status/papéis. */
async function seedScenario(h: Harness) {
  const list = (await (await h.req(WEBMASTER, '/api/users')).json()) as {
    users: { id: string; email: string }[];
  };
  const wmId = list.users.find((u) => u.email === WEBMASTER)!.id;
  const revisorId = await createUser(h, REVISOR, 'Rosa Revisora', 'revisor');
  const escritorId = await createUser(h, ESCRITOR, 'Clara Escritora', 'escritor');
  const escritor2Id = await createUser(h, ESCRITOR2, 'Bruno Escritor', 'escritor');

  // --- Clara (escritora) — ativos: c1 (draft), c2 (in_review), c3 (changes_requested)
  // c4 (pr_open) e c5 (excluído) completam o cenário sem entrar em activeDrafts.
  seedRevision(h, {
    id: 'c1',
    title: 'O Capital — Capítulo 1',
    createdBy: escritorId,
    status: 'draft',
    createdAt: ago(2 * DAY),
    updatedAt: ago(1 * HOUR),
  });
  seedRevision(h, {
    id: 'c2',
    title: 'Dossiê Brasil',
    type: 'analises',
    createdBy: escritorId,
    status: 'in_review',
    createdAt: ago(1 * DAY),
    updatedAt: ago(2 * HOUR),
  });
  seedRevision(h, {
    id: 'c3',
    title: 'Glossário da Comuna',
    type: 'glossario',
    createdBy: escritorId,
    status: 'changes_requested',
    createdAt: ago(14 * DAY),
    updatedAt: ago(3 * HOUR),
  });
  seedRevision(h, {
    id: 'c4',
    title: 'Linha do Tempo — 1871',
    type: 'timeline',
    createdBy: escritorId,
    status: 'pr_open',
    createdAt: ago(3 * DAY),
    updatedAt: ago(5 * HOUR),
  });
  seedRevision(h, {
    id: 'c5',
    title: 'Rascunho na lixeira',
    createdBy: escritorId,
    status: 'draft',
    createdAt: ago(20 * DAY),
    updatedAt: ago(6 * HOUR),
    deletedAt: ago(6 * HOUR),
  });

  // --- Bruno (escritor 2) — b1 in_review, b2 changes_requested, b3 pr_open (legado, sem PR).
  seedRevision(h, {
    id: 'b1',
    title: 'Manifesto Comunista',
    createdBy: escritor2Id,
    status: 'in_review',
    createdAt: ago(1 * DAY + 30 * MIN),
    updatedAt: ago(10 * MIN),
  });
  seedRevision(h, {
    id: 'b2',
    title: 'Análise do Bonapartismo',
    type: 'analises',
    createdBy: escritor2Id,
    status: 'changes_requested',
    createdAt: ago(9 * DAY),
    updatedAt: ago(30 * MIN),
  });
  seedRevision(h, {
    id: 'b3',
    title: 'Trilha do Materialismo',
    type: 'trilhas',
    createdBy: escritor2Id,
    status: 'pr_open',
    createdAt: ago(12 * DAY),
    updatedAt: ago(6 * HOUR),
  });

  // --- Rosa (revisora) — r1 changes_requested (próprio), r2 in_review (fila global).
  seedRevision(h, {
    id: 'r1',
    title: 'Nota da revisão',
    createdBy: revisorId,
    status: 'changes_requested',
    createdAt: ago(10 * DAY),
    updatedAt: ago(4 * HOUR),
  });
  seedRevision(h, {
    id: 'r2',
    title: 'Ensaio da revisora',
    type: 'analises',
    createdBy: revisorId,
    status: 'in_review',
    createdAt: ago(11 * DAY),
    updatedAt: ago(3 * HOUR + 30 * MIN),
  });

  // PR real (c4) e PR legado ausente (b3 — B10).
  seedPublishRequest(h, {
    id: 'pr-1',
    revisionId: 'c4',
    requestedBy: revisorId,
    prNumber: 41,
    prUrl: 'https://github.com/estudemarxismo/site/pull/41',
  });

  // Acervo publicado (global): 2 ativos + 1 excluído (não conta).
  seedRevision(h, {
    id: 'pub-1',
    itemId: 'item-pub-1',
    title: 'Publicado 1',
    createdBy: escritorId,
    status: 'published',
    itemLifecycle: 'publicado',
    createdAt: ago(30 * DAY),
    updatedAt: ago(30 * DAY),
  });
  seedRevision(h, {
    id: 'pub-2',
    itemId: 'item-pub-2',
    title: 'Publicado 2',
    type: 'analises',
    createdBy: escritor2Id,
    status: 'published',
    itemLifecycle: 'publicado',
    createdAt: ago(40 * DAY),
    updatedAt: ago(40 * DAY),
  });
  seedRevision(h, {
    id: 'pub-del',
    itemId: 'item-pub-del',
    title: 'Publicado excluído',
    createdBy: escritorId,
    status: 'published',
    itemLifecycle: 'publicado',
    createdAt: ago(50 * DAY),
    updatedAt: ago(50 * DAY),
  });
  h.sqlite.prepare('UPDATE content_items SET deleted_at = ? WHERE id = ?').run(ago(20 * DAY), 'item-pub-del');

  // Eventos editoriais (revision_events) — ambos os escritores + revisora.
  seedEvent(h, { id: 'ev-c1', revisionId: 'c1', actorId: escritorId, eventType: 'created', createdAt: ago(2 * DAY) });
  seedEvent(h, { id: 'ev-c2', revisionId: 'c2', actorId: escritorId, eventType: 'submitted', createdAt: ago(2 * HOUR) });
  seedEvent(h, { id: 'ev-c3', revisionId: 'c3', actorId: revisorId, eventType: 'changes_requested', createdAt: ago(3 * HOUR) });
  seedEvent(h, { id: 'ev-c4', revisionId: 'c4', actorId: revisorId, eventType: 'pr_opened', createdAt: ago(5 * HOUR) });
  seedEvent(h, { id: 'ev-b1', revisionId: 'b1', actorId: escritor2Id, eventType: 'created', createdAt: ago(7 * HOUR) });
  seedEvent(h, { id: 'ev-b2', revisionId: 'b2', actorId: escritor2Id, eventType: 'soft_deleted', createdAt: ago(8 * HOUR) });

  return { wmId, revisorId, escritorId, escritor2Id };
}

describe('GET /api/dashboard/summary — fronteira de sessão (R13)', () => {
  it('sem token ⇒ 401 MISSING_ACCESS_TOKEN', async () => {
    const h = setupApp();
    try {
      const res = await h.req(null, '/api/dashboard/summary');
      expect(res.status).toBe(401);
      expect(((await res.json()) as { error: string }).error).toBe('MISSING_ACCESS_TOKEN');
    } finally {
      h.close();
    }
  });

  it('usuário inativo ⇒ 403 USER_INACTIVE', async () => {
    const h = setupApp();
    try {
      const id = await createUser(h, ESCRITOR, 'Clara Escritora', 'escritor');
      h.sqlite.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(id);
      const res = await h.req(ESCRITOR, '/api/dashboard/summary');
      expect(res.status).toBe(403);
      expect(((await res.json()) as { error: string }).error).toBe('USER_INACTIVE');
    } finally {
      h.close();
    }
  });

  it('não lê query string: ?view=webmaster&authorId=outro não altera o resultado do escritor (B8)', async () => {
    const h = setupApp();
    try {
      await seedScenario(h);
      const plain = await getSummary(h, ESCRITOR);
      const tampered = await getSummary(h, ESCRITOR, '/api/dashboard/summary?view=webmaster&authorId=outro');
      const strip = (s: SummaryResponse) => ({ ...s, generatedAt: 'x' });
      expect(strip(tampered)).toEqual(strip(plain));
      expect(tampered.role).toBe('escritor');
    } finally {
      h.close();
    }
  });
});

describe('GET /api/dashboard/summary — escopo por papel (R5)', () => {
  it('escritor: KPIs/badges/actionItems só do próprio escopo; recentDrafts só do próprio usuário', async () => {
    const h = setupApp();
    try {
      await seedScenario(h);
      const s = await getSummary(h, ESCRITOR);

      expect(s.role).toBe('escritor');
      expect(s.kpis).toEqual({
        activeDrafts: 3, // c1 draft + c2 in_review + c3 changes_requested
        activeDraftsDelta7d: 2, // c1 e c2 criados nos últimos 7 dias; c3 tem 14 dias
        inReviewCount: 1, // c2 (próprio); b1/r2 são de terceiros
        openPrsCount: 1, // c4 (próprio); b3 é de terceiro
        publishedCatalogCount: 2, // global: pub-1 e pub-2 (pub-del excluído)
      });
      expect(s.sidebarBadges).toEqual({ drafts: 3, review: 0 });

      // Escritor só vê fix_rejected próprio — nunca a fila de revisão.
      expect(s.actionItems.map((a) => [a.kind, a.id])).toEqual([['fix_rejected', 'c3']]);
      const [item] = s.actionItems;
      expect(item.draftId).toBe('c3');
      expect(item.title).toBe('Glossário da Comuna');
      expect(item.targetType).toBe('glossario');
      expect(item.prNumber).toBeNull();
      expect(item.prUrl).toBeNull();
      expect(item.subtitle).toMatch(/^Ajustes solicitados há /);
      expect(item.updatedAt).toBe(ago(3 * HOUR));

      // Recentes: só Clara, sem excluído, mais recente primeiro, máximo 5
      // (o espelho `pub-1`, criado por ela, entra pela regra created_by = sessão).
      expect(s.recentDrafts.map((d) => d.id)).toEqual(['c1', 'c2', 'c3', 'c4', 'pub-1']);
      expect(s.recentDrafts[0]).toEqual({
        id: 'c1',
        title: 'O Capital — Capítulo 1',
        targetType: 'textos',
        status: 'draft',
        updatedAt: ago(1 * HOUR),
      });
      expect(JSON.stringify(s.recentDrafts)).not.toContain('bodyMdx');

      // Atividade: só eventos de revisões criadas por Clara (exclui b1/b2 de Bruno).
      expect(s.recentActivity.map((a) => a.id)).toEqual(['ev-c2', 'ev-c3', 'ev-c4', 'ev-c1']);
      expect(s.recentActivity[0]).toMatchObject({
        actorName: 'Clara Escritora',
        summary: 'Enviado para revisão',
        context: 'Dossiê Brasil',
      });
      expect(s.recentActivity.find((a) => a.id === 'ev-c3')?.actorName).toBe('Rosa Revisora');
    } finally {
      h.close();
    }
  });

  it('revisor: fila global nos KPIs/badges; actionItems = review (global) + fix_rejected próprios', async () => {
    const h = setupApp();
    try {
      await seedScenario(h);
      const s = await getSummary(h, REVISOR);

      expect(s.role).toBe('revisor');
      expect(s.kpis).toEqual({
        activeDrafts: 7, // c1,c2,c3,b1,b2,r1,r2 (todos ativos, sem deleted)
        activeDraftsDelta7d: 3, // criados nas últimas 24h–7d: c1, c2, b1
        inReviewCount: 3, // c2, b1, r2
        openPrsCount: 2, // c4, b3
        publishedCatalogCount: 2,
      });
      expect(s.sidebarBadges).toEqual({ drafts: 7, review: 3 });

      // review (global, updatedAt DESC) → fix_rejected (só r1, próprio); sem merge_pr.
      expect(s.actionItems.map((a) => [a.kind, a.id])).toEqual([
        ['review', 'b1'],
        ['review', 'c2'],
        ['review', 'r2'],
        ['fix_rejected', 'r1'],
      ]);
      const reviewB1 = s.actionItems[0];
      expect(reviewB1.draftId).toBe('b1');
      expect(reviewB1.targetType).toBe('textos');
      expect(reviewB1.subtitle).toMatch(/^Enviado por Bruno Escritor há /);
      expect(reviewB1.subtitle).not.toMatch(/@/);
      expect(reviewB1.prNumber).toBeNull();
      expect(s.actionItems[1].subtitle).toMatch(/^Enviado por Clara Escritora há /);
      expect(s.actionItems[2].subtitle).toMatch(/^Enviado por Rosa Revisora há /);
      expect(s.actionItems[3].subtitle).toMatch(/^Ajustes solicitados há /);

      // Recentes da revisor: só os dela (r2 foi atualizado depois de r1).
      expect(s.recentDrafts.map((d) => d.id)).toEqual(['r2', 'r1']);
      // Atividade: global (todos os eventos editoriais).
      expect(s.recentActivity.map((a) => a.id)).toEqual([
        'ev-c2',
        'ev-c3',
        'ev-c4',
        'ev-b1',
        'ev-b2',
        'ev-c1',
      ]);
    } finally {
      h.close();
    }
  });

  it('webmaster: idem + merge_pr (pr_open) com prNumber/prUrl e legado sem PR (B10)', async () => {
    const h = setupApp();
    try {
      await seedScenario(h);
      const s = await getSummary(h, WEBMASTER);

      expect(s.role).toBe('webmaster');
      expect(s.kpis.activeDrafts).toBe(7);
      expect(s.kpis.activeDraftsDelta7d).toBe(3);
      expect(s.kpis.inReviewCount).toBe(3);
      expect(s.kpis.openPrsCount).toBe(2);
      expect(s.kpis.publishedCatalogCount).toBe(2);
      expect(s.sidebarBadges).toEqual({ drafts: 7, review: 3 });

      // Ordem kind (review → fix_rejected → merge_pr) → updatedAt DESC. O
      // webmaster não criou rascunhos: não tem `fix_rejected` próprios (R5).
      expect(s.actionItems.map((a) => [a.kind, a.id])).toEqual([
        ['review', 'b1'],
        ['review', 'c2'],
        ['review', 'r2'],
        ['merge_pr', 'c4'],
        ['merge_pr', 'b3'],
      ]);

      const mergeC4 = s.actionItems.find((a) => a.id === 'c4')!;
      expect(mergeC4).toMatchObject({
        kind: 'merge_pr',
        draftId: 'c4',
        title: 'Linha do Tempo — 1871',
        targetType: 'timeline',
        prNumber: 41,
        prUrl: 'https://github.com/estudemarxismo/site/pull/41',
      });
      expect(mergeC4.subtitle).toMatch(/^Aguardando merge há /);

      // B10 — rascunho `pr_open` sem linha em publish_requests: null/null.
      const mergeB3 = s.actionItems.find((a) => a.id === 'b3')!;
      expect(mergeB3.prNumber).toBeNull();
      expect(mergeB3.prUrl).toBeNull();
      expect(mergeB3.targetType).toBe('trilhas');

      // Webmaster vê tudo na atividade recente.
      expect(s.recentActivity).toHaveLength(6);
      expect(s.recentActivity[0].id).toBe('ev-c2');
    } finally {
      h.close();
    }
  });

  it('estado zero: escritor sem conteúdo recebe KPIs zerados e listas vazias (B2)', async () => {
    const h = setupApp();
    try {
      await createUser(h, ESCRITOR, 'Clara Escritora', 'escritor');
      const s = await getSummary(h, ESCRITOR);
      expect(s.role).toBe('escritor');
      expect(s.kpis).toEqual({
        activeDrafts: 0,
        activeDraftsDelta7d: 0,
        inReviewCount: 0,
        openPrsCount: 0,
        publishedCatalogCount: 0,
      });
      expect(s.sidebarBadges).toEqual({ drafts: 0, review: 0 });
      expect(s.actionItems).toEqual([]);
      expect(s.recentDrafts).toEqual([]);
      expect(s.recentActivity).toEqual([]);
      expect(Number.isNaN(Date.parse(s.generatedAt))).toBe(false);
    } finally {
      h.close();
    }
  });

  it('actionItems limita a 6 itens e ordena por updatedAt DESC no mesmo kind', async () => {
    const h = setupApp();
    try {
      const escritorId = await createUser(h, ESCRITOR, 'Clara Escritora', 'escritor');
      for (let i = 1; i <= 8; i += 1) {
        seedRevision(h, {
          id: `fix-${i}`,
          title: `Ajustes ${i}`,
          createdBy: escritorId,
          status: 'changes_requested',
          createdAt: ago(20 * DAY),
          updatedAt: ago((9 - i) * HOUR),
        });
      }
      const s = await getSummary(h, ESCRITOR);
      expect(s.kpis.inReviewCount).toBe(0);
      expect(s.actionItems).toHaveLength(6);
      expect(s.actionItems.map((a) => a.id)).toEqual([
        'fix-8',
        'fix-7',
        'fix-6',
        'fix-5',
        'fix-4',
        'fix-3',
      ]);
      expect(s.actionItems.every((a) => a.kind === 'fix_rejected')).toBe(true);
    } finally {
      h.close();
    }
  });

  it('recentDrafts limita a 5 itens (mais recente primeiro)', async () => {
    const h = setupApp();
    try {
      const escritorId = await createUser(h, ESCRITOR, 'Clara Escritora', 'escritor');
      for (let i = 1; i <= 7; i += 1) {
        seedRevision(h, {
          id: `many-${i}`,
          title: `Rascunho ${i}`,
          createdBy: escritorId,
          status: 'draft',
          createdAt: ago((8 - i) * HOUR),
          updatedAt: ago((8 - i) * HOUR),
        });
      }
      const s = await getSummary(h, ESCRITOR);
      expect(s.recentDrafts).toHaveLength(5);
      expect(s.recentDrafts.map((d) => d.id)).toEqual([
        'many-7',
        'many-6',
        'many-5',
        'many-4',
        'many-3',
      ]);
    } finally {
      h.close();
    }
  });
});

describe('GET /api/dashboard/summary — LGPD e trilha (R6/B9)', () => {
  it('recentActivity lê só revision_events: sem actorEmail, sem audit_logs, actorName em branco ⇒ "Equipe editorial"', async () => {
    const h = setupApp();
    try {
      const { escritor2Id } = await seedScenario(h);
      // Nome em branco no banco (B9) — nunca pode cair no e-mail.
      h.sqlite.prepare("UPDATE users SET name = '   ' WHERE id = ?").run(escritor2Id);
      // Linha em audit_logs com marcador único: não pode aparecer no feed.
      h.sqlite
        .prepare(
          `INSERT INTO audit_logs (id, actor_id, actor_email_snapshot, action, entity_type, entity_id, metadata_json, created_at)
           VALUES ('audit-marker', ?, ?, 'audit.marker_unico', 'draft', 'c1', '{"segredo":"nao-vazar"}', ?)`,
        )
        .run(escritor2Id, ESCRITOR2, ago(MIN));

      const s = await getSummary(h, WEBMASTER);
      const serialized = JSON.stringify(s);

      expect(serialized).not.toContain('actorEmail');
      expect(serialized).not.toContain('actor_email');
      expect(serialized).not.toContain('audit.marker_unico');
      expect(serialized).not.toContain('nao-vazar');
      expect(serialized).not.toContain('@');
      expect(serialized).not.toContain(ESCRITOR2);

      const b1Event = s.recentActivity.find((a) => a.id === 'ev-b1');
      expect(b1Event?.actorName).toBe('Equipe editorial');
      expect(b1Event?.summary).toBe('Rascunho criado');
      expect(b1Event?.context).toBe('Manifesto Comunista');

      // R4/UX §7 — rótulo sem "Soft Delete".
      const softDeleted = s.recentActivity.find((a) => a.id === 'ev-b2');
      expect(softDeleted?.summary).toBe('Movido para a lixeira');
      expect(s.recentActivity.some((a) => /soft delete/i.test(a.summary))).toBe(false);
    } finally {
      h.close();
    }
  });

  it('falha de leitura no SQLite ⇒ 500 DASHBOARD_SUMMARY_FAILED com a mensagem da spec', async () => {
    const h = setupApp();
    try {
      await seedScenario(h);
      h.sqlite.exec('DROP TABLE revision_events');
      const res = await h.req(WEBMASTER, '/api/dashboard/summary');
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({
        error: 'DASHBOARD_SUMMARY_FAILED',
        message: 'Não foi possível carregar o resumo do painel. Tente novamente.',
      });
    } finally {
      h.close();
    }
  });
});

describe('GET /api/dashboard/summary — EXPLAIN QUERY PLAN do recentActivity (A10, índice 0014)', () => {
  /** Plano real do SQLite para o SQL do drizzle (mesma query da rota). */
  function explainPlan(h: Harness, role: 'escritor' | 'revisor' | 'webmaster'): string[] {
    const { sql, params } = buildRecentActivityQuery(h.db, { id: 'sessao-qualquer', role }).toSQL();
    const rows = h.sqlite
      .prepare(`EXPLAIN QUERY PLAN ${sql}`)
      .all(...(params as (string | number | null)[])) as { detail: string }[];
    return rows.map((row) => row.detail);
  }

  it('revisor/webmaster: usa idx_revision_events_created_at, sem SCAN revision_events nem TEMP B-TREE', () => {
    const h = setupApp();
    try {
      for (const role of ['revisor', 'webmaster'] as const) {
        const plan = explainPlan(h, role);
        // Sem o índice (migração 0014) o plano é `SCAN revision_events` + `USE TEMP B-TREE FOR ORDER BY`.
        expect(
          plan.some((step) =>
            /SCAN revision_events USING (COVERING )?INDEX idx_revision_events_created_at/.test(step),
          ),
        ).toBe(true);
        expect(plan.some((step) => /^SCAN revision_events(?! USING)/.test(step))).toBe(false);
        expect(plan.some((step) => step.includes('USE TEMP B-TREE'))).toBe(false);
      }
    } finally {
      h.close();
    }
  });

  it('escritor: o recorte por autor continua indexado (sem SCAN); o TEMP B-TREE é do conjunto próprio', () => {
    const h = setupApp();
    try {
      const plan = explainPlan(h, 'escritor');
      expect(plan.some((step) => step.includes('idx_content_revisions_author'))).toBe(true);
      expect(plan.some((step) => step.includes('idx_revision_events_content_rev'))).toBe(true);
      expect(plan.some((step) => /^SCAN revision_events(?! USING)/.test(step))).toBe(false);
    } finally {
      h.close();
    }
  });
});
