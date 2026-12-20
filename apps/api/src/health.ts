/**
 * Healthcheck profundo (`GET /api/health`) — Fase 4.6 / issue #56.
 *
 * ## Por que deixou de ser raso
 * O `docker-compose.yml` (#46) usa `depends_on: cms: condition: service_healthy`:
 * o `cloudflared` só sobe quando este endpoint responde 2xx. Um health raso
 * (`{ status: 'ok' }` fixo) dizia "saudável" mesmo com o SQLite inacessível ou o
 * banco sem as migrações aplicadas — o túnel subiria e o CMS devolveria 500 em
 * toda rota. Aqui o endpoint **verifica de fato** o banco, o modo de journal, o
 * estado das migrações e o clone local do site, e devolve **503** quando algo
 * crítico falha.
 *
 * ## Contrato
 * ```json
 * {
 *   "status": "ok" | "degraded",
 *   "service": "estudemarxismo-cms",
 *   "version": "0.7.0",
 *   "timestamp": "2026-12-16T…Z",
 *   "checks": { "db": {…}, "wal": {…}, "migrations": {…}, "repo": {…} }
 * }
 * ```
 * `service`/`version`/`timestamp` foram mantidos do health raso anterior para não
 * quebrar o cliente (`ApiHealthSchema` do `@estudemarxismo/shared`).
 *
 * ## Crítico vs. informativo
 * - `db`, `wal` e `migrations` são **críticos**: falha → `degraded` → HTTP 503.
 * - `repo` (clone local de `estudemarxismo/site`) é **informativo**: o clone é
 *   criado sob demanda no primeiro `sync`/publish (`SiteRepoService.sync`), então
 *   exigi-lo no boot criaria um impasse com o `depends_on: service_healthy`
 *   (container "doente" para sempre num deploy limpo). Ele é reportado para
 *   diagnóstico, sem derrubar o health.
 *
 * ## O que o payload NÃO devolve
 * O caminho absoluto do clone (`SiteRepoService.repoPath`) **não** é serializado em
 * campo algum. Este endpoint é **público** (política de *Bypass* no Cloudflare
 * Access, por design — é o probe do `cloudflared`/UptimeRobot) e o caminho é layout
 * interno do container: expô-lo não ajuda quem opera (que tem os logs) e entrega
 * reconhecimento a quem não tem. `repo` devolve só `configured`/`cloneExists`
 * (achado A5 do review de autenticação/RBAC, `t_6f88eba1`).
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { asc, sql } from 'drizzle-orm';
import type { CmsDatabase } from './db/client.js';
import { ALL_MIGRATIONS } from './db/migrations/runner.js';
import { schemaMigrations } from './db/schema.js';
import { resolveVersion } from './version.js';

/**
 * Versão do contrato do healthcheck, exposta em `DeepHealthReport.version`.
 * Derivada do `package.json` do pacote da API (`resolveVersion()`) — fonte única
 * de verdade da versão do produto, sem valor hardcoded que possa divergir.
 */
export const CMS_API_VERSION = resolveVersion();

/** Estado agregado do healthcheck: `ok` (200) ou `degraded` (503). */
export type HealthStatus = 'ok' | 'degraded';

/** Verificação de conectividade do SQLite (`SELECT 1`). Crítica. */
export interface DbCheck {
  ok: boolean;
  critical: true;
  engine: 'sqlite';
  detail?: string;
}

/** Verificação do `journal_mode` (deve ser `wal`, exceto em `:memory:`). Crítica. */
export interface WalCheck {
  ok: boolean;
  critical: true;
  journalMode?: string;
  inMemory?: boolean;
  detail?: string;
}

/** Verificação de que todas as migrações conhecidas estão aplicadas. Crítica. */
export interface MigrationsCheck {
  ok: boolean;
  critical: true;
  lastApplied: string | null;
  applied: number;
  expected: number;
  pending: string[];
  detail?: string;
}

/**
 * Estado do clone local de `estudemarxismo/site`. Informativo (não derruba o health).
 *
 * Só o **estado** viaja no payload (`configured`/`cloneExists`): o caminho absoluto
 * é layout interno do container e o endpoint é público. Não reintroduza `path` —
 * o teste `health-deep.test.ts` ("não vaza o caminho interno") falha de propósito.
 */
export interface RepoCheck {
  ok: boolean;
  critical: false;
  configured: boolean;
  cloneExists?: boolean;
  detail?: string;
}

/** Relatório completo de `GET /api/health` (contrato público do endpoint). */
export interface DeepHealthReport {
  status: HealthStatus;
  service: 'estudemarxismo-cms';
  version: string;
  timestamp: string;
  checks: {
    db: DbCheck;
    wal: WalCheck;
    migrations: MigrationsCheck;
    repo: RepoCheck;
  };
}

/** Dependências de `buildHealthReport` (banco e caminhos a inspecionar). */
export interface HealthDeps {
  db: CmsDatabase;
  /** Caminho do clone local de `estudemarxismo/site` (`SiteRepoService.repoPath`). */
  siteRepoPath?: string;
  /** Relógio injetável para `timestamp` determinístico em testes. */
  now?: () => Date;
}

function errorDetail(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * `SELECT 1` via `db.run` (o proxy do drizzle não mapeia colunas de SQL cru —
 * `run` é justamente o caminho que não tenta montar linhas).
 */
async function checkDb(db: CmsDatabase): Promise<DbCheck> {
  try {
    await db.run(sql`SELECT 1`);
    return { ok: true, critical: true, engine: 'sqlite' };
  } catch (error) {
    return { ok: false, critical: true, engine: 'sqlite', detail: errorDetail(error) };
  }
}

/**
 * `PRAGMA` não tem colunas nomeadas no mapeamento do drizzle, então usamos
 * `db.values()`, que devolve linhas como arrays posicionais.
 * `journal_mode`: `[['wal']]`; `database_list`: `[[0, 'main', '/data/cms.db']]`
 * (o `file` é `''` em `:memory:`, o que distingue o banco descartável de teste).
 */
async function checkWal(db: CmsDatabase): Promise<WalCheck> {
  try {
    const modeRows = await db.values<[string]>(sql`PRAGMA journal_mode`);
    const journalMode = modeRows[0]?.[0] ?? 'unknown';

    const dbListRows = await db.values<[number, string, string]>(sql`PRAGMA database_list`);
    const inMemory = dbListRows.length > 0 && dbListRows.every((row) => row[2] === '');

    if (inMemory) {
      // `:memory:` sempre reporta journal_mode=memory — não é degradação.
      return { ok: true, critical: true, journalMode, inMemory: true };
    }

    return journalMode === 'wal'
      ? { ok: true, critical: true, journalMode, inMemory: false }
      : {
          ok: false,
          critical: true,
          journalMode,
          inMemory: false,
          detail: `journal_mode=${journalMode} (esperado 'wal')`,
        };
  } catch (error) {
    return { ok: false, critical: true, detail: errorDetail(error) };
  }
}

async function checkMigrations(db: CmsDatabase): Promise<MigrationsCheck> {
  const expected = ALL_MIGRATIONS.map((migration) => migration.version);
  try {
    const rows = await db
      .select({ version: schemaMigrations.version, appliedAt: schemaMigrations.appliedAt })
      .from(schemaMigrations)
      .orderBy(asc(schemaMigrations.version))
      .all();

    const applied = rows.map((row) => row.version);
    const pending = expected.filter((version) => !applied.includes(version));
    const lastApplied = applied.at(-1) ?? null;

    return {
      ok: pending.length === 0,
      critical: true,
      lastApplied,
      applied: applied.length,
      expected: expected.length,
      pending,
      ...(pending.length > 0 ? { detail: `migrações pendentes: ${pending.join(', ')}` } : {}),
    };
  } catch (error) {
    return {
      ok: false,
      critical: true,
      lastApplied: null,
      applied: 0,
      expected: expected.length,
      pending: expected,
      detail: errorDetail(error),
    };
  }
}

function checkRepo(siteRepoPath: string | undefined): RepoCheck {
  if (!siteRepoPath) {
    return {
      ok: true,
      critical: false,
      configured: false,
      detail: 'SITE_REPO_PATH não configurado — publicação via PR indisponível.',
    };
  }

  const cloneExists = existsSync(join(siteRepoPath, '.git'));
  return {
    ok: cloneExists,
    critical: false,
    configured: true,
    cloneExists,
    ...(cloneExists
      ? {}
      : { detail: 'clone local ainda não criado (criado no primeiro sync/publish).' }),
  };
}

/**
 * Executa as quatro verificações em paralelo e monta o relatório de health.
 * Qualquer check `critical` que falhe torna o resultado `degraded` (→ HTTP 503).
 *
 * @param deps Banco a inspecionar e (opcional) caminho do clone do site.
 * @returns Relatório com `status`, `version`, `timestamp` e `checks`.
 */
export async function buildHealthReport(deps: HealthDeps): Promise<DeepHealthReport> {
  const [db, wal, migrations] = await Promise.all([
    checkDb(deps.db),
    checkWal(deps.db),
    checkMigrations(deps.db),
  ]);
  const repo = checkRepo(deps.siteRepoPath);

  const checks = { db, wal, migrations, repo };
  const degraded = Object.values(checks).some((check) => check.critical && !check.ok);

  return {
    status: degraded ? 'degraded' : 'ok',
    service: 'estudemarxismo-cms',
    version: CMS_API_VERSION,
    timestamp: (deps.now ?? (() => new Date()))().toISOString(),
    checks,
  };
}

/**
 * Mapeia o status do relatório no código HTTP do endpoint de health.
 *
 * @param report Relatório de `buildHealthReport`.
 * @returns `200` quando `ok`, `503` quando `degraded`.
 */
export function healthHttpStatus(report: DeepHealthReport): 200 | 503 {
  return report.status === 'ok' ? 200 : 503;
}
