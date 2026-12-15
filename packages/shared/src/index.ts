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

export const CATEGORIES = [
  'materialismo-historico',
  'economia-politica',
  'filosofia-dialetica',
  'historia-movimentos',
  'teoria-critica',
  'questao-nacional',
] as const;
export type CategoryId = (typeof CATEGORIES)[number];
export const CategorySchema = z.enum(CATEGORIES);

export const CATEGORY_META: Record<CategoryId, { label: string; color: string }> = {
  'materialismo-historico': { label: 'Materialismo Histórico', color: '#8E1B2B' },
  'economia-politica': { label: 'Economia Política', color: '#1B4D8E' },
  'filosofia-dialetica': { label: 'Filosofia & Dialética', color: '#B37A00' },
  'historia-movimentos': { label: 'História & Movimentos', color: '#1F6A4A' },
  'teoria-critica': { label: 'Teoria Crítica', color: '#5A3278' },
  'questao-nacional': { label: 'Questão Nacional & Colonial', color: '#A34317' },
};

export const ApiHealthSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('estudemarxismo-cms'),
  version: z.string(),
  timestamp: z.string(),
});

export type ApiHealth = z.infer<typeof ApiHealthSchema>;
