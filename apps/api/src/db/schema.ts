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
  lastEditedBy: text('last_edited_by').references(() => users.id),
  lastEditedAt: text('last_edited_at'),
  reviewerId: text('reviewer_id').references(() => users.id),
  lastReviewedAt: text('last_reviewed_at'),
  prNumber: integer('pr_number'),
  prUrl: text('pr_url'),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const reviewComments = sqliteTable('review_comments', {
  id: text('id').primaryKey(),
  draftId: text('draft_id')
    .notNull()
    .references(() => drafts.id),
  authorId: text('author_id')
    .notNull()
    .references(() => users.id),
  body: text('body').notNull(),
  deletedAt: text('deleted_at'),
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

export const mediaAssets = sqliteTable('media_assets', {
  id: text('id').primaryKey(),
  filename: text('filename').notNull().unique(),
  originalName: text('original_name').notNull(),
  mimeType: text('mime_type').notNull(),
  extension: text('extension').notNull(),
  kind: text('kind').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  altText: text('alt_text').notNull().default(''),
  storagePath: text('storage_path').notNull(),
  uploadedBy: text('uploaded_by')
    .notNull()
    .references(() => users.id),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
});

export type UserRow = typeof users.$inferSelect;
export type DraftRow = typeof drafts.$inferSelect;
export type ReviewCommentRow = typeof reviewComments.$inferSelect;
export type AuditLogRow = typeof auditLogs.$inferSelect;
export type MediaAssetRow = typeof mediaAssets.$inferSelect;
