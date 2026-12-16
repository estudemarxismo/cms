/**
 * Factories determinísticas para os testes — Issue #55 (Fase 4.5).
 *
 * Contrato:
 * - **Determinismo:** NADA de `Date.now()`/`new Date()`/`Math.random()`. Os
 *   timestamps são fixos (`FIXED_NOW`) e os IDs são sequenciais (`nextId`),
 *   reiniciáveis por `resetFactories()`.
 * - **LGPD:** nenhum dado pessoal real. Todo e-mail usa o domínio reservado
 *   `estudemarxismo.test` (RFC 2606). Proibido e-mail/domínio real em fixture.
 * - **Builders puros:** retornam a linha pronta para `db.insert(t).values(row)`
 *   (ou para payload de API). Os `overrides` são aplicados por último.
 */
import type { InferInsertModel } from 'drizzle-orm';
import {
  authors,
  contentItems,
  contentRevisions,
  contributors,
  mediaAssets,
  revisionAuthors,
  revisionContributors,
  revisionTextDetails,
  users,
} from '../../src/db/schema.js';

export type UserInsert = InferInsertModel<typeof users>;
export type AuthorInsert = InferInsertModel<typeof authors>;
export type ContributorInsert = InferInsertModel<typeof contributors>;
export type ContentItemInsert = InferInsertModel<typeof contentItems>;
export type ContentRevisionInsert = InferInsertModel<typeof contentRevisions>;
export type RevisionTextDetailsInsert = InferInsertModel<typeof revisionTextDetails>;
export type RevisionAuthorInsert = InferInsertModel<typeof revisionAuthors>;
export type RevisionContributorInsert = InferInsertModel<typeof revisionContributors>;
export type MediaAssetInsert = InferInsertModel<typeof mediaAssets>;

/** Papéis canônicos semeados pela migração 0002. */
export type TestRole = 'escritor' | 'revisor' | 'webmaster';

/** TLD reservado por RFC 2606 — jamais um domínio real. */
export const TEST_EMAIL_DOMAIN = 'estudemarxismo.test';

/** Timestamp fixo (determinístico) usado por padrão em todas as factories. */
export const FIXED_NOW = '2026-01-01T00:00:00.000Z';

/** Monta um e-mail sintético no domínio de teste. */
export function testEmail(local: string): string {
  return `${local}@${TEST_EMAIL_DOMAIN}`;
}

/** E-mails sintéticos prontos, para substituir strings `.com.br` nos testes. */
export const TEST_EMAILS = {
  webmaster: testEmail('webmaster'),
  escritor: testEmail('escritor'),
  escritor1: testEmail('escritor1'),
  escritor2: testEmail('escritor2'),
  revisor: testEmail('revisor'),
  revisor2: testEmail('revisor2'),
  desconhecido: testEmail('desconhecido'),
  inativo: testEmail('inativo'),
} as const;

let sequence = 0;

/** Reinicia o contador determinístico de IDs (use em `beforeEach` quando preciso). */
export function resetFactories(): void {
  sequence = 0;
}

/**
 * ID determinístico e legível (`<prefix>-000001`, `<prefix>-000002`, …).
 * Substitui `generateUuidV7()`/`crypto.randomUUID()` nas fixtures.
 */
export function nextId(prefix: string): string {
  sequence += 1;
  return `${prefix}-${String(sequence).padStart(6, '0')}`;
}

/** Usuário do CMS (RBAC por papel). `role` é um atalho para `roleCode`. */
export function makeUser(
  overrides: Partial<UserInsert> & { role?: TestRole } = {},
): UserInsert {
  const { role, ...rest } = overrides;
  const id = rest.id ?? nextId('user');
  return {
    id,
    email: rest.email ?? testEmail(id),
    name: rest.name ?? 'Colaborador de Teste',
    roleCode: rest.roleCode ?? role ?? 'escritor',
    isActive: rest.isActive ?? true,
    lastLoginAt: rest.lastLoginAt ?? null,
    deletedAt: rest.deletedAt ?? null,
    deletedBy: rest.deletedBy ?? null,
    createdAt: rest.createdAt ?? FIXED_NOW,
    updatedAt: rest.updatedAt ?? FIXED_NOW,
  };
}

/** Autor (pessoa histórica/física atribuída a uma revisão). */
export function makeAuthor(overrides: Partial<AuthorInsert> = {}): AuthorInsert {
  const id = overrides.id ?? nextId('author');
  return {
    id,
    slug: overrides.slug ?? id,
    name: overrides.name ?? 'Autor de Teste',
    bioSummary: overrides.bioSummary ?? null,
    birthYear: overrides.birthYear ?? null,
    deathYear: overrides.deathYear ?? null,
    profileContentItemId: overrides.profileContentItemId ?? null,
    deletedAt: overrides.deletedAt ?? null,
    deletedBy: overrides.deletedBy ?? null,
    createdAt: overrides.createdAt ?? FIXED_NOW,
    updatedAt: overrides.updatedAt ?? FIXED_NOW,
  };
}

/** Contribuidor (tradutor, transcritor, revisor nomeado…). */
export function makeContributor(
  overrides: Partial<ContributorInsert> = {},
): ContributorInsert {
  const id = overrides.id ?? nextId('contributor');
  return {
    id,
    slug: overrides.slug ?? id,
    name: overrides.name ?? 'Contribuidor de Teste',
    notes: overrides.notes ?? null,
    deletedAt: overrides.deletedAt ?? null,
    deletedBy: overrides.deletedBy ?? null,
    createdAt: overrides.createdAt ?? FIXED_NOW,
    updatedAt: overrides.updatedAt ?? FIXED_NOW,
  };
}

/** Asset de mídia (join de upload). `uploadedBy` é obrigatório por FK. */
export function makeMediaAsset(
  overrides: Partial<MediaAssetInsert> & { uploadedBy: string },
): MediaAssetInsert {
  const id = overrides.id ?? nextId('asset');
  return {
    id,
    sha256: overrides.sha256 ?? '0'.repeat(64),
    filename: overrides.filename ?? `${id}.webp`,
    originalName: overrides.originalName ?? `${id}.png`,
    mimeType: overrides.mimeType ?? 'image/webp',
    sizeBytes: overrides.sizeBytes ?? 1024,
    widthPx: overrides.widthPx ?? 800,
    heightPx: overrides.heightPx ?? 600,
    durationSec: overrides.durationSec ?? null,
    defaultAltText: overrides.defaultAltText ?? '',
    storageProvider: overrides.storageProvider ?? 'local',
    storageKey: overrides.storageKey ?? `media/${id}`,
    publicUrl: overrides.publicUrl ?? null,
    uploadedBy: overrides.uploadedBy,
    deletedAt: overrides.deletedAt ?? null,
    deletedBy: overrides.deletedBy ?? null,
    createdAt: overrides.createdAt ?? FIXED_NOW,
    updatedAt: overrides.updatedAt ?? FIXED_NOW,
  };
}

/** Item de conteúdo (a "identidade" editorial). `createdBy` é obrigatório por FK. */
export function makeContentItem(
  overrides: Partial<ContentItemInsert> & { createdBy: string },
): ContentItemInsert {
  const id = overrides.id ?? nextId('item');
  return {
    id,
    contentType: overrides.contentType ?? 'textos',
    languageCode: overrides.languageCode ?? 'pt-br',
    slug: overrides.slug ?? id,
    translationGroupId: overrides.translationGroupId ?? null,
    lifecycleStatus: overrides.lifecycleStatus ?? 'rascunho',
    publishedRevisionId: overrides.publishedRevisionId ?? null,
    gitRelativePath: overrides.gitRelativePath ?? null,
    createdBy: overrides.createdBy,
    deletedAt: overrides.deletedAt ?? null,
    deletedBy: overrides.deletedBy ?? null,
    createdAt: overrides.createdAt ?? FIXED_NOW,
    updatedAt: overrides.updatedAt ?? FIXED_NOW,
  };
}

/**
 * Revisão de conteúdo (versão imutável de um item). Requer as FKs
 * `contentItemId`, `createdBy`, `categoryId`, `sourceId` (todas `NOT NULL`).
 */
export function makeContentRevision(
  overrides: Partial<ContentRevisionInsert> & {
    contentItemId: string;
    createdBy: string;
    categoryId: string;
    sourceId: string;
  },
): ContentRevisionInsert {
  const id = overrides.id ?? nextId('revision');
  return {
    id,
    contentItemId: overrides.contentItemId,
    revisionNumber: overrides.revisionNumber ?? 1,
    baseRevisionId: overrides.baseRevisionId ?? null,
    contentTemplateId: overrides.contentTemplateId ?? null,
    templateOptionsJson: overrides.templateOptionsJson ?? null,
    workflowStatus: overrides.workflowStatus ?? 'draft',
    version: overrides.version ?? 1,
    title: overrides.title ?? 'Título de Teste',
    summary: overrides.summary ?? '',
    bodyMdx: overrides.bodyMdx ?? '',
    categoryId: overrides.categoryId,
    licenseCode: overrides.licenseCode ?? 'CC BY-SA 4.0',
    sourceId: overrides.sourceId,
    sourceUrl: overrides.sourceUrl ?? null,
    copyrightReviewed: overrides.copyrightReviewed ?? true,
    createdBy: overrides.createdBy,
    lastEditedBy: overrides.lastEditedBy ?? null,
    lastEditedAt: overrides.lastEditedAt ?? null,
    deletedAt: overrides.deletedAt ?? null,
    deletedBy: overrides.deletedBy ?? null,
    createdAt: overrides.createdAt ?? FIXED_NOW,
    updatedAt: overrides.updatedAt ?? FIXED_NOW,
  };
}

/** Detalhes textuais de uma revisão (`revision_text_details`). */
export function makeRevisionTextDetails(
  overrides: Partial<RevisionTextDetailsInsert> & { revisionId: string },
): RevisionTextDetailsInsert {
  return {
    revisionId: overrides.revisionId,
    analysisKind: overrides.analysisKind ?? null,
    shortTitle: overrides.shortTitle ?? null,
    publicationYear: overrides.publicationYear ?? 1848,
    readingLevel: overrides.readingLevel ?? 'iniciante',
    readingTimeMin: overrides.readingTimeMin ?? 10,
    audioMediaId: overrides.audioMediaId ?? null,
    audioExternalUrl: overrides.audioExternalUrl ?? null,
    audioDurationLabel: overrides.audioDurationLabel ?? null,
    highlightInTimeline: overrides.highlightInTimeline ?? false,
  };
}

/** Vínculo revisão ↔ autor (posição ordenada). */
export function makeRevisionAuthor(
  overrides: Partial<RevisionAuthorInsert> & { revisionId: string; authorId: string },
): RevisionAuthorInsert {
  return {
    revisionId: overrides.revisionId,
    authorId: overrides.authorId,
    position: overrides.position ?? 0,
  };
}

/** Vínculo revisão ↔ contribuidor (com papel de contribuição). */
export function makeRevisionContributor(
  overrides: Partial<RevisionContributorInsert> & {
    revisionId: string;
    contributorId: string;
  },
): RevisionContributorInsert {
  return {
    revisionId: overrides.revisionId,
    contributorId: overrides.contributorId,
    contributionRole: overrides.contributionRole ?? 'translator',
    position: overrides.position ?? 0,
  };
}

export interface RevisionFixtureInput {
  createdBy: string;
  categoryId: string;
  sourceId: string;
  licenseCode?: string;
  contentType?: string;
  slug?: string;
  title?: string;
}

export interface RevisionFixture {
  contentItem: ContentItemInsert;
  revision: ContentRevisionInsert;
  textDetails: RevisionTextDetailsInsert;
  author: AuthorInsert;
  contributor: ContributorInsert;
  revisionAuthor: RevisionAuthorInsert;
  revisionContributor: RevisionContributorInsert;
}

/**
 * Item + revisão + filhos (texto, autor, contribuidor e vínculos) com FKs
 * consistentes — o caso "draft com filhos" para semear o banco direto.
 * Determinístico: chamadas sucessivas geram IDs previsíveis.
 */
export function makeRevisionWithChildren(input: RevisionFixtureInput): RevisionFixture {
  const contentItem = makeContentItem({
    createdBy: input.createdBy,
    contentType: input.contentType ?? 'textos',
    slug: input.slug ?? nextId('slug'),
  });
  const revision = makeContentRevision({
    contentItemId: contentItem.id,
    createdBy: input.createdBy,
    categoryId: input.categoryId,
    sourceId: input.sourceId,
    licenseCode: input.licenseCode,
    title: input.title,
  });
  const author = makeAuthor();
  const contributor = makeContributor();
  return {
    contentItem,
    revision,
    textDetails: makeRevisionTextDetails({ revisionId: revision.id }),
    author,
    contributor,
    revisionAuthor: makeRevisionAuthor({ revisionId: revision.id, authorId: author.id }),
    revisionContributor: makeRevisionContributor({
      revisionId: revision.id,
      contributorId: contributor.id,
    }),
  };
}
