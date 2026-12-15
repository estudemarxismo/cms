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
  email: z.string().email(),
  name: z.string().min(1),
  role: UserRoleSchema,
  active: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type User = z.infer<typeof UserSchema>;

export const CreateUserInputSchema = z.object({
  email: z.string().trim().toLowerCase().email('Informe um e-mail válido.'),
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

export const DraftSchema = z.object({
  id: z.string(),
  targetType: DraftTargetTypeSchema,
  slug: SlugSchema,
  title: z.string().min(1),
  payload: z.record(z.unknown()),
  bodyMdx: z.string(),
  status: EditorialStatusSchema,
  authorId: z.string(),
  reviewerId: z.string().nullable(),
  prNumber: z.number().int().positive().nullable(),
  prUrl: z.string().url().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Draft = z.infer<typeof DraftSchema>;

export const CreateDraftInputSchema = z.object({
  targetType: DraftTargetTypeSchema,
  slug: SlugSchema,
  title: z.string().trim().min(2, 'O título deve ter pelo menos 2 caracteres.').max(200),
  payload: z.record(z.unknown()).default({}),
  bodyMdx: z.string().default(''),
});
export type CreateDraftInput = z.infer<typeof CreateDraftInputSchema>;

export const UpdateDraftInputSchema = z
  .object({
    slug: SlugSchema.optional(),
    title: z.string().trim().min(2).max(200).optional(),
    payload: z.record(z.unknown()).optional(),
    bodyMdx: z.string().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
  });
export type UpdateDraftInput = z.infer<typeof UpdateDraftInputSchema>;

export const TransitionDraftStatusInputSchema = z.object({
  status: EditorialStatusSchema,
  comment: z.string().trim().max(2000).optional(),
  prNumber: z.number().int().positive().optional(),
  prUrl: z.string().url().optional(),
});
export type TransitionDraftStatusInput = z.infer<typeof TransitionDraftStatusInputSchema>;

export const ReviewCommentSchema = z.object({
  id: z.string(),
  draftId: z.string(),
  authorId: z.string(),
  body: z.string().min(1),
  createdAt: z.string(),
});
export type ReviewComment = z.infer<typeof ReviewCommentSchema>;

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
  metadata: z.record(z.unknown()),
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
