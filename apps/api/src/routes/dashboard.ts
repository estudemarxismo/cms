import { and, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import type { DraftTargetType, EditorialStatus, UserRole } from '@estudemarxismo/shared';
import type { CmsDatabase } from '../db/client.js';
import {
  contentItems,
  contentRevisions,
  pageRevisions,
  publishRequests,
  revisionEvents,
  users,
} from '../db/schema.js';
import type { Logger } from '../observability/logger.js';
import { mapRevisionEventToHistory } from '../services/content-repository.js';
import type { AppEnv } from '../types.js';

/**
 * Status "ativos" dos rascunhos — espelha `ACTIVE_DRAFT_STATUSES` de
 * `apps/api/src/routes/drafts.ts` (draft, in_review, changes_requested).
 */
const ACTIVE_DRAFT_STATUSES: readonly EditorialStatus[] = ['draft', 'in_review', 'changes_requested'];

/** Janela do KPI `activeDraftsDelta7d` (7 dias). */
const DELTA_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** Máximo de itens em `actionItems`. */
const ACTION_ITEMS_LIMIT = 6;

/** Máximo de itens em `recentDrafts`. */
const RECENT_DRAFTS_LIMIT = 5;

/** Máximo de itens em `recentActivity`. */
const RECENT_ACTIVITY_LIMIT = 6;

/** Nome de exibição quando o ator está sem `users.name` (nunca cai no e-mail). */
const FALLBACK_ACTOR_NAME = 'Equipe editorial';

/** Mensagem única do `500 DASHBOARD_SUMMARY_FAILED` (spec §2.3). */
const DASHBOARD_SUMMARY_FAILED_MESSAGE =
  'Não foi possível carregar o resumo do painel. Tente novamente.';

/** Tipo de item acionável da fila "Precisa de você". */
export type DashboardActionItemKind = 'review' | 'fix_rejected' | 'merge_pr';

/** Item da fila "Precisa de você" (`GET /api/dashboard/summary`). */
export interface DashboardActionItem {
  /** `content_revisions.id` da revisão pendente. */
  id: string;
  /** Espécie de pendência (ordem: `review` → `fix_rejected` → `merge_pr`). */
  kind: DashboardActionItemKind;
  /** Título da revisão. */
  title: string;
  /** Tipo-alvo do rascunho (`DraftTargetType`). */
  targetType: DraftTargetType;
  /** Linha de apoio em pt-BR (ex.: `Enviado por Ana Silva há 2h`; só `users.name`). */
  subtitle: string;
  /** Id do rascunho (`equals` a `id`; contrato nomeado para a UI). */
  draftId: string;
  /** Número do Pull Request em `publish_requests` (quando houver). */
  prNumber: number | null;
  /** URL do Pull Request em `publish_requests` (quando houver). */
  prUrl: string | null;
  /** Última atualização da revisão (ISO-8601). */
  updatedAt: string;
}

/** Rascunho recente do próprio usuário (sem `bodyMdx`). */
export interface DashboardRecentDraft {
  /** `content_revisions.id`. */
  id: string;
  /** Título da revisão. */
  title: string;
  /** Tipo-alvo (`DraftTargetType`). */
  targetType: DraftTargetType;
  /** Status editorial atual (`EditorialStatus`). */
  status: EditorialStatus;
  /** Última atualização (ISO-8601). */
  updatedAt: string;
}

/** Evento da trilha editorial (`revision_events`) exibido na Home. */
export interface DashboardRecentActivityItem {
  /** `revision_events.id`. */
  id: string;
  /** Nome público do ator (`users.name`, fallback "Equipe editorial"); nunca e-mail. */
  actorName: string;
  /** Rótulo pt-BR do evento (`mapRevisionEventToHistory`). */
  summary: string;
  /** Título do rascunho/conteúdo relacionado. */
  context: string;
  /** Instante do evento (ISO-8601). */
  createdAt: string;
}

/**
 * Resposta `200 OK` de `GET /api/dashboard/summary` (contrato interno do CMS —
 * spec `docs/specs/redesign-shell-dashboard.md` §2.2).
 *
 * @example
 * ```ts
 * const body = await res.json() as DashboardSummaryResponse;
 * body.kpis.activeDrafts; // 3
 * ```
 */
export interface DashboardSummaryResponse {
  /** Instante de geração da resposta (ISO-8601 UTC). */
  generatedAt: string;
  /** Papel da sessão que originou o recorte (nunca vem do cliente). */
  role: UserRole;
  /** KPIs consolidados (escopo por papel — R5). */
  kpis: {
    /** Rascunhos ativos (`draft`/`in_review`/`changes_requested`), sem excluídos. */
    activeDrafts: number;
    /** Rascunhos ativos criados nos últimos 7 dias. */
    activeDraftsDelta7d: number;
    /** Revisões em `in_review` no escopo da sessão. */
    inReviewCount: number;
    /** Revisões em `pr_open` no escopo da sessão. */
    openPrsCount: number;
    /** `content_items` publicados e não excluídos (global). */
    publishedCatalogCount: number;
  };
  /** Contadores dos badges da sidebar (escopo da sessão). */
  sidebarBadges: {
    /** Igual a `kpis.activeDrafts`. */
    drafts: number;
    /** `0` para escritor; `kpis.inReviewCount` para revisor/webmaster. */
    review: number;
  };
  /** Fila "Precisa de você" (máx. 6; ordem: kind → updatedAt DESC). */
  actionItems: DashboardActionItem[];
  /** Rascunhos recentes do próprio usuário (máx. 5; updatedAt DESC). */
  recentDrafts: DashboardRecentDraft[];
  /** Atividade recente (máx. 6; fonte exclusiva `revision_events`). */
  recentActivity: DashboardRecentActivityItem[];
}

/** Opções do router do dashboard. */
export interface DashboardRouterOptions {
  /** Banco do CMS. */
  db: CmsDatabase;
  /** Logger estruturado (falha de agregação vira linha `dashboard.summary.failed`). */
  logger?: Logger;
}

/** Linha agregada de `count(*)` (o proxy sqlite pode devolver string ou número). */
function toCount(row: { total: number | string } | undefined): number {
  return Number(row?.total ?? 0);
}

/**
 * Condições SQL de escopo do papel para `content_revisions` + `content_items`:
 * `escritor` só enxerga o que criou; `revisor`/`webmaster` têm escopo global.
 */
function revisionScope(
  user: { id: string; role: UserRole },
  statuses: readonly EditorialStatus[],
) {
  const conds = [
    inArray(contentRevisions.workflowStatus, [...statuses]),
    isNull(contentRevisions.deletedAt),
  ];
  if (user.role === 'escritor') conds.push(eq(contentRevisions.createdBy, user.id));
  return and(...conds);
}

/** Texto relativo curto em pt-BR (`há 2h`, `há 3 dias`, `há instantes`). */
function timeAgoPtBr(fromIso: string, nowMs: number): string {
  const fromMs = Date.parse(fromIso);
  if (Number.isNaN(fromMs)) return 'há instantes';
  const minutes = Math.floor(Math.max(0, nowMs - fromMs) / 60_000);
  if (minutes < 1) return 'há instantes';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours}h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'há 1 dia' : `há ${days} dias`;
}

/** Nome de exibição do ator/autor: nunca vazio e nunca e-mail. */
function displayName(raw: string | null | undefined): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed.length > 0 ? trimmed : FALLBACK_ACTOR_NAME;
}

const ACTION_KIND_RANK: Record<DashboardActionItemKind, number> = {
  review: 0,
  fix_rejected: 1,
  merge_pr: 2,
};

interface ActionRow {
  id: string;
  title: string;
  targetType: string;
  updatedAt: string;
  authorName: string | null;
}

/**
 * Lê até `ACTION_ITEMS_LIMIT` revisões de um status (ordem updatedAt DESC) no
 * escopo indicado — base das três espécies de `actionItems`.
 */
async function fetchActionRows(
  db: CmsDatabase,
  status: EditorialStatus,
  scopedAuthorId?: string,
): Promise<ActionRow[]> {
  const conds = [eq(contentRevisions.workflowStatus, status), isNull(contentRevisions.deletedAt)];
  if (scopedAuthorId) conds.push(eq(contentRevisions.createdBy, scopedAuthorId));
  return db
    .select({
      id: contentRevisions.id,
      title: contentRevisions.title,
      targetType: contentItems.contentType,
      updatedAt: contentRevisions.updatedAt,
      authorName: users.name,
    })
    .from(contentRevisions)
    .innerJoin(contentItems, eq(contentRevisions.contentItemId, contentItems.id))
    .leftJoin(users, eq(contentRevisions.createdBy, users.id))
    .where(and(...conds))
    .orderBy(desc(contentRevisions.updatedAt))
    .limit(ACTION_ITEMS_LIMIT)
    .all();
}

/** Monta o `subtitle` de um item acionável (pt-BR, sem e-mail). */
function actionSubtitle(
  kind: DashboardActionItemKind,
  row: ActionRow,
  nowMs: number,
): string {
  const relative = timeAgoPtBr(row.updatedAt, nowMs);
  if (kind === 'review') return `Enviado por ${displayName(row.authorName)} ${relative}`;
  if (kind === 'fix_rejected') return `Ajustes solicitados ${relative}`;
  return `Aguardando merge ${relative}`;
}

/** Mapa `contentRevisionId → { prNumber, prUrl }` (linha mais recente de `publish_requests`). */
async function loadPublishRequestMap(
  db: CmsDatabase,
  revisionIds: string[],
): Promise<Map<string, { prNumber: number | null; prUrl: string | null }>> {
  const map = new Map<string, { prNumber: number | null; prUrl: string | null }>();
  if (revisionIds.length === 0) return map;
  const rows = await db
    .select({
      revisionId: publishRequests.contentRevisionId,
      prNumber: publishRequests.prNumber,
      prUrl: publishRequests.prUrl,
    })
    .from(publishRequests)
    .where(inArray(publishRequests.contentRevisionId, revisionIds))
    .orderBy(desc(publishRequests.updatedAt), desc(publishRequests.createdAt))
    .all();
  for (const row of rows) {
    if (!row.revisionId || map.has(row.revisionId)) continue;
    map.set(row.revisionId, { prNumber: row.prNumber, prUrl: row.prUrl });
  }
  return map;
}

/**
 * Monta a consulta de `recentActivity`: os 6 eventos mais recentes de
 * `revision_events` (fonte exclusiva), com o nome do ator (`users.name`) e o
 * título do rascunho/página relacionado. O escritor só vê eventos de revisões
 * criadas por ele (`content_revisions.created_by = sessão`); revisor e
 * webmaster têm escopo global.
 *
 * Extraída do handler para o teste de regressão do achado A10
 * (`dashboard.test.ts`) rodar `EXPLAIN QUERY PLAN` no SQL real do drizzle,
 * sem duplicar a consulta — o índice `idx_revision_events_created_at`
 * (migração 0014) é o que evita `SCAN` + `TEMP B-TREE` no escopo global.
 *
 * @param db Banco do CMS.
 * @param user Sessão autenticada (`id` e `role`; nunca vêm de query string).
 * @returns Query drizzle ordenada por `created_at DESC` e limitada a 6 linhas.
 * @example
 * ```ts
 * const rows = await buildRecentActivityQuery(db, user).all();
 * ```
 */
export function buildRecentActivityQuery(
  db: CmsDatabase,
  user: { id: string; role: UserRole },
) {
  const eventQuery = db
    .select({
      id: revisionEvents.id,
      eventType: revisionEvents.eventType,
      actorId: revisionEvents.actorId,
      fromStatus: revisionEvents.fromStatus,
      toStatus: revisionEvents.toStatus,
      note: revisionEvents.note,
      createdAt: revisionEvents.createdAt,
      actorName: users.name,
      contentTitle: contentRevisions.title,
      pageTitle: pageRevisions.title,
    })
    .from(revisionEvents)
    .leftJoin(users, eq(revisionEvents.actorId, users.id))
    .leftJoin(contentRevisions, eq(revisionEvents.contentRevisionId, contentRevisions.id))
    .leftJoin(pageRevisions, eq(revisionEvents.pageRevisionId, pageRevisions.id));

  const scoped =
    user.role === 'escritor'
      ? eventQuery.where(eq(contentRevisions.createdBy, user.id))
      : eventQuery;

  return scoped.orderBy(desc(revisionEvents.createdAt)).limit(RECENT_ACTIVITY_LIMIT);
}

/**
 * Router do dashboard montado em `/api/dashboard` (autenticado).
 *
 * Rota única: `GET /summary` — **sem parâmetros**; papel e id vêm só da sessão
 * (`c.get('user')`, R13). `recentActivity` lê exclusivamente `revision_events`
 * (R6: sem `audit_logs`, sem `actorEmail`). Falha de leitura ⇒ `500
 * DASHBOARD_SUMMARY_FAILED` (spec §2.3).
 *
 * @param options Banco e logger injetáveis.
 * @returns Hono router do dashboard.
 * @example
 * ```http
 * GET /api/dashboard/summary → 200 { "role": "webmaster", "kpis": { "activeDrafts": 7, … }, … }
 * GET /api/dashboard/summary → 401 { "error": "MISSING_ACCESS_TOKEN", … }
 * ```
 */
export function createDashboardRouter({ db, logger }: DashboardRouterOptions) {
  const router = new Hono<AppEnv>();

  router.get('/summary', async (c) => {
    const user = c.get('user');
    const now = new Date();
    const nowMs = now.getTime();
    const generatedAt = now.toISOString();

    try {
      // --- KPIs: 4 contagens agregadas + acervo global (sem N+1).
      const countRevisions = async (statuses: readonly EditorialStatus[], sinceIso?: string) => {
        const scope = revisionScope(user, statuses);
        const where = sinceIso
          ? and(scope, gte(contentRevisions.createdAt, sinceIso))
          : scope;
        const row = await db
          .select({ total: sql<number>`count(*)` })
          .from(contentRevisions)
          .where(where)
          .get();
        return toCount(row);
      };

      const deltaCutoff = new Date(nowMs - DELTA_WINDOW_MS).toISOString();
      const [activeDrafts, activeDraftsDelta7d, inReviewCount, openPrsCount, publishedCatalogCount] =
        await Promise.all([
          countRevisions(ACTIVE_DRAFT_STATUSES),
          countRevisions(ACTIVE_DRAFT_STATUSES, deltaCutoff),
          countRevisions(['in_review']),
          countRevisions(['pr_open']),
          db
            .select({ total: sql<number>`count(*)` })
            .from(contentItems)
            .where(
              and(
                eq(contentItems.lifecycleStatus, 'publicado'),
                isNull(contentItems.deletedAt),
              ),
            )
            .get()
            .then(toCount),
        ]);

      // --- actionItems: review (global para revisor/webmaster) → fix_rejected (próprio)
      // → merge_pr (webmaster). Cada consulta já vem limitada e ordenada.
      const [reviewRows, fixRows, mergeRows] = await Promise.all([
        user.role === 'escritor' ? Promise.resolve([]) : fetchActionRows(db, 'in_review'),
        fetchActionRows(db, 'changes_requested', user.id),
        user.role === 'webmaster' ? fetchActionRows(db, 'pr_open') : Promise.resolve([]),
      ]);

      const candidates: { kind: DashboardActionItemKind; row: ActionRow }[] = [
        ...reviewRows.map((row) => ({ kind: 'review' as const, row })),
        ...fixRows.map((row) => ({ kind: 'fix_rejected' as const, row })),
        ...mergeRows.map((row) => ({ kind: 'merge_pr' as const, row })),
      ]
        .sort(
          (a, b) =>
            ACTION_KIND_RANK[a.kind] - ACTION_KIND_RANK[b.kind] ||
            b.row.updatedAt.localeCompare(a.row.updatedAt),
        )
        .slice(0, ACTION_ITEMS_LIMIT);

      const prMap = await loadPublishRequestMap(
        db,
        candidates.filter((item) => item.kind === 'merge_pr').map((item) => item.row.id),
      );

      const actionItems: DashboardActionItem[] = candidates.map(({ kind, row }) => {
        const pr = prMap.get(row.id);
        return {
          id: row.id,
          kind,
          title: row.title,
          targetType: row.targetType as DraftTargetType,
          subtitle: actionSubtitle(kind, row, nowMs),
          draftId: row.id,
          prNumber: pr?.prNumber ?? null,
          prUrl: pr?.prUrl ?? null,
          updatedAt: row.updatedAt,
        };
      });

      // --- recentDrafts: sempre do próprio usuário, sem excluídos, sem bodyMdx.
      const recentDraftRows = await db
        .select({
          id: contentRevisions.id,
          title: contentRevisions.title,
          targetType: contentItems.contentType,
          status: contentRevisions.workflowStatus,
          updatedAt: contentRevisions.updatedAt,
        })
        .from(contentRevisions)
        .innerJoin(contentItems, eq(contentRevisions.contentItemId, contentItems.id))
        .where(and(eq(contentRevisions.createdBy, user.id), isNull(contentRevisions.deletedAt)))
        .orderBy(desc(contentRevisions.updatedAt))
        .limit(RECENT_DRAFTS_LIMIT)
        .all();

      // --- recentActivity: exclusivamente revision_events; ator só por users.name.
      const eventRows = await buildRecentActivityQuery(db, user).all();

      const recentActivity: DashboardRecentActivityItem[] = eventRows.map((row) => ({
        id: row.id,
        actorName: displayName(row.actorName),
        summary: mapRevisionEventToHistory(row, null).label,
        context: row.contentTitle ?? row.pageTitle ?? '',
        createdAt: row.createdAt,
      }));

      const response: DashboardSummaryResponse = {
        generatedAt,
        role: user.role,
        kpis: {
          activeDrafts,
          activeDraftsDelta7d,
          inReviewCount,
          openPrsCount,
          publishedCatalogCount,
        },
        sidebarBadges: {
          drafts: activeDrafts,
          review: user.role === 'escritor' ? 0 : inReviewCount,
        },
        actionItems,
        recentDrafts: recentDraftRows.map((row) => ({
          id: row.id,
          title: row.title,
          targetType: row.targetType as DraftTargetType,
          status: row.status as EditorialStatus,
          updatedAt: row.updatedAt,
        })),
        recentActivity,
      };

      return c.json(response);
    } catch (error) {
      logger?.error('dashboard.summary.failed', {
        message: error instanceof Error ? error.message : String(error),
      });
      return c.json(
        { error: 'DASHBOARD_SUMMARY_FAILED', message: DASHBOARD_SUMMARY_FAILED_MESSAGE },
        500,
      );
    }
  });

  return router;
}
