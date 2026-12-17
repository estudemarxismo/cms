import type { MigrationDefinition } from './types.js';

/**
 * Migração 0009 (P0 de produção, 17/12) — `publish_requests.commit_sha` aceita
 * **SHA-1 (40) e SHA-256 (64)**.
 *
 * ## Por que
 * O repositório `estudemarxismo/site` está em **formato de objeto sha256**
 * (`git rev-parse --show-object-format` = `sha256`), então os SHAs de commit têm
 * **64** caracteres. O `CHECK` original da 0001 só permitia **40**
 * (`length(commit_sha) = 40`), então o `INSERT` do `publish_requests` no fluxo de
 * publicação **falhava** com `CHECK constraint failed` → **HTTP 500** (o push e a
 * abertura do PR funcionavam; só o *bookkeeping* morria). Nenhum teste o pegou
 * porque as fixtures usavam SHAs sintéticos de 40 caracteres.
 *
 * ## Como
 * O SQLite **não altera um `CHECK` existente** (`ALTER TABLE` só renomeia/adiciona/
 * remove colunas). A única via é o **rebuild da tabela** (procedimento canônico do
 * SQLite): criar a tabela nova com o `CHECK` corrigido
 * (`length(commit_sha) IN (40, 64)`), copiar os dados, `DROP` a antiga e `RENAME`.
 * Os três índices são recriados (o `DROP TABLE` os apaga junto) e **todos os demais
 * `CHECK`s permanecem idênticos** aos da 0001.
 *
 * ## Segurança do `PRAGMA foreign_keys`
 * O runner já executa as migrações com `PRAGMA foreign_keys = OFF` (dentro do
 * `BEGIN IMMEDIATE`) e revalida as FKs com `PRAGMA foreign_key_check` ao final —
 * exatamente o contexto recomendado para o rebuild. Nenhuma tabela referencia
 * `publish_requests` por FK (a relação é de saída: `requested_by` → `users`,
 * `content_revision_id`/`page_revision_id` → revisões), então o `DROP`/`RENAME`
 * não deixa referências órfãs. As linhas copiadas são preservadas (nenhuma tinha
 * `commit_sha` inválido, pois o `CHECK` antigo já o impedia).
 *
 * Idempotente: `DROP TABLE IF EXISTS publish_requests_rebuild` limpa qualquer
 * resquício e re-executar o corpo reconstrói a tabela a partir do estado atual.
 */
const MIGRATION_0009_SQL = `
DROP TABLE IF EXISTS publish_requests_rebuild;

CREATE TABLE publish_requests_rebuild (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('content', 'page', 'navigation', 'footer', 'categories', 'faq')),
  content_revision_id TEXT REFERENCES content_revisions(id) ON DELETE RESTRICT,
  page_revision_id TEXT REFERENCES page_revisions(id) ON DELETE RESTRICT,
  requested_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  branch_name TEXT NOT NULL,
  commit_sha TEXT CHECK (commit_sha IS NULL OR length(commit_sha) IN (40, 64)),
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

INSERT INTO publish_requests_rebuild (
  id, scope, content_revision_id, page_revision_id, requested_by, branch_name,
  commit_sha, pr_number, pr_url, pr_status, ci_status, error_message, merged_at,
  created_at, updated_at
)
SELECT
  id, scope, content_revision_id, page_revision_id, requested_by, branch_name,
  commit_sha, pr_number, pr_url, pr_status, ci_status, error_message, merged_at,
  created_at, updated_at
FROM publish_requests;

DROP TABLE publish_requests;

ALTER TABLE publish_requests_rebuild RENAME TO publish_requests;

CREATE INDEX IF NOT EXISTS idx_publish_requests_status ON publish_requests(pr_status, ci_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_publish_requests_content_rev ON publish_requests(content_revision_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_publish_requests_page_rev ON publish_requests(page_revision_id, created_at DESC);
`;

/** Migração 0009: rebuild de `publish_requests` aceitando commit SHA de 40 **ou** 64. */
export const migration0009PublishRequestsCommitShaObjectFormat: MigrationDefinition = {
  version: '0009',
  name: 'publish_requests_commit_sha_accepts_sha1_and_sha256',
  source: MIGRATION_0009_SQL,
  legacySource: MIGRATION_0009_SQL,
  up(sqlite) {
    sqlite.exec(MIGRATION_0009_SQL);
  },
};
