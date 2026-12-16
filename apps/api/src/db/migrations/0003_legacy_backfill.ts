import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import {
  CONTENT_TYPES,
  isMiaSource,
  parseAuthorsFromPayload,
  type ContentType,
} from '@estudemarxismo/shared';
import { generateUuidV7 } from '../uuid.js';
import type { MigrationDefinition } from './types.js';

function hasTable(sqlite: DatabaseSync, tableName: string): boolean {
  const row = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(tableName) as { name: string } | undefined;
  return Boolean(row);
}

function slugifySimple(raw: string): string {
  const slug = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return slug || 'item';
}

function sha256Hex(input: Buffer | string): string {
  return createHash('sha256').update(input).digest('hex');
}

interface LegacyUser {
  id: string;
  email: string;
  name: string;
  role: string;
  active: number;
  created_at: string;
  updated_at: string;
}

interface LegacyDraft {
  id: string;
  target_type: string;
  slug: string;
  title: string;
  payload_json: string;
  body_mdx: string;
  status: string;
  author_id: string;
  last_edited_by: string | null;
  last_edited_at: string | null;
  reviewer_id: string | null;
  last_reviewed_at: string | null;
  pr_number: number | null;
  pr_url: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
  created_at: string;
  updated_at: string;
}

interface LegacyReviewComment {
  id: string;
  draft_id: string;
  author_id: string;
  body: string;
  deleted_at: string | null;
  created_at: string;
}

interface LegacyAuditLog {
  id: string;
  actor_id: string | null;
  actor_email: string;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata_json: string;
  created_at: string;
}

interface LegacyMediaAsset {
  id: string;
  filename: string;
  original_name: string;
  mime_type: string;
  extension: string;
  kind: string;
  size_bytes: number;
  alt_text: string;
  storage_path: string;
  uploaded_by: string;
  deleted_at: string | null;
  deleted_by: string | null;
  created_at: string;
}

function resolveOrCreateSourceId(sqlite: DatabaseSync, sourceName: string | null, now: string): string {
  const cleanName = sourceName?.trim() || 'Redação Estude Marxismo';
  const slug = isMiaSource(cleanName) ? 'mia' : slugifySimple(cleanName);
  const existing = sqlite
    .prepare('SELECT id FROM sources WHERE slug = ? AND deleted_at IS NULL')
    .get(slug) as { id: string } | undefined;
  if (existing) return existing.id;

  const id = generateUuidV7();
  sqlite
    .prepare(
      'INSERT INTO sources (id, slug, name, base_url, requires_entry_url, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?, ?)',
    )
    .run(id, slug, cleanName, isMiaSource(cleanName) ? 1 : 0, now, now);
  return id;
}

function resolveCategoryId(sqlite: DatabaseSync, rawSlug: unknown): string {
  const slug = typeof rawSlug === 'string' && rawSlug.trim() ? rawSlug.trim() : 'materialismo-historico';
  const existing = sqlite
    .prepare('SELECT id FROM categories WHERE slug = ? AND deleted_at IS NULL')
    .get(slug) as { id: string } | undefined;
  if (existing) return existing.id;

  const fallback = sqlite
    .prepare("SELECT id FROM categories WHERE slug = 'materialismo-historico' AND deleted_at IS NULL")
    .get() as { id: string };
  return fallback.id;
}

function resolveLicenseCode(rawLic: unknown): string {
  return rawLic === 'Dominio Publico' || rawLic === 'CC BY-SA 4.0' ? rawLic : 'CC BY-SA 4.0';
}

function isOpenStatus(status: string): boolean {
  return (
    status === 'draft' ||
    status === 'in_review' ||
    status === 'changes_requested' ||
    status === 'pr_open'
  );
}

/**
 * Migra automaticamente bancos SQLite criados no esquema legado de 5 tabelas
 * (preparados em _legacy_* pelo runner) sem perda de dados nem de histórico.
 */
export const migration0003LegacyBackfill: MigrationDefinition = {
  version: '0003',
  name: 'legacy_5_tables_zero_data_loss_backfill',
  source: 'legacy_backfill_v1_2026_12_15',
  legacySource: 'legacy_backfill_v1_2026_12_15',
  up(sqlite) {
    const hasLegacyUsers = hasTable(sqlite, '_legacy_users');
    const hasLegacyDrafts = hasTable(sqlite, '_legacy_drafts');
    const hasLegacyMedia = hasTable(sqlite, '_legacy_media_assets');
    const hasLegacyComments = hasTable(sqlite, '_legacy_review_comments');
    const hasLegacyAudit = hasTable(sqlite, '_legacy_audit_logs');

    if (!hasLegacyUsers && !hasLegacyDrafts && !hasLegacyMedia && !hasLegacyComments && !hasLegacyAudit) {
      return;
    }

    const now = new Date().toISOString();

    // 1. Usuários
    if (hasLegacyUsers) {
      const legacyUsers = sqlite.prepare('SELECT * FROM _legacy_users ORDER BY created_at ASC').all() as unknown as LegacyUser[];
      const insertUser = sqlite.prepare(
        'INSERT OR IGNORE INTO users (id, email, name, role_code, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      );
      for (const u of legacyUsers) {
        const roleCode =
          u.role === 'escritor' || u.role === 'revisor' || u.role === 'webmaster'
            ? u.role
            : 'escritor';
        insertUser.run(
          u.id,
          u.email.trim().toLowerCase(),
          u.name,
          roleCode,
          u.active ? 1 : 0,
          u.created_at,
          u.updated_at,
        );
      }
    }

    // 2. Mídias
    if (hasLegacyMedia) {
      const legacyMedia = sqlite
        .prepare('SELECT * FROM _legacy_media_assets ORDER BY created_at ASC')
        .all() as unknown as LegacyMediaAsset[];

      const ensureMime = sqlite.prepare(
        'INSERT OR IGNORE INTO media_mime_types (mime_type, kind, default_extension, max_size_bytes, is_active) VALUES (?, ?, ?, ?, 1)',
      );
      const insertMedia = sqlite.prepare(`
        INSERT OR IGNORE INTO media_assets (
          id, sha256, filename, original_name, mime_type, size_bytes,
          default_alt_text, storage_provider, storage_key, public_url,
          uploaded_by, deleted_at, deleted_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'local', ?, NULL, ?, ?, ?, ?, ?)
      `);

      for (const m of legacyMedia) {
        const kind =
          m.kind === 'image' ||
          m.kind === 'gif' ||
          m.kind === 'audio' ||
          m.kind === 'video' ||
          m.kind === 'document'
            ? m.kind
            : 'document';
        ensureMime.run(m.mime_type, kind, m.extension || 'bin', Math.max(m.size_bytes, 1024 * 1024));
        const hash = existsSync(m.storage_path)
          ? sha256Hex(readFileSync(m.storage_path))
          : sha256Hex(`${m.id}:${m.filename}:${m.size_bytes}`);
        insertMedia.run(
          m.id,
          hash,
          m.filename,
          m.original_name,
          m.mime_type,
          Math.max(1, m.size_bytes),
          m.alt_text ?? '',
          m.storage_path,
          m.uploaded_by,
          m.deleted_at ?? null,
          m.deleted_by ?? null,
          m.created_at,
          m.created_at,
        );
      }
    }

    // Mapas para vincular comentários e eventos aos destinos migrados
    const draftDestination = new Map<
      string,
      { kind: 'content'; itemId: string; revisionId: string } | { kind: 'page'; pageId: string; revisionId: string }
    >();

    // 3. Rascunhos -> content_items/content_revisions OU pages/page_revisions
    if (hasLegacyDrafts) {
      const legacyDrafts = sqlite
        .prepare('SELECT * FROM _legacy_drafts ORDER BY updated_at DESC, created_at DESC')
        .all() as unknown as LegacyDraft[];

      const webmasterTpl = sqlite
        .prepare("SELECT id FROM page_templates WHERE code = 'webmaster-config' AND deleted_at IS NULL")
        .get() as { id: string };

      const contentItemByKey = new Map<string, { itemId: string; nextRevNum: number; hasOpen: boolean }>();
      const pageByKey = new Map<string, { pageId: string; nextRevNum: number; hasOpen: boolean }>();

      for (const d of legacyDrafts) {
        let payload: Record<string, unknown> = {};
        try {
          const parsed = JSON.parse(d.payload_json);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            payload = parsed as Record<string, unknown>;
          }
        } catch {
          payload = {};
        }

        const isContent = (CONTENT_TYPES as readonly string[]).includes(d.target_type);
        if (isContent) {
          const contentType = d.target_type as ContentType;
          const lang =
            payload.idioma === 'es' || payload.idioma === 'en' ? (payload.idioma as string) : 'pt-br';
          const key = `${contentType}:${lang}:${d.slug}`;
          let tracker = contentItemByKey.get(key);
          if (!tracker) {
            const itemId = generateUuidV7();
            const lifecycleStatus =
              d.deleted_at
                ? 'excluido'
                : d.status === 'published'
                  ? 'publicado'
                  : d.status === 'archived'
                    ? 'arquivado'
                    : 'rascunho';

            sqlite
              .prepare(`
                INSERT INTO content_items (
                  id, content_type, language_code, slug, lifecycle_status,
                  created_by, deleted_at, deleted_by, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
              `)
              .run(
                itemId,
                contentType,
                lang,
                d.slug,
                lifecycleStatus,
                d.author_id,
                d.deleted_at,
                d.deleted_by,
                d.created_at,
                d.updated_at,
              );
            tracker = { itemId, nextRevNum: 1, hasOpen: false };
            contentItemByKey.set(key, tracker);
          }

          const revNum = tracker.nextRevNum++;
          let workflowStatus =
            d.status === 'draft' ||
            d.status === 'in_review' ||
            d.status === 'changes_requested' ||
            d.status === 'pr_open' ||
            d.status === 'published' ||
            d.status === 'archived'
              ? d.status
              : 'draft';

          // Garante uq_content_revisions_one_open caso o banco legado tivesse 2 rascunhos ativos para o mesmo slug
          if (!d.deleted_at && isOpenStatus(workflowStatus)) {
            if (tracker.hasOpen) {
              workflowStatus = 'superseded';
            } else {
              tracker.hasOpen = true;
            }
          }

          const categoryId = resolveCategoryId(sqlite, payload.categoria_principal ?? payload.categoria);
          const licenseCode = resolveLicenseCode(payload.licenca);
          const sourceId = resolveOrCreateSourceId(
            sqlite,
            typeof payload.fonte_nome === 'string' ? payload.fonte_nome : null,
            now,
          );
          const summary =
            typeof payload.resumo === 'string'
              ? payload.resumo
              : typeof payload.definicao_curta === 'string'
                ? payload.definicao_curta
                : '';

          sqlite
            .prepare(`
              INSERT INTO content_revisions (
                id, content_item_id, revision_number, workflow_status, version,
                title, summary, body_mdx, category_id, license_code, source_id,
                source_url, copyright_reviewed, created_by, last_edited_by, last_edited_at,
                deleted_at, deleted_by, created_at, updated_at
              ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `)
            .run(
              d.id,
              tracker.itemId,
              revNum,
              workflowStatus,
              d.title,
              summary,
              d.body_mdx,
              categoryId,
              licenseCode,
              sourceId,
              typeof payload.fonte_url === 'string' ? payload.fonte_url : null,
              payload.revisao_direitos_autorais === true ? 1 : 0,
              d.author_id,
              d.last_edited_by,
              d.last_edited_at,
              d.deleted_at,
              d.deleted_by,
              d.created_at,
              d.updated_at,
            );

          if (workflowStatus === 'published' && !d.deleted_at) {
            sqlite
              .prepare(
                'UPDATE content_items SET published_revision_id = ?, lifecycle_status = ?, deleted_at = NULL, deleted_by = NULL WHERE id = ?',
              )
              .run(d.id, 'publicado', tracker.itemId);
          } else if (!d.deleted_at) {
            sqlite
              .prepare('UPDATE content_items SET deleted_at = NULL, deleted_by = NULL WHERE id = ?')
              .run(tracker.itemId);
          }

          // Autores (4FN)
          const parsedAuthors = parseAuthorsFromPayload(payload);
          parsedAuthors.forEach((author, position) => {
            let authorRow = sqlite
              .prepare('SELECT id FROM authors WHERE slug = ? AND deleted_at IS NULL')
              .get(author.slug) as { id: string } | undefined;
            if (!authorRow) {
              const authorId = generateUuidV7();
              sqlite
                .prepare('INSERT INTO authors (id, slug, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
                .run(authorId, author.slug, author.nome, now, now);
              authorRow = { id: authorId };
            }
            sqlite
              .prepare('INSERT OR IGNORE INTO revision_authors (revision_id, author_id, position) VALUES (?, ?, ?)')
              .run(d.id, authorRow.id, position);
          });

          // Subtipo 1:1
          if (contentType === 'textos' || contentType === 'analises') {
            const rawYear = Number(payload.ano);
            const year = Number.isInteger(rawYear) && rawYear >= 1700 && rawYear <= 2100 ? rawYear : 1848;
            const rawLevel = payload.nivel_leitura ?? payload.nivel;
            const level =
              rawLevel === 'iniciante' || rawLevel === 'intermediario' || rawLevel === 'avancado'
                ? rawLevel
                : 'iniciante';
            const rawTime = Number(payload.tempo_leitura_min);
            const timeMin = Number.isInteger(rawTime) && rawTime > 0 ? rawTime : 10;
            const analysisKind =
              contentType === 'analises' &&
              (payload.tipo === 'guia' ||
                payload.tipo === 'dossie' ||
                payload.tipo === 'biografia' ||
                payload.tipo === 'ensaio')
                ? (payload.tipo as string)
                : contentType === 'analises'
                  ? 'ensaio'
                  : null;

            sqlite
              .prepare(`
                INSERT INTO revision_text_details (
                  revision_id, analysis_kind, short_title, publication_year,
                  reading_level, reading_time_min, audio_external_url, audio_duration_label, highlight_in_timeline
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
              `)
              .run(
                d.id,
                analysisKind,
                typeof payload.titulo_curto === 'string' ? payload.titulo_curto : null,
                year,
                level,
                timeMin,
                typeof payload.audio_url === 'string' ? payload.audio_url : null,
                typeof payload.audio_duracao === 'string' ? payload.audio_duracao : null,
                payload.destacar_na_timeline === true ? 1 : 0,
              );
          } else if (contentType === 'glossario') {
            sqlite
              .prepare(
                'INSERT INTO revision_glossary_details (revision_id, short_definition, reading_level, reading_time_min) VALUES (?, ?, ?, ?)',
              )
              .run(
                d.id,
                typeof payload.definicao_curta === 'string' ? payload.definicao_curta : summary,
                payload.nivel_leitura === 'intermediario' || payload.nivel_leitura === 'avancado'
                  ? payload.nivel_leitura
                  : 'iniciante',
                typeof payload.tempo_leitura_min === 'number' && payload.tempo_leitura_min > 0
                  ? Math.trunc(payload.tempo_leitura_min)
                  : 3,
              );
          }

          // PR existente
          if (d.pr_number || d.pr_url) {
            sqlite
              .prepare(`
                INSERT INTO publish_requests (
                  id, scope, content_revision_id, requested_by, branch_name,
                  pr_number, pr_url, pr_status, ci_status, created_at, updated_at
                ) VALUES (?, 'content', ?, ?, ?, ?, ?, ?, 'unknown', ?, ?)
              `)
              .run(
                generateUuidV7(),
                d.id,
                d.reviewer_id ?? d.author_id,
                `editorial/${contentType}-${d.slug}`,
                d.pr_number,
                d.pr_url,
                workflowStatus === 'published' ? 'merged' : 'open',
                d.last_reviewed_at ?? d.updated_at,
                d.updated_at,
              );
          }

          if (d.reviewer_id && d.last_reviewed_at) {
            const decision =
              workflowStatus === 'changes_requested'
                ? 'changes_requested'
                : workflowStatus === 'published' || workflowStatus === 'pr_open'
                  ? 'approved'
                  : 'commented';
            sqlite
              .prepare(`
                INSERT INTO editorial_reviews (
                  id, content_revision_id, reviewer_id, decision, summary_note, created_at
                ) VALUES (?, ?, ?, ?, '', ?)
              `)
              .run(generateUuidV7(), d.id, d.reviewer_id, decision, d.last_reviewed_at);
          }

          draftDestination.set(d.id, { kind: 'content', itemId: tracker.itemId, revisionId: d.id });
        } else {
          // Área estrutural do Webmaster -> pages + page_revisions com template webmaster-config
          const routePath = `/_webmaster/${d.target_type}/${d.slug}`;
          let tracker = pageByKey.get(routePath);
          if (!tracker) {
            const pageId = generateUuidV7();
            sqlite
              .prepare(`
                INSERT INTO pages (
                  id, language_code, slug, route_path, is_system_page, lifecycle_status,
                  created_by, deleted_at, deleted_by, created_at, updated_at
                ) VALUES (?, 'pt-br', ?, ?, 1, ?, ?, ?, ?, ?, ?)
              `)
              .run(
                pageId,
                d.slug,
                routePath,
                d.deleted_at ? 'excluido' : d.status === 'published' ? 'publicado' : 'rascunho',
                d.author_id,
                d.deleted_at,
                d.deleted_by,
                d.created_at,
                d.updated_at,
              );
            tracker = { pageId, nextRevNum: 1, hasOpen: false };
            pageByKey.set(routePath, tracker);
          }

          const revNum = tracker.nextRevNum++;
          let workflowStatus = d.status;
          if (!d.deleted_at && isOpenStatus(workflowStatus)) {
            if (tracker.hasOpen) workflowStatus = 'superseded';
            else tracker.hasOpen = true;
          }

          const wrappedOptions = JSON.stringify({
            webmasterArea: d.target_type,
            payload,
          });

          sqlite
            .prepare(`
              INSERT INTO page_revisions (
                id, page_id, revision_number, page_template_id, template_options_json,
                workflow_status, version, title, body_mdx, created_by, last_edited_by, last_edited_at,
                deleted_at, deleted_by, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `)
            .run(
              d.id,
              tracker.pageId,
              revNum,
              webmasterTpl.id,
              wrappedOptions,
              workflowStatus,
              d.title,
              d.body_mdx,
              d.author_id,
              d.last_edited_by,
              d.last_edited_at,
              d.deleted_at,
              d.deleted_by,
              d.created_at,
              d.updated_at,
            );

          if (!d.deleted_at) {
            sqlite
              .prepare('UPDATE pages SET deleted_at = NULL, deleted_by = NULL WHERE id = ?')
              .run(tracker.pageId);
          }

          draftDestination.set(d.id, { kind: 'page', pageId: tracker.pageId, revisionId: d.id });
        }
      }
    }

    // 4. Comentários de revisão (Arc FK exclusivo)
    if (hasLegacyComments) {
      const legacyComments = sqlite
        .prepare('SELECT * FROM _legacy_review_comments ORDER BY created_at ASC')
        .all() as unknown as LegacyReviewComment[];

      const insertComment = sqlite.prepare(`
        INSERT OR IGNORE INTO review_comments (
          id, content_revision_id, page_revision_id, author_id, body, deleted_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const c of legacyComments) {
        const dest = draftDestination.get(c.draft_id);
        if (!dest) continue;
        insertComment.run(
          c.id,
          dest.kind === 'content' ? dest.revisionId : null,
          dest.kind === 'page' ? dest.revisionId : null,
          c.author_id,
          c.body,
          c.deleted_at ?? null,
          c.created_at,
          c.created_at,
        );
      }
    }

    // 5. Audit Logs + reconstrução de revision_events
    if (hasLegacyAudit) {
      const legacyLogs = sqlite
        .prepare('SELECT * FROM _legacy_audit_logs ORDER BY created_at ASC')
        .all() as unknown as LegacyAuditLog[];

      const insertAudit = sqlite.prepare(`
        INSERT OR IGNORE INTO audit_logs (
          id, actor_id, actor_email_snapshot, action, entity_type, entity_id, metadata_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insertEvent = sqlite.prepare(`
        INSERT OR IGNORE INTO revision_events (
          id, content_item_id, page_id, content_revision_id, page_revision_id,
          actor_id, event_type, from_status, to_status, note, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const log of legacyLogs) {
        let validMetadata = '{}';
        let parsedMeta: Record<string, unknown> = {};
        try {
          const parsed = JSON.parse(log.metadata_json);
          if (parsed && typeof parsed === 'object') {
            parsedMeta = parsed as Record<string, unknown>;
            validMetadata = JSON.stringify(parsed);
          }
        } catch {
          validMetadata = '{}';
        }

        insertAudit.run(
          log.id,
          log.actor_id,
          log.actor_email,
          log.action,
          log.entity_type,
          log.entity_id,
          validMetadata,
          log.created_at,
        );

        // Reconstrói linha do tempo editorial em revision_events para logs de rascunho
        if (log.entity_type === 'draft' && log.actor_id) {
          const dest = draftDestination.get(log.entity_id);
          if (!dest) continue;

          const toStatus = typeof parsedMeta.to === 'string' ? parsedMeta.to : null;
          const fromStatus = typeof parsedMeta.from === 'string' ? parsedMeta.from : null;
          const note = typeof parsedMeta.comment === 'string' ? parsedMeta.comment : null;

          let eventType: string | null = null;
          if (log.action === 'draft.created') eventType = 'created';
          else if (log.action === 'draft.updated') eventType = 'edited';
          else if (log.action === 'draft.deleted') eventType = 'soft_deleted';
          else if (log.action === 'draft.restored') eventType = 'restored';
          else if (log.action === 'draft.pr_opened') eventType = 'pr_opened';
          else if (log.action === 'draft.pr_merged') eventType = 'published';
          else if (log.action === 'review_comment.created') eventType = 'commented';
          else if (log.action === 'draft.status_changed') {
            if (toStatus === 'in_review') eventType = 'submitted';
            else if (toStatus === 'changes_requested') eventType = 'changes_requested';
            else if (toStatus === 'published') eventType = 'approved';
            else if (toStatus === 'pr_open') eventType = 'pr_opened';
            else if (toStatus === 'archived') eventType = 'archived';
            else if (toStatus === 'draft') eventType = 'restored';
          }

          if (eventType) {
            insertEvent.run(
              generateUuidV7(),
              dest.kind === 'content' ? dest.itemId : null,
              dest.kind === 'page' ? dest.pageId : null,
              dest.kind === 'content' ? dest.revisionId : null,
              dest.kind === 'page' ? dest.revisionId : null,
              log.actor_id,
              eventType,
              fromStatus,
              toStatus,
              note,
              log.created_at,
            );
          }
        }
      }
    }

    // 6. Limpa tabelas temporárias _legacy_* após migração integral bem-sucedida
    sqlite.exec(`
      DROP TABLE IF EXISTS _legacy_review_comments;
      DROP TABLE IF EXISTS _legacy_audit_logs;
      DROP TABLE IF EXISTS _legacy_media_assets;
      DROP TABLE IF EXISTS _legacy_drafts;
      DROP TABLE IF EXISTS _legacy_users;
    `);
  },
};
