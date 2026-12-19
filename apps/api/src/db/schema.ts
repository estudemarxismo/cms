import {
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';

// =============================================================================
// DOMÍNIO 1: IDENTIDADE, RBAC, AUDITORIA & OPERAÇÕES (6 tabelas)
// =============================================================================

/** Controle do runner de migrações (versão aplicada + checksum por conteúdo). */
export const schemaMigrations = sqliteTable('schema_migrations', {
  version: text('version').primaryKey(),
  name: text('name').notNull(),
  checksum: text('checksum').notNull(),
  appliedAt: text('applied_at').notNull(),
});

/** Catálogo de papéis (RBAC): escritor, revisor, webmaster. */
export const roles = sqliteTable('roles', {
  code: text('code').primaryKey(),
  label: text('label').notNull(),
  description: text('description').notNull(),
  hierarchyRank: integer('hierarchy_rank').notNull().unique(),
  createdAt: text('created_at').notNull(),
});

// `role_permissions` foi removida (Issue #58): tabela morta. As permissões são
// resolvidas em runtime por `ROLE_PERMISSIONS` (@estudemarxismo/shared); a tabela
// é descartada pela migração 0005.

/** Colaboradores do CMS (identidade + papel + estado ativo). */
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  roleCode: text('role_code')
    .notNull()
    .references(() => roles.code),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references((): AnySQLiteColumn => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Trilha de auditoria append-only (ações executadas no CMS). */
export const auditLogs = sqliteTable('audit_logs', {
  id: text('id').primaryKey(),
  actorId: text('actor_id').references(() => users.id),
  actorEmailSnapshot: text('actor_email_snapshot').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  metadataJson: text('metadata_json').notNull().default('{}'),
  createdAt: text('created_at').notNull(),
});

// `backup_runs` é reservada para a Fase 4.1 (Issue #16 — backup automático do
// SQLite para o Cloudflare R2). A tabela é criada pela migração 0001 e faz parte
// do modelo documentado (docs/modelagem-dados-der.md), mas ainda não é lida nem
// escrita em runtime. Mantida intencionalmente; nenhum código a consulta hoje.
/** Execuções de backup do SQLite (agendado/manual) para local/Cloudflare R2. */
export const backupRuns = sqliteTable('backup_runs', {
  id: text('id').primaryKey(),
  triggerType: text('trigger_type').notNull(),
  status: text('status').notNull(),
  storageTarget: text('storage_target').notNull(),
  objectKey: text('object_key').notNull(),
  sizeBytes: integer('size_bytes'),
  sha256: text('sha256'),
  isEncrypted: integer('is_encrypted', { mode: 'boolean' }).notNull().default(true),
  triggeredBy: text('triggered_by').references(() => users.id),
  errorMessage: text('error_message'),
  startedAt: text('started_at').notNull(),
  finishedAt: text('finished_at'),
});

// =============================================================================
// DOMÍNIO 2: CATÁLOGOS CANÔNICOS, CONTENT TEMPLATES & NÚCLEO EDITORIAL (13 tabelas)
// =============================================================================

/** Idiomas suportados do site (pt-br padrão; es; en). */
export const languages = sqliteTable('languages', {
  code: text('code').primaryKey(),
  name: text('name').notNull(),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
});

/** Categorias do Atlas Dialético (cor, token CSS, posição). */
export const categories = sqliteTable('categories', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull(),
  code: text('code').notNull(),
  title: text('title').notNull(),
  shortTitle: text('short_title').notNull(),
  cssToken: text('css_token').notNull(),
  colorHex: text('color_hex').notNull(),
  description: text('description').notNull(),
  position: integer('position').notNull().default(0),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Licenças de conteúdo (Domínio Público, CC BY-SA 4.0). */
export const licenses = sqliteTable('licenses', {
  code: text('code').primaryKey(),
  displayName: text('display_name').notNull(),
  spdxId: text('spdx_id'),
  url: text('url'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
});

/** Fontes canônicas de proveniência (MIA, redação própria). */
export const sources = sqliteTable('sources', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  baseUrl: text('base_url'),
  requiresEntryUrl: integer('requires_entry_url', { mode: 'boolean' }).notNull().default(false),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Catálogo de MIME types permitidos e limites por tipo de mídia. */
export const mediaMimeTypes = sqliteTable('media_mime_types', {
  mimeType: text('mime_type').primaryKey(),
  kind: text('kind').notNull(),
  defaultExtension: text('default_extension').notNull(),
  maxSizeBytes: integer('max_size_bytes').notNull(),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
});

/** Assets de mídia (imagem/gif/áudio/vídeo/documento), deduplicados por `sha256`. */
export const mediaAssets = sqliteTable('media_assets', {
  id: text('id').primaryKey(),
  sha256: text('sha256').notNull(),
  filename: text('filename').notNull(),
  originalName: text('original_name').notNull(),
  mimeType: text('mime_type')
    .notNull()
    .references(() => mediaMimeTypes.mimeType),
  sizeBytes: integer('size_bytes').notNull(),
  widthPx: integer('width_px'),
  heightPx: integer('height_px'),
  durationSec: integer('duration_sec'),
  defaultAltText: text('default_alt_text').notNull().default(''),
  storageProvider: text('storage_provider').notNull().default('local'),
  storageKey: text('storage_key').notNull(),
  publicUrl: text('public_url'),
  uploadedBy: text('uploaded_by')
    .notNull()
    .references(() => users.id),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Templates de conteúdo editorial por tipo (layout Astro + opções). */
export const contentTemplates = sqliteTable('content_templates', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  contentType: text('content_type').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  astroComponentKey: text('astro_component_key').notNull(),
  previewThumbnailMediaId: text('preview_thumbnail_media_id').references(() => mediaAssets.id),
  optionsSchemaJson: text('options_schema_json'),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Núcleo editorial: item de conteúdo (por tipo, idioma e slug). */
export const contentItems = sqliteTable('content_items', {
  id: text('id').primaryKey(),
  contentType: text('content_type').notNull(),
  languageCode: text('language_code')
    .notNull()
    .default('pt-br')
    .references(() => languages.code),
  slug: text('slug').notNull(),
  translationGroupId: text('translation_group_id'),
  lifecycleStatus: text('lifecycle_status').notNull().default('rascunho'),
  publishedRevisionId: text('published_revision_id').references(
    (): AnySQLiteColumn => contentRevisions.id,
  ),
  gitRelativePath: text('git_relative_path'),
  createdBy: text('created_by')
    .notNull()
    .references(() => users.id),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Destaques de conteúdo por categoria (conceito/entrada + posição). */
export const categoryHighlights = sqliteTable(
  'category_highlights',
  {
    categoryId: text('category_id')
      .notNull()
      .references(() => categories.id),
    contentItemId: text('content_item_id')
      .notNull()
      .references(() => contentItems.id),
    highlightKind: text('highlight_kind').notNull(),
    position: integer('position').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.categoryId, table.contentItemId, table.highlightKind] })],
);

/** Autores (biografia, anos de nascimento/morte). */
export const authors = sqliteTable('authors', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  bioSummary: text('bio_summary'),
  birthYear: integer('birth_year'),
  deathYear: integer('death_year'),
  profileContentItemId: text('profile_content_item_id').references(() => contentItems.id),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Contribuidores (tradutor, transcritor MIA, narrador). */
export const contributors = sqliteTable('contributors', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  notes: text('notes'),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Revisões versionadas de um `content_item`, com estado de workflow editorial. */
export const contentRevisions = sqliteTable('content_revisions', {
  id: text('id').primaryKey(),
  contentItemId: text('content_item_id')
    .notNull()
    .references(() => contentItems.id),
  revisionNumber: integer('revision_number').notNull(),
  baseRevisionId: text('base_revision_id').references((): AnySQLiteColumn => contentRevisions.id),
  contentTemplateId: text('content_template_id').references(() => contentTemplates.id),
  templateOptionsJson: text('template_options_json'),
  workflowStatus: text('workflow_status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  title: text('title').notNull(),
  summary: text('summary').notNull().default(''),
  bodyMdx: text('body_mdx').notNull().default(''),
  categoryId: text('category_id')
    .notNull()
    .references(() => categories.id),
  licenseCode: text('license_code')
    .notNull()
    .references(() => licenses.code),
  sourceId: text('source_id')
    .notNull()
    .references(() => sources.id),
  sourceUrl: text('source_url'),
  copyrightReviewed: integer('copyright_reviewed', { mode: 'boolean' }).notNull().default(false),
  /** Origem canônica da proveniência (Issue #52): `mia` | `autoral` | `outro`. */
  fonteOrigem: text('fonte_origem'),
  /** Obra de terceiros reproduzida integralmente (Issue #52) → força tipo `guia`. */
  obraTerceiros: integer('obra_terceiros', { mode: 'boolean' }).notNull().default(false),
  /** Responsável pela revisão de direitos autorais (Issue #52). */
  copyrightReviewedBy: text('copyright_reviewed_by').references(() => users.id),
  /** Data ISO da revisão de direitos autorais (Issue #52). */
  copyrightReviewedAt: text('copyright_reviewed_at'),
  createdBy: text('created_by')
    .notNull()
    .references(() => users.id),
  lastEditedBy: text('last_edited_by').references(() => users.id),
  lastEditedAt: text('last_edited_at'),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Join revisão ↔ autores (com ordem de exibição). */
export const revisionAuthors = sqliteTable(
  'revision_authors',
  {
    revisionId: text('revision_id')
      .notNull()
      .references(() => contentRevisions.id),
    authorId: text('author_id')
      .notNull()
      .references(() => authors.id),
    position: integer('position').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.revisionId, table.authorId] })],
);

/** Join revisão ↔ contribuidores (papel de contribuição + ordem). */
export const revisionContributors = sqliteTable(
  'revision_contributors',
  {
    revisionId: text('revision_id')
      .notNull()
      .references(() => contentRevisions.id),
    contributorId: text('contributor_id')
      .notNull()
      .references(() => contributors.id),
    contributionRole: text('contribution_role').notNull(),
    position: integer('position').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.revisionId, table.contributorId, table.contributionRole] }),
  ],
);

/** Arestas do Grafo do Conhecimento (pré-requisito, próximo tópico, conceito-chave, relacionado). */
export const revisionRelations = sqliteTable(
  'revision_relations',
  {
    sourceRevisionId: text('source_revision_id')
      .notNull()
      .references(() => contentRevisions.id),
    targetContentItemId: text('target_content_item_id')
      .notNull()
      .references(() => contentItems.id),
    relationType: text('relation_type').notNull(),
    position: integer('position').notNull().default(0),
  },
  (table) => [
    primaryKey({
      columns: [table.sourceRevisionId, table.targetContentItemId, table.relationType],
    }),
  ],
);

// =============================================================================
// DOMÍNIO 3: ESPECIALIZAÇÕES DE CONTEÚDO EDITORIAL (10 tabelas)
// =============================================================================

/** Detalhes de textos/análises (nível de leitura, tempo, áudio, ano). */
export const revisionTextDetails = sqliteTable('revision_text_details', {
  revisionId: text('revision_id')
    .primaryKey()
    .references(() => contentRevisions.id),
  analysisKind: text('analysis_kind'),
  shortTitle: text('short_title'),
  publicationYear: integer('publication_year').notNull(),
  readingLevel: text('reading_level').notNull(),
  readingTimeMin: integer('reading_time_min').notNull(),
  audioMediaId: text('audio_media_id').references(() => mediaAssets.id),
  audioExternalUrl: text('audio_external_url'),
  audioDurationLabel: text('audio_duration_label'),
  highlightInTimeline: integer('highlight_in_timeline', { mode: 'boolean' })
    .notNull()
    .default(false),
});

/** Recursos externos (podcast, aula, acervo) anexados a um texto. */
export const revisionExternalResources = sqliteTable('revision_external_resources', {
  id: text('id').primaryKey(),
  revisionId: text('revision_id')
    .notNull()
    .references(() => revisionTextDetails.revisionId),
  resourceKind: text('resource_kind').notNull(),
  title: text('title').notNull(),
  sourceName: text('source_name').notNull(),
  description: text('description').notNull(),
  href: text('href').notNull(),
  durationLabel: text('duration_label'),
  position: integer('position').notNull().default(0),
});

/** Diagramas de estudo (DMD/jornada) anexados a um texto. */
export const revisionStudyDiagrams = sqliteTable('revision_study_diagrams', {
  id: text('id').primaryKey(),
  revisionId: text('revision_id')
    .notNull()
    .references(() => revisionTextDetails.revisionId),
  diagramSlug: text('diagram_slug').notNull(),
  title: text('title').notNull(),
  diagramKind: text('diagram_kind').notNull(),
  position: integer('position').notNull().default(0),
});

/** Vídeos de estudo (YouTube/Vimeo) anexados a um texto. */
export const revisionStudyVideos = sqliteTable('revision_study_videos', {
  id: text('id').primaryKey(),
  revisionId: text('revision_id')
    .notNull()
    .references(() => revisionTextDetails.revisionId),
  videoSlug: text('video_slug').notNull(),
  provider: text('provider').notNull().default('youtube'),
  externalVideoId: text('external_video_id').notNull(),
  title: text('title').notNull(),
  speakerName: text('speaker_name').notNull(),
  durationLabel: text('duration_label').notNull(),
  summary: text('summary').notNull(),
  position: integer('position').notNull().default(0),
});

/** Detalhes de verbete de glossário (definição curta, tempo de leitura). */
export const revisionGlossaryDetails = sqliteTable('revision_glossary_details', {
  revisionId: text('revision_id')
    .primaryKey()
    .references(() => contentRevisions.id),
  shortDefinition: text('short_definition').notNull(),
  readingLevel: text('reading_level').notNull().default('iniciante'),
  readingTimeMin: integer('reading_time_min').notNull().default(3),
});

/** Detalhes de trilha (perfil, ritmo sugerido, tempo total). */
export const revisionTrackDetails = sqliteTable('revision_track_details', {
  revisionId: text('revision_id')
    .primaryKey()
    .references(() => contentRevisions.id),
  profileCode: text('profile_code').notNull(),
  suggestedPace: text('suggested_pace').notNull(),
  totalTimeMin: integer('total_time_min').notNull(),
});

/** Etapas de uma trilha (ordem, item-alvo, tempo estimado, objetivo). */
export const revisionTrackSteps = sqliteTable(
  'revision_track_steps',
  {
    id: text('id').primaryKey(),
    revisionId: text('revision_id')
      .notNull()
      .references(() => revisionTrackDetails.revisionId),
    stepOrder: integer('step_order').notNull(),
    title: text('title').notNull(),
    targetContentItemId: text('target_content_item_id')
      .notNull()
      .references(() => contentItems.id),
    estimatedTimeMin: integer('estimated_time_min').notNull(),
    objective: text('objective').notNull(),
    reflectionQuestion: text('reflection_question'),
  },
  // Índice único nomeado criado pela migração 0004 (#58).
  (table) => [
    uniqueIndex('ux_revision_track_steps_order').on(table.revisionId, table.stepOrder),
  ],
);

/** Quizzes de verificação de uma etapa de trilha. */
export const trackStepQuizzes = sqliteTable('track_step_quizzes', {
  id: text('id').primaryKey(),
  trackStepId: text('track_step_id')
    .notNull()
    .references(() => revisionTrackSteps.id),
  position: integer('position').notNull().default(1),
  question: text('question').notNull(),
  explanation: text('explanation').notNull(),
});

/** Opções de resposta de um quiz (exatamente uma correta). */
export const trackQuizOptions = sqliteTable('track_quiz_options', {
  id: text('id').primaryKey(),
  quizId: text('quiz_id')
    .notNull()
    .references(() => trackStepQuizzes.id),
  optionOrder: integer('option_order').notNull(),
  optionText: text('option_text').notNull(),
  isCorrect: integer('is_correct', { mode: 'boolean' }).notNull().default(false),
});

/** Detalhes de marco da linha do tempo (período, trilha temporal, ISOTYPE). */
export const revisionTimelineDetails = sqliteTable('revision_timeline_details', {
  revisionId: text('revision_id')
    .primaryKey()
    .references(() => contentRevisions.id),
  startYear: integer('start_year').notNull(),
  endYear: integer('end_year'),
  shortTitle: text('short_title'),
  subtitle: text('subtitle'),
  publicationPlace: text('publication_place'),
  featuredConcept: text('featured_concept'),
  impactSummary: text('impact_summary'),
  temporalTrack: text('temporal_track').notNull(),
  isotypeVariant: text('isotype_variant'),
  isotypeConfigJson: text('isotype_config_json'),
});

// =============================================================================
// DOMÍNIO 4: PÁGINAS & PAGE TEMPLATES (6 tabelas)
// =============================================================================

/** Templates de página do site (layout Astro + opções). */
export const pageTemplates = sqliteTable('page_templates', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  astroComponentKey: text('astro_component_key').notNull(),
  previewThumbnailMediaId: text('preview_thumbnail_media_id').references(() => mediaAssets.id),
  optionsSchemaJson: text('options_schema_json'),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Slots de um template de página (tipo de bloco permitido, obrigatoriedade). */
export const pageTemplateSlots = sqliteTable('page_template_slots', {
  id: text('id').primaryKey(),
  pageTemplateId: text('page_template_id')
    .notNull()
    .references(() => pageTemplates.id),
  slotKey: text('slot_key').notNull(),
  label: text('label').notNull(),
  allowedBlockKind: text('allowed_block_kind').notNull(),
  isRequired: integer('is_required', { mode: 'boolean' }).notNull().default(false),
  maxBlocks: integer('max_blocks'),
  position: integer('position').notNull().default(0),
});

/** Páginas do site (rota, hierarquia, páginas de sistema). */
export const pages = sqliteTable('pages', {
  id: text('id').primaryKey(),
  languageCode: text('language_code')
    .notNull()
    .default('pt-br')
    .references(() => languages.code),
  slug: text('slug').notNull(),
  routePath: text('route_path').notNull(),
  parentPageId: text('parent_page_id').references((): AnySQLiteColumn => pages.id),
  translationGroupId: text('translation_group_id'),
  isSystemPage: integer('is_system_page', { mode: 'boolean' }).notNull().default(false),
  lifecycleStatus: text('lifecycle_status').notNull().default('rascunho'),
  publishedRevisionId: text('published_revision_id').references(
    (): AnySQLiteColumn => pageRevisions.id,
  ),
  gitRelativePath: text('git_relative_path'),
  createdBy: text('created_by')
    .notNull()
    .references(() => users.id),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Revisões versionadas de uma página, com estado de workflow editorial. */
export const pageRevisions = sqliteTable('page_revisions', {
  id: text('id').primaryKey(),
  pageId: text('page_id')
    .notNull()
    .references(() => pages.id),
  revisionNumber: integer('revision_number').notNull(),
  baseRevisionId: text('base_revision_id').references((): AnySQLiteColumn => pageRevisions.id),
  pageTemplateId: text('page_template_id')
    .notNull()
    .references(() => pageTemplates.id),
  templateOptionsJson: text('template_options_json'),
  workflowStatus: text('workflow_status').notNull().default('draft'),
  version: integer('version').notNull().default(1),
  title: text('title').notNull(),
  subtitle: text('subtitle'),
  bodyMdx: text('body_mdx').notNull().default(''),
  metaTitle: text('meta_title'),
  metaDescription: text('meta_description'),
  ogImageMediaId: text('og_image_media_id').references(() => mediaAssets.id),
  noindex: integer('noindex', { mode: 'boolean' }).notNull().default(false),
  createdBy: text('created_by')
    .notNull()
    .references(() => users.id),
  lastEditedBy: text('last_edited_by').references(() => users.id),
  lastEditedAt: text('last_edited_at'),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Blocos de conteúdo de uma revisão de página (rich_text, cta, card_grid, mídia…). */
export const pageRevisionBlocks = sqliteTable('page_revision_blocks', {
  id: text('id').primaryKey(),
  pageRevisionId: text('page_revision_id')
    .notNull()
    .references(() => pageRevisions.id),
  templateSlotId: text('template_slot_id').references(() => pageTemplateSlots.id),
  blockKind: text('block_kind').notNull(),
  title: text('title'),
  bodyMdx: text('body_mdx').notNull().default(''),
  mediaAssetId: text('media_asset_id').references(() => mediaAssets.id),
  ctaLabel: text('cta_label'),
  ctaHref: text('cta_href'),
  configJson: text('config_json'),
  position: integer('position').notNull().default(0),
  isVisible: integer('is_visible', { mode: 'boolean' }).notNull().default(true),
});

/** Join revisão de página ↔ mídia (papel de uso + alt customizado). */
export const pageRevisionMedia = sqliteTable(
  'page_revision_media',
  {
    pageRevisionId: text('page_revision_id')
      .notNull()
      .references(() => pageRevisions.id),
    mediaAssetId: text('media_asset_id')
      .notNull()
      .references(() => mediaAssets.id),
    usageRole: text('usage_role').notNull(),
    position: integer('position').notNull().default(0),
    customAltText: text('custom_alt_text'),
  },
  (table) => [
    primaryKey({ columns: [table.pageRevisionId, table.mediaAssetId, table.usageRole] }),
  ],
);

// =============================================================================
// DOMÍNIO 5: MÍDIA (JOIN), REVISÃO, HISTÓRICO, PUBLICAÇÃO & WEBMASTER (11 + 2 acima = 13)
// =============================================================================

/** Join revisão de conteúdo ↔ mídia (papel de uso + alt customizado). */
export const revisionMedia = sqliteTable(
  'revision_media',
  {
    revisionId: text('revision_id')
      .notNull()
      .references(() => contentRevisions.id),
    mediaAssetId: text('media_asset_id')
      .notNull()
      .references(() => mediaAssets.id),
    usageRole: text('usage_role').notNull(),
    position: integer('position').notNull().default(0),
    customAltText: text('custom_alt_text'),
  },
  (table) => [primaryKey({ columns: [table.revisionId, table.mediaAssetId, table.usageRole] })],
);

/** Pareceres de revisão editorial (aprovado / ajustes solicitados / comentado). */
export const editorialReviews = sqliteTable('editorial_reviews', {
  id: text('id').primaryKey(),
  contentRevisionId: text('content_revision_id').references(() => contentRevisions.id),
  pageRevisionId: text('page_revision_id').references(() => pageRevisions.id),
  reviewerId: text('reviewer_id')
    .notNull()
    .references(() => users.id),
  decision: text('decision').notNull(),
  summaryNote: text('summary_note').notNull().default(''),
  checklistJson: text('checklist_json'),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
});

/** Comentários de revisão (por campo, com thread e resolução). */
export const reviewComments = sqliteTable('review_comments', {
  id: text('id').primaryKey(),
  contentRevisionId: text('content_revision_id').references(() => contentRevisions.id),
  pageRevisionId: text('page_revision_id').references(() => pageRevisions.id),
  reviewId: text('review_id').references(() => editorialReviews.id),
  parentCommentId: text('parent_comment_id').references((): AnySQLiteColumn => reviewComments.id),
  authorId: text('author_id')
    .notNull()
    .references(() => users.id),
  fieldPath: text('field_path'),
  body: text('body').notNull(),
  resolvedAt: text('resolved_at'),
  resolvedBy: text('resolved_by').references(() => users.id),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Histórico editorial append-only (eventos de revisão/página). */
export const revisionEvents = sqliteTable('revision_events', {
  id: text('id').primaryKey(),
  contentItemId: text('content_item_id').references(() => contentItems.id),
  pageId: text('page_id').references(() => pages.id),
  contentRevisionId: text('content_revision_id').references(() => contentRevisions.id),
  pageRevisionId: text('page_revision_id').references(() => pageRevisions.id),
  actorId: text('actor_id')
    .notNull()
    .references(() => users.id),
  eventType: text('event_type').notNull(),
  fromStatus: text('from_status'),
  toStatus: text('to_status'),
  note: text('note'),
  createdAt: text('created_at').notNull(),
});

/** Solicitações de publicação via Pull Request (branch, commit, PR, CI). */
export const publishRequests = sqliteTable('publish_requests', {
  id: text('id').primaryKey(),
  scope: text('scope').notNull(),
  contentRevisionId: text('content_revision_id').references(() => contentRevisions.id),
  pageRevisionId: text('page_revision_id').references(() => pageRevisions.id),
  requestedBy: text('requested_by')
    .notNull()
    .references(() => users.id),
  branchName: text('branch_name').notNull(),
  // O repositório `site` está em formato de objeto **sha256** (SHAs de 64 chars);
  // outros repos podem ser sha1 (40). O CHECK na migração 0009 aceita 40 **ou** 64.
  commitSha: text('commit_sha'),
  prNumber: integer('pr_number'),
  prUrl: text('pr_url'),
  prStatus: text('pr_status').notNull().default('pending'),
  ciStatus: text('ci_status').notNull().default('unknown'),
  errorMessage: text('error_message'),
  mergedAt: text('merged_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Menus de navegação do site (cabeçalho, rodapé). */
export const navigationMenus = sqliteTable('navigation_menus', {
  id: text('id').primaryKey(),
  code: text('code').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Itens de um menu de navegação (link/grupo/CTA, hierarquia, visibilidade). */
export const navigationItems = sqliteTable('navigation_items', {
  id: text('id').primaryKey(),
  menuId: text('menu_id')
    .notNull()
    .references(() => navigationMenus.id),
  parentId: text('parent_id').references((): AnySQLiteColumn => navigationItems.id),
  itemKind: text('item_kind').notNull(),
  label: text('label').notNull(),
  href: text('href'),
  targetPageId: text('target_page_id').references(() => pages.id),
  targetContentItemId: text('target_content_item_id').references(() => contentItems.id),
  isExternal: integer('is_external', { mode: 'boolean' }).notNull().default(false),
  openInNewTab: integer('open_in_new_tab', { mode: 'boolean' }).notNull().default(false),
  position: integer('position').notNull().default(0),
  isVisible: integer('is_visible', { mode: 'boolean' }).notNull().default(true),
  workflowStatus: text('workflow_status').notNull().default('draft'),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Prefixos de path associados a um item de navegação (destacamento por rota). */
export const navigationItemPrefixes = sqliteTable(
  'navigation_item_prefixes',
  {
    navigationItemId: text('navigation_item_id')
      .notNull()
      .references(() => navigationItems.id),
    pathPrefix: text('path_prefix').notNull(),
  },
  (table) => [primaryKey({ columns: [table.navigationItemId, table.pathPrefix] })],
);

/** Grupos de FAQ (eyebrow + título + posição). */
export const faqGroups = sqliteTable('faq_groups', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull(),
  eyebrow: text('eyebrow').notNull(),
  title: text('title').notNull(),
  position: integer('position').notNull().default(0),
  workflowStatus: text('workflow_status').notNull().default('draft'),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Perguntas e respostas de um grupo de FAQ. */
export const faqItems = sqliteTable('faq_items', {
  id: text('id').primaryKey(),
  groupId: text('group_id')
    .notNull()
    .references(() => faqGroups.id),
  question: text('question').notNull(),
  answer: text('answer').notNull(),
  linkLabel: text('link_label'),
  linkHref: text('link_href'),
  position: integer('position').notNull().default(0),
  workflowStatus: text('workflow_status').notNull().default('draft'),
  deletedAt: text('deleted_at'),
  deletedBy: text('deleted_by').references(() => users.id),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Configurações institucionais do site (brand, footer_legal, seo, maintenance). */
export const siteSettings = sqliteTable('site_settings', {
  key: text('key').primaryKey(),
  groupCode: text('group_code').notNull(),
  valueType: text('value_type').notNull(),
  valueText: text('value_text').notNull(),
  description: text('description').notNull().default(''),
  workflowStatus: text('workflow_status').notNull().default('draft'),
  updatedBy: text('updated_by').references(() => users.id),
  updatedAt: text('updated_at').notNull(),
});

// Tipos inferidos principais (apenas os efetivamente consumidos pelo código;
// aliases `*Row` sem uso foram removidos na limpeza da Fase 6 — Issue #68).
/** Linha da tabela `users` (tipo inferido do schema Drizzle). */
export type UserRow = typeof users.$inferSelect;
/** Linha da tabela `categories` (tipo inferido do schema Drizzle). */
export type CategoryRow = typeof categories.$inferSelect;
/** Linha da tabela `authors` (tipo inferido do schema Drizzle). */
export type AuthorRow = typeof authors.$inferSelect;
/** Linha da tabela `media_mime_types` (tipo inferido do schema Drizzle). */
export type MediaMimeTypeRow = typeof mediaMimeTypes.$inferSelect;
/** Linha da tabela `media_assets` (tipo inferido do schema Drizzle). */
export type MediaAssetRow = typeof mediaAssets.$inferSelect;
/** Linha da tabela `review_comments` (tipo inferido do schema Drizzle). */
export type ReviewCommentRow = typeof reviewComments.$inferSelect;
/** Linha da tabela `audit_logs` (tipo inferido do schema Drizzle). */
export type AuditLogRow = typeof auditLogs.$inferSelect;
