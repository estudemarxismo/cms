import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

/** Definição de uma migração versionada do SQLite (aplicada em ordem pelo runner). */
export interface MigrationDefinition {
  /** Versão ordenável (ex.: `'0001'`) — chave de `schema_migrations`. */
  version: string;
  name: string;
  /**
   * Conteúdo textual declarado da migração — a sua substância (SQL estático,
   * dados semeados serializados, regras de backfill, etc.). Compõe o checksum
   * por conteúdo (Issue #58). Editar este conteúdo muda o checksum.
   */
  source: string;
  /**
   * Assinatura usada pelo algoritmo de checksum ANTERIOR (pré-#58), que era
   * apenas `sha256(source)`. É mantida exclusivamente para reconhecer e
   * **auto-curar** bancos de dados legados: se o checksum armazenado bater com
   * o algoritmo antigo, a linha é reescrita com o novo checksum, sem falhar.
   */
  legacySource: string;
  up: (sqlite: DatabaseSync) => void;
}

/**
 * Checksum de conteúdo de uma migração (Issue #58).
 *
 * Antes, o checksum era `sha256(source)`, onde `source` era um rótulo curto
 * (ex.: `'seed_catalogs_templates_v1_2026_12_15'`) — editar o conteúdo de uma
 * migração já aplicada passava despercebido. Agora o checksum cobre a
 * **substância** da migração: versão + nome + `source` + o código da função
 * `up` (normalizado). Assim, alterar o SQL, o seed ou a lógica de uma migração
 * já aplicada faz o checksum divergir e o migrator aborta.
 *
 * Observação: o corpo da função `up` é lido via `Function.prototype.toString()`,
 * cujo texto varia conforme a ferramenta que transpila/empacota o código
 * (`tsx`/esbuild usados em dev/teste ≠ `tsc` usado no build de produção). Um
 * mesmo arquivo de banco não deve, portanto, ser compartilhado entre execuções
 * `dev` (TS) e `prod` (JS) — o que já é o caso: dev usa `apps/api/data/cms-dev.db`
 * e produção usa `/data/cms.db`.
 */
export function computeMigrationChecksum(migration: MigrationDefinition): string {
  const hash = createHash('sha256');
  hash.update(migration.version, 'utf8');
  hash.update('\u0000', 'utf8');
  hash.update(migration.name, 'utf8');
  hash.update('\u0000', 'utf8');
  hash.update(migration.source, 'utf8');
  hash.update('\u0000', 'utf8');
  hash.update(normalizeMigrationBody(migration.up), 'utf8');
  return hash.digest('hex');
}

/**
 * Algoritmo de checksum legado (pré-#58): `sha256(source)`. Preservado apenas
 * para o auto-heal de bancos de dados existentes; não deve ser usado em
 * migrações novas.
 */
export function computeLegacyMigrationChecksum(source: string): string {
  return createHash('sha256').update(source, 'utf8').digest('hex');
}

/**
 * Normaliza o corpo da função `up` para um texto determinístico: remove
 * comentários e colapsa espaços em branco. Isso evita que mudanças puramente de
 * formatação (indentação, quebras de linha) alterem o checksum.
 */
function normalizeMigrationBody(up: MigrationDefinition['up']): string {
  return up
    .toString()
    .replace(/\s+/g, ' ')
    .trim();
}
