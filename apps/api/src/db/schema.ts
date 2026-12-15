import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  role: text('role').notNull(),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const drafts = sqliteTable('drafts', {
  id: text('id').primaryKey(),
  targetType: text('target_type').notNull(),
  slug: text('slug').notNull(),
  title: text('title').notNull(),
  payloadJson: text('payload_json').notNull().default('{}'),
  bodyMdx: text('body_mdx').notNull().default(''),
  status: text('status').notNull().default('draft'),
  authorId: text('author_id')
    .notNull()
    .references(() => users.id),
  reviewerId: text('reviewer_id').references(() => users.id),
  prNumber: integer('pr_number'),
  prUrl: text('pr_url'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const reviewComments = sqliteTable('review_comments', {
  id: text('id').primaryKey(),
  draftId: text('draft_id')
    .notNull()
    .references(() => drafts.id, { onDelete: 'cascade' }),
  authorId: text('author_id')
    .notNull()
    .references(() => users.id),
  body: text('body').notNull(),
  createdAt: text('created_at').notNull(),
});

export const auditLogs = sqliteTable('audit_logs', {
  id: text('id').primaryKey(),
  actorId: text('actor_id').references(() => users.id),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  metadataJson: text('metadata_json').notNull().default('{}'),
  createdAt: text('created_at').notNull(),
});

export type UserRow = typeof users.$inferSelect;
export type DraftRow = typeof drafts.$inferSelect;
export type ReviewCommentRow = typeof reviewComments.$inferSelect;
export type AuditLogRow = typeof auditLogs.$inferSelect;
