import type { MigrationDefinition } from './types.js';

/** DDL completa do esquema relacional 4FN (48 tabelas, 5 domínios) da migração 0001. */
export const NORMALIZED_SCHEMA_SQL = `
-- =============================================================================
-- DOMÍNIO 1: IDENTIDADE, RBAC, AUDITORIA & OPERAÇÕES (6 tabelas)
-- =============================================================================

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  checksum TEXT NOT NULL CHECK (length(checksum) = 64),
  applied_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS roles (
  code TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  description TEXT NOT NULL,
  hierarchy_rank INTEGER NOT NULL UNIQUE CHECK (hierarchy_rank > 0),
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS role_permissions (
  role_code TEXT NOT NULL REFERENCES roles(code) ON DELETE RESTRICT,
  permission_code TEXT NOT NULL,
  PRIMARY KEY (role_code, permission_code)
) STRICT;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  role_code TEXT NOT NULL REFERENCES roles(code) ON DELETE RESTRICT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  last_login_at TEXT,
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role_code);
CREATE INDEX IF NOT EXISTS idx_users_active ON users(is_active, deleted_at);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT REFERENCES users(id) ON DELETE RESTRICT,
  actor_email_snapshot TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata_json)),
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_id);

CREATE TABLE IF NOT EXISTS backup_runs (
  id TEXT PRIMARY KEY,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('scheduled', 'manual')),
  status TEXT NOT NULL CHECK (status IN ('running', 'success', 'failed')),
  storage_target TEXT NOT NULL CHECK (storage_target IN ('local', 'cloudflare_r2')),
  object_key TEXT NOT NULL,
  size_bytes INTEGER CHECK (size_bytes IS NULL OR size_bytes > 0),
  sha256 TEXT CHECK (sha256 IS NULL OR length(sha256) = 64),
  is_encrypted INTEGER NOT NULL DEFAULT 1 CHECK (is_encrypted IN (0, 1)),
  triggered_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  error_message TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT
) STRICT;

CREATE INDEX IF NOT EXISTS idx_backup_runs_started ON backup_runs(started_at DESC);

-- =============================================================================
-- DOMÍNIO 2: CATÁLOGOS CANÔNICOS, CONTENT TEMPLATES & NÚCLEO EDITORIAL (13 tabelas)
-- =============================================================================

CREATE TABLE IF NOT EXISTS languages (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_languages_single_default
  ON languages(is_default)
  WHERE is_default = 1;

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  short_title TEXT NOT NULL,
  css_token TEXT NOT NULL,
  color_hex TEXT NOT NULL,
  description TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_active_slug
  ON categories(slug)
  WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_active_code
  ON categories(code)
  WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_active_token
  ON categories(css_token)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS licenses (
  code TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  spdx_id TEXT,
  url TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
) STRICT;

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  base_url TEXT,
  requires_entry_url INTEGER NOT NULL DEFAULT 0 CHECK (requires_entry_url IN (0, 1)),
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_sources_active_slug
  ON sources(slug)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS media_mime_types (
  mime_type TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'gif', 'audio', 'video', 'document')),
  default_extension TEXT NOT NULL,
  max_size_bytes INTEGER NOT NULL CHECK (max_size_bytes > 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
) STRICT;

CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  filename TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL REFERENCES media_mime_types(mime_type) ON DELETE RESTRICT,
  size_bytes INTEGER NOT NULL CHECK (size_bytes > 0),
  width_px INTEGER CHECK (width_px IS NULL OR width_px > 0),
  height_px INTEGER CHECK (height_px IS NULL OR height_px > 0),
  duration_sec INTEGER CHECK (duration_sec IS NULL OR duration_sec >= 0),
  default_alt_text TEXT NOT NULL DEFAULT '',
  storage_provider TEXT NOT NULL DEFAULT 'local' CHECK (storage_provider IN ('local', 'cloudflare_r2', 'git_public')),
  storage_key TEXT NOT NULL,
  public_url TEXT,
  uploaded_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_media_assets_active_filename
  ON media_assets(filename)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_media_assets_mime ON media_assets(mime_type);
CREATE INDEX IF NOT EXISTS idx_media_assets_sha256 ON media_assets(sha256);
CREATE INDEX IF NOT EXISTS idx_media_assets_deleted_at ON media_assets(deleted_at);
CREATE INDEX IF NOT EXISTS idx_media_assets_created ON media_assets(created_at DESC);

CREATE TABLE IF NOT EXISTS content_templates (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  content_type TEXT NOT NULL CHECK (content_type IN ('textos', 'analises', 'glossario', 'trilhas', 'timeline')),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  astro_component_key TEXT NOT NULL,
  preview_thumbnail_media_id TEXT REFERENCES media_assets(id) ON DELETE RESTRICT,
  options_schema_json TEXT CHECK (options_schema_json IS NULL OR json_valid(options_schema_json)),
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_content_templates_active_code
  ON content_templates(code)
  WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_content_templates_default_per_type
  ON content_templates(content_type)
  WHERE is_default = 1 AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS content_items (
  id TEXT PRIMARY KEY,
  content_type TEXT NOT NULL CHECK (content_type IN ('textos', 'analises', 'glossario', 'trilhas', 'timeline')),
  language_code TEXT NOT NULL DEFAULT 'pt-br' REFERENCES languages(code) ON DELETE RESTRICT,
  slug TEXT NOT NULL,
  translation_group_id TEXT,
  lifecycle_status TEXT NOT NULL DEFAULT 'rascunho' CHECK (lifecycle_status IN ('rascunho', 'publicado', 'arquivado', 'excluido')),
  published_revision_id TEXT REFERENCES content_revisions(id) ON DELETE RESTRICT,
  git_relative_path TEXT,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_content_items_active_slug
  ON content_items(content_type, language_code, slug)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_content_items_type_status ON content_items(content_type, lifecycle_status);
CREATE INDEX IF NOT EXISTS idx_content_items_translation_group ON content_items(translation_group_id);

CREATE TABLE IF NOT EXISTS category_highlights (
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  content_item_id TEXT NOT NULL REFERENCES content_items(id) ON DELETE RESTRICT,
  highlight_kind TEXT NOT NULL CHECK (highlight_kind IN ('concept', 'entry')),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  PRIMARY KEY (category_id, content_item_id, highlight_kind)
) STRICT;

CREATE TABLE IF NOT EXISTS authors (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  bio_summary TEXT,
  birth_year INTEGER CHECK (birth_year IS NULL OR (birth_year BETWEEN 1500 AND 2100)),
  death_year INTEGER CHECK (death_year IS NULL OR (death_year BETWEEN 1500 AND 2100)),
  profile_content_item_id TEXT REFERENCES content_items(id) ON DELETE RESTRICT,
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_authors_active_slug
  ON authors(slug)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS contributors (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  notes TEXT,
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_contributors_active_slug
  ON contributors(slug)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS content_revisions (
  id TEXT PRIMARY KEY,
  content_item_id TEXT NOT NULL REFERENCES content_items(id) ON DELETE RESTRICT,
  revision_number INTEGER NOT NULL CHECK (revision_number >= 1),
  base_revision_id TEXT REFERENCES content_revisions(id) ON DELETE RESTRICT,
  content_template_id TEXT REFERENCES content_templates(id) ON DELETE RESTRICT,
  template_options_json TEXT CHECK (template_options_json IS NULL OR json_valid(template_options_json)),
  workflow_status TEXT NOT NULL DEFAULT 'draft' CHECK (workflow_status IN ('draft', 'in_review', 'changes_requested', 'pr_open', 'published', 'archived', 'superseded')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  body_mdx TEXT NOT NULL DEFAULT '',
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  license_code TEXT NOT NULL REFERENCES licenses(code) ON DELETE RESTRICT,
  source_id TEXT NOT NULL REFERENCES sources(id) ON DELETE RESTRICT,
  source_url TEXT,
  copyright_reviewed INTEGER NOT NULL DEFAULT 0 CHECK (copyright_reviewed IN (0, 1)),
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  last_edited_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  last_edited_at TEXT,
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (content_item_id, revision_number)
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_content_revisions_one_open
  ON content_revisions(content_item_id)
  WHERE workflow_status IN ('draft', 'in_review', 'changes_requested', 'pr_open')
    AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_content_revisions_workflow
  ON content_revisions(workflow_status, updated_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_content_revisions_author ON content_revisions(created_by);
CREATE INDEX IF NOT EXISTS idx_content_revisions_category ON content_revisions(category_id);
CREATE INDEX IF NOT EXISTS idx_content_revisions_deleted ON content_revisions(deleted_at);

CREATE TRIGGER IF NOT EXISTS trg_content_revisions_template_match_insert
BEFORE INSERT ON content_revisions
WHEN NEW.content_template_id IS NOT NULL
BEGIN
  SELECT CASE
    WHEN (
      SELECT ct.content_type FROM content_templates ct WHERE ct.id = NEW.content_template_id
    ) != (
      SELECT ci.content_type FROM content_items ci WHERE ci.id = NEW.content_item_id
    )
    THEN RAISE(ABORT, 'CONTENT_TEMPLATE_TYPE_MISMATCH')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_content_revisions_template_match_update
BEFORE UPDATE OF content_template_id, content_item_id ON content_revisions
WHEN NEW.content_template_id IS NOT NULL
BEGIN
  SELECT CASE
    WHEN (
      SELECT ct.content_type FROM content_templates ct WHERE ct.id = NEW.content_template_id
    ) != (
      SELECT ci.content_type FROM content_items ci WHERE ci.id = NEW.content_item_id
    )
    THEN RAISE(ABORT, 'CONTENT_TEMPLATE_TYPE_MISMATCH')
  END;
END;

CREATE TABLE IF NOT EXISTS revision_authors (
  revision_id TEXT NOT NULL REFERENCES content_revisions(id) ON DELETE RESTRICT,
  author_id TEXT NOT NULL REFERENCES authors(id) ON DELETE RESTRICT,
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  PRIMARY KEY (revision_id, author_id),
  UNIQUE (revision_id, position)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_revision_authors_author ON revision_authors(author_id);

CREATE TABLE IF NOT EXISTS revision_contributors (
  revision_id TEXT NOT NULL REFERENCES content_revisions(id) ON DELETE RESTRICT,
  contributor_id TEXT NOT NULL REFERENCES contributors(id) ON DELETE RESTRICT,
  contribution_role TEXT NOT NULL CHECK (contribution_role IN ('translator', 'mia_transcriber', 'narrator')),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  PRIMARY KEY (revision_id, contributor_id, contribution_role)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_revision_contributors_contrib ON revision_contributors(contributor_id);

CREATE TABLE IF NOT EXISTS revision_relations (
  source_revision_id TEXT NOT NULL REFERENCES content_revisions(id) ON DELETE RESTRICT,
  target_content_item_id TEXT NOT NULL REFERENCES content_items(id) ON DELETE RESTRICT,
  relation_type TEXT NOT NULL CHECK (relation_type IN ('prerequisite', 'next_topic', 'key_concept', 'related')),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  PRIMARY KEY (source_revision_id, target_content_item_id, relation_type)
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_revision_single_next_topic
  ON revision_relations(source_revision_id)
  WHERE relation_type = 'next_topic';
CREATE INDEX IF NOT EXISTS idx_revision_relations_target
  ON revision_relations(target_content_item_id, relation_type);

-- =============================================================================
-- DOMÍNIO 3: ESPECIALIZAÇÕES DE CONTEÚDO EDITORIAL (10 tabelas)
-- =============================================================================

CREATE TABLE IF NOT EXISTS revision_text_details (
  revision_id TEXT PRIMARY KEY REFERENCES content_revisions(id) ON DELETE RESTRICT,
  analysis_kind TEXT CHECK (analysis_kind IS NULL OR analysis_kind IN ('guia', 'dossie', 'biografia', 'ensaio')),
  short_title TEXT,
  publication_year INTEGER NOT NULL CHECK (publication_year BETWEEN 1700 AND 2100),
  reading_level TEXT NOT NULL CHECK (reading_level IN ('iniciante', 'intermediario', 'avancado')),
  reading_time_min INTEGER NOT NULL CHECK (reading_time_min > 0),
  audio_media_id TEXT REFERENCES media_assets(id) ON DELETE RESTRICT,
  audio_external_url TEXT,
  audio_duration_label TEXT,
  highlight_in_timeline INTEGER NOT NULL DEFAULT 0 CHECK (highlight_in_timeline IN (0, 1))
) STRICT;

CREATE TABLE IF NOT EXISTS revision_external_resources (
  id TEXT PRIMARY KEY,
  revision_id TEXT NOT NULL REFERENCES revision_text_details(revision_id) ON DELETE RESTRICT,
  resource_kind TEXT NOT NULL CHECK (resource_kind IN ('Podcast', 'Aula', 'Acervo')),
  title TEXT NOT NULL,
  source_name TEXT NOT NULL,
  description TEXT NOT NULL,
  href TEXT NOT NULL,
  duration_label TEXT,
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_rev_ext_resources_rev ON revision_external_resources(revision_id, position);

CREATE TABLE IF NOT EXISTS revision_study_diagrams (
  id TEXT PRIMARY KEY,
  revision_id TEXT NOT NULL REFERENCES revision_text_details(revision_id) ON DELETE RESTRICT,
  diagram_slug TEXT NOT NULL,
  title TEXT NOT NULL,
  diagram_kind TEXT NOT NULL CHECK (diagram_kind IN ('dmd', 'jornada')),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_rev_diagrams_rev ON revision_study_diagrams(revision_id, position);

CREATE TABLE IF NOT EXISTS revision_study_videos (
  id TEXT PRIMARY KEY,
  revision_id TEXT NOT NULL REFERENCES revision_text_details(revision_id) ON DELETE RESTRICT,
  video_slug TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'youtube' CHECK (provider IN ('youtube', 'vimeo')),
  external_video_id TEXT NOT NULL,
  title TEXT NOT NULL,
  speaker_name TEXT NOT NULL,
  duration_label TEXT NOT NULL,
  summary TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_rev_videos_rev ON revision_study_videos(revision_id, position);

CREATE TABLE IF NOT EXISTS revision_glossary_details (
  revision_id TEXT PRIMARY KEY REFERENCES content_revisions(id) ON DELETE RESTRICT,
  short_definition TEXT NOT NULL,
  reading_level TEXT NOT NULL DEFAULT 'iniciante' CHECK (reading_level IN ('iniciante', 'intermediario', 'avancado')),
  reading_time_min INTEGER NOT NULL DEFAULT 3 CHECK (reading_time_min > 0)
) STRICT;

CREATE TABLE IF NOT EXISTS revision_track_details (
  revision_id TEXT PRIMARY KEY REFERENCES content_revisions(id) ON DELETE RESTRICT,
  profile_code TEXT NOT NULL CHECK (profile_code IN ('total-iniciante', 'pouco-tempo', 'intermediario', 'avancado')),
  suggested_pace TEXT NOT NULL,
  total_time_min INTEGER NOT NULL CHECK (total_time_min > 0)
) STRICT;

CREATE TABLE IF NOT EXISTS revision_track_steps (
  id TEXT PRIMARY KEY,
  revision_id TEXT NOT NULL REFERENCES revision_track_details(revision_id) ON DELETE RESTRICT,
  step_order INTEGER NOT NULL CHECK (step_order > 0),
  title TEXT NOT NULL,
  target_content_item_id TEXT NOT NULL REFERENCES content_items(id) ON DELETE RESTRICT,
  estimated_time_min INTEGER NOT NULL CHECK (estimated_time_min > 0),
  objective TEXT NOT NULL,
  reflection_question TEXT,
  UNIQUE (revision_id, step_order)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_track_steps_target ON revision_track_steps(target_content_item_id);

CREATE TABLE IF NOT EXISTS track_step_quizzes (
  id TEXT PRIMARY KEY,
  track_step_id TEXT NOT NULL REFERENCES revision_track_steps(id) ON DELETE RESTRICT,
  position INTEGER NOT NULL DEFAULT 1 CHECK (position >= 1),
  question TEXT NOT NULL,
  explanation TEXT NOT NULL,
  UNIQUE (track_step_id, position)
) STRICT;

CREATE TABLE IF NOT EXISTS track_quiz_options (
  id TEXT PRIMARY KEY,
  quiz_id TEXT NOT NULL REFERENCES track_step_quizzes(id) ON DELETE RESTRICT,
  option_order INTEGER NOT NULL CHECK (option_order >= 0),
  option_text TEXT NOT NULL,
  is_correct INTEGER NOT NULL DEFAULT 0 CHECK (is_correct IN (0, 1)),
  UNIQUE (quiz_id, option_order)
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_quiz_one_correct_option
  ON track_quiz_options(quiz_id)
  WHERE is_correct = 1;

CREATE TABLE IF NOT EXISTS revision_timeline_details (
  revision_id TEXT PRIMARY KEY REFERENCES content_revisions(id) ON DELETE RESTRICT,
  start_year INTEGER NOT NULL CHECK (start_year BETWEEN 1700 AND 2100),
  end_year INTEGER CHECK (end_year IS NULL OR (end_year BETWEEN 1700 AND 2100 AND end_year >= start_year)),
  short_title TEXT,
  subtitle TEXT,
  publication_place TEXT,
  featured_concept TEXT,
  impact_summary TEXT,
  temporal_track TEXT NOT NULL CHECK (temporal_track IN ('teorico', 'historico')),
  isotype_variant TEXT CHECK (isotype_variant IS NULL OR isotype_variant IN ('workday', 'polarity', 'sequence')),
  isotype_config_json TEXT CHECK (isotype_config_json IS NULL OR json_valid(isotype_config_json))
) STRICT;

-- =============================================================================
-- DOMÍNIO 4: PÁGINAS & PAGE TEMPLATES (6 tabelas)
-- =============================================================================

CREATE TABLE IF NOT EXISTS page_templates (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  astro_component_key TEXT NOT NULL,
  preview_thumbnail_media_id TEXT REFERENCES media_assets(id) ON DELETE RESTRICT,
  options_schema_json TEXT CHECK (options_schema_json IS NULL OR json_valid(options_schema_json)),
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_page_templates_active_code
  ON page_templates(code)
  WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_page_templates_single_default
  ON page_templates(is_default)
  WHERE is_default = 1 AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS page_template_slots (
  id TEXT PRIMARY KEY,
  page_template_id TEXT NOT NULL REFERENCES page_templates(id) ON DELETE RESTRICT,
  slot_key TEXT NOT NULL,
  label TEXT NOT NULL,
  allowed_block_kind TEXT NOT NULL CHECK (allowed_block_kind IN ('rich_text', 'cta', 'card_grid', 'media', 'embed', 'faq_embed')),
  is_required INTEGER NOT NULL DEFAULT 0 CHECK (is_required IN (0, 1)),
  max_blocks INTEGER CHECK (max_blocks IS NULL OR max_blocks > 0),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  UNIQUE (page_template_id, slot_key)
) STRICT;

CREATE TABLE IF NOT EXISTS pages (
  id TEXT PRIMARY KEY,
  language_code TEXT NOT NULL DEFAULT 'pt-br' REFERENCES languages(code) ON DELETE RESTRICT,
  slug TEXT NOT NULL,
  route_path TEXT NOT NULL,
  parent_page_id TEXT REFERENCES pages(id) ON DELETE RESTRICT,
  translation_group_id TEXT,
  is_system_page INTEGER NOT NULL DEFAULT 0 CHECK (is_system_page IN (0, 1)),
  lifecycle_status TEXT NOT NULL DEFAULT 'rascunho' CHECK (lifecycle_status IN ('rascunho', 'publicado', 'arquivado', 'excluido')),
  published_revision_id TEXT REFERENCES page_revisions(id) ON DELETE RESTRICT,
  git_relative_path TEXT,
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_pages_active_route
  ON pages(language_code, route_path)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_pages_parent ON pages(parent_page_id);

CREATE TABLE IF NOT EXISTS page_revisions (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES pages(id) ON DELETE RESTRICT,
  revision_number INTEGER NOT NULL CHECK (revision_number >= 1),
  base_revision_id TEXT REFERENCES page_revisions(id) ON DELETE RESTRICT,
  page_template_id TEXT NOT NULL REFERENCES page_templates(id) ON DELETE RESTRICT,
  template_options_json TEXT CHECK (template_options_json IS NULL OR json_valid(template_options_json)),
  workflow_status TEXT NOT NULL DEFAULT 'draft' CHECK (workflow_status IN ('draft', 'in_review', 'changes_requested', 'pr_open', 'published', 'archived', 'superseded')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  title TEXT NOT NULL,
  subtitle TEXT,
  body_mdx TEXT NOT NULL DEFAULT '',
  meta_title TEXT,
  meta_description TEXT,
  og_image_media_id TEXT REFERENCES media_assets(id) ON DELETE RESTRICT,
  noindex INTEGER NOT NULL DEFAULT 0 CHECK (noindex IN (0, 1)),
  created_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  last_edited_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  last_edited_at TEXT,
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (page_id, revision_number)
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_page_revisions_one_open
  ON page_revisions(page_id)
  WHERE workflow_status IN ('draft', 'in_review', 'changes_requested', 'pr_open')
    AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_page_revisions_workflow
  ON page_revisions(workflow_status, updated_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_page_revisions_deleted ON page_revisions(deleted_at);

CREATE TABLE IF NOT EXISTS page_revision_blocks (
  id TEXT PRIMARY KEY,
  page_revision_id TEXT NOT NULL REFERENCES page_revisions(id) ON DELETE RESTRICT,
  template_slot_id TEXT REFERENCES page_template_slots(id) ON DELETE RESTRICT,
  block_kind TEXT NOT NULL CHECK (block_kind IN ('rich_text', 'cta', 'card_grid', 'media', 'embed', 'faq_embed')),
  title TEXT,
  body_mdx TEXT NOT NULL DEFAULT '',
  media_asset_id TEXT REFERENCES media_assets(id) ON DELETE RESTRICT,
  cta_label TEXT,
  cta_href TEXT,
  config_json TEXT CHECK (config_json IS NULL OR json_valid(config_json)),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  is_visible INTEGER NOT NULL DEFAULT 1 CHECK (is_visible IN (0, 1))
) STRICT;

CREATE INDEX IF NOT EXISTS idx_page_blocks_rev ON page_revision_blocks(page_revision_id, position);

CREATE TABLE IF NOT EXISTS page_revision_media (
  page_revision_id TEXT NOT NULL REFERENCES page_revisions(id) ON DELETE RESTRICT,
  media_asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
  usage_role TEXT NOT NULL CHECK (usage_role IN ('inline_mdx', 'hero', 'og_image', 'block_media')),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  custom_alt_text TEXT,
  PRIMARY KEY (page_revision_id, media_asset_id, usage_role)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_page_revision_media_asset ON page_revision_media(media_asset_id);

-- =============================================================================
-- DOMÍNIO 5: MÍDIA (JOIN), REVISÃO, HISTÓRICO, PUBLICAÇÃO & WEBMASTER (11 tabelas novas + 2 de mídia acima = 13)
-- =============================================================================

CREATE TABLE IF NOT EXISTS revision_media (
  revision_id TEXT NOT NULL REFERENCES content_revisions(id) ON DELETE RESTRICT,
  media_asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE RESTRICT,
  usage_role TEXT NOT NULL CHECK (usage_role IN ('inline_mdx', 'cover', 'audio_narration', 'attachment')),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  custom_alt_text TEXT,
  PRIMARY KEY (revision_id, media_asset_id, usage_role)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_revision_media_asset ON revision_media(media_asset_id);

CREATE TABLE IF NOT EXISTS editorial_reviews (
  id TEXT PRIMARY KEY,
  content_revision_id TEXT REFERENCES content_revisions(id) ON DELETE RESTRICT,
  page_revision_id TEXT REFERENCES page_revisions(id) ON DELETE RESTRICT,
  reviewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'changes_requested', 'commented')),
  summary_note TEXT NOT NULL DEFAULT '',
  checklist_json TEXT CHECK (checklist_json IS NULL OR json_valid(checklist_json)),
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  CHECK ((content_revision_id IS NOT NULL) + (page_revision_id IS NOT NULL) = 1)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_editorial_reviews_content_rev ON editorial_reviews(content_revision_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_editorial_reviews_page_rev ON editorial_reviews(page_revision_id, created_at DESC);

CREATE TABLE IF NOT EXISTS review_comments (
  id TEXT PRIMARY KEY,
  content_revision_id TEXT REFERENCES content_revisions(id) ON DELETE RESTRICT,
  page_revision_id TEXT REFERENCES page_revisions(id) ON DELETE RESTRICT,
  review_id TEXT REFERENCES editorial_reviews(id) ON DELETE RESTRICT,
  parent_comment_id TEXT REFERENCES review_comments(id) ON DELETE RESTRICT,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  field_path TEXT,
  body TEXT NOT NULL,
  resolved_at TEXT,
  resolved_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((content_revision_id IS NOT NULL) + (page_revision_id IS NOT NULL) = 1)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_review_comments_content_rev ON review_comments(content_revision_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_review_comments_page_rev ON review_comments(page_revision_id, created_at ASC);

CREATE TABLE IF NOT EXISTS revision_events (
  id TEXT PRIMARY KEY,
  content_item_id TEXT REFERENCES content_items(id) ON DELETE RESTRICT,
  page_id TEXT REFERENCES pages(id) ON DELETE RESTRICT,
  content_revision_id TEXT REFERENCES content_revisions(id) ON DELETE RESTRICT,
  page_revision_id TEXT REFERENCES page_revisions(id) ON DELETE RESTRICT,
  actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'created',
    'edited',
    'submitted',
    'changes_requested',
    'approved',
    'pr_opened',
    'published',
    'archived',
    'soft_deleted',
    'restored',
    'commented'
  )),
  from_status TEXT,
  to_status TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  CHECK ((content_item_id IS NOT NULL) + (page_id IS NOT NULL) = 1)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_revision_events_content_timeline ON revision_events(content_item_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_revision_events_page_timeline ON revision_events(page_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_revision_events_content_rev ON revision_events(content_revision_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_revision_events_page_rev ON revision_events(page_revision_id, created_at DESC);

CREATE TABLE IF NOT EXISTS publish_requests (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('content', 'page', 'navigation', 'footer', 'categories', 'faq')),
  content_revision_id TEXT REFERENCES content_revisions(id) ON DELETE RESTRICT,
  page_revision_id TEXT REFERENCES page_revisions(id) ON DELETE RESTRICT,
  requested_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  branch_name TEXT NOT NULL,
  commit_sha TEXT CHECK (commit_sha IS NULL OR length(commit_sha) = 40),
  pr_number INTEGER CHECK (pr_number IS NULL OR pr_number > 0),
  pr_url TEXT,
  pr_status TEXT NOT NULL DEFAULT 'pending' CHECK (pr_status IN ('pending', 'open', 'merged', 'closed', 'failed')),
  ci_status TEXT NOT NULL DEFAULT 'unknown' CHECK (ci_status IN ('unknown', 'queued', 'in_progress', 'success', 'failure')),
  error_message TEXT,
  merged_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((content_revision_id IS NOT NULL) + (page_revision_id IS NOT NULL) <= 1)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_publish_requests_status ON publish_requests(pr_status, ci_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_publish_requests_content_rev ON publish_requests(content_revision_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_publish_requests_page_rev ON publish_requests(page_revision_id, created_at DESC);

CREATE TABLE IF NOT EXISTS navigation_menus (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_navigation_menus_active_code
  ON navigation_menus(code)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS navigation_items (
  id TEXT PRIMARY KEY,
  menu_id TEXT NOT NULL REFERENCES navigation_menus(id) ON DELETE RESTRICT,
  parent_id TEXT REFERENCES navigation_items(id) ON DELETE RESTRICT,
  item_kind TEXT NOT NULL CHECK (item_kind IN ('link', 'group', 'cta')),
  label TEXT NOT NULL,
  href TEXT,
  target_page_id TEXT REFERENCES pages(id) ON DELETE RESTRICT,
  target_content_item_id TEXT REFERENCES content_items(id) ON DELETE RESTRICT,
  is_external INTEGER NOT NULL DEFAULT 0 CHECK (is_external IN (0, 1)),
  open_in_new_tab INTEGER NOT NULL DEFAULT 0 CHECK (open_in_new_tab IN (0, 1)),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  is_visible INTEGER NOT NULL DEFAULT 1 CHECK (is_visible IN (0, 1)),
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((target_page_id IS NOT NULL) + (target_content_item_id IS NOT NULL) <= 1)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_navigation_items_menu ON navigation_items(menu_id, parent_id, position);

CREATE TABLE IF NOT EXISTS navigation_item_prefixes (
  navigation_item_id TEXT NOT NULL REFERENCES navigation_items(id) ON DELETE RESTRICT,
  path_prefix TEXT NOT NULL,
  PRIMARY KEY (navigation_item_id, path_prefix)
) STRICT;

CREATE TABLE IF NOT EXISTS faq_groups (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  eyebrow TEXT NOT NULL,
  title TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_faq_groups_active_slug
  ON faq_groups(slug)
  WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS faq_items (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES faq_groups(id) ON DELETE RESTRICT,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  link_label TEXT,
  link_href TEXT,
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  is_published INTEGER NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1)),
  deleted_at TEXT,
  deleted_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;

CREATE INDEX IF NOT EXISTS idx_faq_items_group ON faq_items(group_id, position);

CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY,
  group_code TEXT NOT NULL CHECK (group_code IN ('brand', 'footer_legal', 'seo', 'maintenance')),
  value_type TEXT NOT NULL CHECK (value_type IN ('string', 'text', 'url', 'boolean', 'json')),
  value_text TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  updated_by TEXT REFERENCES users(id) ON DELETE RESTRICT,
  updated_at TEXT NOT NULL
) STRICT;
`;

/** Migração 0001: cria o esquema normalizado base (executa `NORMALIZED_SCHEMA_SQL`). */
export const migration0001NormalizedSchema: MigrationDefinition = {
  version: '0001',
  name: 'normalized_schema_48_tables_bcnf_4fn',
  source: NORMALIZED_SCHEMA_SQL,
  legacySource: NORMALIZED_SCHEMA_SQL,
  up(sqlite) {
    sqlite.exec(NORMALIZED_SCHEMA_SQL);
  },
};
