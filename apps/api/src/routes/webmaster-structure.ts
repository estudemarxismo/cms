import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { EditorialStatusSchema, type EditorialStatus } from '@estudemarxismo/shared';
import { requireRole } from '../auth/middleware.js';
import { recordAuditLog, withTransaction, type CmsDatabase } from '../db/client.js';
import {
  faqGroups,
  faqItems,
  navigationItems,
  navigationMenus,
  siteSettings,
} from '../db/schema.js';
import { generateUuidV7 } from '../db/uuid.js';
import { parsePagination } from '../http/pagination.js';
import {
  MANAGED_SETTING_GROUP,
  SITE_SETTING_GROUPS,
  SITE_SETTING_VALUE_TYPES,
  canEditStructureRow,
  isStructureTransitionAllowed,
  structureAuditAction,
  structureTransitionReason,
  validateSiteSettingValue,
  type StructureEntityType,
} from '../services/structure-workflow.js';
import { HREF_POLICY_MESSAGE, isAllowedHref } from '../services/site-routes.js';
import type { AppEnv } from '../types.js';

/** Linha de `navigation_menus` (tipo inferido do schema Drizzle). */
type NavigationMenuRow = typeof navigationMenus.$inferSelect;
/** Linha de `navigation_items` (tipo inferido do schema Drizzle). */
type NavigationItemRow = typeof navigationItems.$inferSelect;
/** Linha de `faq_groups` (tipo inferido do schema Drizzle). */
type FaqGroupRow = typeof faqGroups.$inferSelect;
/** Linha de `faq_items` (tipo inferido do schema Drizzle). */
type FaqItemRow = typeof faqItems.$inferSelect;
/** Linha de `site_settings` (tipo inferido do schema Drizzle). */
type SiteSettingRow = typeof siteSettings.$inferSelect;

// ---------------------------------------------------------------------------
// Schemas de entrada (Zod INLINE — contrato ainda não publicado no shared; ver
// Issue #51. Trocar pelo schema do pacote quando a release sair.)
// ---------------------------------------------------------------------------

/** Kinds válidos de item de navegação (espelha o `CHECK` da migração 0001). */
export const NavigationItemKindSchema = z.enum(['link', 'group', 'cta']);

/**
 * `true` para href ausente (`null`/`undefined`/`''`) ou dentro da allowlist de
 * esquema do portal (achado W3). O "tem destino" obrigatório continua sendo
 * regra do serializador no publish — a borda não conhece o registro de rotas.
 */
function isAllowedHrefInput(value: string | null | undefined): boolean {
  return value == null || value === '' || isAllowedHref(value);
}

/** Campo de destino (`href`/`linkHref`) com a allowlist de esquema aplicada. */
const HrefInputSchema = z
  .string()
  .trim()
  .max(1000)
  .nullish()
  .refine(isAllowedHrefInput, { message: `Destino não permitido. ${HREF_POLICY_MESSAGE}` });

/**
 * Charset aceito para `navigation_menus.code`.
 *
 * O código vira sufixo do nome da branch de publicação
 * (`editorial/navigation-<code>`, `editorial/footer-<code>`), então precisa ser
 * um ref válido no Git: minúsculas, dígitos, hífen e underscore, começando por
 * letra ou dígito (sem espaço, `..`, `/`, maiúscula nem hífen inicial).
 */
export const NAVIGATION_MENU_CODE_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/** Corpo de `POST /api/webmaster/navigation/menus`. */
export const CreateNavigationMenuInputSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(
      NAVIGATION_MENU_CODE_PATTERN,
      'Use minúsculas, números, hífen ou underscore (ex.: header_main), começando por letra ou número.',
    ),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(1000).nullish(),
});

/** Corpo de `PATCH /api/webmaster/navigation/menus/:id`. */
export const UpdateNavigationMenuInputSchema = CreateNavigationMenuInputSchema.partial();

/** Corpo de `POST /api/webmaster/navigation/items`. */
export const CreateNavigationItemInputSchema = z.object({
  menuId: z.string().trim().min(1),
  parentId: z.string().trim().min(1).nullish(),
  itemKind: NavigationItemKindSchema,
  label: z.string().trim().min(1).max(160),
  href: HrefInputSchema,
  targetPageId: z.string().trim().min(1).nullish(),
  targetContentItemId: z.string().trim().min(1).nullish(),
  isExternal: z.boolean().optional(),
  openInNewTab: z.boolean().optional(),
  position: z.number().int().min(0).optional(),
  isVisible: z.boolean().optional(),
});

/** Corpo de `PATCH /api/webmaster/navigation/items/:id`. */
export const UpdateNavigationItemInputSchema = CreateNavigationItemInputSchema.partial();

/** Corpo de `POST /api/webmaster/faq/groups`. */
export const CreateFaqGroupInputSchema = z.object({
  slug: z.string().trim().min(1).max(80),
  eyebrow: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(200),
  position: z.number().int().min(0).optional(),
});

/** Corpo de `PATCH /api/webmaster/faq/groups/:id`. */
export const UpdateFaqGroupInputSchema = CreateFaqGroupInputSchema.partial();

/** Corpo de `POST /api/webmaster/faq/items`. */
export const CreateFaqItemInputSchema = z.object({
  groupId: z.string().trim().min(1),
  question: z.string().trim().min(1).max(300),
  answer: z.string().trim().min(1).max(4000),
  linkLabel: z.string().trim().max(160).nullish(),
  linkHref: HrefInputSchema,
  position: z.number().int().min(0).optional(),
});

/** Corpo de `PATCH /api/webmaster/faq/items/:id`. */
export const UpdateFaqItemInputSchema = CreateFaqItemInputSchema.partial();

/** Corpo de qualquer rota de transição de status (`POST .../:id/status`). */
export const StructureStatusInputSchema = z.object({
  status: EditorialStatusSchema,
  comment: z.string().trim().max(2000).optional(),
});

/** Corpo de `PUT /api/webmaster/settings/:key` (upsert). */
export const UpsertSiteSettingInputSchema = z.object({
  groupCode: z.enum(SITE_SETTING_GROUPS),
  valueType: z.enum(SITE_SETTING_VALUE_TYPES),
  valueText: z.string().max(20000),
  description: z.string().trim().max(500).optional(),
});

/** Padrão aceito para a `key` de `site_settings` (minúsculas, ponto/hífen/underscore). */
export const SITE_SETTING_KEY_PATTERN = /^[a-z0-9][a-z0-9._-]{0,63}$/;

// ---------------------------------------------------------------------------
// Mapeadores de linha → objeto exposto na API
// ---------------------------------------------------------------------------

/** Mapeia uma linha de `navigation_menus` para o JSON da API. */
export function mapNavigationMenu(row: NavigationMenuRow) {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description ?? null,
    deletedAt: row.deletedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Mapeia uma linha de `navigation_items` para o JSON da API. */
export function mapNavigationItem(row: NavigationItemRow) {
  return {
    id: row.id,
    menuId: row.menuId,
    parentId: row.parentId ?? null,
    itemKind: row.itemKind,
    label: row.label,
    href: row.href ?? null,
    targetPageId: row.targetPageId ?? null,
    targetContentItemId: row.targetContentItemId ?? null,
    isExternal: Boolean(row.isExternal),
    openInNewTab: Boolean(row.openInNewTab),
    position: row.position,
    isVisible: Boolean(row.isVisible),
    workflowStatus: row.workflowStatus,
    deletedAt: row.deletedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Mapeia uma linha de `faq_groups` para o JSON da API. */
export function mapFaqGroup(row: FaqGroupRow) {
  return {
    id: row.id,
    slug: row.slug,
    eyebrow: row.eyebrow,
    title: row.title,
    position: row.position,
    workflowStatus: row.workflowStatus,
    deletedAt: row.deletedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Mapeia uma linha de `faq_items` para o JSON da API. */
export function mapFaqItem(row: FaqItemRow) {
  return {
    id: row.id,
    groupId: row.groupId,
    question: row.question,
    answer: row.answer,
    linkLabel: row.linkLabel ?? null,
    linkHref: row.linkHref ?? null,
    position: row.position,
    workflowStatus: row.workflowStatus,
    deletedAt: row.deletedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Mapeia uma linha de `site_settings` para o JSON da API. */
export function mapSiteSetting(row: SiteSettingRow) {
  return {
    key: row.key,
    groupCode: row.groupCode,
    valueType: row.valueType,
    valueText: row.valueText,
    description: row.description,
    workflowStatus: row.workflowStatus,
    updatedBy: row.updatedBy ?? null,
    updatedAt: row.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// Helpers HTTP
// ---------------------------------------------------------------------------

type Parsed<T> = { ok: true; data: T } | { ok: false; response: Response };

/** Lê e valida o corpo JSON com um schema Zod, devolvendo o contrato de erro padrão. */
async function readJson<T>(c: Context<AppEnv>, schema: z.ZodType<T>): Promise<Parsed<T>> {
  const raw = await c.req.json().catch(() => null);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      response: c.json(
        { error: 'VALIDATION_ERROR', issues: parsed.error.flatten().fieldErrors },
        400,
      ),
    };
  }
  return { ok: true, data: parsed.data };
}

/** Resposta `400 VALIDATION_ERROR` com `fieldErrors` no formato padrão da API. */
function validationError(c: Context<AppEnv>, issues: Record<string, string[]>) {
  return c.json({ error: 'VALIDATION_ERROR', issues }, 400);
}

/** Resposta `404` com o contrato `{ error, message }`. */
function notFound(c: Context<AppEnv>, error: string, message: string) {
  return c.json({ error, message }, 404);
}

/** Resposta `409` com o contrato `{ error, message }`. */
function conflict(c: Context<AppEnv>, error: string, message: string) {
  return c.json({ error, message }, 409);
}

/**
 * `409 REVISION_LOCKED_STRUCTURE` quando a linha estrutural já saiu do CMS rumo ao
 * repositório do site (`pr_open`/`published`); `null` quando a mutação é permitida.
 *
 * O corpo traz o caminho de reabertura (mesmo princípio do `REVISION_LOCKED` dos
 * drafts) — sem isso o operador não saberia como voltar a editar.
 *
 * @param c Contexto Hono.
 * @param currentStatus `workflow_status` (de preferência fresco) da linha.
 * @returns A resposta 409 pronta ou `null`.
 * @example
 * ```ts
 * const locked = revisionLocked(c, existing.workflowStatus);
 * if (locked) return locked;
 * ```
 */
function revisionLocked(c: Context<AppEnv>, currentStatus: string): Response | null {
  const check = canEditStructureRow(currentStatus);
  return check.allowed
    ? null
    : c.json({ error: 'REVISION_LOCKED_STRUCTURE', message: check.reason }, 409);
}

/**
 * Devolve a resposta de conflito de estado quando a linha já está `pr_open`/`published`
 * — leitura FRESCA feita dentro da transação de escrita (um publish concorrente pode
 * ter mudado o estado entre a leitura do início do handler e o `BEGIN IMMEDIATE`, como
 * na Errata 2 do ADR-0010).
 *
 * @param c Contexto Hono.
 * @param row Linha recarregada dentro da transação (ou `undefined` se sumiu).
 * @returns A resposta 409 ou `null` quando a escrita pode prosseguir.
 * @example
 * ```ts
 * const locked = freshRevisionLock(c, await db.select(…).get());
 * if (locked) return locked;
 * ```
 */
function freshRevisionLock(
  c: Context<AppEnv>,
  row: { workflowStatus: string } | undefined,
): Response | null {
  return row ? revisionLocked(c, row.workflowStatus) : null;
}

/** Valida a chave de `site_settings`; devolve o motivo ou `null` quando aceita. */
function invalidSettingKey(key: string): string | null {
  return SITE_SETTING_KEY_PATTERN.test(key)
    ? null
    : 'Use minúsculas com ponto, hífen ou underscore (ex.: brand.name).';
}

/** Dependências do router de estrutura do Webmaster. */
export interface StructureTransitionOptions {
  /** Entidade dona do estado. */
  entityType: StructureEntityType;
  /** Id da linha (ou `key`, no caso de `site_settings`). */
  entityId: string;
  /** Estado atual da linha. */
  currentStatus: string;
  /** Aplica o novo estado na linha. */
  update: (next: EditorialStatus, now: string) => Promise<void>;
  /** Recarrega a linha já atualizada (para a resposta). */
  reload: () => Promise<Record<string, unknown>>;
  /** Chave do objeto na resposta (`item`, `group`, `setting`…). */
  resultKey: string;
  /** Metadados extras no `audit_logs`. */
  extraMetadata?: Record<string, unknown>;
}

/**
 * Executa uma transição de `workflow_status` por linha: valida o corpo, recusa
 * transições proibidas (`403 FORBIDDEN_TRANSITION`), aplica a mudança + trilha de
 * auditoria numa transação e devolve a linha atualizada.
 *
 * @param c Contexto Hono.
 * @param db Banco do CMS.
 * @param options Entidade, estado atual, aplicador e reload.
 * @returns Resposta HTTP com a entidade atualizada ou o erro mapeado.
 */
async function handleStatusTransition(
  c: Context<AppEnv>,
  db: CmsDatabase,
  options: StructureTransitionOptions,
): Promise<Response> {
  const body = await readJson(c, StructureStatusInputSchema);
  if (!body.ok) return body.response;

  const next = body.data.status;
  if (!isStructureTransitionAllowed(options.currentStatus, next)) {
    return c.json(
      {
        error: 'FORBIDDEN_TRANSITION',
        message: structureTransitionReason(options.currentStatus, next),
      },
      403,
    );
  }

  const actor = c.get('user');
  const now = new Date().toISOString();
  await withTransaction(db, async () => {
    await options.update(next, now);
    await recordAuditLog(db, {
      actorId: actor.id,
      actorEmail: actor.email,
      action: structureAuditAction(options.entityType, 'workflow_status_changed'),
      entityType: options.entityType,
      entityId: options.entityId,
      metadata: {
        fromStatus: options.currentStatus,
        toStatus: next,
        ...(body.data.comment ? { note: body.data.comment } : {}),
        ...options.extraMetadata,
      },
    });
  });

  return c.json({ [options.resultKey]: await options.reload() });
}

/**
 * Valida o `parentId` pretendido de um item contra a hierarquia do menu (spec
 * `estrutura-webmaster-workflow` R8): o pai precisa existir (fora do
 * soft-delete), pertencer ao **mesmo menu** do item e não criar ciclo (auto-pai
 * ou descendente como pai). Lê os itens do menu numa única consulta e caminha
 * com um `Map` id → `parentId`, sem N+1 (o serializer, sem esta checagem,
 * promove o item cross-menu ao topo e faz o auto-pai desaparecer do
 * `navigation.ts` publicado).
 *
 * @param c Contexto Hono (para montar a resposta de erro no contrato da API).
 * @param db Banco do CMS.
 * @param item Item que receberá o `parentId` (`id` + `menuId` de origem).
 * @param parentId Id do pai pretendido (já não nulo).
 * @returns `null` quando o pai é válido; `404 NAVIGATION_ITEM_NOT_FOUND` para pai
 * inexistente/soft-deletado/de outro menu; `400 VALIDATION_ERROR` para ciclo.
 * @example
 * ```ts
 * const parentError = await validateNavigationParent(c, db, existing, data.parentId);
 * if (parentError) return parentError;
 * ```
 */
async function validateNavigationParent(
  c: Context<AppEnv>,
  db: CmsDatabase,
  item: { id: string; menuId: string },
  parentId: string,
): Promise<Response | null> {
  const rows = await db
    .select({ id: navigationItems.id, parentId: navigationItems.parentId })
    .from(navigationItems)
    .where(and(eq(navigationItems.menuId, item.menuId), isNull(navigationItems.deletedAt)))
    .all();
  const parents = new Map(rows.map((row) => [row.id, row.parentId ?? null]));
  if (!parents.has(parentId)) {
    return notFound(c, 'NAVIGATION_ITEM_NOT_FOUND', 'Item pai não encontrado neste menu.');
  }

  const cycleMessage =
    'Hierarquia inválida: um item não pode ser subitem de si mesmo nem de um descendente.';
  const seen = new Set<string>();
  let cursor: string | null = parentId;
  while (cursor !== null) {
    if (cursor === item.id) return validationError(c, { parentId: [cycleMessage] });
    if (seen.has(cursor)) break;
    seen.add(cursor);
    cursor = parents.get(cursor) ?? null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

/**
 * Router de **estrutura do site** do Webmaster, montado em `/api/webmaster`
 * (Issue #51 / Fase 3.0): CRUD + workflow por linha das tabelas hoje órfãs
 * `navigation_menus`/`navigation_items`, `faq_groups`/`faq_items` e
 * `site_settings`.
 *
 * Leitura: qualquer papel autenticado. Escrita e transições de status: **apenas
 * `webmaster`**. Toda mudança grava `audit_logs` (quem/az o quê). O publish/PR
 * (serializar para os arquivos do site) fica para as issues #12–#14.
 *
 * @param db Banco do CMS.
 * @returns Hono router da estrutura do site.
 * @example
 * ```http
 * GET    /api/webmaster/navigation/menus        → 200 { "menus": [ … ] }
 * POST   /api/webmaster/navigation/items        → 201 { "item": { "workflowStatus": "draft" } }
 * POST   /api/webmaster/navigation/items/:id/status { "status": "in_review" } → 200 { "item": { … } }
 * PUT    /api/webmaster/settings/brand.name      → 200 { "setting": { … } }
 * ```
 */
export function createWebmasterStructureRouter(db: CmsDatabase) {
  const router = new Hono<AppEnv>();
  const webmasterOnly = requireRole('webmaster');

  // =========================================================================
  // Navegação — menus
  // =========================================================================
  router.get('/navigation/menus', async (c) => {
    const includeDeleted = c.req.query('includeDeleted') === 'true';
    const { limit, offset } = parsePagination(c);
    const base = db.select().from(navigationMenus);
    const rows = includeDeleted
      ? await base.orderBy(asc(navigationMenus.code)).limit(limit).offset(offset).all()
      : await base
          .where(isNull(navigationMenus.deletedAt))
          .orderBy(asc(navigationMenus.code))
          .limit(limit)
          .offset(offset)
          .all();
    return c.json({ menus: rows.map(mapNavigationMenu) });
  });

  router.post('/navigation/menus', webmasterOnly, async (c) => {
    const body = await readJson(c, CreateNavigationMenuInputSchema);
    if (!body.ok) return body.response;

    const clash = await db
      .select({ id: navigationMenus.id })
      .from(navigationMenus)
      .where(and(eq(navigationMenus.code, body.data.code), isNull(navigationMenus.deletedAt)))
      .get();
    if (clash) {
      return conflict(
        c,
        'NAVIGATION_MENU_ALREADY_EXISTS',
        'Já existe um menu ativo com este código.',
      );
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    const id = generateUuidV7();
    await withTransaction(db, async () => {
      await db
        .insert(navigationMenus)
        .values({
          id,
          code: body.data.code,
          title: body.data.title,
          description: body.data.description ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: structureAuditAction('navigation_menu', 'created'),
        entityType: 'navigation_menu',
        entityId: id,
        metadata: { code: body.data.code },
      });
    });

    const created = (await db.select().from(navigationMenus).where(eq(navigationMenus.id, id)).get())!;
    return c.json({ menu: mapNavigationMenu(created) }, 201);
  });

  router.patch('/navigation/menus/:id', webmasterOnly, async (c) => {
    const id = c.req.param('id');
    const existing = await db.select().from(navigationMenus).where(eq(navigationMenus.id, id)).get();
    if (!existing || existing.deletedAt) {
      return notFound(c, 'NAVIGATION_MENU_NOT_FOUND', 'Menu de navegação não encontrado.');
    }

    const body = await readJson(c, UpdateNavigationMenuInputSchema);
    if (!body.ok) return body.response;
    const data = body.data;

    if (data.code && data.code !== existing.code) {
      const clash = await db
        .select({ id: navigationMenus.id })
        .from(navigationMenus)
        .where(
          and(
            eq(navigationMenus.code, data.code),
            ne(navigationMenus.id, id),
            isNull(navigationMenus.deletedAt),
          ),
        )
        .get();
      if (clash) {
        return conflict(
          c,
          'NAVIGATION_MENU_ALREADY_EXISTS',
          'Já existe um menu ativo com este código.',
        );
      }
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    await withTransaction(db, async () => {
      await db
        .update(navigationMenus)
        .set({
          code: data.code ?? existing.code,
          title: data.title ?? existing.title,
          description: data.description !== undefined ? data.description : existing.description,
          updatedAt: now,
        })
        .where(eq(navigationMenus.id, id))
        .run();
      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: structureAuditAction('navigation_menu', 'updated'),
        entityType: 'navigation_menu',
        entityId: id,
        metadata: { fields: Object.keys(data) },
      });
    });

    const updated = (await db.select().from(navigationMenus).where(eq(navigationMenus.id, id)).get())!;
    return c.json({ menu: mapNavigationMenu(updated) });
  });

  router.delete('/navigation/menus/:id', webmasterOnly, async (c) => {
    const id = c.req.param('id');
    const existing = await db.select().from(navigationMenus).where(eq(navigationMenus.id, id)).get();
    if (!existing || existing.deletedAt) {
      return notFound(c, 'NAVIGATION_MENU_NOT_FOUND', 'Menu de navegação não encontrado.');
    }

    const inUse = await db
      .select({ id: navigationItems.id })
      .from(navigationItems)
      .where(and(eq(navigationItems.menuId, id), isNull(navigationItems.deletedAt)))
      .get();
    if (inUse) {
      return conflict(
        c,
        'NAVIGATION_MENU_IN_USE',
        'Este menu ainda tem itens ativos. Remova-os antes de excluí-lo.',
      );
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    await withTransaction(db, async () => {
      await db
        .update(navigationMenus)
        .set({ deletedAt: now, deletedBy: actor.id, updatedAt: now })
        .where(eq(navigationMenus.id, id))
        .run();
      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: structureAuditAction('navigation_menu', 'deleted'),
        entityType: 'navigation_menu',
        entityId: id,
        metadata: { code: existing.code, softDelete: true },
      });
    });

    return c.json({ deleted: true, softDeleted: true, id, deletedAt: now });
  });

  // =========================================================================
  // Navegação — itens
  // =========================================================================
  router.get('/navigation/items', async (c) => {
    const includeDeleted = c.req.query('includeDeleted') === 'true';
    const menuId = c.req.query('menuId');
    const { limit, offset } = parsePagination(c);
    const filters = [includeDeleted ? undefined : isNull(navigationItems.deletedAt)];
    if (menuId) filters.push(eq(navigationItems.menuId, menuId));
    const rows = await db
      .select()
      .from(navigationItems)
      .where(and(...filters.filter((f) => f !== undefined)))
      .orderBy(asc(navigationItems.position), asc(navigationItems.createdAt))
      .limit(limit)
      .offset(offset)
      .all();
    return c.json({ items: rows.map(mapNavigationItem) });
  });

  router.post('/navigation/items', webmasterOnly, async (c) => {
    const body = await readJson(c, CreateNavigationItemInputSchema);
    if (!body.ok) return body.response;
    const data = body.data;

    if (data.targetPageId && data.targetContentItemId) {
      return validationError(c, {
        targetContentItemId: ['Um item não pode apontar para uma página e um conteúdo ao mesmo tempo.'],
      });
    }

    const menu = await db
      .select({ id: navigationMenus.id })
      .from(navigationMenus)
      .where(and(eq(navigationMenus.id, data.menuId), isNull(navigationMenus.deletedAt)))
      .get();
    if (!menu) return notFound(c, 'NAVIGATION_MENU_NOT_FOUND', 'Menu de navegação não encontrado.');

    const id = generateUuidV7();
    if (data.parentId) {
      const parentError = await validateNavigationParent(
        c,
        db,
        { id, menuId: data.menuId },
        data.parentId,
      );
      if (parentError) return parentError;
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    await withTransaction(db, async () => {
      await db
        .insert(navigationItems)
        .values({
          id,
          menuId: data.menuId,
          parentId: data.parentId ?? null,
          itemKind: data.itemKind,
          label: data.label,
          href: data.href ?? null,
          targetPageId: data.targetPageId ?? null,
          targetContentItemId: data.targetContentItemId ?? null,
          isExternal: data.isExternal ?? false,
          openInNewTab: data.openInNewTab ?? false,
          position: data.position ?? 0,
          isVisible: data.isVisible ?? true,
          workflowStatus: 'draft',
          createdAt: now,
          updatedAt: now,
        })
        .run();
      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: structureAuditAction('navigation_item', 'created'),
        entityType: 'navigation_item',
        entityId: id,
        metadata: { menuId: data.menuId, itemKind: data.itemKind, label: data.label },
      });
    });

    const created = (await db.select().from(navigationItems).where(eq(navigationItems.id, id)).get())!;
    return c.json({ item: mapNavigationItem(created) }, 201);
  });

  router.patch('/navigation/items/:id', webmasterOnly, async (c) => {
    const id = c.req.param('id');
    const existing = await db.select().from(navigationItems).where(eq(navigationItems.id, id)).get();
    if (!existing || existing.deletedAt) {
      return notFound(c, 'NAVIGATION_ITEM_NOT_FOUND', 'Item de navegação não encontrado.');
    }

    // W2 do review webmaster: em `pr_open`/`published` a linha já foi enviada ao
    // repositório do site — editar aqui faria o CMS divergir do arquivo versionado.
    const locked = revisionLocked(c, existing.workflowStatus);
    if (locked) return locked;

    const body = await readJson(c, UpdateNavigationItemInputSchema);
    if (!body.ok) return body.response;
    const data = body.data;

    const nextPageId = data.targetPageId !== undefined ? data.targetPageId : existing.targetPageId;
    const nextContentId =
      data.targetContentItemId !== undefined ? data.targetContentItemId : existing.targetContentItemId;
    if (nextPageId && nextContentId) {
      return validationError(c, {
        targetContentItemId: ['Um item não pode apontar para uma página e um conteúdo ao mesmo tempo.'],
      });
    }

    const nextParentId = data.parentId !== undefined ? data.parentId : existing.parentId;
    if (nextParentId) {
      const parentError = await validateNavigationParent(c, db, existing, nextParentId);
      if (parentError) return parentError;
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    const refusal = await withTransaction(db, async (): Promise<Response | null> => {
      // Errata 2 do ADR-0010: o estado é revalidado DENTRO da transação de escrita —
      // um publish concorrente pode ter marcado a linha como `pr_open` entre a leitura
      // do início do handler e o `BEGIN IMMEDIATE`.
      const fresh = await db
        .select({
          workflowStatus: navigationItems.workflowStatus,
          deletedAt: navigationItems.deletedAt,
        })
        .from(navigationItems)
        .where(eq(navigationItems.id, id))
        .get();
      if (!fresh || fresh.deletedAt) {
        return notFound(c, 'NAVIGATION_ITEM_NOT_FOUND', 'Item de navegação não encontrado.');
      }
      const freshLock = freshRevisionLock(c, fresh);
      if (freshLock) return freshLock;

      await db
        .update(navigationItems)
        .set({
          parentId: nextParentId,
          itemKind: data.itemKind ?? existing.itemKind,
          label: data.label ?? existing.label,
          href: data.href !== undefined ? data.href : existing.href,
          targetPageId: nextPageId,
          targetContentItemId: nextContentId,
          isExternal: data.isExternal ?? existing.isExternal,
          openInNewTab: data.openInNewTab ?? existing.openInNewTab,
          position: data.position ?? existing.position,
          isVisible: data.isVisible ?? existing.isVisible,
          updatedAt: now,
        })
        .where(eq(navigationItems.id, id))
        .run();
      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: structureAuditAction('navigation_item', 'updated'),
        entityType: 'navigation_item',
        entityId: id,
        metadata: { fields: Object.keys(data) },
      });
      return null;
    });
    if (refusal) return refusal;

    const updated = (await db.select().from(navigationItems).where(eq(navigationItems.id, id)).get())!;
    return c.json({ item: mapNavigationItem(updated) });
  });

  router.delete('/navigation/items/:id', webmasterOnly, async (c) => {
    const id = c.req.param('id');
    const existing = await db.select().from(navigationItems).where(eq(navigationItems.id, id)).get();
    if (!existing || existing.deletedAt) {
      return notFound(c, 'NAVIGATION_ITEM_NOT_FOUND', 'Item de navegação não encontrado.');
    }

    // W2: soft-delete de linha já publicada também faria o CMS divergir do arquivo.
    const locked = revisionLocked(c, existing.workflowStatus);
    if (locked) return locked;

    const child = await db
      .select({ id: navigationItems.id })
      .from(navigationItems)
      .where(and(eq(navigationItems.parentId, id), isNull(navigationItems.deletedAt)))
      .get();
    if (child) {
      return conflict(
        c,
        'NAVIGATION_ITEM_HAS_CHILDREN',
        'Este item tem subitens ativos. Remova-os antes de excluí-lo.',
      );
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    const refusal = await withTransaction(db, async (): Promise<Response | null> => {
      const fresh = await db
        .select({ workflowStatus: navigationItems.workflowStatus })
        .from(navigationItems)
        .where(eq(navigationItems.id, id))
        .get();
      const freshLock = freshRevisionLock(c, fresh);
      if (freshLock) return freshLock;

      await db
        .update(navigationItems)
        .set({ deletedAt: now, deletedBy: actor.id, updatedAt: now })
        .where(eq(navigationItems.id, id))
        .run();
      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: structureAuditAction('navigation_item', 'deleted'),
        entityType: 'navigation_item',
        entityId: id,
        metadata: { label: existing.label, softDelete: true },
      });
      return null;
    });
    if (refusal) return refusal;

    return c.json({ deleted: true, softDeleted: true, id, deletedAt: now });
  });

  router.post('/navigation/items/:id/status', webmasterOnly, async (c) => {
    const id = c.req.param('id');
    const existing = await db
      .select()
      .from(navigationItems)
      .where(and(eq(navigationItems.id, id), isNull(navigationItems.deletedAt)))
      .get();
    if (!existing) return notFound(c, 'NAVIGATION_ITEM_NOT_FOUND', 'Item de navegação não encontrado.');

    return handleStatusTransition(c, db, {
      entityType: 'navigation_item',
      entityId: id,
      currentStatus: existing.workflowStatus,
      update: async (next, now) => {
        await db
          .update(navigationItems)
          .set({ workflowStatus: next, updatedAt: now })
          .where(eq(navigationItems.id, id))
          .run();
      },
      reload: async () =>
        mapNavigationItem((await db.select().from(navigationItems).where(eq(navigationItems.id, id)).get())!),
      resultKey: 'item',
    });
  });

  // =========================================================================
  // FAQ — grupos
  // =========================================================================
  router.get('/faq/groups', async (c) => {
    const includeDeleted = c.req.query('includeDeleted') === 'true';
    const { limit, offset } = parsePagination(c);
    const base = db.select().from(faqGroups);
    const rows = includeDeleted
      ? await base.orderBy(asc(faqGroups.position), asc(faqGroups.slug)).limit(limit).offset(offset).all()
      : await base
          .where(isNull(faqGroups.deletedAt))
          .orderBy(asc(faqGroups.position), asc(faqGroups.slug))
          .limit(limit)
          .offset(offset)
          .all();
    return c.json({ groups: rows.map(mapFaqGroup) });
  });

  router.post('/faq/groups', webmasterOnly, async (c) => {
    const body = await readJson(c, CreateFaqGroupInputSchema);
    if (!body.ok) return body.response;
    const data = body.data;

    const clash = await db
      .select({ id: faqGroups.id })
      .from(faqGroups)
      .where(and(eq(faqGroups.slug, data.slug), isNull(faqGroups.deletedAt)))
      .get();
    if (clash) return conflict(c, 'FAQ_GROUP_ALREADY_EXISTS', 'Já existe um grupo ativo com este slug.');

    const actor = c.get('user');
    const now = new Date().toISOString();
    const id = generateUuidV7();
    await withTransaction(db, async () => {
      await db
        .insert(faqGroups)
        .values({
          id,
          slug: data.slug,
          eyebrow: data.eyebrow,
          title: data.title,
          position: data.position ?? 0,
          workflowStatus: 'draft',
          createdAt: now,
          updatedAt: now,
        })
        .run();
      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: structureAuditAction('faq_group', 'created'),
        entityType: 'faq_group',
        entityId: id,
        metadata: { slug: data.slug },
      });
    });

    const created = (await db.select().from(faqGroups).where(eq(faqGroups.id, id)).get())!;
    return c.json({ group: mapFaqGroup(created) }, 201);
  });

  router.patch('/faq/groups/:id', webmasterOnly, async (c) => {
    const id = c.req.param('id');
    const existing = await db.select().from(faqGroups).where(eq(faqGroups.id, id)).get();
    if (!existing || existing.deletedAt) {
      return notFound(c, 'FAQ_GROUP_NOT_FOUND', 'Grupo de FAQ não encontrado.');
    }

    // W2: grupo já publicado (`pr_open`/`published`) é somente-leitura.
    const locked = revisionLocked(c, existing.workflowStatus);
    if (locked) return locked;

    const body = await readJson(c, UpdateFaqGroupInputSchema);
    if (!body.ok) return body.response;
    const data = body.data;

    if (data.slug && data.slug !== existing.slug) {
      const clash = await db
        .select({ id: faqGroups.id })
        .from(faqGroups)
        .where(and(eq(faqGroups.slug, data.slug), ne(faqGroups.id, id), isNull(faqGroups.deletedAt)))
        .get();
      if (clash) return conflict(c, 'FAQ_GROUP_ALREADY_EXISTS', 'Já existe um grupo ativo com este slug.');
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    const refusal = await withTransaction(db, async (): Promise<Response | null> => {
      const fresh = await db
        .select({
          workflowStatus: faqGroups.workflowStatus,
          deletedAt: faqGroups.deletedAt,
        })
        .from(faqGroups)
        .where(eq(faqGroups.id, id))
        .get();
      if (!fresh || fresh.deletedAt) {
        return notFound(c, 'FAQ_GROUP_NOT_FOUND', 'Grupo de FAQ não encontrado.');
      }
      const freshLock = freshRevisionLock(c, fresh);
      if (freshLock) return freshLock;

      await db
        .update(faqGroups)
        .set({
          slug: data.slug ?? existing.slug,
          eyebrow: data.eyebrow ?? existing.eyebrow,
          title: data.title ?? existing.title,
          position: data.position ?? existing.position,
          updatedAt: now,
        })
        .where(eq(faqGroups.id, id))
        .run();
      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: structureAuditAction('faq_group', 'updated'),
        entityType: 'faq_group',
        entityId: id,
        metadata: { fields: Object.keys(data) },
      });
      return null;
    });
    if (refusal) return refusal;

    const updated = (await db.select().from(faqGroups).where(eq(faqGroups.id, id)).get())!;
    return c.json({ group: mapFaqGroup(updated) });
  });

  router.delete('/faq/groups/:id', webmasterOnly, async (c) => {
    const id = c.req.param('id');
    const existing = await db.select().from(faqGroups).where(eq(faqGroups.id, id)).get();
    if (!existing || existing.deletedAt) {
      return notFound(c, 'FAQ_GROUP_NOT_FOUND', 'Grupo de FAQ não encontrado.');
    }

    // W2: grupo já publicado (`pr_open`/`published`) é somente-leitura.
    const locked = revisionLocked(c, existing.workflowStatus);
    if (locked) return locked;

    const inUse = await db
      .select({ id: faqItems.id })
      .from(faqItems)
      .where(and(eq(faqItems.groupId, id), isNull(faqItems.deletedAt)))
      .get();
    if (inUse) {
      return conflict(c, 'FAQ_GROUP_IN_USE', 'Este grupo ainda tem perguntas ativas. Remova-as antes de excluí-lo.');
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    const refusal = await withTransaction(db, async (): Promise<Response | null> => {
      const fresh = await db
        .select({ workflowStatus: faqGroups.workflowStatus })
        .from(faqGroups)
        .where(eq(faqGroups.id, id))
        .get();
      const freshLock = freshRevisionLock(c, fresh);
      if (freshLock) return freshLock;

      await db
        .update(faqGroups)
        .set({ deletedAt: now, deletedBy: actor.id, updatedAt: now })
        .where(eq(faqGroups.id, id))
        .run();
      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: structureAuditAction('faq_group', 'deleted'),
        entityType: 'faq_group',
        entityId: id,
        metadata: { slug: existing.slug, softDelete: true },
      });
      return null;
    });
    if (refusal) return refusal;

    return c.json({ deleted: true, softDeleted: true, id, deletedAt: now });
  });

  router.post('/faq/groups/:id/status', webmasterOnly, async (c) => {
    const id = c.req.param('id');
    const existing = await db
      .select()
      .from(faqGroups)
      .where(and(eq(faqGroups.id, id), isNull(faqGroups.deletedAt)))
      .get();
    if (!existing) return notFound(c, 'FAQ_GROUP_NOT_FOUND', 'Grupo de FAQ não encontrado.');

    return handleStatusTransition(c, db, {
      entityType: 'faq_group',
      entityId: id,
      currentStatus: existing.workflowStatus,
      update: async (next, now) => {
        await db.update(faqGroups).set({ workflowStatus: next, updatedAt: now }).where(eq(faqGroups.id, id)).run();
      },
      reload: async () =>
        mapFaqGroup((await db.select().from(faqGroups).where(eq(faqGroups.id, id)).get())!),
      resultKey: 'group',
    });
  });

  // =========================================================================
  // FAQ — perguntas
  // =========================================================================
  router.get('/faq/items', async (c) => {
    const includeDeleted = c.req.query('includeDeleted') === 'true';
    const groupId = c.req.query('groupId');
    const { limit, offset } = parsePagination(c);
    const filters = [includeDeleted ? undefined : isNull(faqItems.deletedAt)];
    if (groupId) filters.push(eq(faqItems.groupId, groupId));
    const rows = await db
      .select()
      .from(faqItems)
      .where(and(...filters.filter((f) => f !== undefined)))
      .orderBy(asc(faqItems.position), asc(faqItems.createdAt))
      .limit(limit)
      .offset(offset)
      .all();
    return c.json({ items: rows.map(mapFaqItem) });
  });

  router.post('/faq/items', webmasterOnly, async (c) => {
    const body = await readJson(c, CreateFaqItemInputSchema);
    if (!body.ok) return body.response;
    const data = body.data;

    const group = await db
      .select({ id: faqGroups.id })
      .from(faqGroups)
      .where(and(eq(faqGroups.id, data.groupId), isNull(faqGroups.deletedAt)))
      .get();
    if (!group) return notFound(c, 'FAQ_GROUP_NOT_FOUND', 'Grupo de FAQ não encontrado.');

    const actor = c.get('user');
    const now = new Date().toISOString();
    const id = generateUuidV7();
    await withTransaction(db, async () => {
      await db
        .insert(faqItems)
        .values({
          id,
          groupId: data.groupId,
          question: data.question,
          answer: data.answer,
          linkLabel: data.linkLabel ?? null,
          linkHref: data.linkHref ?? null,
          position: data.position ?? 0,
          workflowStatus: 'draft',
          createdAt: now,
          updatedAt: now,
        })
        .run();
      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: structureAuditAction('faq_item', 'created'),
        entityType: 'faq_item',
        entityId: id,
        metadata: { groupId: data.groupId },
      });
    });

    const created = (await db.select().from(faqItems).where(eq(faqItems.id, id)).get())!;
    return c.json({ item: mapFaqItem(created) }, 201);
  });

  router.patch('/faq/items/:id', webmasterOnly, async (c) => {
    const id = c.req.param('id');
    const existing = await db.select().from(faqItems).where(eq(faqItems.id, id)).get();
    if (!existing || existing.deletedAt) {
      return notFound(c, 'FAQ_ITEM_NOT_FOUND', 'Pergunta de FAQ não encontrada.');
    }

    // W2: pergunta já publicada (`pr_open`/`published`) é somente-leitura.
    const locked = revisionLocked(c, existing.workflowStatus);
    if (locked) return locked;

    const body = await readJson(c, UpdateFaqItemInputSchema);
    if (!body.ok) return body.response;
    const data = body.data;

    if (data.groupId && data.groupId !== existing.groupId) {
      const group = await db
        .select({ id: faqGroups.id })
        .from(faqGroups)
        .where(and(eq(faqGroups.id, data.groupId), isNull(faqGroups.deletedAt)))
        .get();
      if (!group) return notFound(c, 'FAQ_GROUP_NOT_FOUND', 'Grupo de FAQ não encontrado.');
    }

    const actor = c.get('user');
    const now = new Date().toISOString();
    const refusal = await withTransaction(db, async (): Promise<Response | null> => {
      const fresh = await db
        .select({
          workflowStatus: faqItems.workflowStatus,
          deletedAt: faqItems.deletedAt,
        })
        .from(faqItems)
        .where(eq(faqItems.id, id))
        .get();
      if (!fresh || fresh.deletedAt) {
        return notFound(c, 'FAQ_ITEM_NOT_FOUND', 'Pergunta de FAQ não encontrada.');
      }
      const freshLock = freshRevisionLock(c, fresh);
      if (freshLock) return freshLock;

      await db
        .update(faqItems)
        .set({
          groupId: data.groupId ?? existing.groupId,
          question: data.question ?? existing.question,
          answer: data.answer ?? existing.answer,
          linkLabel: data.linkLabel !== undefined ? data.linkLabel : existing.linkLabel,
          linkHref: data.linkHref !== undefined ? data.linkHref : existing.linkHref,
          position: data.position ?? existing.position,
          updatedAt: now,
        })
        .where(eq(faqItems.id, id))
        .run();
      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: structureAuditAction('faq_item', 'updated'),
        entityType: 'faq_item',
        entityId: id,
        metadata: { fields: Object.keys(data) },
      });
      return null;
    });
    if (refusal) return refusal;

    const updated = (await db.select().from(faqItems).where(eq(faqItems.id, id)).get())!;
    return c.json({ item: mapFaqItem(updated) });
  });

  router.delete('/faq/items/:id', webmasterOnly, async (c) => {
    const id = c.req.param('id');
    const existing = await db.select().from(faqItems).where(eq(faqItems.id, id)).get();
    if (!existing || existing.deletedAt) {
      return notFound(c, 'FAQ_ITEM_NOT_FOUND', 'Pergunta de FAQ não encontrada.');
    }

    // W2: pergunta já publicada (`pr_open`/`published`) é somente-leitura.
    const locked = revisionLocked(c, existing.workflowStatus);
    if (locked) return locked;

    const actor = c.get('user');
    const now = new Date().toISOString();
    const refusal = await withTransaction(db, async (): Promise<Response | null> => {
      const fresh = await db
        .select({ workflowStatus: faqItems.workflowStatus })
        .from(faqItems)
        .where(eq(faqItems.id, id))
        .get();
      const freshLock = freshRevisionLock(c, fresh);
      if (freshLock) return freshLock;

      await db
        .update(faqItems)
        .set({ deletedAt: now, deletedBy: actor.id, updatedAt: now })
        .where(eq(faqItems.id, id))
        .run();
      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: structureAuditAction('faq_item', 'deleted'),
        entityType: 'faq_item',
        entityId: id,
        metadata: { groupId: existing.groupId, softDelete: true },
      });
      return null;
    });
    if (refusal) return refusal;

    return c.json({ deleted: true, softDeleted: true, id, deletedAt: now });
  });

  router.post('/faq/items/:id/status', webmasterOnly, async (c) => {
    const id = c.req.param('id');
    const existing = await db
      .select()
      .from(faqItems)
      .where(and(eq(faqItems.id, id), isNull(faqItems.deletedAt)))
      .get();
    if (!existing) return notFound(c, 'FAQ_ITEM_NOT_FOUND', 'Pergunta de FAQ não encontrada.');

    return handleStatusTransition(c, db, {
      entityType: 'faq_item',
      entityId: id,
      currentStatus: existing.workflowStatus,
      update: async (next, now) => {
        await db.update(faqItems).set({ workflowStatus: next, updatedAt: now }).where(eq(faqItems.id, id)).run();
      },
      reload: async () => mapFaqItem((await db.select().from(faqItems).where(eq(faqItems.id, id)).get())!),
      resultKey: 'item',
    });
  });

  // =========================================================================
  // Configurações institucionais (site_settings)
  // =========================================================================
  router.get('/settings', async (c) => {
    const group = c.req.query('group');
    const includeArchived = c.req.query('includeArchived') === 'true';
    const { limit, offset } = parsePagination(c);
    // `site_settings` não tem soft-delete: o estado terminal é `workflow_status = 'archived'`.
    const filters = [includeArchived ? undefined : ne(siteSettings.workflowStatus, 'archived')];
    if (group) filters.push(eq(siteSettings.groupCode, group));
    const rows = await db
      .select()
      .from(siteSettings)
      .where(and(...filters.filter((f) => f !== undefined)))
      .orderBy(asc(siteSettings.key))
      .limit(limit)
      .offset(offset)
      .all();
    return c.json({ settings: rows.map(mapSiteSetting) });
  });

  router.get('/settings/:key', async (c) => {
    const key = c.req.param('key');
    const row = await db.select().from(siteSettings).where(eq(siteSettings.key, key)).get();
    if (!row) return notFound(c, 'SETTING_NOT_FOUND', 'Configuração não encontrada.');
    return c.json({ setting: mapSiteSetting(row) });
  });

  router.put('/settings/:key', webmasterOnly, async (c) => {
    const key = c.req.param('key');
    const keyError = invalidSettingKey(key);
    if (keyError) return validationError(c, { key: [keyError] });

    const body = await readJson(c, UpsertSiteSettingInputSchema);
    if (!body.ok) return body.response;
    const data = body.data;

    if (data.groupCode === MANAGED_SETTING_GROUP) {
      return conflict(
        c,
        'SETTING_MANAGED_ELSEWHERE',
        'Configurações do grupo "maintenance" são geridas pelo toggle de manutenção (/api/webmaster/maintenance/toggle).',
      );
    }

    const valueCheck = validateSiteSettingValue(data.valueType, data.valueText);
    if (!valueCheck.ok) return validationError(c, { valueText: [valueCheck.reason ?? 'Valor inválido.'] });

    const existing = await db.select().from(siteSettings).where(eq(siteSettings.key, key)).get();
    if (existing) {
      // W2: configuração já publicada (`pr_open`/`published`) é somente-leitura. Criar
      // uma chave NOVA continua permitido — ela nasce `draft` e não está no arquivo do site.
      const locked = revisionLocked(c, existing.workflowStatus);
      if (locked) return locked;
    }
    const actor = c.get('user');
    const now = new Date().toISOString();
    const refusal = await withTransaction(db, async (): Promise<Response | null> => {
      const fresh = existing
        ? await db
            .select({ workflowStatus: siteSettings.workflowStatus })
            .from(siteSettings)
            .where(eq(siteSettings.key, key))
            .get()
        : undefined;
      const freshLock = freshRevisionLock(c, fresh);
      if (freshLock) return freshLock;

      if (existing) {
        await db
          .update(siteSettings)
          .set({
            groupCode: data.groupCode,
            valueType: data.valueType,
            valueText: data.valueText,
            description: data.description ?? existing.description,
            updatedBy: actor.id,
            updatedAt: now,
          })
          .where(eq(siteSettings.key, key))
          .run();
      } else {
        await db
          .insert(siteSettings)
          .values({
            key,
            groupCode: data.groupCode,
            valueType: data.valueType,
            valueText: data.valueText,
            description: data.description ?? '',
            workflowStatus: 'draft',
            updatedBy: actor.id,
            updatedAt: now,
          })
          .run();
      }
      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: structureAuditAction('site_setting', 'updated'),
        entityType: 'site_setting',
        entityId: key,
        metadata: { created: !existing, groupCode: data.groupCode, valueType: data.valueType },
      });
      return null;
    });
    if (refusal) return refusal;

    const saved = (await db.select().from(siteSettings).where(eq(siteSettings.key, key)).get())!;
    return c.json({ setting: mapSiteSetting(saved) }, existing ? 200 : 201);
  });

  router.delete('/settings/:key', webmasterOnly, async (c) => {
    const key = c.req.param('key');
    const existing = await db.select().from(siteSettings).where(eq(siteSettings.key, key)).get();
    if (!existing) return notFound(c, 'SETTING_NOT_FOUND', 'Configuração não encontrada.');
    if (existing.groupCode === MANAGED_SETTING_GROUP) {
      return conflict(
        c,
        'SETTING_MANAGED_ELSEWHERE',
        'Configurações do grupo "maintenance" são geridas pelo toggle de manutenção e não podem ser arquivadas por aqui.',
      );
    }
    if (existing.workflowStatus === 'archived') {
      return conflict(c, 'SETTING_ALREADY_ARCHIVED', 'Esta configuração já está arquivada.');
    }

    // ADR-0012 §2.1.5: `site_settings` não tem soft-delete — `archived` é o estado
    // terminal que substitui a remoção; a linha permanece para auditoria.
    // W2 não se aplica aqui: este DELETE é a TRANSIÇÃO para `archived` (permitida mesmo
    // a partir de `published`), não uma edição do conteúdo já enviado ao site.
    const actor = c.get('user');
    const now = new Date().toISOString();
    await withTransaction(db, async () => {
      await db
        .update(siteSettings)
        .set({ workflowStatus: 'archived', updatedBy: actor.id, updatedAt: now })
        .where(eq(siteSettings.key, key))
        .run();
      await recordAuditLog(db, {
        actorId: actor.id,
        actorEmail: actor.email,
        action: structureAuditAction('site_setting', 'deleted'),
        entityType: 'site_setting',
        entityId: key,
        metadata: { groupCode: existing.groupCode, archived: true },
      });
    });

    return c.json({ deleted: true, archived: true, key });
  });

  router.post('/settings/:key/status', webmasterOnly, async (c) => {
    const key = c.req.param('key');
    const existing = await db.select().from(siteSettings).where(eq(siteSettings.key, key)).get();
    if (!existing) return notFound(c, 'SETTING_NOT_FOUND', 'Configuração não encontrada.');
    if (existing.groupCode === MANAGED_SETTING_GROUP) {
      return conflict(
        c,
        'SETTING_MANAGED_ELSEWHERE',
        'Configurações do grupo "maintenance" são geridas pelo toggle de manutenção.',
      );
    }

    return handleStatusTransition(c, db, {
      entityType: 'site_setting',
      entityId: key,
      currentStatus: existing.workflowStatus,
      update: async (next, now) => {
        await db
          .update(siteSettings)
          .set({ workflowStatus: next, updatedAt: now })
          .where(eq(siteSettings.key, key))
          .run();
      },
      reload: async () =>
        mapSiteSetting((await db.select().from(siteSettings).where(eq(siteSettings.key, key)).get())!),
      resultKey: 'setting',
    });
  });

  return router;
}
