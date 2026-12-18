import { createHmac, timingSafeEqual } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import type { Context } from 'hono';
import { recordAuditLog, withTransaction, type CmsDatabase } from '../db/client.js';
import { contentItems, contentRevisions, publishRequests } from '../db/schema.js';
import { EDITORIAL_BRANCH_PREFIX, type SiteRepoService } from '../git/site-repo.js';
import type { EditorialStatus } from '@estudemarxismo/shared';
import { findDraftRecordById, recordRevisionEvent } from '../services/content-repository.js';
import { isWorkflowTransitionAllowed } from '../services/editorial-workflow.js';
import type { AppEnv } from '../types.js';

/**
 * Webhook GitHub → CMS (Issue #45, Etapa 0.10).
 *
 * Fecha o ciclo de publicação: quando o PR `editorial/*` é mesclado, o GitHub
 * notifica este endpoint e o CMS transita `pr_open → published` pela MÁQUINA DE
 * ESTADOS (`editorial-workflow`), gravando `revision_events` + `audit_log`.
 *
 * Segurança:
 * - exige `GITHUB_WEBHOOK_SECRET`; ausente → 503 e rota inativa (nunca aceitar
 *   payload sem verificação de origem).
 * - valida `X-Hub-Signature-256` (HMAC-SHA256 do corpo cru) em tempo constante.
 * - idempotente: reenvio do GitHub para um PR já processado é no-op.
 *
 * **A rota é pública na APLICAÇÃO, mas precisa de política de *Bypass* no
 * Cloudflare Access** (como `/api/health`): o host do painel está atrás do Access
 * e, sem o bypass, o GitHub recebe `302` para a tela de login — a entrega aparece
 * como `200` (a página de login) mas o handler **nunca roda**. Ver
 * `docs/runbooks/github-app.md` §1.2 e `docs/arquitetura-cms.md` § webhooks.
 */

/** E-mail sintético gravado em `audit_logs.actor_email_snapshot` para eventos do webhook. */
export const GITHUB_WEBHOOK_ACTOR_EMAIL = 'github-webhook@estudemarxismo.com.br';

/** Subconjunto do payload do evento `pull_request` do GitHub consumido pelo webhook. */
export interface GitHubPullRequestPayload {
  action?: string;
  number?: number;
  pull_request?: {
    number?: number;
    merged?: boolean;
    merged_at?: string | null;
    merge_commit_sha?: string | null;
    html_url?: string;
    merged_by?: { login?: string } | null;
    head?: { ref?: string; sha?: string } | null;
    base?: { ref?: string } | null;
    user?: { login?: string } | null;
  } | null;
  repository?: { full_name?: string } | null;
}

/** Logger mínimo aceito pelo router de webhooks (subconjunto do `Logger` estruturado). */
export interface WebhookLogger {
  /** Linha informativa (`webhook.received`, `webhook.published`…). */
  info?: (message: string, context?: Record<string, unknown>) => void;
  /** Linha de atenção (`webhook.publish_request_not_found`, falha de poda…). */
  warn: (message: string, context?: Record<string, unknown>) => void;
}

/** Verifica `X-Hub-Signature-256` = `sha256=<hmac>` sobre o corpo cru. */
export function verifyGitHubSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string,
): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const expected = `sha256=${createHmac('sha256', secret).update(rawBody, 'utf-8').digest('hex')}`;
  const received = Buffer.from(signatureHeader, 'utf-8');
  const wanted = Buffer.from(expected, 'utf-8');
  if (received.length !== wanted.length) {
    return false;
  }
  return timingSafeEqual(received, wanted);
}

/** Dependências do router de webhooks. */
export interface WebhooksRouterOptions {
  db: CmsDatabase;
  siteRepo?: SiteRepoService;
  /** Default: `process.env.GITHUB_WEBHOOK_SECRET`. */
  webhookSecret?: string;
  logger?: WebhookLogger;
}

/**
 * `true` quando o payload representa um PR **mesclado**.
 *
 * O GitHub envia `pull_request.merged: true` **e** `pull_request.merged_at`
 * preenchido no evento `closed`. Aceitar qualquer um dos dois torna o handler
 * resiliente a payloads que omitam um dos campos (o `merged_at` é o marcador
 * canônico de merge no REST do GitHub).
 *
 * @param pr Bloco `pull_request` do payload (pode ser `null`).
 * @returns `true` quando há evidência de merge.
 */
function isMergedPullRequest(pr: GitHubPullRequestPayload['pull_request']): boolean {
  if (pr?.merged === true) return true;
  return typeof pr?.merged_at === 'string' && pr.merged_at.length > 0;
}

/** Contexto da transição de um PR **fechado sem merge** (`pr_open → changes_requested`). */
interface ClosedWithoutMergeContext {
  db: CmsDatabase;
  logger: WebhookLogger;
  revisionId: string;
  itemId: string;
  fromStatus: EditorialStatus;
  publishRequestId: string;
  actorId: string;
  prNumber?: number;
  branchName: string | null;
}

/**
 * Trata um PR `closed` **sem merge** (branch abandonada/recusada): devolve o
 * rascunho para ajustes em vez de deixá-lo preso em `pr_open` para sempre.
 *
 * A máquina de estados permite `pr_open → changes_requested`
 * (`editorial-workflow.ts`); a transação grava `content_revisions.workflow_status`,
 * `publish_requests.pr_status = 'closed'`, um `revision_events` (`changes_requested`)
 * e a auditoria (`draft.pr_closed`). Idempotente para reenvios do GitHub.
 *
 * @param c Contexto Hono da requisição.
 * @param context Banco, revisão/item, status de origem e identificadores do PR.
 * @returns `200` quando transita (ou já estava em `changes_requested`); `202` quando a transição não é permitida.
 */
async function handleClosedWithoutMerge(
  c: Context<AppEnv>,
  context: ClosedWithoutMergeContext,
): Promise<Response> {
  const {
    db,
    logger,
    revisionId,
    itemId,
    fromStatus,
    publishRequestId,
    actorId,
    prNumber,
    branchName,
  } = context;

  // Idempotência: reenvio do GitHub para um PR já processado não duplica eventos.
  if (fromStatus === 'changes_requested') {
    return c.json(
      { handled: true, status: 'changes_requested', idempotent: true, prNumber, branchName },
      200,
    );
  }

  // Só `pr_open` (e `in_review`) podem voltar para ajustes; qualquer outro status
  // (ex.: já `published`) é ignorado sem tocar no banco.
  if (!isWorkflowTransitionAllowed(fromStatus, 'changes_requested')) {
    return c.json(
      { handled: false, reason: 'invalid_transition', fromStatus, prNumber },
      202,
    );
  }

  const now = new Date().toISOString();
  await withTransaction(db, async () => {
    await db
      .update(contentRevisions)
      .set({ workflowStatus: 'changes_requested', updatedAt: now })
      .where(eq(contentRevisions.id, revisionId))
      .run();

    await db
      .update(publishRequests)
      .set({ prStatus: 'closed', updatedAt: now })
      .where(eq(publishRequests.id, publishRequestId))
      .run();

    await recordRevisionEvent(db, {
      contentItemId: itemId,
      contentRevisionId: revisionId,
      actorId,
      eventType: 'changes_requested',
      fromStatus,
      toStatus: 'changes_requested',
      note: `PR #${prNumber} fechado sem merge (webhook GitHub)`,
      createdAt: now,
    });

    await recordAuditLog(db, {
      actorId: null,
      actorEmail: GITHUB_WEBHOOK_ACTOR_EMAIL,
      action: 'draft.pr_closed',
      entityType: 'draft',
      entityId: revisionId,
      metadata: { source: 'github_webhook', prNumber, branchName },
    });
  });

  logger.info?.('webhook.changes_requested', { prNumber, revisionId });
  return c.json({ handled: true, status: 'changes_requested', prNumber, branchName }, 200);
}

/**
 * Router de webhooks montado em `/api/webhooks` — PÚBLICO, validado por HMAC.
 *
 * `POST /github` (evento `pull_request`):
 * - `action: closed` + `merged: true` → transita `pr_open → published` pela máquina
 *   de estados, grava `revision_events` + `audit_log` e poda a branch `editorial/*`;
 * - `action: closed` + `merged: false` → transita `pr_open → changes_requested`
 *   (rascunho volta para ajustes, não fica preso em `pr_open`);
 * - demais eventos/ações → `202` ignorado.
 *
 * Idempotente para reenvios. **Precisa de política de *Bypass* no Cloudflare Access**
 * (ver o cabeçalho do módulo).
 *
 * @param options Banco, motor Git do site, segredo do webhook e logger.
 * @returns Hono router do webhook (`503` quando o segredo não está configurado).
 * @example
 * ```http
 * POST /api/webhooks/github   (X-Hub-Signature-256: sha256=…)
 * → 200 { "handled": true, "status": "published", "prNumber": 12 }
 * ```
 */
export function createWebhooksRouter(options: WebhooksRouterOptions) {
  const router = new Hono<AppEnv>();
  const logger: WebhookLogger = options.logger ?? console;
  const secret = (options.webhookSecret ?? process.env.GITHUB_WEBHOOK_SECRET ?? '').trim();

  /* eslint-disable-next-line complexity -- legado (complexidade 23 > 20): refatoração pendente (#71). */
  router.post('/github', async (c) => {
    if (!secret) {
      logger.warn(
        '[webhook] GITHUB_WEBHOOK_SECRET ausente: a rota POST /api/webhooks/github está inativa (503). ' +
          'Configure o secret no GitHub App e no ambiente do CMS.',
      );
      return c.json(
        {
          error: 'WEBHOOK_NOT_CONFIGURED',
          message:
            'Webhook do GitHub não configurado no servidor (GITHUB_WEBHOOK_SECRET ausente).',
        },
        503,
      );
    }

    const rawBody = await c.req.text();
    const signature = c.req.header('x-hub-signature-256');
    if (!verifyGitHubSignature(rawBody, signature, secret)) {
      return c.json(
        { error: 'INVALID_SIGNATURE', message: 'Assinatura do webhook inválida.' },
        401,
      );
    }

    const event = c.req.header('x-github-event');
    if (event !== 'pull_request') {
      return c.json({ handled: false, reason: 'ignored_event', event: event ?? null }, 202);
    }

    let payload: GitHubPullRequestPayload;
    try {
      payload = JSON.parse(rawBody) as GitHubPullRequestPayload;
    } catch {
      return c.json({ error: 'INVALID_PAYLOAD', message: 'Corpo JSON inválido.' }, 400);
    }

    const pr = payload.pull_request;
    if (payload.action !== 'closed') {
      return c.json({ handled: false, reason: 'ignored_action', action: payload.action ?? null }, 202);
    }

    const merged = isMergedPullRequest(pr);
    const prNumber = typeof pr?.number === 'number' ? pr.number : payload.number;
    const branchName = pr?.head?.ref ?? null;

    logger.info?.('webhook.received', {
      action: payload.action,
      merged,
      prNumber,
      branchName,
    });

    const publishRequest = await findPublishRequest(options.db, { prNumber, branchName });
    if (!publishRequest || !publishRequest.contentRevisionId) {
      // Sem `publish_requests` correspondente não há o que transitar. Log explícito
      // (antes silencioso) para o operador correlacionar a entrega do GitHub com o CMS.
      logger.warn('webhook.publish_request_not_found', { prNumber, branchName, merged });
      return c.json({ handled: false, reason: 'publish_request_not_found', prNumber }, 202);
    }

    const revisionId = publishRequest.contentRevisionId;
    const record = await findDraftRecordById(options.db, revisionId);
    if (!record || record.kind !== 'content') {
      logger.warn('webhook.revision_not_found', { prNumber, revisionId });
      return c.json({ handled: false, reason: 'revision_not_found', prNumber }, 202);
    }

    // PR fechado SEM merge: devolve o rascunho para ajustes (não o deixa preso em
    // `pr_open`). Caminho separado do merge — não depende da branch remota (o
    // lookup acima usa `pr_number` primeiro).
    if (!merged) {
      return handleClosedWithoutMerge(c, {
        db: options.db,
        logger,
        revisionId,
        itemId: record.item.id,
        fromStatus: record.draft.status,
        publishRequestId: publishRequest.id,
        actorId: publishRequest.requestedBy,
        prNumber,
        branchName,
      });
    }

    // Idempotência: reenvio do GitHub para um PR já processado não duplica eventos.
    if (record.draft.status === 'published') {
      return c.json(
        { handled: true, status: 'published', idempotent: true, prNumber, branchName },
        200,
      );
    }

    // Máquina de estados (#39): só `pr_open → published` é aceito aqui. Qualquer
    // outro status (ex.: PR fechado sem merge já tratado, revisão arquivada) é ignorado.
    if (!isWorkflowTransitionAllowed(record.draft.status, 'published')) {
      return c.json(
        {
          handled: false,
          reason: 'invalid_transition',
          fromStatus: record.draft.status,
          prNumber,
        },
        202,
      );
    }

    const now = new Date().toISOString();
    const actorId = publishRequest.requestedBy;

    await withTransaction(options.db, async () => {
      await options.db
        .update(contentRevisions)
        .set({ workflowStatus: 'published', updatedAt: now })
        .where(eq(contentRevisions.id, revisionId))
        .run();

      await options.db
        .update(contentItems)
        .set({ publishedRevisionId: revisionId, lifecycleStatus: 'publicado', updatedAt: now })
        .where(eq(contentItems.id, record.item.id))
        .run();

      await options.db
        .update(publishRequests)
        .set({ prStatus: 'merged', ciStatus: 'success', mergedAt: now, updatedAt: now })
        .where(eq(publishRequests.id, publishRequest.id))
        .run();

      await recordRevisionEvent(options.db, {
        contentItemId: record.item.id,
        contentRevisionId: revisionId,
        actorId,
        eventType: 'published',
        fromStatus: record.draft.status,
        toStatus: 'published',
        note: `PR #${prNumber} mesclado (webhook GitHub)`,
        createdAt: now,
      });

      await recordAuditLog(options.db, {
        actorId: null,
        actorEmail: GITHUB_WEBHOOK_ACTOR_EMAIL,
        action: 'draft.pr_merged',
        entityType: 'draft',
        entityId: revisionId,
        metadata: {
          source: 'github_webhook',
          prNumber,
          branchName,
          mergeCommitSha: pr?.merge_commit_sha ?? null,
          mergedBy: pr?.merged_by?.login ?? null,
        },
      });
    });

    // Prune (#45): só apaga `editorial/<slug>` depois de merge confirmado. Falha
    // na limpeza não invalida o webhook (o CMS já registrou o published).
    let branchPruned = false;
    if (branchName && branchName.startsWith(EDITORIAL_BRANCH_PREFIX) && options.siteRepo) {
      try {
        branchPruned = await options.siteRepo.deleteRemoteBranch(branchName);
      } catch (error) {
        logger.warn(
          `[webhook] falha ao podar branch ${branchName} após merge do PR #${prNumber}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    logger.info?.('webhook.published', { prNumber, revisionId, branchPruned });
    return c.json(
      { handled: true, status: 'published', prNumber, branchName, branchPruned },
      200,
    );
  });

  return router;
}

async function findPublishRequest(
  db: CmsDatabase,
  keys: { prNumber?: number; branchName?: string | null },
) {
  if (typeof keys.prNumber === 'number') {
    const byPr = await db
      .select()
      .from(publishRequests)
      .where(eq(publishRequests.prNumber, keys.prNumber))
      .orderBy(desc(publishRequests.createdAt))
      .get();
    if (byPr) return byPr;
  }
  if (keys.branchName) {
    return db
      .select()
      .from(publishRequests)
      .where(eq(publishRequests.branchName, keys.branchName))
      .orderBy(desc(publishRequests.createdAt))
      .get();
  }
  return undefined;
}
