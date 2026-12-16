import { z } from 'zod';

export const USER_ROLES = ['escritor', 'revisor', 'webmaster'] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const UserRoleSchema = z.enum(USER_ROLES);

export const EDITORIAL_STATUSES = [
  'draft',
  'in_review',
  'changes_requested',
  'pr_open',
  'published',
  'archived',
] as const;
export type EditorialStatus = (typeof EDITORIAL_STATUSES)[number];
export const EditorialStatusSchema = z.enum(EDITORIAL_STATUSES);

export const CONTENT_TYPES = [
  'textos',
  'analises',
  'glossario',
  'trilhas',
  'timeline',
] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];
export const ContentTypeSchema = z.enum(CONTENT_TYPES);

export const WEBMASTER_AREAS = [
  'header',
  'footer',
  'navigation',
  'categories',
  'faq',
] as const;
export type WebmasterArea = (typeof WEBMASTER_AREAS)[number];
export const WebmasterAreaSchema = z.enum(WEBMASTER_AREAS);

export const DRAFT_TARGET_TYPES = [...CONTENT_TYPES, ...WEBMASTER_AREAS] as const;
export type DraftTargetType = (typeof DRAFT_TARGET_TYPES)[number];
export const DraftTargetTypeSchema = z.enum(DRAFT_TARGET_TYPES);

export function isWebmasterTarget(targetType: DraftTargetType): targetType is WebmasterArea {
  return (WEBMASTER_AREAS as readonly string[]).includes(targetType);
}

export * from './site-schemas.js';
export * from './media.js';

export const CATEGORIES = [
  'materialismo-historico',
  'economia-politica',
  'filosofia-dialetica',
  'historia-movimentos',
  'teoria-critica',
  'questao-nacional-colonial',
] as const;
export type CategoryId = (typeof CATEGORIES)[number];
export const CategorySchema = z.enum(CATEGORIES);

export const CATEGORY_META: Record<CategoryId, { label: string; color: string }> = {
  'materialismo-historico': { label: 'Materialismo Histórico', color: '#8E1B2B' },
  'economia-politica': { label: 'Economia Política', color: '#1B4D8E' },
  'filosofia-dialetica': { label: 'Filosofia & Dialética', color: '#B37A00' },
  'historia-movimentos': { label: 'História & Movimentos', color: '#1F6A4A' },
  'teoria-critica': { label: 'Teoria Crítica', color: '#5A3278' },
  'questao-nacional-colonial': { label: 'Questão Nacional & Colonial', color: '#A34317' },
};

export interface RolePermissions {
  canWriteDrafts: boolean;
  canReview: boolean;
  canPublish: boolean;
  canManageWebmaster: boolean;
  canManageUsers: boolean;
}

export const ROLE_PERMISSIONS: Record<UserRole, RolePermissions> = {
  escritor: {
    canWriteDrafts: true,
    canReview: false,
    canPublish: false,
    canManageWebmaster: false,
    canManageUsers: false,
  },
  revisor: {
    canWriteDrafts: true,
    canReview: true,
    canPublish: true,
    canManageWebmaster: false,
    canManageUsers: false,
  },
  webmaster: {
    canWriteDrafts: true,
    canReview: true,
    canPublish: true,
    canManageWebmaster: true,
    canManageUsers: true,
  },
};

export const ApiHealthSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('estudemarxismo-cms'),
  version: z.string(),
  timestamp: z.string(),
});
export type ApiHealth = z.infer<typeof ApiHealthSchema>;

export const UserSchema = z.object({
  id: z.string(),
  email: z.email(),
  name: z.string().min(1),
  role: UserRoleSchema,
  active: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type User = z.infer<typeof UserSchema>;

export const CreateUserInputSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Informe um e-mail válido.')),
  name: z.string().trim().min(2, 'O nome deve ter pelo menos 2 caracteres.').max(120),
  role: UserRoleSchema,
  active: z.boolean().optional().default(true),
});
export type CreateUserInput = z.infer<typeof CreateUserInputSchema>;

export const UpdateUserInputSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    role: UserRoleSchema.optional(),
    active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
  });
export type UpdateUserInput = z.infer<typeof UpdateUserInputSchema>;

const SlugSchema = z
  .string()
  .trim()
  .min(1, 'O slug é obrigatório.')
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use apenas letras minúsculas, números e hífens no slug.');

export const ReviewCommentSchema = z.object({
  id: z.string(),
  draftId: z.string(),
  authorId: z.string(),
  authorName: z.string().optional(),
  body: z.string().min(1),
  createdAt: z.string(),
});
export type ReviewComment = z.infer<typeof ReviewCommentSchema>;

export const DraftSchema = z.object({
  id: z.string(),
  contentItemId: z.string().nullable().optional(),
  pageId: z.string().nullable().optional(),
  revisionNumber: z.number().int().positive().optional(),
  version: z.number().int().positive().optional(),
  contentTemplateId: z.string().nullable().optional(),
  contentTemplateCode: z.string().nullable().optional(),
  pageTemplateId: z.string().nullable().optional(),
  pageTemplateCode: z.string().nullable().optional(),
  targetType: DraftTargetTypeSchema,
  slug: SlugSchema,
  title: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
  bodyMdx: z.string(),
  status: EditorialStatusSchema,
  authorId: z.string(),
  authorName: z.string().nullable().optional(),
  lastEditorId: z.string().nullable().optional(),
  lastEditorName: z.string().nullable().optional(),
  lastEditedAt: z.string().nullable().optional(),
  reviewerId: z.string().nullable(),
  reviewerName: z.string().nullable().optional(),
  lastReviewedAt: z.string().nullable().optional(),
  prNumber: z.number().int().positive().nullable(),
  prUrl: z.url().nullable(),
  latestReviewComment: ReviewCommentSchema.nullable().optional(),
  deletedAt: z.string().nullable().optional(),
  deletedBy: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Draft = z.infer<typeof DraftSchema>;

export type DraftHistoryEventKind =
  | 'created'
  | 'edited'
  | 'submitted'
  | 'approved'
  | 'rejected'
  | 'archived'
  | 'restored'
  | 'deleted'
  | 'restored_deleted'
  | 'pr_opened'
  | 'pr_merged'
  | 'comment'
  | 'other';

export interface DraftHistoryEvent {
  id: string;
  kind: DraftHistoryEventKind;
  action: string;
  label: string;
  actorId: string | null;
  actorName: string;
  actorEmail: string;
  comment?: string | null;
  fromStatus?: EditorialStatus | null;
  toStatus?: EditorialStatus | null;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export const CreateDraftInputSchema = z.object({
  targetType: DraftTargetTypeSchema,
  slug: SlugSchema,
  title: z.string().trim().min(2, 'O título deve ter pelo menos 2 caracteres.').max(200),
  payload: z.record(z.string(), z.unknown()).default({}),
  bodyMdx: z.string().default(''),
  templateCode: z.string().trim().min(1).max(80).optional(),
});
export type CreateDraftInput = z.infer<typeof CreateDraftInputSchema>;

export const UpdateDraftInputSchema = z
  .object({
    slug: SlugSchema.optional(),
    title: z.string().trim().min(2).max(200).optional(),
    payload: z.record(z.string(), z.unknown()).optional(),
    bodyMdx: z.string().optional(),
    templateCode: z.string().trim().min(1).max(80).nullable().optional(),
    expectedVersion: z.number().int().positive().optional(),
  })
  .refine(
    (data) =>
      Object.keys(data).some((k) => k !== 'expectedVersion'),
    {
      message: 'Informe ao menos um campo para atualizar.',
    },
  );
export type UpdateDraftInput = z.infer<typeof UpdateDraftInputSchema>;

export const TransitionDraftStatusInputSchema = z.object({
  status: EditorialStatusSchema,
  comment: z.string().trim().max(2000).optional(),
  prNumber: z.number().int().positive().optional(),
  prUrl: z.url().optional(),
});
export type TransitionDraftStatusInput = z.infer<typeof TransitionDraftStatusInputSchema>;

export const CreateReviewCommentInputSchema = z.object({
  body: z.string().trim().min(1, 'O comentário não pode ser vazio.').max(4000),
});
export type CreateReviewCommentInput = z.infer<typeof CreateReviewCommentInputSchema>;

export const AuditLogSchema = z.object({
  id: z.string(),
  actorId: z.string().nullable(),
  actorEmail: z.string(),
  action: z.string(),
  entityType: z.string(),
  entityId: z.string(),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.string(),
});
export type AuditLog = z.infer<typeof AuditLogSchema>;

export const MeResponseSchema = z.object({
  user: UserSchema,
  permissions: z.object({
    canWriteDrafts: z.boolean(),
    canReview: z.boolean(),
    canPublish: z.boolean(),
    canManageWebmaster: z.boolean(),
    canManageUsers: z.boolean(),
  }),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

export const AuthModeSchema = z.enum(['cloudflare', 'development']);
export type AuthMode = z.infer<typeof AuthModeSchema>;

export interface DevAuthUserOption {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface AuthConfigResponse {
  mode: AuthMode;
  logoutUrl: string;
  devUsers?: DevAuthUserOption[];
}

export interface AvailableDraftActions {
  canEdit: boolean;
  canSubmitForReview: boolean;
  canApprove: boolean;
  canRequestChanges: boolean;
  canArchive: boolean;
  canRestore: boolean;
  canDelete: boolean;
  canRestoreDeleted: boolean;
}

export function getAvailableDraftActions(
  user: Pick<User, 'id' | 'role'>,
  draft: Pick<Draft, 'targetType' | 'status' | 'authorId' | 'deletedAt'>,
): AvailableDraftActions {
  if (isWebmasterTarget(draft.targetType) && user.role !== 'webmaster') {
    return {
      canEdit: false,
      canSubmitForReview: false,
      canApprove: false,
      canRequestChanges: false,
      canArchive: false,
      canRestore: false,
      canDelete: false,
      canRestoreDeleted: false,
    };
  }

  const isOwner = draft.authorId === user.id;

  if (draft.deletedAt) {
    return {
      canEdit: false,
      canSubmitForReview: false,
      canApprove: false,
      canRequestChanges: false,
      canArchive: false,
      canRestore: false,
      canDelete: false,
      canRestoreDeleted: user.role === 'escritor' ? isOwner : true,
    };
  }

  if (user.role === 'escritor') {
    const editableStatus = draft.status === 'draft' || draft.status === 'changes_requested';
    return {
      canEdit: isOwner && editableStatus,
      canSubmitForReview: isOwner && editableStatus,
      canApprove: false,
      canRequestChanges: false,
      canArchive: isOwner && editableStatus,
      canRestore: isOwner && draft.status === 'archived',
      canDelete: isOwner && (editableStatus || draft.status === 'archived'),
      canRestoreDeleted: false,
    };
  }

  return {
    canEdit: draft.status !== 'archived',
    canSubmitForReview: draft.status === 'draft' || draft.status === 'changes_requested',
    canApprove: draft.status === 'in_review' || draft.status === 'pr_open',
    canRequestChanges: draft.status === 'in_review' || draft.status === 'pr_open',
    canArchive: draft.status !== 'archived',
    canRestore: draft.status === 'archived',
    canDelete:
      draft.status === 'draft' ||
      draft.status === 'changes_requested' ||
      draft.status === 'in_review' ||
      draft.status === 'archived',
    canRestoreDeleted: false,
  };
}

/* -------------------------------------------------------------------------- */
/* Catálogos Canônicos, Templates & Páginas (Fase 2.5 — Modelo 4FN)           */
/* -------------------------------------------------------------------------- */

export const CatalogCategorySchema = z.object({
  id: z.string(),
  slug: SlugSchema,
  code: z.string().min(1).max(16),
  title: z.string().min(2).max(120),
  shortTitle: z.string().min(2).max(60),
  cssToken: z.string().min(2).max(40),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  description: z.string().min(4).max(500),
  position: z.number().int().nonnegative(),
  deletedAt: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CatalogCategory = z.infer<typeof CatalogCategorySchema>;

export const CreateCategoryInputSchema = z.object({
  slug: SlugSchema,
  code: z.string().trim().min(1).max(16),
  title: z.string().trim().min(2).max(120),
  shortTitle: z.string().trim().min(2).max(60),
  cssToken: SlugSchema,
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use cor hexadecimal (#RRGGBB).'),
  description: z.string().trim().min(4).max(500),
  position: z.number().int().nonnegative().default(0),
});
export type CreateCategoryInput = z.infer<typeof CreateCategoryInputSchema>;

export const UpdateCategoryInputSchema = CreateCategoryInputSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'Informe ao menos um campo para atualizar.' },
);

export const CatalogAuthorSchema = z.object({
  id: z.string(),
  slug: SlugSchema,
  name: z.string().min(2).max(160),
  bioSummary: z.string().nullable().optional(),
  birthYear: z.number().int().min(1500).max(2100).nullable().optional(),
  deathYear: z.number().int().min(1500).max(2100).nullable().optional(),
  profileContentItemId: z.string().nullable().optional(),
  deletedAt: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CatalogAuthor = z.infer<typeof CatalogAuthorSchema>;

export const CreateAuthorInputSchema = z.object({
  slug: SlugSchema,
  name: z.string().trim().min(2).max(160),
  bioSummary: z.string().trim().max(1000).nullable().optional(),
  birthYear: z.number().int().min(1500).max(2100).nullable().optional(),
  deathYear: z.number().int().min(1500).max(2100).nullable().optional(),
  profileContentItemId: z.string().nullable().optional(),
});
export type CreateAuthorInput = z.infer<typeof CreateAuthorInputSchema>;

export const UpdateAuthorInputSchema = CreateAuthorInputSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'Informe ao menos um campo para atualizar.' },
);

export const PAGE_BLOCK_KINDS = [
  'rich_text',
  'cta',
  'card_grid',
  'media',
  'embed',
  'faq_embed',
] as const;
export type PageBlockKind = (typeof PAGE_BLOCK_KINDS)[number];
export const PageBlockKindSchema = z.enum(PAGE_BLOCK_KINDS);

export const ContentTemplateSchema = z.object({
  id: z.string(),
  code: SlugSchema,
  contentType: ContentTypeSchema,
  name: z.string().min(2).max(120),
  description: z.string(),
  astroComponentKey: z.string().min(2).max(120),
  previewThumbnailMediaId: z.string().nullable().optional(),
  optionsSchema: z.record(z.string(), z.unknown()).nullable().optional(),
  isDefault: z.boolean(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ContentTemplate = z.infer<typeof ContentTemplateSchema>;

export const PageTemplateSlotSchema = z.object({
  id: z.string(),
  pageTemplateId: z.string(),
  slotKey: z.string().min(1).max(60),
  label: z.string().min(1).max(120),
  allowedBlockKind: PageBlockKindSchema,
  isRequired: z.boolean(),
  maxBlocks: z.number().int().positive().nullable(),
  position: z.number().int().nonnegative(),
});
export type PageTemplateSlot = z.infer<typeof PageTemplateSlotSchema>;

export const PageTemplateSchema = z.object({
  id: z.string(),
  code: SlugSchema,
  name: z.string().min(2).max(120),
  description: z.string(),
  astroComponentKey: z.string().min(2).max(120),
  previewThumbnailMediaId: z.string().nullable().optional(),
  optionsSchema: z.record(z.string(), z.unknown()).nullable().optional(),
  isDefault: z.boolean(),
  isActive: z.boolean(),
  slots: z.array(PageTemplateSlotSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type PageTemplate = z.infer<typeof PageTemplateSchema>;

export const PageRevisionBlockInputSchema = z.object({
  templateSlotId: z.string().nullable().optional(),
  slotKey: z.string().trim().min(1).max(60).optional(),
  blockKind: PageBlockKindSchema,
  title: z.string().trim().max(200).nullable().optional(),
  bodyMdx: z.string().default(''),
  mediaAssetId: z.string().nullable().optional(),
  ctaLabel: z.string().trim().max(120).nullable().optional(),
  ctaHref: z.string().trim().max(500).nullable().optional(),
  config: z.record(z.string(), z.unknown()).nullable().optional(),
  position: z.number().int().nonnegative().default(0),
  isVisible: z.boolean().default(true),
});
export type PageRevisionBlockInput = z.infer<typeof PageRevisionBlockInputSchema>;

const RoutePathSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^\/[a-z0-9/_-]*\/?$/, 'A rota deve começar com "/" e usar apenas letras minúsculas, números, "/", "-" ou "_".');

export const CreatePageInputSchema = z.object({
  slug: SlugSchema,
  routePath: RoutePathSchema,
  languageCode: z.enum(['pt-br', 'es', 'en']).default('pt-br'),
  parentPageId: z.string().nullable().optional(),
  isSystemPage: z.boolean().default(false),
  pageTemplateCode: SlugSchema.optional(),
  pageTemplateId: z.string().optional(),
  title: z.string().trim().min(2).max(200),
  subtitle: z.string().trim().max(400).nullable().optional(),
  bodyMdx: z.string().default(''),
  metaTitle: z.string().trim().max(160).nullable().optional(),
  metaDescription: z.string().trim().max(320).nullable().optional(),
  ogImageMediaId: z.string().nullable().optional(),
  noindex: z.boolean().default(false),
  templateOptions: z.record(z.string(), z.unknown()).nullable().optional(),
  blocks: z.array(PageRevisionBlockInputSchema).default([]),
});
export type CreatePageInput = z.infer<typeof CreatePageInputSchema>;

export const UpdatePageInputSchema = z
  .object({
    slug: SlugSchema.optional(),
    routePath: RoutePathSchema.optional(),
    parentPageId: z.string().nullable().optional(),
    pageTemplateCode: SlugSchema.optional(),
    pageTemplateId: z.string().optional(),
    title: z.string().trim().min(2).max(200).optional(),
    subtitle: z.string().trim().max(400).nullable().optional(),
    bodyMdx: z.string().optional(),
    metaTitle: z.string().trim().max(160).nullable().optional(),
    metaDescription: z.string().trim().max(320).nullable().optional(),
    ogImageMediaId: z.string().nullable().optional(),
    noindex: z.boolean().optional(),
    templateOptions: z.record(z.string(), z.unknown()).nullable().optional(),
    blocks: z.array(PageRevisionBlockInputSchema).optional(),
    expectedVersion: z.number().int().positive().optional(),
  })
  .refine((data) => Object.keys(data).some((k) => k !== 'expectedVersion'), {
    message: 'Informe ao menos um campo para atualizar.',
  });
export type UpdatePageInput = z.infer<typeof UpdatePageInputSchema>;
