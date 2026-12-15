import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export interface MigrationDefinition {
  version: string;
  name: string;
  /** Assinatura estável usada no checksum gravado em schema_migrations */
  source: string;
  up: (sqlite: DatabaseSync) => void;
}

export function computeMigrationChecksum(source: string): string {
  return createHash('sha256').update(source, 'utf8').digest('hex');
}
