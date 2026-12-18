import { Hono } from 'hono';
import { requireRole } from '../auth/middleware.js';
import { recordAuditLog, withTransaction, type CmsDatabase } from '../db/client.js';
import { siteSettings } from '../db/schema.js';
import {
  CloudflareApiError,
  CloudflareMaintenanceService,
  MaintenanceNotConfiguredError,
} from '../services/cloudflare-maintenance.js';
import type { Logger } from '../observability/logger.js';
import type { AppEnv } from '../types.js';

/** Chave de `site_settings` que espelha o estado do modo manutenção. */
export const MAINTENANCE_SETTING_KEY = 'maintenance.enabled';

/** Ação registrada em `audit_logs` a cada alternância do modo manutenção. */
export const MAINTENANCE_TOGGLE_ACTION = 'maintenance.toggled';

/** Dependências do router do webmaster. */
export interface WebmasterRouterOptions {
  /** Banco do CMS. */
  db: CmsDatabase;
  /** Logger estruturado (falhas da Cloudflare com o token redigido). */
  logger?: Logger;
  /** Serviço do toggle injetável (testes); default: cliente real da CF Rulesets API. */
  maintenanceService?: CloudflareMaintenanceService;
}

interface ToggleInput {
  enabled: boolean;
}

/**
 * Valida o corpo do toggle (`{ enabled: boolean, confirm: true }`), sem depender de
 * Zod (o contrato ainda não está publicado em `@estudemarxismo/shared`). Devolve os
 * erros no formato `fieldErrors` usado pelo resto da API.
 */
function parseToggleInput(
  raw: unknown,
): { ok: true; value: ToggleInput } | { ok: false; issues: Record<string, string[]> } {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const issues: Record<string, string[]> = {};
  if (typeof obj.enabled !== 'boolean') {
    issues.enabled = ['Informe o estado desejado como booleano (true/false).'];
  }
  if (obj.confirm !== true) {
    issues.confirm = ['É necessário confirmar a ação (confirm: true).'];
  }
  if (Object.keys(issues).length > 0) return { ok: false, issues };
  return { ok: true, value: { enabled: obj.enabled as boolean } };
}

/** Upsert do espelho local em `site_settings` (grupo `maintenance`). */
async function persistMaintenanceState(
  db: CmsDatabase,
  enabled: boolean,
  actorId: string,
  now: string,
): Promise<void> {
  await db
    .insert(siteSettings)
    .values({
      key: MAINTENANCE_SETTING_KEY,
      groupCode: 'maintenance',
      valueType: 'boolean',
      valueText: String(enabled),
      description: 'Espelho do modo manutenção do portal (a fonte de verdade é a regra na Cloudflare).',
      updatedBy: actorId,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: { valueText: String(enabled), updatedBy: actorId, updatedAt: now },
    })
    .run();
}

/**
 * Traduz uma exceção do serviço de manutenção para o contrato HTTP da API:
 * `503 MAINTENANCE_NOT_CONFIGURED` (com `hint`) e `502 CLOUDFLARE_API_ERROR`
 * (com o `code` da CF, sem token). Erros inesperados sobem para o boundary central.
 */
function maintenanceErrorResponse(
  error: unknown,
): { status: 502 | 503; body: Record<string, unknown> } | null {
  if (error instanceof MaintenanceNotConfiguredError) {
    return {
      status: 503,
      body: {
        error: 'MAINTENANCE_NOT_CONFIGURED',
        message: error.message,
        hint: error.hint,
      },
    };
  }
  if (error instanceof CloudflareApiError) {
    return {
      status: 502,
      body: { error: 'CLOUDFLARE_API_ERROR', message: error.message, cfCode: error.cfCode },
    };
  }
  return null;
}

/**
 * Router do webmaster montado em `/api/webmaster` (autenticado).
 *
 * Rotas: `GET /maintenance` (qualquer papel autenticado) e
 * `POST /maintenance/toggle` (**apenas `webmaster`**).
 *
 * @param options Banco, logger e serviço de manutenção injetável.
 * @returns Hono router do webmaster.
 * @example
 * ```http
 * GET  /api/webmaster/maintenance        → 200 { "enabled": false, "ruleId": "…", "configured": true }
 * GET  /api/webmaster/maintenance        → 200 { "enabled": null, "configured": false }   // sem envs
 * POST /api/webmaster/maintenance/toggle → 200 { "enabled": true, … }                    // webmaster
 * POST /api/webmaster/maintenance/toggle → 503 { "error": "MAINTENANCE_NOT_CONFIGURED" } // sem envs
 * ```
 */
export function createWebmasterRouter(options: WebmasterRouterOptions) {
  const router = new Hono<AppEnv>();
  const { db } = options;
  const maintenanceService =
    options.maintenanceService ?? new CloudflareMaintenanceService({ logger: options.logger });

  router.get('/maintenance', async (c) => {
    if (!maintenanceService.isConfigured()) {
      return c.json({ enabled: null, configured: false });
    }
    try {
      const state = await maintenanceService.getState();
      return c.json({ ...state, configured: true });
    } catch (error) {
      const mapped = maintenanceErrorResponse(error);
      if (mapped) return c.json(mapped.body, mapped.status);
      throw error;
    }
  });

  router.post('/maintenance/toggle', requireRole('webmaster'), async (c) => {
    const raw = await c.req.json().catch(() => null);
    const parsed = parseToggleInput(raw);
    if (!parsed.ok) {
      return c.json({ error: 'VALIDATION_ERROR', issues: parsed.issues }, 400);
    }

    let result;
    try {
      result = await maintenanceService.setEnabled(parsed.value.enabled);
    } catch (error) {
      const mapped = maintenanceErrorResponse(error);
      if (mapped) return c.json(mapped.body, mapped.status);
      throw error;
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    await withTransaction(db, async () => {
      await persistMaintenanceState(db, result.enabled, actor.id, now);
      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: MAINTENANCE_TOGGLE_ACTION,
        entityType: 'site_setting',
        entityId: MAINTENANCE_SETTING_KEY,
        metadata: {
          ruleId: result.ruleId,
          from: result.previousEnabled,
          to: result.enabled,
          changed: result.changed,
        },
      });
    });

    return c.json({
      enabled: result.enabled,
      ruleId: result.ruleId,
      updatedAt: result.updatedAt,
      configured: true,
    });
  });

  return router;
}
